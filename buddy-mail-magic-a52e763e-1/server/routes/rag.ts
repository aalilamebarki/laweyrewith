import { Router, Request, Response, NextFunction } from "express";
import { db } from "../db.js";
import { cassationRulings, cassationChunks, userRoles } from "../../shared/schema.js";
import { eq, desc, and, count, ilike, or, sql, inArray } from "drizzle-orm";
import {
  generateEmbedding,
  cosineSimilarity,
  generateAIResponse,
  EMBEDDING_DIM,
} from "../lib/embeddingService.js";

const router = Router();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  "";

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
    (req as any).userId = user.id;
    next();
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }
}

const ADMIN_ROLES = ["director", "partner"];
const RAG_ALLOWED_ROLES = ["director", "partner", "clerk"];

async function getUserRoles(userId: string): Promise<string[]> {
  const roles = await db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.user_id, userId));
  return roles.map((r) => r.role);
}

async function requireAdminRole(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const userId = (req as any).userId;
  if (!userId) return res.status(401).json({ error: "Unauthorized" });
  try {
    const roles = await getUserRoles(userId);
    if (!roles.some((r) => ADMIN_ROLES.includes(r))) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    next();
  } catch {
    return res.status(500).json({ error: "Failed to verify permissions" });
  }
}

async function requireRagAccess(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const userId = (req as any).userId;
  if (!userId) return res.status(401).json({ error: "Unauthorized" });
  try {
    const roles = await getUserRoles(userId);
    if (!roles.some((r) => RAG_ALLOWED_ROLES.includes(r))) {
      return res.status(403).json({ error: "Insufficient permissions" });
    }
    next();
  } catch {
    return res.status(500).json({ error: "Failed to verify permissions" });
  }
}

router.use(requireAuth);

let embeddingJob: {
  running: boolean;
  processed: number;
  total: number;
  failed: number;
  shouldStop: boolean;
} | null = null;

router.post(
  "/embed/start",
  requireAdminRole,
  async (req: Request, res: Response) => {
    if (embeddingJob?.running) {
      return res.status(409).json({
        error: "Embedding job already running",
        progress: embeddingJob,
      });
    }

    const { batchSize = 20 } = req.body;

    embeddingJob = {
      running: true,
      processed: 0,
      total: 0,
      failed: 0,
      shouldStop: false,
    };

    res.json({ status: "started" });

    (async () => {
      try {
        const rulings = await db
          .select({
            id: cassationRulings.id,
            full_text: cassationRulings.full_text,
            text_chunks: cassationRulings.text_chunks,
            ai_summary: cassationRulings.ai_summary,
            subject: cassationRulings.subject,
            chamber: cassationRulings.chamber,
            legal_branch: cassationRulings.legal_branch,
            year: cassationRulings.year,
            ruling_number: cassationRulings.ruling_number,
          })
          .from(cassationRulings)
          .where(
            sql`${cassationRulings.id} NOT IN (SELECT DISTINCT ruling_id FROM cassation_chunks WHERE embedding IS NOT NULL)`
          );

        embeddingJob!.total = rulings.length;
        console.log(`[rag] Starting embedding for ${rulings.length} rulings`);

        for (const ruling of rulings) {
          if (embeddingJob!.shouldStop) break;

          try {
            let chunks: string[] = [];

            if (
              ruling.text_chunks &&
              Array.isArray(ruling.text_chunks) &&
              ruling.text_chunks.length > 0
            ) {
              chunks = ruling.text_chunks as string[];
            } else if (ruling.full_text) {
              chunks = chunkText(ruling.full_text, 1500, 200);
            } else if (ruling.ai_summary) {
              chunks = [ruling.ai_summary];
            }

            if (chunks.length === 0) {
              embeddingJob!.processed++;
              continue;
            }

            for (let i = 0; i < chunks.length; i++) {
              if (embeddingJob!.shouldStop) break;

              const chunkText = chunks[i];
              const contextPrefix = [
                ruling.chamber ? `الغرفة: ${ruling.chamber}` : "",
                ruling.legal_branch
                  ? `الفرع: ${ruling.legal_branch}`
                  : "",
                ruling.subject ? `الموضوع: ${ruling.subject}` : "",
              ]
                .filter(Boolean)
                .join(" | ");

              const textForEmbedding = contextPrefix
                ? `${contextPrefix}\n${chunkText}`
                : chunkText;

              try {
                const embedding = await generateEmbedding(textForEmbedding);

                await db.insert(cassationChunks).values({
                  ruling_id: ruling.id,
                  chunk_index: i,
                  chunk_text: chunkText,
                  embedding: JSON.stringify(embedding),
                  chamber: ruling.chamber,
                  legal_branch: ruling.legal_branch,
                  year: ruling.year,
                });
              } catch (err: any) {
                console.warn(
                  `[rag] Failed to embed chunk ${i} of ${ruling.id}: ${err.message}`
                );
                embeddingJob!.failed++;
              }

              await new Promise((r) => setTimeout(r, 500));
            }

            embeddingJob!.processed++;
          } catch (err: any) {
            console.warn(
              `[rag] Failed to process ruling ${ruling.id}: ${err.message}`
            );
            embeddingJob!.failed++;
            embeddingJob!.processed++;
          }
        }

        console.log(
          `[rag] Embedding complete: ${embeddingJob!.processed} processed, ${embeddingJob!.failed} failed`
        );
      } catch (err: any) {
        console.error("[rag] Embedding job error:", err.message);
      } finally {
        if (embeddingJob) embeddingJob.running = false;
      }
    })();
  }
);

