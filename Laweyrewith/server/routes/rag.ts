import { Router, Request, Response, NextFunction } from "express";
import { requireAuth } from "../middleware/auth.js";
import { dbSelect, dbSelectOne, dbInsert, dbDelete, dbQuery } from "../lib/neonDb.js";
import {
  generateEmbedding,
  semanticSearchDB,
  generateAIResponse,
  formatEmbeddingForStorage,
  ensurePgvectorExtension,
  EMBEDDING_DIM,
} from "../lib/embeddingService.js";
import * as cassationStore from "../lib/cassationStore.js";

const router = Router();

const ADMIN_ROLES = ["director", "partner"];
const RAG_ALLOWED_ROLES = ["director", "partner", "clerk"];

async function getUserRoles(userId: string): Promise<string[]> {
  const roles = await dbSelect(
    "SELECT role FROM user_roles WHERE user_id=$1",
    [userId]
  );
  return roles.map((r: any) => r.role);
}

async function requireAdminRole(req: Request, res: Response, next: NextFunction) {
  const userId = req.user!.userId;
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

async function requireRagAccess(req: Request, res: Response, next: NextFunction) {
  const userId = req.user!.userId;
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
          await dbQuery("DELETE FROM cassation_chunks WHERE id IS NOT NULL");
          console.log("[rag] Cleared all existing chunks for re-embedding");
        }

        const countResult = await dbQuery("SELECT COUNT(*) FROM cassation_rulings");
        const totalRulings = parseInt(countResult.rows[0]?.count || "0", 10);

        embeddingJob!.total = totalRulings;
        console.log(`[rag] Starting embedding for ${totalRulings} rulings (batchSize=${batchSize})`);

        const PAGE_SIZE = 200;
        let pageOffset = 0;
        let hasMore = true;

        while (hasMore && !embeddingJob!.shouldStop) {
          const rulings = await dbSelect(
            `SELECT id, full_text, text_chunks, ai_summary, subject, chamber, legal_branch, year, ruling_number
             FROM cassation_rulings
             ORDER BY id ASC LIMIT $1 OFFSET $2`,
            [PAGE_SIZE, pageOffset]
          );

          if (rulings.length === 0) {
            hasMore = false;
            break;
          }
          pageOffset += rulings.length;
          if (rulings.length < PAGE_SIZE) hasMore = false;

          for (let batchStart = 0; batchStart < rulings.length; batchStart += batchSize) {
            if (embeddingJob!.shouldStop) break;

            const batch = rulings.slice(batchStart, batchStart + batchSize);

            const batchPromises = batch.map(async (ruling: any) => {
              if (embeddingJob!.shouldStop) return;

              try {
                let textChunks: string[] = [];

                const parsedChunks = typeof ruling.text_chunks === "string"
                  ? JSON.parse(ruling.text_chunks)
                  : ruling.text_chunks;

                if (parsedChunks && Array.isArray(parsedChunks) && parsedChunks.length > 0) {
                  textChunks = parsedChunks as string[];
                } else if (ruling.full_text) {
                  textChunks = chunkText(ruling.full_text, 1500, 200);
                } else if (ruling.ai_summary) {
                  textChunks = [ruling.ai_summary];
                }

                if (textChunks.length === 0) {
                  embeddingJob!.processed++;
                  return;
                }

                const existingChunks = await dbSelect(
                  "SELECT chunk_index FROM cassation_chunks WHERE ruling_id=$1 AND embedding IS NOT NULL",
                  [ruling.id]
                );
                const embeddedIndexes = new Set(existingChunks.map((c: any) => c.chunk_index));

                for (let i = 0; i < textChunks.length; i++) {
                  if (embeddingJob!.shouldStop) break;
                  if (embeddedIndexes.has(i)) continue;

                  const chunk = textChunks[i];
                  const contextPrefix = [
                    ruling.chamber ? `الغرفة: ${ruling.chamber}` : "",
                    ruling.legal_branch ? `الفرع: ${ruling.legal_branch}` : "",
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

                    await dbQuery(
                      "DELETE FROM cassation_chunks WHERE ruling_id=$1 AND chunk_index=$2",
                      [ruling.id, i]
                    );

                    await dbInsert("cassation_chunks", {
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
                    console.warn(`[rag] Failed to embed chunk ${i} of ${ruling.id}: ${msg}`);
                    embeddingJob!.failed++;
                  }

                  await new Promise((r) => setTimeout(r, 200));
                }

                embeddingJob!.processed++;
              } catch (err: unknown) {
                const msg = err instanceof Error ? err.message : String(err);
                console.warn(`[rag] Failed to process ruling ${ruling.id}: ${msg}`);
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
    const totalChunksResult = await dbQuery("SELECT COUNT(*) FROM cassation_chunks");
    const totalChunks = parseInt(totalChunksResult.rows[0]?.count || "0", 10);

    const embeddedChunksResult = await dbQuery("SELECT COUNT(*) FROM cassation_chunks WHERE embedding IS NOT NULL");
    const embeddedChunks = parseInt(embeddedChunksResult.rows[0]?.count || "0", 10);

    const totalRulingsResult = await dbQuery("SELECT COUNT(*) FROM cassation_rulings");
    const totalRulings = parseInt(totalRulingsResult.rows[0]?.count || "0", 10);

    const embeddedRulingsResult = await dbQuery(
      "SELECT COUNT(DISTINCT ruling_id) FROM cassation_chunks WHERE embedding IS NOT NULL"
    );
    const embeddedRulings = parseInt(embeddedRulingsResult.rows[0]?.count || "0", 10);

    res.json({
      totalRulings,
      embeddedRulings,
      totalChunks,
      embeddedChunks,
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

    if (cassationStore.isAvailable()) {
      const hits = cassationStore.searchRulings(query, {
        chamber,
        year: year ? Number(year) : undefined,
        limit: Math.min(Number(resultLimit) || 15, 50),
        excerptChars: 700,
      });
      return res.json({
        results: hits.map((h) => ({
          ruling_id: String(h.id),
          ruling_number: h.decision_number,
          file_number: h.docket_number,
          ruling_date: h.date,
          year: h.year,
          chamber: h.chamber,
          legal_branch: h.bench,
          subject: null,
          ai_summary: null,
          matched_text: h.excerpt,
          similarity: h.score,
          pdf_url: null,
          source_url: null,
        })),
        query,
        totalMatches: hits.length,
        attribution: cassationStore.CASSATION_ATTRIBUTION,
      });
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
    if (msg.includes("not configured") || msg.includes("API_KEY")) {
      return res.status(503).json({ error: "خدمة البحث الدلالي غير متاحة حاليا. يرجى التحقق من إعدادات مفتاح API.", code: "AI_UNAVAILABLE" });
    }
    res.status(500).json({ error: msg });
  }
});

/**
 * Court of Cassation decisions for the AI: local full-text index (data/cassation.db, ~29k decisions)
 * when present, otherwise the older semantic search in Neon. Never throws.
 */
async function findRulingsContext(
  query: string,
  limit = 5,
): Promise<{ context: string; count: number; source: "local" | "semantic" | "none" }> {
  if (!query.trim()) return { context: "", count: 0, source: "none" };
  try {
    if (cassationStore.isAvailable()) {
      const hits = cassationStore.searchRulings(query, { limit });
      if (!hits.length) return { context: "", count: 0, source: "local" };
      const context =
        `قرارات محكمة النقض المتوفرة (من قاعدة قرارات محكمة النقض، ${hits.length} قرار):\n` +
        cassationStore.buildContext(hits) +
        `\n\nقواعد الاستشهاد: لا تستشهد إلا بهذه القرارات، وانقل رقم القرار وتاريخه والغرفة حرفياً كما وردت أعلاه. ` +
        `لا تنسب لأي قرار مضموناً غير موجود في مقتطفه. إن لم يكن أي منها مناسباً فلا تستشهد بأي قرار.`;
      return { context, count: hits.length, source: "local" };
    }
    const queryEmbedding = await generateEmbedding(query);
    const results = await semanticSearchDB(queryEmbedding, { limit, threshold: 0.35 });
    return results.length
      ? { context: buildRulingContext(results), count: results.length, source: "semantic" }
      : { context: "", count: 0, source: "semantic" };
  } catch (err: unknown) {
    console.warn("[rag] rulings search failed, proceeding without context:", err instanceof Error ? err.message : err);
    return { context: "", count: 0, source: "none" };
  }
}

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
4. **التحليل**: قدم تحليلا منهجيا للنازلة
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

    const rulings = await findRulingsContext([query, caseType].filter(Boolean).join(" "), 5);
    const context = rulings.context;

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
      relatedRulings: rulings.count,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[rag] Consultation error:", msg);
    if (msg.includes("not configured") || msg.includes("API_KEY")) {
      return res.status(503).json({ error: "خدمة الذكاء الاصطناعي غير متاحة حاليا. يرجى التحقق من إعدادات مفتاح API.", code: "AI_UNAVAILABLE" });
    }
    res.status(500).json({ error: msg });
  }
});

router.post("/rag-context", requireRagAccess, async (req: Request, res: Response) => {
  try {
    const { query, limit = 5 } = req.body;
    if (!query) return res.status(400).json({ error: "Query required" });

    if (cassationStore.isAvailable()) {
      const hits = cassationStore.searchRulings(query, { limit: Math.min(Number(limit) || 5, 10) });
      return res.json({
        context: hits.length ? cassationStore.buildContext(hits) : "",
        rulingCount: hits.length,
        results: hits.map((h) => ({
          ruling_number: h.decision_number,
          ruling_date: h.date,
          chamber: h.chamber,
          subject: null,
          similarity: h.score,
        })),
        attribution: cassationStore.CASSATION_ATTRIBUTION,
      });
    }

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
    if (msg.includes("not configured") || msg.includes("AI_API_KEY")) {
      return res.status(503).json({ error: "خدمة البحث الدلالي غير متاحة حاليا. يرجى إعداد مفتاح API من لوحة التحكم ← إعدادات AI.", code: "AI_UNAVAILABLE" });
    }
    res.status(500).json({ error: msg });
  }
});

const DOC_GENERATION_PROMPT = `أنت محامي مغربي متمرس متخصص في صياغة المذكرات والوثائق القانونية. تكتب بالعربية الفصحى القانونية الرصينة.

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

    const rulings = await findRulingsContext(searchQuery || brief || "", 6);
    const context = rulings.context;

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
        ? `${context}\n\nاستخدم هذه القرارات كمراجع في صياغة الوثيقة عند الاقتضاء.`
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
      relatedRulings: rulings.count,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[rag] Doc generation error:", msg);
    if (msg.includes("not configured") || msg.includes("API_KEY")) {
      return res.status(503).json({ error: "خدمة الذكاء الاصطناعي غير متاحة حاليا. يرجى التحقق من إعدادات مفتاح API.", code: "AI_UNAVAILABLE" });
    }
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

/* ──────────────────────────────────────────────────────────────────
 *  POST /api/rag/case-aware-doc
 *  Generate a legal document USING the full context of a specific case:
 *    • case + client + opponents
 *    • all vault documents (with OCR text)
 *    • all previously generated memos for the case
 *    • case procedures (محاضر / إجراءات)
 *
 *  doc_type drives the system-prompt scope-rules so the AI stays
 *  strictly within the appropriate boundaries (response memo only
 *  responds to the opponent; civil-claim memo analyses the محضر; etc.).
 *
 *  Body: { case_id, doc_type, user_instruction?, client?, parties?, court?,
 *          opponent_memo?, save_to_case? }
 *  Returns: { document, contextSummary, saved_id?, generated_documents? }
 * ────────────────────────────────────────────────────────────────── */

const CASE_AWARE_DOC_TYPES = [
  'opening_article',
  'response_memo',
  'rejoinder_memo',
  'civil_claim_memo',
  'criminal_defense_memo',
  'free_instruction',
] as const;
type CaseAwareDocType = typeof CASE_AWARE_DOC_TYPES[number];

const CASE_AWARE_LABELS: Record<CaseAwareDocType, string> = {
  opening_article: 'مقال افتتاحي',
  response_memo: 'مذكرة جوابية',
  rejoinder_memo: 'مذكرة تعقيبية',
  civil_claim_memo: 'مذكرة المطالب المدنية',
  criminal_defense_memo: 'مذكرة دفاع عن متهم',
  free_instruction: 'وثيقة قانونية',
};

function scopeRulesFor(docType: CaseAwareDocType, userInstruction?: string): string {
  const base = `أنت محامي مغربي متمرس تكتب بالعربية الفصحى القانونية الرصينة.
سترى أدناه: 1) معطيات الملف، 2) نصوص الوثائق الممسوحة، 3) المذكرات السابقة في نفس الملف،
4) تعليمات صارمة بحسب نوع الوثيقة المطلوبة. التزم بها حرفيا.
5) إن وردت في السياق "قرارات محكمة النقض المتوفرة"، فاستشهد بالمناسب منها فقط داخل "legal_basis" بالصيغة:
   "وحيث إن محكمة النقض قضت في قرارها عدد [رقم القرار] الصادر بتاريخ [التاريخ] في الملف عدد [رقم الملف] عن [الغرفة] بأن ..."
   مع نقل الرقم والتاريخ والغرفة حرفياً، ودون نسبة أي مضمون غير وارد في مقتطف القرار. لا تخترع أي قرار.`;

  const rules: Record<CaseAwareDocType, string> = {
    opening_article: `
