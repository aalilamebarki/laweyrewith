import { Router, Request, Response, NextFunction } from "express";
import { db } from "../db.js";
import { cassationRulings, cassationScrapingJobs, userRoles } from "../../shared/schema.js";
import { eq, desc, and, count, ilike, or } from "drizzle-orm";
import { scrapeRulings, testConnection, type ScrapeOptions, type ScrapeProgress } from "../lib/cassationScraper.js";
import { extractFromPdfBuffer } from "../lib/pdfExtractor.js";

const router = Router();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const STORAGE_BUCKET = "cassation-rulings";

function getServiceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON;
}

async function uploadToStorage(buffer: Buffer, fileName: string): Promise<string | null> {
  if (!SUPABASE_URL) return null;
  const key = getServiceKey();
  try {
    const res = await fetch(
      `${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${fileName}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          apikey: SUPABASE_ANON,
          "Content-Type": "application/pdf",
          "x-upsert": "true",
        },
        body: buffer,
      }
    );
    if (res.ok) {
      return `${STORAGE_BUCKET}/${fileName}`;
    }
    const errText = await res.text();
    if (res.status === 404 && errText.includes("not found")) {
      await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          apikey: SUPABASE_ANON,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: STORAGE_BUCKET, name: STORAGE_BUCKET, public: false }),
      });
      const retry = await fetch(
        `${SUPABASE_URL}/storage/v1/object/${STORAGE_BUCKET}/${fileName}`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${key}`,
            apikey: SUPABASE_ANON,
            "Content-Type": "application/pdf",
            "x-upsert": "true",
          },
          body: buffer,
        }
      );
      if (retry.ok) return `${STORAGE_BUCKET}/${fileName}`;
    }
    console.warn(`[cassation] Storage upload failed: ${res.status} ${errText}`);
    return null;
  } catch (err: any) {
    console.warn(`[cassation] Storage upload error: ${err.message}`);
    return null;
  }
}

async function requireAuth(req: Request, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ") || !SUPABASE_URL) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const token = authHeader.slice(7);
  try {
    const result = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON },
    });
    if (!result.ok) return res.status(401).json({ error: "Unauthorized" });
    const user = await result.json();
    if (!user?.id) return res.status(401).json({ error: "Unauthorized" });
    (req as Request & { userId: string }).userId = user.id;
    next();
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }
}

const ADMIN_ROLES = ["director", "partner"];

async function requireAdminRole(req: Request, res: Response, next: NextFunction) {
  const userId = (req as any).userId;
  if (!userId) return res.status(401).json({ error: "Unauthorized" });

  try {
    const roles = await db
      .select({ role: userRoles.role })
      .from(userRoles)
      .where(eq(userRoles.user_id, userId));

    const hasAdmin = roles.some((r) => ADMIN_ROLES.includes(r.role));
    if (!hasAdmin) {
      return res.status(403).json({ error: "Insufficient permissions. Director or partner role required." });
    }
    next();
  } catch {
    return res.status(500).json({ error: "Failed to verify permissions" });
  }
}

function generateBasicSummary(text: string, subject: string | null): string | null {
  if (!text || text.length < 50) return null;
  const parts: string[] = [];
  if (subject) parts.push(subject);
  const sentences = text.split(/[.،؛\n]/).filter((s) => s.trim().length > 20);
  const firstFew = sentences.slice(0, 3).map((s) => s.trim());
  if (firstFew.length > 0) parts.push(...firstFew);
  const summary = parts.join(". ").substring(0, 500);
  return summary || null;
}

router.use(requireAuth);

let activeJob: {
  jobId: string;
  shouldStop: boolean;
  progress: ScrapeProgress;
} | null = null;

