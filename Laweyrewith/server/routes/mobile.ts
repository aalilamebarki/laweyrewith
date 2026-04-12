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

async function detectAndCropDocument(sharp: any, inputBuf: Buffer): Promise<Buffer> {
  const meta = await sharp(inputBuf).metadata();
  const origW = meta.width || 2000;
  const origH = meta.height || 2800;

  const MAX_MEGAPIXELS = 20;
  const megapixels = (origW * origH) / 1_000_000;
  if (megapixels > MAX_MEGAPIXELS) {
    const downscale = Math.sqrt(MAX_MEGAPIXELS / megapixels);
    inputBuf = await sharp(inputBuf)
      .resize(Math.round(origW * downscale), Math.round(origH * downscale))
      .toBuffer();
    const newMeta = await sharp(inputBuf).metadata();
    return detectAndCropDocument(sharp, inputBuf);
  }

  const analysisW = 800;
  const scale = origW / analysisW;
  const analysisH = Math.round(origH / scale);

  const greyBuf = await sharp(inputBuf)
    .resize(analysisW, analysisH, { fit: "fill" })
    .grayscale()
    .normalize()
    .raw()
    .toBuffer();

  const pixels = new Uint8Array(greyBuf);

  const getPixel = (x: number, y: number) => {
    if (x < 0 || x >= analysisW || y < 0 || y >= analysisH) return 0;
    return pixels[y * analysisW + x];
  };

  const sobelBuf = new Uint8Array(analysisW * analysisH);
  let edgeValues: number[] = [];
  for (let y = 1; y < analysisH - 1; y++) {
    for (let x = 1; x < analysisW - 1; x++) {
      const gx = -getPixel(x-1,y-1) - 2*getPixel(x-1,y) - getPixel(x-1,y+1)
                 + getPixel(x+1,y-1) + 2*getPixel(x+1,y) + getPixel(x+1,y+1);
      const gy = -getPixel(x-1,y-1) - 2*getPixel(x,y-1) - getPixel(x+1,y-1)
                 + getPixel(x-1,y+1) + 2*getPixel(x,y+1) + getPixel(x+1,y+1);
      const mag = Math.min(255, Math.sqrt(gx*gx + gy*gy));
      sobelBuf[y * analysisW + x] = mag;
      if (mag > 10) edgeValues.push(mag);
    }
  }

  edgeValues.sort((a, b) => a - b);
  const edgeThreshold = edgeValues.length > 100
    ? edgeValues[Math.floor(edgeValues.length * 0.7)]
    : 40;

  let topEdge = -1, bottomEdge = -1, leftEdge = -1, rightEdge = -1;

  for (let y = 0; y < analysisH; y++) {
    let edgeCount = 0;
    for (let x = 0; x < analysisW; x++) {
      if (sobelBuf[y * analysisW + x] > edgeThreshold) edgeCount++;
    }
    if (edgeCount > analysisW * 0.08) { topEdge = y; break; }
  }

  for (let y = analysisH - 1; y >= 0; y--) {
    let edgeCount = 0;
    for (let x = 0; x < analysisW; x++) {
      if (sobelBuf[y * analysisW + x] > edgeThreshold) edgeCount++;
    }
    if (edgeCount > analysisW * 0.08) { bottomEdge = y; break; }
  }

  for (let x = 0; x < analysisW; x++) {
    let edgeCount = 0;
    for (let y = 0; y < analysisH; y++) {
      if (sobelBuf[y * analysisW + x] > edgeThreshold) edgeCount++;
    }
    if (edgeCount > analysisH * 0.06) { leftEdge = x; break; }
  }

  for (let x = analysisW - 1; x >= 0; x--) {
    let edgeCount = 0;
    for (let y = 0; y < analysisH; y++) {
      if (sobelBuf[y * analysisW + x] > edgeThreshold) edgeCount++;
    }
    if (edgeCount > analysisH * 0.06) { rightEdge = x; break; }
  }

  if (topEdge < 0 || bottomEdge < 0 || leftEdge < 0 || rightEdge < 0) {
    return inputBuf;
  }
  if (topEdge >= bottomEdge || leftEdge >= rightEdge) {
    return inputBuf;
  }

  const cropPad = Math.round(analysisW * 0.02);
  topEdge = Math.max(0, topEdge - cropPad);
  bottomEdge = Math.min(analysisH - 1, bottomEdge + cropPad);
  leftEdge = Math.max(0, leftEdge - cropPad);
  rightEdge = Math.min(analysisW - 1, rightEdge + cropPad);

  const cropW = rightEdge - leftEdge + 1;
  const cropH = bottomEdge - topEdge + 1;

  if (cropW < analysisW * 0.3 || cropH < analysisH * 0.3) {
    return inputBuf;
  }

  const realLeft = Math.round(leftEdge * scale);
  const realTop = Math.round(topEdge * scale);
  const realW = Math.min(origW - realLeft, Math.round(cropW * scale));
  const realH = Math.min(origH - realTop, Math.round(cropH * scale));

  if (realW < 200 || realH < 200) return inputBuf;

  return sharp(inputBuf)
    .extract({ left: realLeft, top: realTop, width: realW, height: realH })
    .toBuffer();
}