## نوع الوثيقة: مقال افتتاحي
- استخرج الوقائع من معطيات الملف ومن الوثائق الممسوحة فقط — لا تخترع وقائع.
- صغ الطلبات المنسجمة مع موضوع الدعوى.
- استشهد بالفصول القانونية المغربية ذات الصلة (ق ل ع، ق م م، ق م، ق ج، ق م ج...) مع رقم الفصل.`,

    response_memo: `
## نوع الوثيقة: مذكرة جوابية على مذكرة الخصم
- ⚠️ القاعدة الأهم: تقيد حصرا بنطاق ما أثاره الخصم في مذكرته. لا تفتح نقاشا جديدا.
- اقرأ مذكرة الخصم (إن وجدت في الوثائق المرفقة أو في حقل "مذكرة الخصم") وحدد كل دفع/سبب أثاره.
- رد على كل دفع من دفوعه نقطة بنقطة بالترتيب نفسه.
- استعمل وسائل الإثبات الموجودة في وثائق الملف لدحض ادعاءاته.
- لا تكرر ما قلت في مذكراتك السابقة (الموجودة في "المذكرات السابقة")، بل ابن عليها وأحل إليها.`,

    rejoinder_memo: `
## نوع الوثيقة: مذكرة تعقيبية على المذكرة الجوابية للخصم
- ⚠️ تقيد حصرا بما جاء في جواب الخصم (الموجود في "مذكرة الخصم" أو في الوثائق المرفقة). لا تفتح نقاشا جديدا ولا تغيّر الطلبات الأصلية.
- حدد كل دفع أو وسيلة أو واقعة جديدة أثارها الخصم في جوابه، وعقّب عليها نقطة بنقطة بالترتيب نفسه.
- بيّن ما سلّم به الخصم ضمنيا أو صراحة (ما لم ينازع فيه) واعتبره ثابتا.
- لا تعد صياغة ما ورد في المقال الافتتاحي أو المذكرات السابقة (الموجودة في "المذكرات السابقة")، بل أحل إليه باختصار وابن عليه.
- اختم بالتأكيد على الطلبات السابقة ("يؤكد العارض ما جاء في مقاله ومذكراته السابقة").`,

    civil_claim_memo: `
