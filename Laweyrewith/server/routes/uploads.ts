import { Router, Request, Response } from "express";
import multer from "multer";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { requireAuth } from "../middleware/auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_ROOT = path.resolve(__dirname, "../../uploads");

fs.mkdirSync(UPLOADS_ROOT, { recursive: true });

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const bucket = (req.params.bucket || "misc").replace(/[^a-z0-9-_]/gi, "");
    const dir = path.join(UPLOADS_ROOT, bucket);
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, "_");
    const unique = `${Date.now()}-${safeName}`;
    cb(null, unique);
  },
});

const upload = multer({ storage, limits: { fileSize: 50 * 1024 * 1024 } });

const router = Router();

router.post("/:bucket", requireAuth, upload.single("file"), (req: Request, res: Response) => {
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
    const filename = path.basename(req.params.filename);
    const safePath = path.resolve(UPLOADS_ROOT, bucket, filename);
    const normalizedRoot = path.resolve(UPLOADS_ROOT) + path.sep;

    if (!safePath.startsWith(normalizedRoot)) {
      return res.status(400).json({ error: "Invalid path" });
    }

    if (!fs.existsSync(safePath)) {
      return res.status(404).json({ error: "File not found" });
    }

    res.sendFile(safePath);
  } catch (err: any) {
    console.error("[uploads/get]", err.message);
    return res.status(500).json({ error: "خطأ في تحميل الملف" });
  }
});

router.delete("/:bucket", requireAuth, (req: Request, res: Response) => {
  const bucket = req.params.bucket.replace(/[^a-z0-9-_]/gi, "");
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
