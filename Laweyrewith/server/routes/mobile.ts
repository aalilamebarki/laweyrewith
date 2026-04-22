import { Router, Request, Response } from "express";
import { requireAuth } from "../middleware/auth.js";
import { dbQuery, dbInsert, dbSelect, dbSelectOne, dbUpdate, dbDelete } from "../lib/neonDb.js";
import { sendPushToAllUsers } from "../lib/pushService.js";
import {
  getAppealCourts, getFirstInstanceCourts,
  searchCase, getCaseParties, getCaseDecisions,
} from "../lib/mahakim.js";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";
import {
  detectDocumentEdges,
  perspectiveCorrect,
  applyScanFilter,
  preprocessForOcr,
  computeOutputDimensions,
  type ScanFilter,
} from "../lib/imageProcessing.js";

/** نوع الاستجابة من Google Vision API */
interface GoogleVisionResponse {
  responses: Array<{
    fullTextAnnotation?: {
      text: string;
      pages?: Array<{
        confidence?: number;
        blocks?: Array<{
          confidence?: number;
          paragraphs?: Array<{
            confidence?: number;
            words?: Array<{ confidence?: number }>;
          }>;
        }>;
      }>;
    };
    error?: { message: string; code: number };
  }>;
}

export interface OcrResult {
  text: string;
  confidence: number;        // 0..1
  engine: "google_vision" | "tesseract" | "none";
  lang?: string;
}

/** Average per-page confidence from a Google Vision fullTextAnnotation */
function visionAverageConfidence(annotation: any): number {
  if (!annotation?.pages?.length) return 0;
  let sum = 0;
  let n = 0;
  for (const p of annotation.pages) {
    if (typeof p.confidence === "number") {
      sum += p.confidence; n++;
    }
  }
  return n ? sum / n : 0;
}

/** نوع بيانات محكمة من Mahakim API */
interface MahakimCourt {
  nomJuridiction?: string;
  idJuridiction?: string | number;
  [key: string]: unknown;
}

/** نوع طرف في الدعوى من Mahakim API */
interface MahakimParty {
  nom?: string;
  prenom?: string;
  qualite?: string;
  [key: string]: unknown;
}

function parseMobileCaseNumber(caseNumber: string) {
  const parts = caseNumber.trim().split("/");
  if (parts.length === 3) {
    return { numero: parts[0].trim(), code: parts[1].trim(), annee: parts[2].trim() };
  }
  return null;
}

function findMobileCourtByName(courts: MahakimCourt[], name: string): MahakimCourt | null {
  if (!courts?.length) return null;
  if (!name) return courts[0] ?? null;
  const exact = courts.find(c => (c.nomJuridiction ?? "").includes(name) || name.includes(c.nomJuridiction ?? ""));
  if (exact) return exact;
  const normalize = (s: string) => s.replace(/محكمة|الاستئناف|استئناف|الابتدائية|ابتدائية|ب /g, "").trim();
  const ni = normalize(name);
  return courts.find(c => { const nc = normalize(c.nomJuridiction ?? ""); return nc.includes(ni) || ni.includes(nc); }) ?? null;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, "../../uploads/mobile-scans");
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

