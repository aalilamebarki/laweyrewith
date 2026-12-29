import { Router, Request, Response } from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import crypto from "crypto";
import { requireAuth } from "../middleware/auth.js";
import { dbQuery, dbSelectOne } from "../lib/neonDb.js";
import { sendPushToAllUsers } from "../lib/pushService.js";
import { ocrBufferDetailed } from "./mobile.js";
import { preprocessForOcr } from "../lib/imageProcessing.js";
import { rasterizePdfToPngBuffers } from "../lib/pdfRasterize.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VAULT_ROOT = path.resolve(__dirname, "../../uploads/vault");
fs.mkdirSync(VAULT_ROOT, { recursive: true });

const ALLOWED_ROLES = new Set(["director", "partner", "clerk", "trainee", "procedures_clerk", "accountant"]);

function requireVaultAccess(req: Request, res: Response, next: () => void) {
  const role = req.user?.role;
  // the queries below scope documents by office ("office_id IS NULL OR ..."): an office is required
  if (!role || !ALLOWED_ROLES.has(role) || !req.user?.officeId) {
    res.status(403).json({ error: "غير مصرح" });
    return;
  }
  next();
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, VAULT_ROOT);
  },
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._\u0600-\u06FF-]/g, "_");
    const unique = `${Date.now()}-${safeName}`;
    cb(null, unique);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "application/pdf"];
    if (allowed.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("نوع الملف غير مسموح به. يقبل فقط: PDF, JPG, PNG"));
    }
  },
});

const router = Router();

router.post(
  "/cases/:caseId/vault",
  requireAuth,
  requireVaultAccess,
  upload.single("file"),
  async (req: Request, res: Response) => {
    const file = (req as any).file;
    if (!file) {
      return res.status(400).json({ error: "لم يتم رفع أي ملف" });
    }

    const { caseId } = req.params;
    const {
      title, category, ocr_text, client_security_id, office_name,
      ocr_confidence, ocr_engine, ocr_lang, scanner_source,
    } = req.body;
    let confNum: number | null = null;
    if (ocr_confidence !== undefined && ocr_confidence !== "" && ocr_confidence !== null) {
      const parsed = Number(ocr_confidence);
      if (!isNaN(parsed) && isFinite(parsed)) {
        confNum = Math.max(0, Math.min(1, parsed));
      }
    }
    const userId = req.user!.userId;
    const officeId = req.user!.officeId;

    if (!title?.trim()) {
      fs.unlinkSync(file.path);
      return res.status(400).json({ error: "عنوان الوثيقة مطلوب" });
    }

    // Use client-provided security ID (so it matches the QR embedded in the PDF)
    const securityId = client_security_id?.trim() ||
      crypto.randomBytes(12).toString("hex").toUpperCase();
    const filePath = `vault/${file.filename}`;

    try {
      const { rows } = await dbQuery(
        `INSERT INTO vault_documents
           (case_id, office_id, uploaded_by, title, category, file_name, file_path, file_type, file_size,
            ocr_text, security_id, ocr_confidence, ocr_engine, ocr_lang, scanner_source)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
         RETURNING *`,
        [
          caseId,
          officeId,
          userId,
          title.trim(),
          category?.trim() || "عام",
          file.originalname,
          filePath,
          file.mimetype,
          file.size,
          ocr_text?.trim() || null,
          securityId,
          confNum,
          (ocr_engine || null),
          (ocr_lang || null),
          (scanner_source || null),
        ]
      );

      // Notify all web dashboard users about the new mobile document upload
      const officeLabel = office_name?.trim() || "المكتب";
      sendPushToAllUsers({
        title: "📄 وثيقة جديدة من التطبيق المحمول",
        body: `${officeLabel}: ${title.trim()} — ${category?.trim() || "عام"}`,
        url: `/cases/${caseId}`,
        tag: `mobile-vault-${securityId}`,
      }).catch(() => {});

      res.json({ data: rows[0] });
    } catch (err: any) {
      fs.unlinkSync(file.path);
      console.error("[vault] upload error:", err.message);
      res.status(500).json({ error: "خطأ في حفظ الوثيقة" });
    }
  }
);

router.get(
  "/cases/:caseId/vault",
  requireAuth,
  requireVaultAccess,
  async (req: Request, res: Response) => {
    const { caseId } = req.params;
    const officeId = req.user!.officeId;

    try {
      const { rows } = await dbQuery(
        `SELECT vd.*, p.full_name as uploader_name
         FROM vault_documents vd
         LEFT JOIN profiles p ON p.user_id = vd.uploaded_by
         WHERE vd.case_id = $1 AND ($2::uuid IS NULL OR vd.office_id = $2)
         ORDER BY vd.created_at DESC`,
        [caseId, officeId]
      );
      res.json({ data: rows });
    } catch (err: any) {
      console.error("[vault] list error:", err.message);
      res.status(500).json({ error: "خطأ في جلب الوثائق" });
    }
  }
);

router.get(
  "/vault/preview/:filename",
  requireAuth,
  requireVaultAccess,
  async (req: Request, res: Response) => {
    const { filename } = req.params;
    const officeId = req.user!.officeId;

    const safeFilename = path.basename(filename);
    const filePath = path.resolve(VAULT_ROOT, safeFilename);

    if (!filePath.startsWith(VAULT_ROOT)) {
      return res.status(400).json({ error: "مسار غير صالح" });
    }

    const doc = await dbSelectOne(
      `SELECT file_type FROM vault_documents WHERE file_path = $1 AND ($2::uuid IS NULL OR office_id = $2)`,
      [`vault/${safeFilename}`, officeId]
    );

    if (!doc) {
      return res.status(403).json({ error: "غير مصرح بالوصول" });
    }

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "الملف غير موجود" });
    }

    res.setHeader("Content-Type", doc.file_type || "application/octet-stream");
    res.setHeader("Content-Disposition", "inline");
    res.sendFile(filePath);
  }
);