router.post("/embed/stop", requireAdminRole, async (_req: Request, res: Response) => {
  if (embeddingJob?.running) {
    embeddingJob.shouldStop = true;
    return res.json({ status: "stopping" });
  }
  res.json({ status: "no_active_job" });
});

router.get("/embed/progress", async (_req: Request, res: Response) => {
  res.json(
    embeddingJob || { running: false, processed: 0, total: 0, failed: 0 }
  );
});

router.get("/embed/stats", async (_req: Request, res: Response) => {
  try {
    const totalChunks = await db
      .select({ count: count() })
      .from(cassationChunks);
    const embeddedChunks = await db
      .select({ count: count() })
      .from(cassationChunks)
      .where(sql`${cassationChunks.embedding} IS NOT NULL`);
    const totalRulings = await db
      .select({ count: count() })
      .from(cassationRulings);
    const embeddedRulings = await db.execute(
      sql`SELECT COUNT(DISTINCT ruling_id) as count FROM cassation_chunks WHERE embedding IS NOT NULL`
    );

    res.json({
      totalRulings: totalRulings[0]?.count ?? 0,
      embeddedRulings: (embeddedRulings as any)[0]?.count ?? 0,
      totalChunks: totalChunks[0]?.count ?? 0,
      embeddedChunks: embeddedChunks[0]?.count ?? 0,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post("/search", requireRagAccess, async (req: Request, res: Response) => {
  try {
    const {
      query,
      chamber,
      year,
      legalBranch,
      limit: resultLimit = 15,
    } = req.body;

    if (!query || typeof query !== "string" || query.trim().length < 3) {
      return res.status(400).json({ error: "Query must be at least 3 characters" });
    }

    const queryEmbedding = await generateEmbedding(query);

    const conditions: any[] = [];
    if (chamber) conditions.push(eq(cassationChunks.chamber, chamber));
    if (year) conditions.push(eq(cassationChunks.year, year));
    if (legalBranch)
      conditions.push(eq(cassationChunks.legal_branch, legalBranch));
    conditions.push(sql`${cassationChunks.embedding} IS NOT NULL`);

    const whereClause =
      conditions.length > 0 ? and(...conditions) : undefined;

    const chunks = await db
      .select()
      .from(cassationChunks)
      .where(whereClause)
      .limit(500);

    const scored = chunks
      .map((chunk) => {
        let chunkEmbedding: number[];
        try {
          chunkEmbedding = JSON.parse(chunk.embedding || "[]");
        } catch {
          return null;
        }
        if (!chunkEmbedding.length) return null;
        const similarity = cosineSimilarity(queryEmbedding, chunkEmbedding);
        return { ...chunk, similarity };
      })
      .filter((c): c is NonNullable<typeof c> => c !== null && c.similarity > 0.3)
      .sort((a, b) => b.similarity - a.similarity);

    const seenRulings = new Set<string>();
    const topChunks = [];
    for (const chunk of scored) {
      if (topChunks.length >= resultLimit) break;
      if (seenRulings.has(chunk.ruling_id)) continue;
      seenRulings.add(chunk.ruling_id);
      topChunks.push(chunk);
    }

    if (topChunks.length === 0) {
      return res.json({ results: [], query, totalMatches: 0 });
    }

    const rulingIds = topChunks.map((c) => c.ruling_id);
    const rulings = await db
      .select({
        id: cassationRulings.id,
        ruling_number: cassationRulings.ruling_number,
        file_number: cassationRulings.file_number,
        ruling_date: cassationRulings.ruling_date,
        chamber: cassationRulings.chamber,
        legal_branch: cassationRulings.legal_branch,
        subject: cassationRulings.subject,
        ai_summary: cassationRulings.ai_summary,
        year: cassationRulings.year,
        pdf_url: cassationRulings.pdf_url,
        source_url: cassationRulings.source_url,
      })
      .from(cassationRulings)
      .where(inArray(cassationRulings.id, rulingIds));

    const rulingMap = new Map(rulings.map((r) => [r.id, r]));

    const results = topChunks.map((chunk) => {
      const ruling = rulingMap.get(chunk.ruling_id);
      return {
        ruling_id: chunk.ruling_id,
        similarity: Math.round(chunk.similarity * 100) / 100,
        matched_text: chunk.chunk_text.substring(0, 300),
        ruling_number: ruling?.ruling_number,
        file_number: ruling?.file_number,
        ruling_date: ruling?.ruling_date,
        chamber: ruling?.chamber,
        legal_branch: ruling?.legal_branch,
        subject: ruling?.subject,
        ai_summary: ruling?.ai_summary,
        year: ruling?.year,
        pdf_url: ruling?.pdf_url,
        source_url: ruling?.source_url,
      };
    });

    res.json({ results, query, totalMatches: scored.length });
  } catch (err: any) {
    console.error("[rag] Search error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

const CONSULTATION_PROMPT = `أنت مستشار قانوني مغربي أول متخصص في القانون المغربي. تقدم استشارات قانونية دقيقة ومهنية بالعربية الفصحى القانونية الرصينة.

عند الإجابة:
1. **التكييف القانوني**: حدد طبيعة النازلة القانونية بدقة
2. **الأساس القانوني**: أشر للنصوص القانونية المطبقة (ق.ل.ع، مدونة الأسرة، قانون الشغل، إلخ)
3. **الاجتهاد القضائي**: استند للقرارات القضائية المقدمة في السياق. عند الإشارة لقرار، استخدم الصيغة:
   "وفي هذا الصدد قضت محكمة النقض في قرارها عدد [رقم القرار] بتاريخ [التاريخ] الصادر عن [الغرفة]: [مضمون القرار]"
4. **التحليل**: قدم تحليلاً منهجياً للنازلة
5. **التوصيات**: اختم بتوصيات عملية مع خطة العمل المقترحة

⚠️ قواعد مهمة:
- لا تخترع أرقام قرارات أو تواريخ. استخدم فقط ما هو متوفر في السياق المقدم
- إذا لم تجد قرارات ذات صلة، أشر لذلك واعتمد على النصوص القانونية
- استخدم لغة قانونية رصينة ومهنية
- رتب إجابتك بعناوين واضحة`;

router.post("/consult", requireRagAccess, async (req: Request, res: Response) => {
  try {
    const { query, caseType, caseContext } = req.body;
    if (!query) return res.status(400).json({ error: "Query required" });

    const searchQuery = [
      query,
      caseType ? `نوع القضية: ${caseType}` : "",
      caseContext || "",
    ]
      .filter(Boolean)
      .join("\n");

    let context = "";
    try {
      const queryEmbedding = await generateEmbedding(searchQuery);

      const chunks = await db
        .select()
        .from(cassationChunks)
        .where(sql`${cassationChunks.embedding} IS NOT NULL`)
        .limit(300);

      const scored = chunks
        .map((chunk) => {
          try {
            const emb = JSON.parse(chunk.embedding || "[]");
            if (!emb.length) return null;
            return { ...chunk, similarity: cosineSimilarity(queryEmbedding, emb) };
          } catch {
            return null;
          }
        })
        .filter((c): c is NonNullable<typeof c> => c !== null && c.similarity > 0.35)
        .sort((a, b) => b.similarity - a.similarity);

      const seenRulings = new Set<string>();
      const topChunks = [];
      for (const c of scored) {
        if (topChunks.length >= 5) break;
        if (seenRulings.has(c.ruling_id)) continue;
        seenRulings.add(c.ruling_id);
        topChunks.push(c);
      }

      if (topChunks.length > 0) {
        const rulingIds = topChunks.map((c) => c.ruling_id);
        const rulings = await db
          .select()
          .from(cassationRulings)
          .where(inArray(cassationRulings.id, rulingIds));

        const rulingMap = new Map(rulings.map((r) => [r.id, r]));

        context = topChunks
          .map((chunk, i) => {
            const ruling = rulingMap.get(chunk.ruling_id);
            if (!ruling) return "";
            return `--- قرار رقم ${i + 1} (نسبة التشابه: ${Math.round(chunk.similarity * 100)}%) ---
رقم القرار: ${ruling.ruling_number || "غير متوفر"}
التاريخ: ${ruling.ruling_date || "غير متوفر"}
الغرفة: ${ruling.chamber || "غير محددة"}
الفرع القانوني: ${ruling.legal_branch || "غير محدد"}
الموضوع: ${ruling.subject || "غير محدد"}
الملخص: ${ruling.ai_summary || "غير متوفر"}
المقتطف ذو الصلة:
${chunk.chunk_text}`;
          })
          .filter(Boolean)
          .join("\n\n");
      }
    } catch (err: any) {
      console.warn("[rag] Semantic search failed, proceeding without context:", err.message);
    }

    const aiResponse = await generateAIResponse(
      CONSULTATION_PROMPT,
      searchQuery,
      context
    );

    res.json({
      response: aiResponse,
      relatedRulings: context ? context.split("---").filter((s) => s.trim().startsWith("قرار رقم")).length : 0,
    });
  } catch (err: any) {
    console.error("[rag] Consultation error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

const DOC_GENERATION_PROMPT = `أنت محامٍ مغربي متمرس متخصص في صياغة المذكرات والوثائق القانونية. تكتب بالعربية الفصحى القانونية الرصينة.

عند كتابة الوثيقة:
1. **الهيكل المهني**: التزم بالشكل القانوني المعتمد في المحاكم المغربية
2. **اللغة القانونية**: استخدم مصطلحات قانونية دقيقة ورصينة
3. **الاستدلال بالاجتهاد القضائي**: عند الإشارة لقرار محكمة النقض المتوفر في السياق، استخدم الصيغة:
   "وحيث إن محكمة النقض قضت في قرارها عدد [رقم] بتاريخ [التاريخ] الصادر عن الغرفة [اسم الغرفة] بأن: [مضمون القرار المتعلق بالنقطة القانونية]"
4. **التسلسل المنطقي**: رتب الحجج من الأقوى للأضعف
5. **الخلاصة**: اختم بطلبات واضحة ومحددة

⚠️ قواعد صارمة:
- لا تستخدم تنسيق Markdown (لا نجوم، لا #، لا backticks)
- لا تخترع أرقام قرارات. استخدم فقط ما هو متوفر في السياق
- الوثيقة جاهزة للطباعة والإيداع بالمحكمة
- حافظ على الشكل القانوني المغربي المعتمد`;

router.post("/generate-doc", requireRagAccess, async (req: Request, res: Response) => {
  try {
    const { docType, brief, clientInfo, caseDetails } = req.body;
    if (!brief) return res.status(400).json({ error: "Brief required" });

    const searchQuery = [
      brief,
      docType ? `نوع الوثيقة: ${docType}` : "",
      caseDetails?.caseType ? `نوع القضية: ${caseDetails.caseType}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    let context = "";
    try {
      const queryEmbedding = await generateEmbedding(searchQuery);

      const chunks = await db
        .select()
        .from(cassationChunks)
        .where(sql`${cassationChunks.embedding} IS NOT NULL`)
        .limit(300);

      const scored = chunks
        .map((chunk) => {
          try {
            const emb = JSON.parse(chunk.embedding || "[]");
            if (!emb.length) return null;
            return { ...chunk, similarity: cosineSimilarity(queryEmbedding, emb) };
          } catch {
            return null;
          }
        })
        .filter((c): c is NonNullable<typeof c> => c !== null && c.similarity > 0.35)
        .sort((a, b) => b.similarity - a.similarity);

      const seenRulings = new Set<string>();
      const topChunks = [];
      for (const c of scored) {
        if (topChunks.length >= 5) break;
        if (seenRulings.has(c.ruling_id)) continue;
        seenRulings.add(c.ruling_id);
        topChunks.push(c);
      }

      if (topChunks.length > 0) {
        const rulingIds = topChunks.map((c) => c.ruling_id);
        const rulings = await db
          .select()
          .from(cassationRulings)
          .where(inArray(cassationRulings.id, rulingIds));

        const rulingMap = new Map(rulings.map((r) => [r.id, r]));

        context = topChunks
          .map((chunk, i) => {
            const ruling = rulingMap.get(chunk.ruling_id);
            if (!ruling) return "";
            return `--- قرار ${i + 1} ---
رقم القرار: ${ruling.ruling_number || "غير متوفر"}
التاريخ: ${ruling.ruling_date || "غير متوفر"}
الغرفة: ${ruling.chamber || "غير محددة"}
الموضوع: ${ruling.subject || "غير محدد"}
المقتطف:
${chunk.chunk_text}`;
          })
          .filter(Boolean)
          .join("\n\n");
      }
    } catch (err: any) {
      console.warn("[rag] Doc search failed:", err.message);
    }

    const userMessage = [
      `نوع الوثيقة: ${docType || "مذكرة قانونية"}`,
      clientInfo
        ? `معلومات الموكل: ${clientInfo.name || ""} ${clientInfo.cin || ""}`
        : "",
      caseDetails?.court ? `المحكمة: ${caseDetails.court}` : "",
      caseDetails?.caseNumber
        ? `رقم الملف: ${caseDetails.caseNumber}`
        : "",
      `\nالتعليمات:\n${brief}`,
    ]
      .filter(Boolean)
      .join("\n");

    const aiResponse = await generateAIResponse(
      DOC_GENERATION_PROMPT,
      userMessage,
      context
    );

    res.json({
      document: aiResponse,
      relatedRulings: context ? context.split("---").filter((s) => s.trim().startsWith("قرار")).length : 0,
    });
  } catch (err: any) {
    console.error("[rag] Doc generation error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

function chunkText(
  text: string,
  chunkSize = 1500,
  overlap = 200
): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    const chunk = text.slice(start, end).trim();
    if (chunk.length > 50) chunks.push(chunk);
    start += chunkSize - overlap;
  }
  return chunks;
}

export default router;