async function processAndSaveRulings(rulings: any[], progress: ScrapeProgress): Promise<void> {
  for (const ruling of rulings) {
    try {
      let fullText: string | null = null;
      let textChunks: string[] | null = null;
      let isOcr = false;
      let legalBranch: string | null = null;
      let extractedSubject: string | null = null;
      let storagePath: string | null = null;

      if (ruling.pdfBuffer) {
        const extracted = await extractFromPdfBuffer(ruling.pdfBuffer);
        fullText = extracted.fullText || null;
        textChunks = extracted.chunks.length > 0 ? extracted.chunks : null;
        isOcr = extracted.isOcr;
        legalBranch = extracted.legalBranch;
        extractedSubject = extracted.subject;

        if (extracted.isOcr) progress.ocrCount++;
        if (extracted.rulingNumber) ruling.rulingNumber = extracted.rulingNumber;
        if (extracted.fileNumber) ruling.fileNumber = extracted.fileNumber;
        if (extracted.rulingDate) ruling.rulingDate = extracted.rulingDate;
        if (extracted.chamber) ruling.chamber = extracted.chamber;

        const safeId = (ruling.rulingNumber || Date.now().toString()).replace(/[^a-zA-Z0-9_-]/g, "_");
        const fileName = `${ruling.chamber || "unknown"}/${ruling.year || "unknown"}/${safeId}.pdf`;
        storagePath = await uploadToStorage(ruling.pdfBuffer, fileName);
        if (!storagePath) {
          console.warn(`[cassation] PDF storage failed for ${ruling.sourceUrl}, proceeding without stored PDF`);
        }
      }

      const existingCheck = ruling.sourceUrl
        ? await db.select({ id: cassationRulings.id }).from(cassationRulings).where(eq(cassationRulings.source_url, ruling.sourceUrl)).limit(1)
        : [];

      if (existingCheck.length > 0) {
        console.log(`[cassation] Skipping duplicate: ${ruling.sourceUrl}`);
        continue;
      }

      const subjectText = extractedSubject || ruling.metadata?.["الموضوع"] || null;
      const aiSummary = generateBasicSummary(fullText || "", subjectText);

      await db.insert(cassationRulings).values({
        ruling_number: ruling.rulingNumber,
        file_number: ruling.fileNumber,
        ruling_date: ruling.rulingDate,
        chamber: ruling.chamber,
        legal_branch: legalBranch,
        subject: subjectText,
        full_text: fullText,
        text_chunks: textChunks,
        ai_summary: aiSummary,
        pdf_url: ruling.pdfUrl,
        pdf_storage_path: storagePath,
        source_url: ruling.sourceUrl,
        year: ruling.year,
        is_ocr: isOcr,
        metadata: ruling.metadata,
      });
    } catch (err: any) {
      console.error("[cassation] Failed to save ruling:", err.message);
    }
  }
}