async function enhanceDocumentImage(sharp: any, inputBuf: Buffer): Promise<Buffer> {
  const meta = await sharp(inputBuf).metadata();
  let w = meta.width || 2000;
  let h = meta.height || 2800;

  const PROCESS_W = 2480;
  if (w !== PROCESS_W) {
    const ratio = PROCESS_W / w;
    h = Math.round(h * ratio);
    w = PROCESS_W;
    inputBuf = await sharp(inputBuf).resize(w, h, { kernel: sharp.kernel.lanczos3 }).toBuffer();
  }

  const smallW = Math.max(100, Math.round(w / 8));
  const smallH = Math.max(100, Math.round(h / 8));
  const bgSmall = await sharp(inputBuf)
    .grayscale()
    .resize(smallW, smallH, { fit: "fill" })
    .median(5)
    .blur(10)
    .raw()
    .toBuffer();

  const bgFull = await sharp(Buffer.from(bgSmall), { raw: { width: smallW, height: smallH, channels: 1 } })
    .resize(w, h, { fit: "fill", kernel: sharp.kernel.cubic })
    .raw()
    .toBuffer();

  const greyBuf = await sharp(inputBuf)
    .grayscale()
    .raw()
    .toBuffer();

  const outBuf = Buffer.alloc(w * h);

  let sumDiff = 0;
  let countDiff = 0;
  for (let i = 0; i < greyBuf.length; i += 37) {
    const diff = greyBuf[i] - bgFull[i];
    sumDiff += diff;
    countDiff++;
  }
  const avgDiff = sumDiff / Math.max(countDiff, 1);

  for (let i = 0; i < greyBuf.length; i++) {
    const pixel = greyBuf[i];
    const bg = bgFull[i] || 200;

    let ratio = (pixel - bg + 10) / Math.max(bg, 30);
    let val = ratio * 380 + 240;
    val = Math.max(0, Math.min(255, val));

    if (val > 180) {
      val = 255;
    } else if (val > 140) {
      val = 180 + (val - 140) * (75 / 40);
    } else if (val < 60) {
      val = val * 0.4;
    } else if (val < 100) {
      val = 24 + (val - 60) * (116 / 40);
    }

    outBuf[i] = Math.round(Math.max(0, Math.min(255, val)));
  }

  return sharp(outBuf, { raw: { width: w, height: h, channels: 1 } })
    .sharpen({ sigma: 0.8, m1: 2.0, m2: 0.8 })
    .jpeg({ quality: 95, mozjpeg: true })
    .toBuffer();
}

router.post("/process-scan", requireAuth, upload.array("images", 50), async (req: Request, res: Response) => {
  try {
    const sharp = (await import("sharp")).default;
    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      return res.status(400).json({ error: "لم يتم إرسال صور" });
    }

    const mode = (req.body?.mode as string) || "document";

    const results: string[] = [];

    for (const file of files) {
      try {
        let buf = fs.readFileSync(file.path);
        const origMeta = await sharp(buf).metadata();
        console.log(`[process-scan] Processing image: ${origMeta.width}x${origMeta.height} (${Math.round(buf.length/1024)}KB) mode=${mode}`);

        if (mode === "document") {
          try {
            const beforeSize = buf.length;
            buf = await detectAndCropDocument(sharp, buf);
            const cropMeta = await sharp(buf).metadata();
            console.log(`[process-scan] Crop: ${origMeta.width}x${origMeta.height} → ${cropMeta.width}x${cropMeta.height}`);
          } catch (cropErr: any) {
            console.warn("[process-scan] crop fallback:", cropErr.message);
          }

          try {
            buf = await enhanceDocumentImage(sharp, buf);
            const enhMeta = await sharp(buf).metadata();
            console.log(`[process-scan] Enhanced: ${enhMeta.width}x${enhMeta.height} (${Math.round(buf.length/1024)}KB)`);
          } catch (enhErr: any) {
            console.warn("[process-scan] enhance fallback:", enhErr.message);
            buf = await sharp(buf)
              .grayscale()
              .normalize()
              .linear(1.6, -(128 * 0.6))
              .sharpen({ sigma: 1.5, m1: 1.0, m2: 0.5 })
              .jpeg({ quality: 94, mozjpeg: true })
              .toBuffer();
          }
        } else {
          const meta = await sharp(buf).metadata();
          const tw = meta.width || 2000;
          const targetW = 2480;
          let pipeline = sharp(buf);
          if (tw < targetW) {
            pipeline = pipeline.resize(targetW, null, { kernel: sharp.kernel.lanczos3, withoutEnlargement: false });
          } else if (tw > 4000) {
            pipeline = pipeline.resize(targetW, null, { kernel: sharp.kernel.lanczos3 });
          }
          buf = await pipeline
            .normalize()
            .sharpen({ sigma: 1.0 })
            .jpeg({ quality: 94, mozjpeg: true })
            .toBuffer();
        }

        const outputName = `processed_${Date.now()}_${Math.random().toString(36).slice(2)}.jpg`;
        const outputPath = path.join(UPLOADS_DIR, outputName);
        fs.writeFileSync(outputPath, buf);
        results.push(outputName);

        fs.unlinkSync(file.path);
      } catch (imgErr: any) {
        console.error("[process-scan] image error:", imgErr.message);
        results.push(path.basename(file.path));
      }
    }

    res.json({ filenames: results, count: results.length });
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