## نوع الوثيقة: مذكرة المطالب المدنية
- اقرأ المحضر بعناية (الموجود في الوثائق الممسوحة — ابحث عن كلمات مثل "محضر"، "ضابطة قضائية"، "بحث").
- ناقش وسائل الإثبات الواردة فيه (تصريحات، معاينات، شهادات، تقارير...).
- حلل الضرر القائم والحاصل (مادي، جسدي، معنوي) مع تكييفه قانونيا.
- ناقش المتابعة وكيف أن أركان الجريمة ثابتة في حق المتهم.
- أسس طلب التعويض على الفصول 77، 78، 88 وما يليها من ق ل ع، ومتى أمكن على الفصول الجنائية المعنية.
- اطلب تعويضات محددة منسجمة مع الضرر الموثق.`,

    criminal_defense_memo: `
## نوع الوثيقة: مذكرة دفاع عن متهم
- اقرأ المحضر بدقة (في الوثائق الممسوحة).
- ابحث عن وسائل إثبات نافية للجريمة: تناقضات في الشهادات، انعدام دليل مادي، عدم اكتمال الأركان، شبهات إجرائية.
- اطعن في صحة المسطرة عند وجود خرق (تفتيش بدون إذن، اعتراف منزوع تحت الإكراه، تجاوز آجال الاحتجاز...).
- استند إلى مبدأ الشك يفسر لصالح المتهم، وقرينة البراءة (الفصل 1 من ق م ج).
- اطلب البراءة أو، احتياطيا، التخفيف بالظروف المخففة (الفصول 146-148 من ق ج).`,

    free_instruction: `
