import { Router, Request, Response } from "express";
import { requireAuth } from "../middleware/auth.js";
import { dbQuery, dbInsert, dbSelect, dbSelectOne } from "../lib/neonDb.js";
import { sendPushToAllUsers } from "../lib/pushService.js";
import multer from "multer";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, "../../uploads/mobile-scans");
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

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
    const { title, case_number, court, case_type, client_id } = req.body;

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

// ─── Smart Document Processing (Edge detection + Auto-crop + Enhancement) ───
router.post("/process-scan", requireAuth, upload.array("images", 50), async (req: Request, res: Response) => {
  try {
    const sharp = (await import("sharp")).default;
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ error: "لم يتم إرسال صور" });
    }

    const results: string[] = [];

    for (const file of files) {
      try {
        let buf: Buffer;
        try {
          const trimResult = await sharp(file.path)
            .trim({ threshold: 15 })
            .toBuffer({ resolveWithObject: true });
          buf = trimResult.data;
        } catch {
          buf = fs.readFileSync(file.path);
        }

        const meta = await sharp(buf).metadata();
        const tw = meta.width || 2000;
        const targetW = 2480;

        let pipeline = sharp(buf);

        if (tw < targetW) {
          pipeline = pipeline.resize(targetW, null, {
            kernel: sharp.kernel.lanczos3,
            withoutEnlargement: false,
          });
        } else if (tw > 4000) {
          pipeline = pipeline.resize(targetW, null, {
            kernel: sharp.kernel.lanczos3,
          });
        }

        pipeline = pipeline
          .normalize({ lower: 2, upper: 98 })
          .gamma(0.85)
          .linear(1.4, -(128 * 0.4))
          .modulate({ brightness: 1.0, saturation: 0.15 })
          .sharpen({ sigma: 1.2, m1: 0.8, m2: 0.4 })
          .jpeg({ quality: 94, mozjpeg: true });

        const outputName = `processed_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
        const outputPath = path.join(UPLOADS_DIR, outputName);
        await pipeline.toFile(outputPath);

        const serverUrl = `${req.protocol}://${req.get("host")}`;
        results.push(`${serverUrl}/uploads/mobile-scans/${outputName}`);

        fs.unlinkSync(file.path);
      } catch (imgErr: any) {
        console.error("[process-scan] image error:", imgErr.message);
        const serverUrl = `${req.protocol}://${req.get("host")}`;
        const fallbackName = path.basename(file.path);
        results.push(`${serverUrl}/uploads/mobile-scans/${fallbackName}`);
      }
    }

    res.json({ images: results, count: results.length });
  } catch (err: any) {
    console.error("[process-scan]", err.message);
    res.status(500).json({ error: "خطأ في معالجة الصور" });
  }
});

// ─── OCR ─────────────────────────────────────────────────────────────────────
router.post("/ocr", requireAuth, upload.single("image"), async (req: Request, res: Response) => {
  try {
    if (!req.file) return res.status(400).json({ error: "لم يتم إرسال صورة" });

    const apiKey = process.env.GOOGLE_VISION_API_KEY;
    if (!apiKey) {
      return res.json({
        text: "",
        warning: "مفتاح Google Vision غير مُعدَّ. يمكنك إدخال النص يدوياً.",
      });
    }

    const imageBuffer = fs.readFileSync(req.file.path);
    const base64 = imageBuffer.toString("base64");
    const mimeType = req.file.mimetype || "image/jpeg";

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
              imageContext: { languageHints: ["ar", "fr"] },
            },
          ],
        }),
      }
    );

    const visionData = await visionRes.json() as any;
    const text: string =
      visionData?.responses?.[0]?.fullTextAnnotation?.text || "";

    fs.unlinkSync(req.file.path);

    res.json({ text, confidence: text.length > 0 ? 0.9 : 0 });
  } catch (err: any) {
    console.error("[mobile/ocr]", err.message);
    res.status(500).json({ error: "خطأ في استخراج النص" });
  }
});

export default router;
