/**
 * Generalised OCR endpoints (`/api/ocr/*`).
 *
 * The mobile namespace (`/api/mobile/ocr`) is preserved as-is for
 * backwards compatibility, but new web callers should use these
 * neutral paths.
 */
import { Router, type Request, type Response } from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { requireAuth } from "../middleware/auth.js";
import { ocrBufferDetailed } from "./mobile.js";
import { preprocessForOcr } from "../lib/imageProcessing.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, "../../uploads/mobile-scans");
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) =>
      cb(null, `ocr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${file.originalname}`),
  }),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const router = Router();

router.post(
  "/recognize",
  requireAuth,
  upload.single("image"),
  async (req: Request, res: Response) => {
    try {
      if (!req.file) return res.status(400).json({ error: "لم يتم إرسال صورة" });

      const raw = fs.readFileSync(req.file.path);
      try { fs.unlinkSync(req.file.path); } catch {}

      const fromSystemScanner = (req.body?.source || "") === "system_scanner";
      let buf: Buffer = raw;
      if (!fromSystemScanner) {
        try { buf = await preprocessForOcr(raw); } catch { buf = raw; }
      }

      const r = await ocrBufferDetailed(buf);
      res.json({
        text: r.text,
        confidence: r.confidence,
        engine: r.engine,
        lang: r.lang,
        chars: r.text.length,
      });
    } catch (err: any) {
      console.error("[ocr/recognize]", err.message);
      res.status(500).json({ error: "خطأ في استخراج النص" });
    }
  }
);

export default router;
