import { Router, Request, Response } from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { randomBytes } from "crypto";
import { requireAuth } from "../middleware/auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_ROOT = path.resolve(__dirname, "../../uploads");

fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    let bucket = (req.params.bucket || "misc").replace(/[^a-z0-9-_]/gi, "");
    if (PRIVATE_BUCKETS.has(bucket)) bucket = "misc";
    const dir = path.join(UPLOADS_ROOT, bucket);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    // random prefix: the GET route below is public for embedded images, so names must not be guessable
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-80);
    const unique = `${Date.now()}-${randomBytes(9).toString("hex")}-${safeName}`;
    cb(null, unique);
  },
});

// Only document and image types; never HTML, SVG or scripts (they would run on this site's origin).
const ALLOWED_EXT = new Set([".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".docx", ".doc", ".odt", ".txt", ".xlsx", ".xls"]);
const upload = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (ALLOWED_EXT.has(ext)) cb(null, true);
    else cb(Object.assign(new Error("نوع الملف غير مسموح به"), { status: 400 }));
  },
});

// Folders with their own access-controlled routes: never reachable through this generic router.
const PRIVATE_BUCKETS = new Set(["vault", "mobile-scans", "cassation-rulings"]);

const router = Router();

router.post("/:bucket", requireAuth, (req, res, next) => {
  upload.single("file")(req, res, (err: any) => (err ? res.status(400).json({ error: err.message }) : next()));
}, (req: Request, res: Response) => {
  const file = (req as any).file;
  if (!file) {
    return res.status(400).json({ error: "No file uploaded" });
  }
  const bucket = req.params.bucket.replace(/[^a-z0-9-_]/gi, "");
  const filePath = `${bucket}/${file.filename}`;
  res.json({ path: filePath, filename: file.filename });
});

router.get("/:bucket/:filename", (req: Request, res: Response) => {
  try {
    const bucket = req.params.bucket.replace(/[^a-z0-9-_]/gi, "");
    if (PRIVATE_BUCKETS.has(bucket)) return res.status(404).json({ error: "File not found" });
    const filename = path.basename(req.params.filename);
    const safePath = path.resolve(UPLOADS_ROOT, bucket, filename);
    const normalizedRoot = path.resolve(UPLOADS_ROOT) + path.sep;

    if (!safePath.startsWith(normalizedRoot)) {
      return res.status(400).json({ error: "Invalid path" });
    }

    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ error: "File not found" });
    }

    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    const ext = path.extname(safePath).toLowerCase();
    if (![".pdf", ".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) {
      res.setHeader("Content-Disposition", `attachment; filename="${path.basename(safePath)}"`);
    }
    res.sendFile(safePath);
  } catch (err: any) {
    console.error("[uploads/get]", err.message);
    return res.status(500).json({ error: "خطأ في تحميل الملف" });
  }
});

router.delete("/:bucket", requireAuth, (req: Request, res: Response) => {
  const bucket = req.params.bucket.replace(/[^a-z0-9-_]/gi, "");
  if (PRIVATE_BUCKETS.has(bucket)) return res.status(404).json({ error: "Not found" });
  const { paths } = req.body as { paths: string[] };

  if (!Array.isArray(paths)) {
    return res.status(400).json({ error: "paths array required" });
  }

  const deleted: string[] = [];
  const failed: string[] = [];

  for (const p of paths) {
    const filename = path.basename(p);
    const filePath = path.resolve(UPLOADS_ROOT, bucket, filename);
    const normalizedRoot = path.resolve(UPLOADS_ROOT) + path.sep;
    if (!filePath.startsWith(normalizedRoot)) {
      failed.push(p);
      continue;
    }
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
        deleted.push(p);
      }
    } catch {
      failed.push(p);
    }
  }

  res.json({ deleted, failed });
});

export default router;