/** OCR via Google Vision (with Tesseract fallback) — returns text + confidence + engine */
export async function ocrBufferDetailed(imageBuffer: Buffer): Promise<OcrResult> {
  const apiKey = process.env.GOOGLE_VISION_API_KEY;
  let text = "";
  let confidence = 0;
  let engine: OcrResult["engine"] = "none";

  if (apiKey) {
    try {
      const base64 = imageBuffer.toString("base64");
      const visionRes = await fetch(
        `https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            requests: [
              {
                image: { content: base64 },
                features: [{ type: "DOCUMENT_TEXT_DETECTION", maxResults: 1 }],
                imageContext: { languageHints: ["ar", "fr", "ar-MA"] },
              },
            ],
          }),
        }
      );
      const visionData = (await visionRes.json()) as GoogleVisionResponse;
      const ann = visionData?.responses?.[0]?.fullTextAnnotation;
      text = ann?.text ?? "";
      if (text && text.trim().length >= 5) {
        confidence = visionAverageConfidence(ann);
        if (!confidence) confidence = 0.9; // Vision returned text but no per-page conf
        engine = "google_vision";
      }
    } catch (visionErr: any) {
      console.warn("[ocrBuffer] Google Vision failed:", visionErr.message);
    }
  }

  // Tesseract fallback (Arabic + French)
  if (!text || text.trim().length < 5) {
    try {
      const { createWorker } = await import("tesseract.js");
      const worker = await createWorker("ara+fra");
      const { data } = await worker.recognize(imageBuffer);
      await worker.terminate();
      text = (data?.text || "").trim();
      // Tesseract reports 0..100; normalise (guard NaN/undefined)
      const rawConf = typeof data?.confidence === "number" && !isNaN(data.confidence)
        ? data.confidence / 100
        : 0;
      if (text.length >= 5) {
        confidence = Math.max(0, Math.min(1, rawConf));
        engine = "tesseract";
      }
    } catch (tErr: any) {
      console.warn("[ocrBuffer] Tesseract fallback failed:", tErr.message);
    }
  }

  return { text: text || "", confidence, engine, lang: "ar+fr" };
}

/** Backwards-compatible string-only helper */
async function ocrBuffer(imageBuffer: Buffer): Promise<string> {
  const r = await ocrBufferDetailed(imageBuffer);
  return r.text;
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || ".pdf";
    cb(null, `scan_${Date.now()}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: 30 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = /^(application\/pdf|image\/)/.test(file.mimetype);
    cb(null, ok);
  },
});

const router = Router();

// ─── License Check ───────────────────────────────────────────────────────────
router.get("/license-check", requireAuth, async (req: Request, res: Response) => {
  try {
    const r = await dbQuery(
      `SELECT plan, features, expires_at FROM license_keys WHERE status='active' ORDER BY activated_at DESC LIMIT 1`
    );
    if (r.rows.length === 0) {
      return res.json({ allowed: false, reason: "لا يوجد ترخيص مفعّل" });
    }
    const lic = r.rows[0];
    const expired = lic.expires_at && new Date(lic.expires_at) < new Date();
    if (expired) return res.json({ allowed: false, reason: "انتهت صلاحية الترخيص" });

    const raw = lic.features;
    const features: string[] = Array.isArray(raw) ? raw : typeof raw === "string" ? JSON.parse(raw) : [];
    const allowed = features.includes("mobile") || features.includes("ai");
    res.json({
      allowed,
      plan: lic.plan,
      features,
      reason: allowed ? null : "تطبيق الموبايل يتطلب الخطة الاحترافية أو المؤسسية",
    });
  } catch (err: any) {
    res.status(500).json({ error: "خطأ في التحقق من الترخيص" });
  }
});

// ─── Case Type Codes (single source of truth, mirrors web) ──────────────────
router.get("/case-type-codes", requireAuth, async (req: Request, res: Response) => {
  try {
    const { category, search } = req.query;
    const where: string[] = [`is_active = TRUE`];
    const params: any[] = [];
    let idx = 1;
    if (category) { where.push(`category = $${idx++}`); params.push(category); }
    if (search) {
      where.push(`(code ILIKE $${idx} OR label_ar ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }
    const r = await dbQuery(
      `SELECT code, label_ar, label_fr, category, level
         FROM case_type_codes
         WHERE ${where.join(" AND ")}
         ORDER BY code ASC`,
      params,
    );
    res.json({ data: r.rows });
  } catch (err: any) {
    console.error("[mobile/case-type-codes]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

// ─── Cases ───────────────────────────────────────────────────────────────────
router.get("/cases", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const search = req.query.search as string | undefined;
    let sql = `
      SELECT c.id, c.title, c.case_number, c.status, c.case_type, c.court,
             c.created_at, c.updated_at,
             cl.full_name as client_name
      FROM cases c
      LEFT JOIN clients cl ON cl.id = c.client_id
      WHERE c.assigned_to = $1
    `;
    const params: any[] = [userId];
    if (search) {
      sql += ` AND (c.title ILIKE $2 OR c.case_number ILIKE $2 OR cl.full_name ILIKE $2)`;
      params.push(`%${search}%`);
    }
    sql += ` ORDER BY c.updated_at DESC LIMIT 100`;
    const rows = await dbQuery(sql, params);
    res.json({ cases: rows.rows });
  } catch (err: any) {
    console.error("[mobile/cases]", err.message);
    res.status(500).json({ error: "خطأ في جلب الملفات" });
  }
});

router.post("/cases", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const { title, case_number, court, case_type, court_level, client_id } = req.body;

    if (!title?.trim()) return res.status(400).json({ error: "عنوان الملف مطلوب" });

    if (case_number && court) {
      const dup = await dbSelectOne(
        `SELECT id FROM cases WHERE assigned_to=$1 AND case_number=$2 AND court=$3`,
        [userId, case_number, court]
      );
      if (dup) {
        return res.status(409).json({ error: `هذا الملف موجود فعلاً في ${court} — رقم ${case_number}` });
      }
    }

    if (client_id) {
      const cl = await dbSelectOne(`SELECT id FROM clients WHERE id=$1 AND user_id=$2`, [client_id, userId]);
      if (!cl) return res.status(403).json({ error: "الموكل غير موجود" });
    }

    const now = new Date().toISOString();
    const data: any = {
      title: title.trim(),
      case_number: case_number || null,
      court: court || null,
      case_type: case_type || null,
      court_level: court_level || null,
      client_id: client_id || null,
      assigned_to: userId,
      status: "active",
      created_at: now,
      updated_at: now,
    };

    const row = await dbInsert("cases", data);
    res.json({ case: row, success: true });
  } catch (err: any) {
    console.error("[mobile/cases POST]", err.message);
    res.status(500).json({ error: "خطأ في إنشاء الملف" });
  }
});

// ─── Clients ─────────────────────────────────────────────────────────────────
router.get("/clients", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const search = req.query.search as string | undefined;
    let sql = `SELECT id, full_name, phone, email, cin, address, created_at FROM clients WHERE user_id = $1`;
    const params: any[] = [userId];
    if (search) {
      sql += ` AND (full_name ILIKE $2 OR phone ILIKE $2 OR cin ILIKE $2 OR email ILIKE $2)`;
      params.push(`%${search}%`);
    }
    sql += ` ORDER BY full_name ASC`;
    const { rows } = await dbQuery(sql, params);
    res.json({ clients: rows });
  } catch (err: any) {
    console.error("[mobile/clients]", err.message);
    res.status(500).json({ error: "خطأ في جلب الموكلين" });
  }
});

router.get("/clients/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const client = await dbSelectOne(
      `SELECT id, full_name, phone, email, cin, address, created_at FROM clients WHERE id = $1 AND user_id = $2`,
      [req.params.id, userId]
    );
    if (!client) return res.status(404).json({ error: "الموكل غير موجود" });

    const { rows: cases } = await dbQuery(
      `SELECT id, title, case_number, status, case_type, court, updated_at
       FROM cases WHERE client_id = $1 AND assigned_to = $2 ORDER BY updated_at DESC`,
      [req.params.id, userId]
    );
    res.json({ client, cases });
  } catch (err: any) {
    console.error("[mobile/clients/:id]", err.message);
    res.status(500).json({ error: "خطأ في جلب الموكل" });
  }
});

router.post("/clients", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const { full_name, phone, email, cin, address } = req.body;

    if (!full_name?.trim()) return res.status(400).json({ error: "اسم الموكل مطلوب" });

    const now = new Date().toISOString();
    const row = await dbInsert("clients", {
      full_name: full_name.trim(),
      phone: phone || null,
      email: email || null,
      cin: cin || null,
      address: address || null,
      user_id: userId,
      created_at: now,
      updated_at: now,
    });
    res.json({ client: row, success: true });
  } catch (err: any) {
    console.error("[mobile/clients POST]", err.message);
    res.status(500).json({ error: "خطأ في إنشاء الموكل" });
  }
});

// Bulk delete clients owned by the current user. Mirrors /cases/bulk-delete
// but additionally protects clients that still have linked cases — those IDs
// are returned as `blockedIds` instead of being deleted, matching the
// single-client DELETE behavior.
router.post("/clients/bulk-delete", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const rawIds = (req.body as { ids?: unknown })?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return res.status(400).json({ error: "قائمة الموكلين مطلوبة" });
    }
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const ids = Array.from(
      new Set(rawIds.filter((v): v is string => typeof v === "string" && UUID_RE.test(v))),
    );
    if (ids.length === 0) {
      return res.status(400).json({ error: "قائمة الموكلين غير صالحة" });
    }
    if (ids.length > 200) {
      return res.status(400).json({ error: "لا يمكن حذف أكثر من 200 موكل دفعة واحدة" });
    }

    // 1. Owned subset
    const ownedRes = await dbQuery(
      `SELECT id FROM clients WHERE id = ANY($1::uuid[]) AND user_id = $2`,
      [ids, userId],
    );
    const ownedIds: string[] = ownedRes.rows.map((r: { id: string }) => r.id);
    const notFoundIds = ids.filter((id) => !ownedIds.includes(id));

    // 2. Of the owned ones, which are blocked by linked cases (any owner)?
    let blockedIds: string[] = [];
    if (ownedIds.length > 0) {
      const blockedRes = await dbQuery(
        `SELECT DISTINCT client_id FROM cases WHERE client_id = ANY($1::uuid[])`,
        [ownedIds],
      );
      blockedIds = blockedRes.rows.map((r: { client_id: string }) => r.client_id);
    }
    const deletableIds = ownedIds.filter((id) => !blockedIds.includes(id));

    // 3. Delete what we can.
    let deletedIds: string[] = [];
    if (deletableIds.length > 0) {
      try {
        const delRes = await dbQuery(
          `DELETE FROM clients
           WHERE id = ANY($1::uuid[]) AND user_id = $2
           RETURNING id`,
          [deletableIds, userId],
        );
        deletedIds = delRes.rows.map((r: { id: string }) => r.id);
      } catch (e: any) {
        // FK race — a case got linked between our pre-check and the DELETE.
        if (e?.code === "23503") {
          return res.status(409).json({
            error: "بعض الموكلين أصبحوا مرتبطين بسجلات أخرى أثناء الحذف. حاول مرة أخرى.",
          });
        }
        throw e;
      }
    }

    return res.json({
      success: true,
      deleted: deletedIds.length,
      requested: ids.length,
      deletedIds,
      notFoundIds,
      blockedIds,
    });
  } catch (err: any) {
    console.error("[mobile/clients/bulk-delete]", err.message);
    res.status(500).json({ error: "خطأ في حذف الموكلين" });
  }
});

router.delete("/clients/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const clientId = req.params.id;

    const owned = await dbSelectOne(
      `SELECT id FROM clients WHERE id = $1 AND user_id = $2`,
      [clientId, userId],
    );
    if (!owned) return res.status(404).json({ error: "الموكل غير موجود" });

    const casesCount = await dbSelectOne<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM cases WHERE client_id = $1`,
      [clientId],
    );
    const n = Number(casesCount?.count ?? 0);
    if (n > 0) {
      return res.status(409).json({
        error: `لا يمكن حذف الموكل لأنه مرتبط بـ ${n} ملف${n === 1 ? "" : "ات"}. الرجاء حذف أو نقل الملفات أولاً.`,
        cases_count: n,
      });
    }

    try {
      const count = await dbDelete("clients", { id: clientId, user_id: userId });
      if (count === 0) return res.status(404).json({ error: "الموكل غير موجود" });
      res.json({ success: true });
    } catch (dbErr: any) {
      if (dbErr?.code === "23503") {
        return res.status(409).json({
          error: "لا يمكن حذف الموكل لأنه مرتبط بسجلات أخرى. الرجاء حذف أو نقل تلك السجلات أولاً.",
        });
      }
      throw dbErr;
    }
  } catch (err: any) {
    console.error("[mobile/clients/:id DELETE]", err.message);
    res.status(500).json({ error: "خطأ في حذف الموكل" });
  }
});

// ─── Upload Document ──────────────────────────────────────────────────────────
router.post(
  "/upload-document",
  requireAuth,
  upload.single("file"),
  async (req: Request, res: Response) => {
    try {
      const userId = req.user!.userId;
      const { case_id, title, extracted_text } = req.body;

      if (!req.file) return res.status(400).json({ error: "لم يتم إرسال أي ملف" });
      if (!case_id) return res.status(400).json({ error: "رقم الملف مطلوب" });

      const caseRow = await dbQuery(
        `SELECT id FROM cases WHERE id=$1 AND assigned_to=$2`,
        [case_id, userId]
      );
      if (caseRow.rows.length === 0) {
        return res.status(403).json({ error: "الملف غير موجود أو لا تملك صلاحية الوصول إليه" });
      }

      const filePath = `mobile-scans/${req.file.filename}`;
      const docTitle = (title as string) || `مسح ضوئي - ${new Date().toLocaleDateString("ar-MA")}`;

      const { document_id: clientDocId, office_name } = req.body;

      const docId = await dbInsert("generated_documents", {
        user_id: userId,
        case_id,
        title: docTitle,
        doc_type: "mobile_scan",
        content: extracted_text || null,
        file_path: filePath,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

      await dbInsert("document_attachments", {
        document_id: docId,
        file_name: req.file.originalname || req.file.filename,
        file_path: filePath,
        file_type: req.file.mimetype,
      });

      // Notify web dashboard users
      const officeLabel = office_name?.trim() || "المكتب";
      sendPushToAllUsers({
        title: "📋 وثيقة جديدة من التطبيق المحمول",
        body: `${officeLabel}: ${docTitle}`,
        url: `/cases/${case_id}`,
        tag: `mobile-doc-${clientDocId || docId}`,
      }).catch(() => {});

      res.json({
        success: true,
        document_id: docId,
        client_document_id: clientDocId || null,
        file_path: filePath,
        message: "تم رفع المستند بنجاح",
      });
    } catch (err: any) {
      console.error("[mobile/upload-document]", err.message);
      res.status(500).json({ error: "خطأ في رفع المستند" });
    }
  }
);

// ─── Smart Document Processing (Edge detection + Perspective + Scan Filters) ──
router.post("/process-scan", requireAuth, upload.array("images", 10), async (req: Request, res: Response) => {
  try {
    const sharp = (await import("sharp")).default;
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ error: "لم يتم إرسال صور" });
    }

    const filter = ((req.body.filter as string) || "magic") as ScanFilter;
    const autoCorrect = req.body.auto_correct !== "false";

    const results: string[] = [];
    const allEdges: Array<{ corners: any; confidence: number; bounds: any }> = [];

    for (let fi = 0; fi < files.length; fi++) {
      const file = files[fi];
      try {
        console.log(`[process-scan] Processing image ${fi + 1}/${files.length}: ${file.originalname}`);

        // Step 1: Detect document edges on original file
        const edgeResult = await detectDocumentEdges(file.path);
        allEdges.push({
          corners: edgeResult.corners,
          confidence: edgeResult.confidence,
          bounds: edgeResult.bounds,
        });

        let processedBuf: Buffer;

        // Step 2a: Perspective correction if high-confidence corners
        if (autoCorrect && edgeResult.corners && edgeResult.confidence >= 0.5) {
          const { width: outW, height: outH } = computeOutputDimensions(
            edgeResult.corners,
            2480
          );
          // FIX: rotate() first (auto-orient from EXIF) then flatten
          const rawBuf = await sharp(file.path)
            .rotate()
            .flatten({ background: "#fff" })
            .jpeg({ quality: 97 })
            .toBuffer();

          processedBuf = await perspectiveCorrect(rawBuf, edgeResult.corners, outW, outH);

        } else if (edgeResult.bounds) {
          // Step 2b: Bounding box crop
          // FIX Bug #2/#12: rotate() FIRST, then get NEW metadata, then extract()
          const rotatedBuf = await sharp(file.path)
            .rotate()
            .flatten({ background: "#fff" })
            .jpeg({ quality: 97 })
            .toBuffer();

          const rotatedMeta = await sharp(rotatedBuf).metadata();
          const rW = rotatedMeta.width ?? 2000;
          const rH = rotatedMeta.height ?? 2800;

          const b = edgeResult.bounds;
          const safeLeft = Math.max(0, Math.min(b.left, rW - 1));
          const safeTop = Math.max(0, Math.min(b.top, rH - 1));
          const safeWidth = Math.min(b.width, rW - safeLeft);
          const safeHeight = Math.min(b.height, rH - safeTop);

          if (safeWidth > 100 && safeHeight > 100) {
            processedBuf = await sharp(rotatedBuf)
              .extract({ left: safeLeft, top: safeTop, width: safeWidth, height: safeHeight })
              .jpeg({ quality: 97 })
              .toBuffer();
          } else {
            // Bounds too small — use full rotated image
            processedBuf = rotatedBuf;
          }

        } else {
          // Step 2c: No detection — use full image
          processedBuf = await sharp(file.path)
            .rotate()
            .flatten({ background: "#fff" })
            .jpeg({ quality: 97 })
            .toBuffer();
        }

        // Step 3: Apply scan filter
        const filteredBuf = await applyScanFilter(processedBuf, filter);

        // Step 4: Final resize to A4 width
        const finalBuf = await sharp(filteredBuf)
          .resize(2480, null, { kernel: "lanczos3", withoutEnlargement: true })
          .jpeg({ quality: 93, mozjpeg: true })
          .toBuffer();

        const outputName = `processed_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
        const outputPath = path.join(UPLOADS_DIR, outputName);
        await sharp(finalBuf).toFile(outputPath);
        results.push(outputName);

        console.log(`[process-scan] ✓ Image ${fi + 1} done: ${outputName} (${Math.round(finalBuf.length / 1024)}KB)`);

        // Cleanup upload
        try { fs.unlinkSync(file.path); } catch {}
      } catch (imgErr: any) {
        console.error(`[process-scan] ✗ Image ${fi + 1} error: ${imgErr.message}`);
        results.push(path.basename(file.path));
        allEdges.push({ corners: null, confidence: 0, bounds: null });
      }
    }

    res.json({
      filenames: results,
      count: results.length,
      edges: allEdges,
      filter,
    });
  } catch (err: any) {
    console.error("[process-scan]", err.message);
    res.status(500).json({ error: "خطأ في معالجة الصور" });
  }
});

// ─── Single Case ─────────────────────────────────────────────────────────────
router.get("/cases/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const caseRow = await dbSelectOne(
      `SELECT c.id, c.title, c.case_number, c.status, c.case_type, c.court,
              c.court_level, c.client_id, c.description, c.created_at, c.updated_at,
              cl.full_name as client_name
       FROM cases c
       LEFT JOIN clients cl ON cl.id = c.client_id
       WHERE c.id = $1 AND c.assigned_to = $2`,
      [req.params.id, userId]
    );
    if (!caseRow) return res.status(404).json({ error: "الملف غير موجود" });
    res.json({ case: caseRow });
  } catch (err: any) {
    console.error("[mobile/cases/:id]", err.message);
    res.status(500).json({ error: "خطأ في جلب الملف" });
  }
});

router.put("/cases/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const caseId = req.params.id;
    const existing = await dbSelectOne<{ id: string }>(
      `SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`,
      [caseId, userId]
    );
    if (!existing) return res.status(404).json({ error: "الملف غير موجود" });

    const {
      title, case_number, court, case_type, court_level,
      status, description, client_id,
    } = req.body;

    if (title !== undefined && !String(title).trim()) {
      return res.status(400).json({ error: "عنوان الملف مطلوب" });
    }

    if (case_number && court) {
      const dup = await dbSelectOne(
        `SELECT id FROM cases
         WHERE assigned_to = $1 AND case_number = $2 AND court = $3 AND id <> $4`,
        [userId, case_number, court, caseId]
      );
      if (dup) {
        return res.status(409).json({ error: `هذا الملف موجود فعلاً في ${court} — رقم ${case_number}` });
      }
    }

    if (client_id) {
      const cl = await dbSelectOne(`SELECT id FROM clients WHERE id=$1 AND user_id=$2`, [client_id, userId]);
      if (!cl) return res.status(403).json({ error: "الموكل غير موجود" });
    }

    const data: Record<string, any> = { updated_at: new Date().toISOString() };
    if (title !== undefined) data.title = String(title).trim();
    if (case_number !== undefined) data.case_number = case_number || null;
    if (court !== undefined) data.court = court || null;
    if (case_type !== undefined) data.case_type = case_type || null;
    if (court_level !== undefined) data.court_level = court_level || null;
    if (status !== undefined) data.status = status || null;
    if (description !== undefined) data.description = description || null;
    if (client_id !== undefined) data.client_id = client_id || null;

    const rows = await dbUpdate("cases", { id: caseId, assigned_to: userId }, data);
    res.json({ case: rows[0], success: true });
  } catch (err: any) {
    console.error("[mobile/cases/:id PUT]", err.message);
    res.status(500).json({ error: "خطأ في تحديث الملف" });
  }
});

router.delete("/cases/:id", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const caseId = req.params.id;
    const count = await dbDelete("cases", { id: caseId, assigned_to: userId });
    if (count === 0) return res.status(404).json({ error: "الملف غير موجود" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[mobile/cases/:id DELETE]", err.message);
    res.status(500).json({ error: "خطأ في حذف الملف" });
  }
});

// Bulk delete cases owned by the current user. Accepts { ids: string[] } and
// only removes rows where assigned_to matches the caller, so unauthorised IDs
// are silently skipped (and reported back via `notFound`).
router.post("/cases/bulk-delete", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const rawIds = (req.body as { ids?: unknown })?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return res.status(400).json({ error: "قائمة الملفات مطلوبة" });
    }
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const ids = Array.from(
      new Set(rawIds.filter((v): v is string => typeof v === "string" && UUID_RE.test(v))),
    );
    if (ids.length === 0) {
      return res.status(400).json({ error: "قائمة الملفات غير صالحة" });
    }
    if (ids.length > 200) {
      return res.status(400).json({ error: "لا يمكن حذف أكثر من 200 ملف دفعة واحدة" });
    }
    try {
      const { rows } = await dbQuery(
        `DELETE FROM cases
         WHERE id = ANY($1::uuid[]) AND assigned_to = $2
         RETURNING id`,
        [ids, userId],
      );
      const deletedIds = rows.map((r: { id: string }) => r.id);
      const notFoundIds = ids.filter((id) => !deletedIds.includes(id));
      return res.json({
        success: true,
        deleted: deletedIds.length,
        requested: ids.length,
        deletedIds,
        notFoundIds,
      });
    } catch (e: any) {
      // 23503 = foreign_key_violation. With 200 IDs at once we can't tell which
      // one is referenced, so surface a clear message asking the user to retry
      // in smaller batches or delete the linked rows first.
      if (e?.code === "23503") {
        return res.status(409).json({
          error: "بعض الملفات مرتبطة بسجلات أخرى ولا يمكن حذفها. حاول حذفها فرديًا.",
        });
      }
      throw e;
    }
  } catch (err: any) {
    console.error("[mobile/cases/bulk-delete]", err.message);
    res.status(500).json({ error: "خطأ في حذف الملفات" });
  }
});

// Bulk archive (soft-close) cases owned by the current user. Sets
// status='closed' on every owned id in the input. Cases already closed are
// included in `unchangedIds` rather than being treated as missing.
router.post("/cases/bulk-archive", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const rawIds = (req.body as { ids?: unknown })?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return res.status(400).json({ error: "قائمة الملفات مطلوبة" });
    }
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const ids = Array.from(
      new Set(rawIds.filter((v): v is string => typeof v === "string" && UUID_RE.test(v))),
    );
    if (ids.length === 0) {
      return res.status(400).json({ error: "قائمة الملفات غير صالحة" });
    }
    if (ids.length > 200) {
      return res.status(400).json({ error: "لا يمكن أرشفة أكثر من 200 ملف دفعة واحدة" });
    }

    // Pre-query to split owned vs not-found and to know which were already closed.
    const ownedRes = await dbQuery(
      `SELECT id, status FROM cases
       WHERE id = ANY($1::uuid[]) AND assigned_to = $2`,
      [ids, userId],
    );
    const ownedIds: string[] = ownedRes.rows.map((r: { id: string }) => r.id);
    const notFoundIds = ids.filter((id) => !ownedIds.includes(id));
    const alreadyClosedIds: string[] = ownedRes.rows
      .filter((r: { status: string | null }) => r.status === "closed")
      .map((r: { id: string }) => r.id);

    let archivedIds: string[] = [];
    if (ownedIds.length > 0) {
      const updRes = await dbQuery(
        `UPDATE cases
         SET status = 'closed', updated_at = NOW()
         WHERE id = ANY($1::uuid[]) AND assigned_to = $2 AND status IS DISTINCT FROM 'closed'
         RETURNING id`,
        [ownedIds, userId],
      );
      archivedIds = updRes.rows.map((r: { id: string }) => r.id);
    }

    return res.json({
      success: true,
      archived: archivedIds.length,
      requested: ids.length,
      archivedIds,
      notFoundIds,
      unchangedIds: alreadyClosedIds,
    });
  } catch (err: any) {
    console.error("[mobile/cases/bulk-archive]", err.message);
    res.status(500).json({ error: "خطأ في أرشفة الملفات" });
  }
});

// Bulk unarchive (restore) cases owned by the current user. Sets
// status='active' on every owned closed id in the input. Cases that are not
// currently closed are reported via `unchangedIds`.
router.post("/cases/bulk-unarchive", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const rawIds = (req.body as { ids?: unknown })?.ids;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return res.status(400).json({ error: "قائمة الملفات مطلوبة" });
    }
    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const ids = Array.from(
      new Set(rawIds.filter((v): v is string => typeof v === "string" && UUID_RE.test(v))),
    );
    if (ids.length === 0) {
      return res.status(400).json({ error: "قائمة الملفات غير صالحة" });
    }
    if (ids.length > 200) {
      return res.status(400).json({ error: "لا يمكن استعادة أكثر من 200 ملف دفعة واحدة" });
    }

    const ownedRes = await dbQuery(
      `SELECT id, status FROM cases
       WHERE id = ANY($1::uuid[]) AND assigned_to = $2`,
      [ids, userId],
    );
    const ownedIds: string[] = ownedRes.rows.map((r: { id: string }) => r.id);
    const notFoundIds = ids.filter((id) => !ownedIds.includes(id));
    const notClosedIds: string[] = ownedRes.rows
      .filter((r: { status: string | null }) => r.status !== "closed")
      .map((r: { id: string }) => r.id);

    let restoredIds: string[] = [];
    if (ownedIds.length > 0) {
      const updRes = await dbQuery(
        `UPDATE cases
         SET status = 'active', updated_at = NOW()
         WHERE id = ANY($1::uuid[]) AND assigned_to = $2 AND status = 'closed'
         RETURNING id`,
        [ownedIds, userId],
      );
      restoredIds = updRes.rows.map((r: { id: string }) => r.id);
    }

    return res.json({
      success: true,
      restored: restoredIds.length,
      requested: ids.length,
      restoredIds,
      notFoundIds,
      unchangedIds: notClosedIds,
    });
  } catch (err: any) {
    console.error("[mobile/cases/bulk-unarchive]", err.message);
    res.status(500).json({ error: "خطأ في استعادة الملفات" });
  }
});

// ─── Case Documents ───────────────────────────────────────────────────────────
router.get("/cases/:id/documents", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const { rows } = await dbQuery(
      `SELECT id, title, doc_type, file_path, created_at
       FROM generated_documents
       WHERE case_id = $1 AND user_id = $2
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.params.id, userId]
    );
    res.json({ documents: rows });
  } catch (err: any) {
    console.error("[mobile/cases/:id/documents]", err.message);
    res.status(500).json({ error: "خطأ في جلب الوثائق" });
  }
});

// ─── OCR (single image with smart preprocessing) ─────────────────────────────
router.post("/ocr", requireAuth, upload.single("image"), async (req: Request, res: Response) => {
  try {
    if (!req.file) return res.status(400).json({ error: "لم يتم إرسال صورة" });

    const rawBuffer = fs.readFileSync(req.file.path);
    try { fs.unlinkSync(req.file.path); } catch {}

    // Skip preprocessing when source is the system scanner (already binarised)
    const fromSystemScanner = (req.body?.source || "") === "system_scanner";
    let ocrInput: Buffer = rawBuffer;
    if (!fromSystemScanner) {
      try { ocrInput = await preprocessForOcr(rawBuffer); } catch { ocrInput = rawBuffer; }
    }

    const result = await ocrBufferDetailed(ocrInput);

    res.json({
      text: result.text,
      confidence: result.confidence,
      engine: result.engine,
      lang: result.lang,
      chars: result.text.length,
    });
  } catch (err: any) {
    console.error("[mobile/ocr]", err.message);
    res.status(500).json({ error: "خطأ في استخراج النص" });
  }
});

// ─── Mahakim Mobile Preview ───────────────────────────────────────────────────
router.post("/mahakim/preview", requireAuth, async (req: Request, res: Response) => {
  try {
    const { case_number, court, primary_court } = req.body;
    if (!case_number || !court) {
      return res.status(400).json({ error: "رقم الملف واسم المحكمة مطلوبان" });
    }

    const parsed = parseMobileCaseNumber(case_number);
    if (!parsed) {
      return res.status(400).json({ error: "صيغة رقم الملف غير صحيحة — المطلوب: رقم/رمز/سنة (مثال: 123/1101/2024)" });
    }

    const { numero, code, annee } = parsed;

    let appealCourts: any[] = await getAppealCourts(code).catch(() => []);
    if (!appealCourts.length) {
      appealCourts = await getAppealCourts("1101").catch(() => []);
    }
    if (!appealCourts.length) {
      return res.status(503).json({ error: "تعذّر الاتصال ببوابة محاكم" });
    }

    let courtId: string;
    const appealCourt = findMobileCourtByName(appealCourts, court);
    if (!appealCourt) {
      return res.status(404).json({ error: `لم يتم العثور على المحكمة: "${court}"` });
    }

    if (primary_court) {
      const firstInstances: any[] = await getFirstInstanceCourts(code, String(appealCourt.idJuridiction)).catch(() => []);
      const primaryCourtObj = findMobileCourtByName(firstInstances, primary_court);
      courtId = primaryCourtObj ? String(primaryCourtObj.idJuridiction) : String(appealCourt.idJuridiction);
    } else {
      courtId = String(appealCourt.idJuridiction);
    }

    const card = await searchCase(code, annee, numero, courtId);
    const rawDossierId = card?.idDossierCivil ?? card?.id ?? null;
    if (!card || !rawDossierId) {
      return res.json({ found: false, message: "لم يتم العثور على الملف في بوابة محاكم" });
    }

    const dossierId = String(rawDossierId);
    const affaire = card.affaire || card.typeAffaire || "DC";

    const [partiesRaw, decisionsRaw] = await Promise.all([
      getCaseParties(dossierId, affaire).catch(() => []),
      getCaseDecisions(dossierId, affaire).catch(() => []),
    ]);

    const parties = Array.isArray(partiesRaw) ? partiesRaw : [];
    const decisions = Array.isArray(decisionsRaw) ? decisionsRaw : [];

    const today = new Date().toISOString().split("T")[0];
    let nextSessionDate: string | null = null;
    for (const d of decisions) {
      const rawDate = d.dateTimeNextAudience || d.dateProchaineAudienceString || null;
      if (rawDate) {
        try {
          const dt = new Date(rawDate);
          const ds = dt.toISOString().split("T")[0];
          if (ds >= today && (!nextSessionDate || ds < nextSessionDate)) {
            nextSessionDate = ds;
          }
        } catch {}
      }
    }

    const plaintiff = parties.find((p: any) => ["D", "DR", "DEM"].includes(p.qualite));
    const defendant = parties.find((p: any) => ["P", "DEF"].includes(p.qualite));

    res.json({
      found: true,
      dossier_id: dossierId,
      case_number,
      case_type: card.typeAffaire || card.libelleTypeAffaire || null,
      court_name: primary_court || court,
      status: card.etatDossier || null,
      next_session_date: nextSessionDate,
      plaintiff: plaintiff?.nom || null,
      defendant: defendant?.nom || null,
      parties_count: parties.length,
      decisions_count: decisions.length,
      raw_card: card,
    });
  } catch (err: any) {
    console.error("[mobile/mahakim/preview]", err.message);
    res.status(500).json({ error: "خطأ في جلب بيانات المحكمة: " + err.message });
  }
});

// ─── Mahakim Mobile Import ────────────────────────────────────────────────────
router.post("/mahakim/import", requireAuth, async (req: Request, res: Response) => {
  try {
    const userId = req.user!.userId;
    const { case_number, court, primary_court, case_id } = req.body;

    if (!case_number || !court) {
      return res.status(400).json({ error: "رقم الملف واسم المحكمة مطلوبان" });
    }

    const parsed = parseMobileCaseNumber(case_number);
    if (!parsed) {
      return res.status(400).json({ error: "صيغة رقم الملف غير صحيحة" });
    }

    const { numero, code, annee } = parsed;

    let appealCourts: any[] = await getAppealCourts(code).catch(() => []);
    if (!appealCourts.length) appealCourts = await getAppealCourts("1101").catch(() => []);
    if (!appealCourts.length) return res.status(503).json({ error: "تعذّر الاتصال ببوابة محاكم" });

    const appealCourt = findMobileCourtByName(appealCourts, court);
    if (!appealCourt) return res.status(404).json({ error: `لم يتم العثور على المحكمة: "${court}"` });

    let courtId: string = String(appealCourt.idJuridiction);
    let resolvedCourtName: string = primary_court || court;
    if (primary_court) {
      const fi: any[] = await getFirstInstanceCourts(code, courtId).catch(() => []);
      const pc = findMobileCourtByName(fi, primary_court);
      if (pc) {
        courtId = String(pc.idJuridiction);
        resolvedCourtName = pc.nomJuridiction || primary_court;
      }
    }

    const card = await searchCase(code, annee, numero, courtId);
    const rawDossierId = card?.idDossierCivil ?? card?.id ?? null;
    if (!card || !rawDossierId) {
      return res.json({ imported: false, message: "لم يتم العثور على الملف في بوابة محاكم" });
    }

    const dossierId = String(rawDossierId);
    const affaire = card.affaire || card.typeAffaire || "DC";
    const [partiesRaw, decisionsRaw] = await Promise.all([
      getCaseParties(dossierId, affaire).catch(() => []),
      getCaseDecisions(dossierId, affaire).catch(() => []),
    ]);
    const parties = Array.isArray(partiesRaw) ? partiesRaw : [];
    const decisions = Array.isArray(decisionsRaw) ? decisionsRaw : [];

    const today = new Date().toISOString().split("T")[0];
    let nextSessionDate: string | null = null;
    let nextSessionTime: string | null = null;
    for (const d of decisions) {
      const rawDate = d.dateTimeNextAudience || d.dateProchaineAudienceString || null;
      if (rawDate) {
        try {
          const dt = new Date(rawDate);
          const ds = dt.toISOString().split("T")[0];
          if (ds >= today && (!nextSessionDate || ds < nextSessionDate)) {
            nextSessionDate = ds;
            nextSessionTime = d.heureProchaineAudience || null;
          }
        } catch {}
      }
    }

    const now = new Date().toISOString();
    let resultCaseId: string;

    if (case_id) {
      const existing = await dbSelectOne(
        `SELECT id FROM cases WHERE id=$1 AND assigned_to=$2`, [case_id, userId]
      );
      if (!existing) return res.status(403).json({ error: "الملف غير موجود أو لا تملك صلاحية الوصول إليه" });

      await dbQuery(
        `UPDATE cases SET case_number=$1, court=$2, case_type=$3, mahakim_status=$4,
         last_synced_at=$5, last_sync_result=$6, updated_at=$7
         WHERE id=$8 AND assigned_to=$9`,
        [
          case_number, resolvedCourtName,
          card.typeAffaire || card.libelleTypeAffaire || null,
          card.etatDossier || null,
          now, JSON.stringify({ dossierId, parties: parties.length, decisions: decisions.length }),
          now, case_id, userId,
        ]
      );
      resultCaseId = case_id;
    } else {
      const plaintiff = (parties as MahakimParty[]).find((p) => ["D", "DR", "DEM"].includes(p.qualite ?? ""));
      const defendant = (parties as MahakimParty[]).find((p) => ["P", "DEF"].includes(p.qualite ?? ""));
      const title = plaintiff?.nom
        ? `${plaintiff.nom} ضد ${defendant?.nom || "—"}`
        : `ملف ${case_number}`;

      const newCase = await dbInsert<{ id: string }>("cases", {
        title,
        case_number,
        court: resolvedCourtName,
        case_type: card.typeAffaire || card.libelleTypeAffaire || null,
        mahakim_status: card.etatDossier || null,
        status: "active",
        assigned_to: userId,
        last_synced_at: now,
        last_sync_result: JSON.stringify({ dossierId, source: "mobile_import" }),
        created_at: now,
        updated_at: now,
      });
      if (!newCase?.id) throw new Error("فشل في إنشاء الملف");
      resultCaseId = newCase.id;

      for (const p of parties.slice(0, 20)) {
        try {
          await dbInsert("case_parties", {
            case_id: resultCaseId,
            name: p.nom || p.prenom || "—",
            role: p.qualite || "طرف",
            created_at: now,
          });
        } catch {}
      }
    }

    if (nextSessionDate) {
      try {
        const existingSess = await dbSelectOne(
          `SELECT id FROM court_sessions WHERE case_id=$1 AND session_date=$2`,
          [resultCaseId, nextSessionDate]
        );
        if (!existingSess) {
          await dbInsert("court_sessions", {
            case_id: resultCaseId,
            user_id: userId,
            session_date: nextSessionDate,
            session_time: nextSessionTime || null,
            status: "scheduled",
            created_at: now,
            updated_at: now,
          });
        }
      } catch {}
    }

    res.json({
      imported: true,
      case_id: resultCaseId,
      case_number,
      court: resolvedCourtName,
      next_session_date: nextSessionDate,
      parties_count: parties.length,
    });
  } catch (err: any) {
    console.error("[mobile/mahakim/import]", err.message);
    res.status(500).json({ error: "خطأ في استيراد الملف: " + err.message });
  }
});

// ─── Batch OCR (multiple pages at once) ──────────────────────────────────────
router.post("/ocr-batch", requireAuth, upload.array("images", 20), async (req: Request, res: Response) => {
  try {
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ error: "لم يتم إرسال صور" });
    }

    const apiKey = process.env.GOOGLE_VISION_API_KEY;
    const texts: string[] = [];
    const confidences: number[] = [];
    const engines: string[] = [];

    if (apiKey && files.length > 0) {
      // Use Google Vision batch request for efficiency
      try {
        const requests: any[] = [];
        const buffers: Buffer[] = [];

        for (const file of files) {
          const rawBuf = fs.readFileSync(file.path);
          let ocrInput: Buffer;
          try {
            ocrInput = await preprocessForOcr(rawBuf);
          } catch {
            ocrInput = rawBuf;
          }
          buffers.push(ocrInput);

          requests.push({
            image: { content: ocrInput.toString("base64") },
            features: [{ type: "DOCUMENT_TEXT_DETECTION", maxResults: 1 }],
            imageContext: { languageHints: ["ar", "fr", "ar-MA"] },
          });
        }

        const visionRes = await fetch(
          `https://vision.googleapis.com/v1/images:annotate?key=${apiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ requests }),
          }
        );
        const visionData = (await visionRes.json()) as GoogleVisionResponse;
        const responses = visionData?.responses ?? [];

        for (let i = 0; i < files.length; i++) {
          const ann = responses[i]?.fullTextAnnotation;
          const t = ann?.text || "";
          // Tesseract fallback per-page only if Vision returned nothing
          if (!t || t.trim().length < 5) {
            const fallback = await ocrBufferDetailed(buffers[i]);
            texts.push(fallback.text);
            confidences.push(fallback.confidence);
            engines.push(fallback.engine);
          } else {
            texts.push(t);
            const c = visionAverageConfidence(ann);
            confidences.push(c || 0.9);
            engines.push("google_vision");
          }
        }
      } catch (batchErr: any) {
        console.warn("[ocr-batch] batch failed, falling back per-image:", batchErr.message);
        for (const file of files) {
          const rawBuf = fs.readFileSync(file.path);
          let ocrInput: Buffer;
          try { ocrInput = await preprocessForOcr(rawBuf); } catch { ocrInput = rawBuf; }
          const r = await ocrBufferDetailed(ocrInput);
          texts.push(r.text); confidences.push(r.confidence); engines.push(r.engine);
        }
      }
    } else {
      // No API key — Tesseract per image
      for (const file of files) {
        const rawBuf = fs.readFileSync(file.path);
        let ocrInput: Buffer;
        try { ocrInput = await preprocessForOcr(rawBuf); } catch { ocrInput = rawBuf; }
        const r = await ocrBufferDetailed(ocrInput);
        texts.push(r.text); confidences.push(r.confidence); engines.push(r.engine);
      }
    }

    // Cleanup
    for (const file of files) {
      try { fs.unlinkSync(file.path); } catch {}
    }

    const combinedText = texts
      .map((t, i) => (t ? `--- الصفحة ${i + 1} ---\n${t}` : ""))
      .filter(Boolean)
      .join("\n\n");

    const validConfs = confidences.filter(c => c > 0);
    const avgConfidence = validConfs.length
      ? validConfs.reduce((a, b) => a + b, 0) / validConfs.length
      : 0;
    const dominantEngine = engines.find(e => e === "google_vision")
      ? "google_vision"
      : (engines.find(e => e === "tesseract") ? "tesseract" : "none");

    res.json({
      texts,
      combinedText,
      pages: texts.length,
      confidence: avgConfidence,
      confidences,
      engine: dominantEngine,
      engines,
    });
  } catch (err: any) {
    console.error("[mobile/ocr-batch]", err.message);
    res.status(500).json({ error: "خطأ في استخراج النصوص" });
  }
});

export default router;