router.get("/stats", requireAdminRole, async (_req: Request, res: Response) => {
  try {
    const totalResult = await db.select({ count: count() }).from(cassationRulings);
    const total = totalResult[0]?.count ?? 0;

    const chamberStats = await db
      .select({ chamber: cassationRulings.chamber, count: count() })
      .from(cassationRulings)
      .groupBy(cassationRulings.chamber);

    const yearStats = await db
      .select({ year: cassationRulings.year, count: count() })
      .from(cassationRulings)
      .groupBy(cassationRulings.year)
      .orderBy(desc(cassationRulings.year));

    const ocrResult = await db
      .select({ count: count() })
      .from(cassationRulings)
      .where(eq(cassationRulings.is_ocr, true));
    const ocrCount = ocrResult[0]?.count ?? 0;

    const recentJobs = await db
      .select()
      .from(cassationScrapingJobs)
      .orderBy(desc(cassationScrapingJobs.created_at))
      .limit(10);

    res.json({
      total,
      ocrCount,
      chamberStats: chamberStats.map((s) => ({
        chamber: s.chamber || "غير محدد",
        count: s.count,
      })),
      yearStats: yearStats.map((s) => ({
        year: s.year,
        count: s.count,
      })),
      recentJobs,
      isRunning: activeJob !== null,
      currentProgress: activeJob?.progress ?? null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cassation] Stats error:", message);
    res.status(500).json({ error: message });
  }
});

router.get("/rulings", async (req: Request, res: Response) => {
  try {
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const offset = (page - 1) * limit;
    const chamber = req.query.chamber as string;
    const year = req.query.year ? parseInt(req.query.year as string) : undefined;
    const search = req.query.search as string;

    const conditions: ReturnType<typeof eq>[] = [];
    if (chamber) conditions.push(eq(cassationRulings.chamber, chamber));
    if (year) conditions.push(eq(cassationRulings.year, year));
    if (search) {
      conditions.push(
        or(
          ilike(cassationRulings.full_text, `%${search}%`),
          ilike(cassationRulings.subject, `%${search}%`),
          ilike(cassationRulings.ruling_number, `%${search}%`)
        )!
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    const results = await db
      .select()
      .from(cassationRulings)
      .where(whereClause)
      .orderBy(desc(cassationRulings.created_at))
      .limit(limit)
      .offset(offset);

    const totalResult = await db
      .select({ count: count() })
      .from(cassationRulings)
      .where(whereClause);
    const total = totalResult[0]?.count ?? 0;

    res.json({
      rulings: results.map((r) => ({
        ...r,
        full_text: r.full_text ? r.full_text.substring(0, 500) + "..." : null,
        text_chunks: undefined,
      })),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[cassation] Rulings list error:", message);
    res.status(500).json({ error: message });
  }
});

router.get("/rulings/:id", async (req: Request, res: Response) => {
  try {
    const result = await db
      .select()
      .from(cassationRulings)
      .where(eq(cassationRulings.id, req.params.id))
      .limit(1);

    if (result.length === 0) {
      return res.status(404).json({ error: "Ruling not found" });
    }

    res.json(result[0]);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

router.post("/test-connection", requireAdminRole, async (_req: Request, res: Response) => {
  try {
    const result = await testConnection();
    res.json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ success: false, error: message });
  }
});

router.post("/start", requireAdminRole, async (req: Request, res: Response) => {
  if (activeJob) {
    return res.status(409).json({
      error: "A scraping job is already running",
      jobId: activeJob.jobId,
      progress: activeJob.progress,
    });
  }

  try {
    const { chamber, year, batchSize = 50, resumeFromJobId } = req.body;

    let startPage = 1;
    if (resumeFromJobId) {
      const prevJobs = await db
        .select({ current_page: cassationScrapingJobs.current_page })
        .from(cassationScrapingJobs)
        .where(eq(cassationScrapingJobs.id, resumeFromJobId))
        .limit(1);
      if (prevJobs.length > 0 && prevJobs[0].current_page) {
        startPage = prevJobs[0].current_page;
      }
    }

    const [job] = await db
      .insert(cassationScrapingJobs)
      .values({
        status: "running",
        chamber: chamber || null,
        year: year || null,
        batch_size: Math.min(batchSize, 100),
        started_at: new Date(),
      })
      .returning();

    activeJob = {
      jobId: job.id,
      shouldStop: false,
      progress: {
        totalFound: 0,
        scraped: 0,
        failed: 0,
        ocrCount: 0,
        currentPage: 1,
        errors: [],
      },
    };

    res.json({ jobId: job.id, status: "started" });

    (async () => {
      try {
        const scrapeOptions: ScrapeOptions = {
          chamber: chamber || undefined,
          year: year || undefined,
          batchSize: Math.min(batchSize, 100),
          startPage,
          onProgress: (progress) => {
            if (activeJob) activeJob.progress = progress;
          },
          shouldStop: () => activeJob?.shouldStop ?? true,
        };

        const { rulings, progress } = await scrapeRulings(scrapeOptions);
        await processAndSaveRulings(rulings, progress);

        await db
          .update(cassationScrapingJobs)
          .set({
            status: activeJob?.shouldStop ? "stopped" : "completed",
            total_found: progress.totalFound,
            total_scraped: progress.scraped,
            total_failed: progress.failed,
            total_ocr: progress.ocrCount,
            current_page: progress.currentPage,
            error_log: progress.errors.length > 0 ? progress.errors : null,
            completed_at: new Date(),
            updated_at: new Date(),
          })
          .where(eq(cassationScrapingJobs.id, job.id));

        console.log(`[cassation] Job ${job.id} completed: ${progress.scraped} scraped, ${progress.failed} failed`);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[cassation] Job error:", message);
        await db
          .update(cassationScrapingJobs)
          .set({
            status: "failed",
            error_log: [{ error: message, timestamp: new Date().toISOString() }],
            completed_at: new Date(),
            updated_at: new Date(),
          })
          .where(eq(cassationScrapingJobs.id, job.id));
      } finally {
        activeJob = null;
      }
    })();
  } catch (err: unknown) {
    activeJob = null;
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

router.post("/stop", requireAdminRole, async (_req: Request, res: Response) => {
  if (!activeJob) {
    return res.json({ status: "no_active_job" });
  }

  activeJob.shouldStop = true;
  res.json({ status: "stopping", jobId: activeJob.jobId });
});

router.get("/progress", requireAdminRole, async (_req: Request, res: Response) => {
  if (!activeJob) {
    return res.json({ isRunning: false, progress: null });
  }

  res.json({
    isRunning: true,
    jobId: activeJob.jobId,
    progress: activeJob.progress,
  });
});

router.get("/jobs", requireAdminRole, async (_req: Request, res: Response) => {
  try {
    const jobs = await db
      .select()
      .from(cassationScrapingJobs)
      .orderBy(desc(cassationScrapingJobs.created_at))
      .limit(20);

    res.json(jobs);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

router.post("/retry/:jobId", requireAdminRole, async (req: Request, res: Response) => {
  if (activeJob) {
    return res.status(409).json({ error: "A scraping job is already running" });
  }

  try {
    const job = await db
      .select()
      .from(cassationScrapingJobs)
      .where(eq(cassationScrapingJobs.id, req.params.jobId))
      .limit(1);

    if (job.length === 0) {
      return res.status(404).json({ error: "Job not found" });
    }

    const oldJob = job[0];
    if (oldJob.status === "running") {
      return res.status(409).json({ error: "Job is still running" });
    }

    const errorLog = oldJob.error_log as Array<{ url: string; error: string }> | null;
    if (!errorLog || errorLog.length === 0) {
      return res.json({ message: "No failed items to retry" });
    }

    const failedUrls = errorLog.map((e) => e.url).filter(Boolean);
    if (failedUrls.length === 0) {
      return res.json({ message: "No valid URLs to retry" });
    }

    const [newJob] = await db
      .insert(cassationScrapingJobs)
      .values({
        status: "running",
        chamber: oldJob.chamber,
        year: oldJob.year,
        batch_size: Math.min(failedUrls.length, 100),
        started_at: new Date(),
      })
      .returning();

    activeJob = {
      jobId: newJob.id,
      shouldStop: false,
      progress: {
        totalFound: failedUrls.length,
        scraped: 0,
        failed: 0,
        ocrCount: 0,
        currentPage: 1,
        errors: [],
      },
    };

    res.json({
      message: "Retry started",
      jobId: newJob.id,
      failedCount: failedUrls.length,
    });

    (async () => {
      try {
        const { rulings, progress } = await scrapeRulings({
          specificUrls: failedUrls,
          batchSize: Math.min(failedUrls.length, 100),
          onProgress: (p) => { if (activeJob) activeJob.progress = p; },
          shouldStop: () => activeJob?.shouldStop ?? true,
        });

        await processAndSaveRulings(rulings, progress);

        await db.update(cassationScrapingJobs).set({
          status: "completed",
          total_found: progress.totalFound,
          total_scraped: progress.scraped,
          total_failed: progress.failed,
          total_ocr: progress.ocrCount,
          error_log: progress.errors.length > 0 ? progress.errors : null,
          completed_at: new Date(),
          updated_at: new Date(),
        }).where(eq(cassationScrapingJobs.id, newJob.id));

      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : String(err);
        console.error("[cassation] Retry job error:", message);
        await db.update(cassationScrapingJobs).set({
          status: "failed",
          error_log: [{ error: message, timestamp: new Date().toISOString() }],
          completed_at: new Date(),
          updated_at: new Date(),
        }).where(eq(cassationScrapingJobs.id, newJob.id));
      } finally {
        activeJob = null;
      }
    })();
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

export default router;