## نوع الوثيقة: حسب تعليمات المحامي أدناه
${userInstruction ? `\nتعليمات المحامي:\n"""${userInstruction}"""\n` : ''}
- نفذ تعليمات المحامي بدقة باستخدام معطيات الملف والوثائق المرفقة.
- إن طلب نوعا محددا (إنذار، شكاية، طعن، طلب رد، طلب إذن...) فاكتبه بالشكل المغربي المعتمد.
- لا تخترع وقائع — استخرجها من السياق المتاح.`,
  };

  return `${base}\n${rules[docType]}\n\n## قواعد الإخراج العامة:
- النص العربي فقط (لا فرنسية إلا للأسماء الأجنبية الضرورية).
- لا تذكر اسم المحامي ولا ترويسته (تضاف تلقائيا).
- لا تكرر بيانات الأطراف في النص (موجودة في الترويسة).
- استعمل صيغة الغائب للموكل ("الموكل"، "العارض"، "الطالب").

## صيغة الإجابة المطلوبة (JSON صارم بدون أي شرح خارجه):
{
  "facts": "نص الوقائع المصاغ قانونيا، مرقم (أولا، ثانيا، ثالثا...)",
  "legal_basis": "الأساس القانوني مع أرقام الفصول والقوانين، مرقم",
  "prayer": "الطلبات تبدأ بـ 'حيث إن...' وتنتهي بـ 'لهذه الأسباب يلتمس الموكل من سيادتكم التفضل بـ:' ثم قائمة مرقمة"
}`;
}

function truncate(s: string, max: number): string {
  if (!s) return '';
  if (s.length <= max) return s;
  return s.slice(0, max) + `\n... [اقتصر النص؛ الطول الأصلي ${s.length} حرف]`;
}

router.post(
  "/case-aware-doc",
  requireRagAccess,
  async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const officeId = req.user!.officeId || null;
      const {
        case_id,
        doc_type,
        user_instruction,
        opponent_memo,
        court: courtOverride,
        save_to_case,
      } = req.body || {};

      if (!case_id) return res.status(400).json({ error: "case_id required" });
      if (!doc_type || !CASE_AWARE_DOC_TYPES.includes(doc_type as CaseAwareDocType)) {
        return res.status(400).json({
          error: `doc_type required, one of: ${CASE_AWARE_DOC_TYPES.join(", ")}`,
        });
      }
      const docType = doc_type as CaseAwareDocType;

      // 1. Load case
      const caseRow: any = await dbSelectOne(
        `SELECT * FROM cases WHERE id = $1 AND assigned_to = $2`,
        [case_id, userId]
      );
      if (!caseRow) return res.status(404).json({ error: "الملف غير موجود أو ليس لديك صلاحية الوصول إليه" });

      // 2. Load related data in parallel
      const [client, opponents, vaultDocs, prevMemos, procedures] = await Promise.all([
        caseRow.client_id
          ? dbSelectOne(`SELECT * FROM clients WHERE id = $1`, [caseRow.client_id])
          : Promise.resolve(null),
        dbSelect(
          `SELECT * FROM case_opponents WHERE case_id = $1 ORDER BY sort_order`,
          [case_id]
        ),
        dbSelect(
          `SELECT id, title, category, file_name, ocr_text, created_at
           FROM vault_documents WHERE case_id = $1 ORDER BY created_at DESC LIMIT 30`,
          [case_id]
        ),
        dbSelect(
          `SELECT id, title, doc_type, content, created_at
           FROM generated_documents WHERE case_id = $1 AND user_id = $2
           ORDER BY created_at DESC LIMIT 10`,
          [case_id, userId]
        ),
        dbSelect(
          `SELECT action_type, action_date, decision, source
           FROM case_procedures WHERE case_id = $1 ORDER BY action_date DESC NULLS LAST LIMIT 20`,
          [case_id]
        ),
      ]);

      // 3. Build context bundle (size-budgeted)
      const PER_DOC_BUDGET = 3500;   // chars per vault doc
      const PER_MEMO_BUDGET = 2500;  // chars per previous memo
      const TOTAL_BUDGET = 60000;    // total context characters

      const headerLines: string[] = [];
      headerLines.push(`# معطيات الملف`);
      headerLines.push(`- العنوان: ${caseRow.title || '—'}`);
      headerLines.push(`- رقم الملف: ${caseRow.case_number || caseRow.mahakim_national_number || '—'}`);
      headerLines.push(`- النوع: ${caseRow.case_type || caseRow.mahakim_case_type || '—'}`);
      headerLines.push(`- المحكمة: ${caseRow.court || courtOverride?.name || '—'}`);
      if (caseRow.description) headerLines.push(`- الوصف: ${caseRow.description}`);

      if (client) {
        headerLines.push(`\n## الموكل`);
        headerLines.push(`- الاسم: ${(client as any).full_name || '—'}`);
        if ((client as any).address) headerLines.push(`- العنوان: ${(client as any).address}`);
        if ((client as any).cin) headerLines.push(`- البطاقة: ${(client as any).cin}`);
      }

      if (Array.isArray(opponents) && opponents.length > 0) {
        headerLines.push(`\n## الأطراف الأخرى`);
        opponents.forEach((o: any, i: number) => {
          headerLines.push(`${i + 1}. ${o.name}${o.party_type ? ` (${o.party_type})` : ''}${o.address ? ' — ' + o.address : ''}`);
        });
      }

      if (Array.isArray(procedures) && procedures.length > 0) {
        headerLines.push(`\n## الإجراءات السابقة`);
        procedures.slice(0, 15).forEach((p: any) => {
          const d = p.action_date ? String(p.action_date).slice(0, 10) : '';
          headerLines.push(`- ${d ? d + ': ' : ''}${p.action_type}${p.decision ? ' — ' + p.decision : ''}`);
        });
      }

      let usedChars = headerLines.join('\n').length;
      const remaining = () => Math.max(0, TOTAL_BUDGET - usedChars);

      // Reserve budget for the opponent memo block FIRST so it cannot be starved
      let opponentMemoBlock = '';
      const hasOpponentMemoText =
        typeof opponent_memo === 'string' && opponent_memo.trim().length > 20;
      if (hasOpponentMemoText) {
        const reservedForOpponent = Math.min(8000, remaining());
        opponentMemoBlock = `\n# ⚠️ مذكرة الخصم (نطاق الرد محصور فيها)\n${truncate(opponent_memo!, reservedForOpponent)}\n`;
        usedChars += opponentMemoBlock.length;
      }

      const docsSections: string[] = [];
      let vaultDocsUsed = 0;
      // Heuristic: detect whether any vault doc looks like the opponent's memo
      const looksLikeOpponentMemo = (v: any): boolean => {
        const haystack = `${v.title || ''} ${v.file_name || ''} ${v.category || ''}`.toLowerCase();
        return /مذكرة|خصم|جواب|دفع|تعقيب|memo|opp/i.test(haystack);
      };
      let opponentMemoFoundInVault = false;

      if (Array.isArray(vaultDocs) && vaultDocs.length > 0) {
        const headerBlock = `\n# الوثائق الممسوحة في الملف (${vaultDocs.length})`;
        if (remaining() >= headerBlock.length) {
          docsSections.push(headerBlock);
          usedChars += headerBlock.length;
        }
        for (const v of vaultDocs as any[]) {
          if (!v.ocr_text || v.ocr_text.trim().length < 20) continue;
          const cap = Math.min(PER_DOC_BUDGET, remaining());
          if (cap < 200) break;
          const block = `\n## وثيقة: ${v.title || v.file_name}${v.category ? ` [${v.category}]` : ''}\n${truncate(v.ocr_text, cap)}\n`;
          if (block.length > remaining()) break;
          docsSections.push(block);
          usedChars += block.length;
          vaultDocsUsed += 1;
          if (looksLikeOpponentMemo(v)) opponentMemoFoundInVault = true;
        }
      }

      const memosSections: string[] = [];
      let prevMemosUsed = 0;
      if (Array.isArray(prevMemos) && prevMemos.length > 0) {
        const headerBlock = `\n# المذكرات السابقة في نفس الملف (${prevMemos.length})`;
        if (remaining() >= headerBlock.length) {
          memosSections.push(headerBlock);
          usedChars += headerBlock.length;
        }
        for (const m of prevMemos as any[]) {
          if (!m.content || m.content.trim().length < 20) continue;
          const cap = Math.min(PER_MEMO_BUDGET, remaining());
          if (cap < 200) break;
          const block = `\n## ${m.doc_type || 'مذكرة'}: ${m.title || ''}\n${truncate(m.content, cap)}\n`;
          if (block.length > remaining()) break;
          memosSections.push(block);
          usedChars += block.length;
          prevMemosUsed += 1;
        }
      }

      // ── Server-side scope guard for response_memo ─────────────
      if ((docType === 'response_memo' || docType === 'rejoinder_memo') && !hasOpponentMemoText && !opponentMemoFoundInVault) {
        return res.status(400).json({
          error:
            `لا يمكن توليد ${CASE_AWARE_LABELS[docType]} بدون نص مذكرة الخصم. الصق مذكرة الخصم في الحقل المخصص أو ارفعها إلى الخزانة الرقمية للملف ثم أعد المحاولة.`,
          code: 'RESPONSE_MEMO_REQUIRES_OPPONENT_MEMO',
        });
      }

      const fullContext = [
        ...headerLines,
        ...docsSections,
        ...memosSections,
        opponentMemoBlock,
      ].join('\n');

      // 4. Build user message + system prompt
      const systemPrompt = scopeRulesFor(docType, user_instruction);
      const userMessage = `${fullContext}\n\n## المطلوب الآن
نوع الوثيقة: ${CASE_AWARE_LABELS[docType]}
${user_instruction ? `\nتعليمة المحامي:\n${user_instruction}\n` : ''}
أعد الإجابة بصيغة JSON الموصوفة أعلاه فقط.`;

      // 5. Optionally fetch related rulings via semantic search (best-effort)
      let rulingsContext = '';
      try {
        // the disputed legal points are in the instruction and the opponent's memo, not in the doc label
        const seedQuery = [
          user_instruction || '',
          caseRow.title,
          caseRow.case_type || caseRow.mahakim_case_type,
          hasOpponentMemoText ? String(opponent_memo).slice(0, 1500) : '',
        ].filter(Boolean).join(' ');
        rulingsContext = (await findRulingsContext(seedQuery, 5)).context;
      } catch (err) {
        console.warn('[rag/case-aware] rulings search failed:', err);
      }

      // 6. Call AI
      const aiResponse = await generateAIResponse(systemPrompt, userMessage, rulingsContext);

      const contextSummary = {
        vault_docs_count: Array.isArray(vaultDocs) ? vaultDocs.length : 0,
        vault_docs_used: vaultDocsUsed,
        prev_memos_count: Array.isArray(prevMemos) ? prevMemos.length : 0,
        prev_memos_used: prevMemosUsed,
        procedures_count: Array.isArray(procedures) ? procedures.length : 0,
        opponents_count: Array.isArray(opponents) ? opponents.length : 0,
        rulings_attached: rulingsContext ? true : false,
        context_chars: usedChars,
        budget_chars: TOTAL_BUDGET,
        opponent_memo_source: hasOpponentMemoText
          ? 'pasted'
          : opponentMemoFoundInVault
          ? 'vault'
          : 'none',
      };

      // 7. Optionally save to generated_documents
      let saved_id: string | null = null;
      if (save_to_case) {
        try {
          const saved: any = await dbInsert("generated_documents", {
            user_id: userId,
            office_id: officeId,
            case_id,
            client_id: caseRow.client_id || null,
            client_name: client ? (client as any).full_name : null,
            case_number: caseRow.case_number || null,
            court: caseRow.court || null,
            opposing_party: caseRow.opposing_party || null,
            title: `${CASE_AWARE_LABELS[docType]} — ${caseRow.title || ''}`.slice(0, 250),
            doc_type: docType,
            content: aiResponse,
            status: 'draft',
            opponent_memo: opponent_memo || null,
            metadata: {
              generated_by: 'wizard',
              doc_type_label_ar: CASE_AWARE_LABELS[docType],
              context_summary: contextSummary,
            },
          });
          saved_id = saved?.id || null;
        } catch (err: any) {
          console.error('[rag/case-aware] save failed:', err.message);
        }
      }

      res.json({
        document: aiResponse,
        contextSummary,
        saved_id,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("[rag/case-aware] error:", msg);
      if (msg.includes("not configured") || msg.includes("API_KEY") || /API key/i.test(msg)) {
        return res.status(503).json({
          error: "خدمة الذكاء الاصطناعي غير متاحة حاليا. يرجى التحقق من إعدادات مفتاح API.",
          code: "AI_UNAVAILABLE",
        });
      }
      res.status(500).json({
        error: "تعذر توليد الوثيقة. يرجى المحاولة مرة أخرى أو التواصل مع الدعم.",
        code: "CASE_AWARE_DOC_FAILED",
      });
    }
  }
);

// POST /api/rag/functions/:name — stub for edge-function compatibility
router.post("/functions/:name", async (req: Request, res: Response) => {
  const { name } = req.params;
  console.warn(`[rag/functions] Edge function stub called: ${name}`);
  return res.status(503).json({
    error: `Edge function '${name}' is not available in this environment. This feature requires additional server-side configuration.`,
    details: "Contact the system administrator to enable this feature.",
  });
});

export default router;