router.delete(
  "/vault/:id",
  requireAuth,
  requireVaultAccess,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const officeId = req.user!.officeId;

    try {
      const doc = await dbSelectOne(
        `SELECT * FROM vault_documents WHERE id=$1 AND ($2::uuid IS NULL OR office_id=$2)`,
        [id, officeId]
      );

      if (!doc) {
        return res.status(404).json({ error: "الوثيقة غير موجودة" });
      }

      const filePath = path.resolve(VAULT_ROOT, path.basename(doc.file_path));
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }

      await dbQuery(`DELETE FROM vault_documents WHERE id=$1`, [id]);
      res.json({ success: true });
    } catch (err: any) {
      console.error("[vault] delete error:", err.message);
      res.status(500).json({ error: "خطأ في حذف الوثيقة" });
    }
  }
);

// ─── Re-run OCR on an existing vault document ─────────────────────────────────
router.post(
  "/vault/:id/reocr",
  requireAuth,
  requireVaultAccess,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const officeId = req.user!.officeId;

    try {
      const doc = await dbSelectOne<any>(
        `SELECT * FROM vault_documents WHERE id=$1 AND ($2::uuid IS NULL OR office_id=$2)`,
        [id, officeId]
      );
      if (!doc) return res.status(404).json({ error: "الوثيقة غير موجودة" });

      const filePath = path.resolve(VAULT_ROOT, path.basename(doc.file_path));
      if (!fs.existsSync(filePath)) {
        return res.status(404).json({ error: "الملف غير موجود على القرص" });
      }

      const fileType = String(doc.file_type || "");
      let combinedText = "";
      let avgConfidence = 0;
      let dominantEngine: string = "none";

      if (fileType.startsWith("image/")) {
        const raw = fs.readFileSync(filePath);
        let buf: Buffer = raw;
        try { buf = await preprocessForOcr(raw); } catch {}
        const r = await ocrBufferDetailed(buf);
        combinedText = r.text;
        avgConfidence = r.confidence;
        dominantEngine = r.engine;
      } else if (fileType === "application/pdf") {
        // Rasterise every page and OCR them in sequence
        let pageBuffers: Buffer[] = [];
        try {
          pageBuffers = await rasterizePdfToPngBuffers(filePath, { dpi: 200, maxPages: 50 });
        } catch (rasterErr: any) {
          console.error("[vault/reocr] pdf rasterisation failed:", rasterErr.message);
          return res.status(500).json({
            error: "تعذر تحويل صفحات PDF إلى صور لإعادة الاستخراج",
          });
        }
        if (pageBuffers.length === 0) {
          return res.status(400).json({ error: "لم يتم العثور على صفحات قابلة للقراءة في الـ PDF" });
        }
        const parts: string[] = [];
        const confs: number[] = [];
        const engines: string[] = [];
        for (let i = 0; i < pageBuffers.length; i++) {
          let buf = pageBuffers[i];
          try { buf = await preprocessForOcr(buf); } catch {}
          const r = await ocrBufferDetailed(buf);
          if (r.text) parts.push(`--- الصفحة ${i + 1} ---\n${r.text}`);
          if (r.confidence > 0) confs.push(r.confidence);
          engines.push(r.engine);
        }
        combinedText = parts.join("\n\n");
        avgConfidence = confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : 0;
        dominantEngine = engines.includes("google_vision")
          ? "google_vision"
          : engines.includes("tesseract") ? "tesseract" : "none";
      } else {
        return res.status(400).json({
          error: "إعادة استخراج النص مدعومة للصور وملفات PDF فقط",
        });
      }

      await dbQuery(
        `UPDATE vault_documents
           SET ocr_text=$1, ocr_confidence=$2, ocr_engine=$3, ocr_lang=$4
         WHERE id=$5`,
        [
          combinedText || null,
          avgConfidence || null,
          dominantEngine || null,
          "ar+fr",
          id,
        ]
      );

      res.json({
        success: true,
        text: combinedText,
        confidence: avgConfidence,
        engine: dominantEngine,
        chars: combinedText.length,
      });
    } catch (err: any) {
      console.error("[vault] reocr error:", err.message);
      res.status(500).json({ error: "خطأ في إعادة استخراج النص" });
    }
  }
);

// ─── PATCH OCR text manually (allow user corrections) ─────────────────────────
router.patch(
  "/vault/:id/ocr",
  requireAuth,
  requireVaultAccess,
  async (req: Request, res: Response) => {
    const { id } = req.params;
    const officeId = req.user!.officeId;
    const { ocr_text } = req.body || {};

    if (typeof ocr_text !== "string") {
      return res.status(400).json({ error: "ocr_text مطلوب" });
    }
    try {
      const doc = await dbSelectOne<any>(
        `SELECT id FROM vault_documents WHERE id=$1 AND ($2::uuid IS NULL OR office_id=$2)`,
        [id, officeId]
      );
      if (!doc) return res.status(404).json({ error: "الوثيقة غير موجودة" });

      // User-edited text gets engine="manual" and confidence=1.0 (verified)
      await dbQuery(
        `UPDATE vault_documents
           SET ocr_text=$1, ocr_engine='manual', ocr_confidence=1.000
         WHERE id=$2`,
        [ocr_text.trim() || null, id]
      );
      res.json({ success: true });
    } catch (err: any) {
      console.error("[vault] patch ocr error:", err.message);
      res.status(500).json({ error: "خطأ في حفظ النص" });
    }
  }
);

export default router;
