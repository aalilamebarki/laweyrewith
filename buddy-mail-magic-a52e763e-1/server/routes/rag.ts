import { Router, Request, Response, NextFunction } from "express";
import { db } from "../db.js";
import { cassationRulings, cassationChunks, userRoles } from "../../shared/schema.js";
import { eq, count, sql, inArray } from "drizzle-orm";
import {
  generateEmbedding,
  semanticSearchDB,
  generateAIResponse,
  formatEmbeddingForStorage,
  ensurePgvectorExtension,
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

    const rawBatchSize = Number(req.body.batchSize) || 20;
    const batchSize = Math.max(1, Math.min(100, rawBatchSize));
    const forceReembed = req.body.forceReembed === true;

    await ensurePgvectorExtension();

    embeddingJob = {
      running: true,
      processed: 0,
      total: 0,
      failed: 0,
      shouldStop: false,
    };

    res.json({ status: "started", batchSize, forceReembed });

    (async () => {
      try {
        if (forceReembed) {
          await db.delete(cassationChunks);
          console.log("[rag] Cleared all existing chunks for re-embedding");
        }

        const PAGE_SIZE = 200;
        const countResult = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(cassationRulings);
        const totalRulings = countResult[0]?.count ?? 0;

        embeddingJob!.total = totalRulings;
        console.log(`[rag] Starting embedding for ${totalRulings} rulings (batchSize=${batchSize})`);

        let pageOffset = 0;
        let hasMore = true;

        while (hasMore && !embeddingJob!.shouldStop) {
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
            .orderBy(cassationRulings.id)
            .limit(PAGE_SIZE)
            .offset(pageOffset);

          if (rulings.length === 0) {
            hasMore = false;
            break;
          }
          pageOffset += rulings.length;
          if (rulings.length < PAGE_SIZE) hasMore = false;

          for (let batchStart = 0; batchStart < rulings.length; batchStart += batchSize) {
            if (embeddingJob!.shouldStop) break;

            const batch = rulings.slice(batchStart, batchStart + batchSize);

          const batchPromises = batch.map(async (ruling) => {
            if (embeddingJob!.shouldStop) return;

            try {
              let textChunks: string[] = [];

              if (
                ruling.text_chunks &&
                Array.isArray(ruling.text_chunks) &&
                ruling.text_chunks.length > 0
              ) {
                textChunks = ruling.text_chunks as string[];
              } else if (ruling.full_text) {
                textChunks = chunkText(ruling.full_text, 1500, 200);
              } else if (ruling.ai_summary) {
                textChunks = [ruling.ai_summary];
              }

              if (textChunks.length === 0) {
                embeddingJob!.processed++;
                return;
              }

              const existingChunks = await db
                .select({ chunk_index: cassationChunks.chunk_index })
                .from(cassationChunks)
                .where(
                  sql`${cassationChunks.ruling_id} = ${ruling.id} AND ${cassationChunks.embedding} IS NOT NULL`
                );
              const embeddedIndexes = new Set(existingChunks.map((c) => c.chunk_index));

              for (let i = 0; i < textChunks.length; i++) {
                if (embeddingJob!.shouldStop) break;
                if (embeddedIndexes.has(i)) continue;

                const chunk = textChunks[i];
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
                  ? `${contextPrefix}\n${chunk}`
                  : chunk;

                try {
                  const embedding = await generateEmbedding(textForEmbedding);
                  const vectorStr = await formatEmbeddingForStorage(embedding);

                  await db
                    .delete(cassationChunks)
                    .where(
                      sql`${cassationChunks.ruling_id} = ${ruling.id} AND ${cassationChunks.chunk_index} = ${i}`
                    );

                  await db.insert(cassationChunks).values({
                    ruling_id: ruling.id,
                    chunk_index: i,
                    chunk_text: chunk,
                    embedding: vectorStr,
                    chamber: ruling.chamber,
                    legal_branch: ruling.legal_branch,
                    year: ruling.year,
                  });
                } catch (err: unknown) {
                  const msg = err instanceof Error ? err.message : String(err);
                  console.warn(
                    `[rag] Failed to embed chunk ${i} of ${ruling.id}: ${msg}`
                  );
                  embeddingJob!.failed++;
                }

                await new Promise((r) => setTimeout(r, 200));
              }

              embeddingJob!.processed++;
            } catch (err: unknown) {
              const msg = err instanceof Error ? err.message : String(err);
              console.warn(
                `[rag] Failed to process ruling ${ruling.id}: ${msg}`
              );
              embeddingJob!.failed++;
              embeddingJob!.processed++;
            }
          });

          await Promise.all(batchPromises);
          }
        }

        console.log(
          `[rag] Embedding complete: ${embeddingJob!.processed} processed, ${embeddingJob!.failed} failed`
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.error("[rag] Embedding job error:", msg);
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
    const embeddedRulingsResult = await db.execute(
      sql`SELECT COUNT(DISTINCT ruling_id) as count FROM cassation_chunks WHERE embedding IS NOT NULL`
    );

    const embeddedRulingsRows = (embeddedRulingsResult as { rows: Array<{ count: string }> }).rows;

    res.json({
      totalRulings: totalRulings[0]?.count ?? 0,
      embeddedRulings: Number(embeddedRulingsRows?.[0]?.count ?? 0),
      totalChunks: totalChunks[0]?.count ?? 0,
      embeddedChunks: embeddedChunks[0]?.count ?? 0,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: msg });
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

    const results = await semanticSearchDB(queryEmbedding, {
      chamber,
      year,
      legalBranch,
      limit: resultLimit,
      threshold: 0.3,
    });

    res.json({
      results: results.map((r) => ({
        ...r,
        matched_text: r.matched_text.substring(0, 500),
      })),
      query,
      totalMatches: results.length,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[rag] Search error:", msg);
    res.status(500).json({ error: msg });
  }
});

function buildRulingContext(
  searchResults: Awaited<ReturnType<typeof semanticSearchDB>>
): string {
  return searchResults
    .map((result, i) => {
      return `--- قرار رقم ${i + 1} (نسبة التشابه: ${Math.round(result.similarity * 100)}%) ---
رقم القرار: ${result.ruling_number || "غير متوفر"}
التاريخ: ${result.ruling_date || "غير متوفر"}
الغرفة: ${result.chamber || "غير محددة"}
الفرع القانوني: ${result.legal_branch || "غير محدد"}
الموضوع: ${result.subject || "غير محدد"}
الملخص: ${result.ai_summary || "غير متوفر"}
المقتطف ذو الصلة:
${result.matched_text}`;
    })
    .join("\n\n");
}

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
    const { query, caseType, caseContext, messages } = req.body;
    if (!query) return res.status(400).json({ error: "Query required" });

    const conversationHistory = Array.isArray(messages)
      ? messages
          .slice(-6)
          .map((m: { role: string; content: string }) => `[${m.role}]: ${m.content}`)
          .join("\n")
      : "";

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
      const searchResults = await semanticSearchDB(queryEmbedding, {
        limit: 5,
        threshold: 0.35,
      });
      if (searchResults.length > 0) {
        context = buildRulingContext(searchResults);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn("[rag] Semantic search failed, proceeding without context:", msg);
    }

    const fullUserMessage = conversationHistory
      ? `سياق المحادثة السابقة:\n${conversationHistory}\n\nالسؤال الحالي:\n${searchQuery}`
      : searchQuery;

    const aiResponse = await generateAIResponse(
      CONSULTATION_PROMPT,
      fullUserMessage,
      context
    );

    res.json({
      response: aiResponse,
      relatedRulings: context ? context.split("---").filter((s) => s.trim().startsWith("قرار رقم")).length : 0,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[rag] Consultation error:", msg);
    res.status(500).json({ error: msg });
  }
});

router.post("/rag-context", requireRagAccess, async (req: Request, res: Response) => {
  try {
    const { query, limit = 5 } = req.body;
    if (!query) return res.status(400).json({ error: "Query required" });

    const queryEmbedding = await generateEmbedding(query);
    const searchResults = await semanticSearchDB(queryEmbedding, {
      limit,
      threshold: 0.3,
    });

    const context = searchResults.length > 0 ? buildRulingContext(searchResults) : "";

    res.json({
      context,
      rulingCount: searchResults.length,
      results: searchResults.map((r) => ({
        ruling_number: r.ruling_number,
        ruling_date: r.ruling_date,
        chamber: r.chamber,
        subject: r.subject,
        similarity: r.similarity,
      })),
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[rag] RAG context error:", msg);
    res.status(500).json({ error: msg });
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
    const { docType, brief, clientInfo, caseDetails, messages, threadContext, query } = req.body;

    const isStreamMode = Array.isArray(messages);
    const searchQuery = isStreamMode
      ? (query || (messages.length > 0 ? messages[messages.length - 1]?.content : ""))
      : [
          brief,
          docType ? `نوع الوثيقة: ${docType}` : "",
          caseDetails?.caseType ? `نوع القضية: ${caseDetails.caseType}` : "",
        ]
          .filter(Boolean)
          .join("\n");

    if (!searchQuery && !brief) return res.status(400).json({ error: "Brief or query required" });

    let context = "";
    try {
      const queryEmbedding = await generateEmbedding(searchQuery || brief || "");
      const searchResults = await semanticSearchDB(queryEmbedding, {
        limit: 5,
        threshold: 0.35,
      });
      if (searchResults.length > 0) {
        context = buildRulingContext(searchResults);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn("[rag] Doc search failed:", msg);
    }

    if (isStreamMode) {
      const lastUserMsg = messages[messages.length - 1]?.content || "";
      const conversationHistory = messages.length > 1
        ? messages
            .slice(-6, -1)
            .map((m: { role: string; content: string }) => `[${m.role}]: ${m.content}`)
            .join("\n")
        : "";

      const fullMessage = conversationHistory
        ? `سياق المحادثة السابقة:\n${conversationHistory}\n\nالطلب الحالي:\n${lastUserMsg}`
        : lastUserMsg;

      const systemContext = context
        ? `قرارات محكمة النقض ذات الصلة (بحث دلالي آلي):\n${context}\n\nاستخدم هذه القرارات كمراجع في صياغة الوثيقة عند الاقتضاء.`
        : "";

      const aiResponse = await generateAIResponse(
        DOC_GENERATION_PROMPT,
        fullMessage,
        systemContext
      );

      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");

      const words = aiResponse.split(/(\s+)/);
      for (const word of words) {
        const data = JSON.stringify({
          choices: [{ delta: { content: word } }],
        });
        res.write(`data: ${data}\n\n`);
      }
      res.write("data: [DONE]\n\n");
      res.end();
      return;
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
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[rag] Doc generation error:", msg);
    res.status(500).json({ error: msg });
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
