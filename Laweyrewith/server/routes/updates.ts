/**
 * updates.ts — نظام التحديث التلقائي عن بُعد
 *
 * يوفر 3 endpoints:
 *  1. GET  /check       — هل يوجد تحديث متاح؟
 *  2. POST /apply       — تطبيق التحديث (يشغّل سكريبت)
 *  3. GET  /current     — الإصدار الحالي
 */
import { Router, Request, Response } from "express";
import { requireAuth } from "../middleware/auth.js";
import { dbQuery } from "../lib/neonDb.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { exec } from "child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const router = Router();

// إنشاء جدول سجل التحديثات إن لم يكن موجوداً
dbQuery(`
  CREATE TABLE IF NOT EXISTS update_log (
    id         SERIAL PRIMARY KEY,
    version    VARCHAR(20) NOT NULL,
    status     VARCHAR(20) NOT NULL DEFAULT 'pending',
    output     TEXT,
    applied_by UUID,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_update_log_applied_at ON update_log(applied_at DESC);
`).catch(() => {});

// ─── المتغيرات ──────────────────────────────────────────────────────────────

/** عنوان سيرفر التحديثات المركزي (سيرفرك أنت) */
const UPDATE_SERVER = process.env.UPDATE_SERVER_URL || "https://update.nibras.app";

/** قراءة ملف version.json المحلي */
function readLocalVersion(): {
  version: string;
  changelog: string;
  date: string;
  features: string[];
} {
  try {
    const vPath = path.resolve(__dirname, "../../version.json");
    if (!fs.existsSync(vPath)) {
      return { version: "0.0.0", changelog: "", date: "", features: [] };
    }
    return JSON.parse(fs.readFileSync(vPath, "utf-8"));
  } catch {
    return { version: "0.0.0", changelog: "", date: "", features: [] };
  }
}

/** مقارنة إصدارين (semver بسيط) */
function isNewer(remote: string, local: string): boolean {
  const r = remote.split(".").map(Number);
  const l = local.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((r[i] || 0) > (l[i] || 0)) return true;
    if ((r[i] || 0) < (l[i] || 0)) return false;
  }
  return false;
}

// ─── الإصدار الحالي ─────────────────────────────────────────────────────────

router.get("/current", requireAuth, async (_req: Request, res: Response) => {
  try {
    const local = readLocalVersion();
    res.json({
      version: local.version,
      changelog: local.changelog,
      date: local.date,
      features: local.features,
    });
  } catch (err: any) {
    res.status(500).json({ error: "خطأ في قراءة الإصدار" });
  }
});

// ─── فحص التحديثات ──────────────────────────────────────────────────────────

router.get("/check", requireAuth, async (req: Request, res: Response) => {
  try {
    const local = readLocalVersion();
    
    // الطريقة 1: فحص من سيرفر التحديثات المركزي
    try {
      const response = await fetch(`${UPDATE_SERVER}/api/releases/latest`, {
        headers: { "X-App": "nibras-lawyer" },
        signal: AbortSignal.timeout(8000),
      });
      
      if (response.ok) {
        const remote = await response.json() as any;
        const available = isNewer(remote.version, local.version);
        return res.json({
          currentVersion: local.version,
          latestVersion: remote.version,
          available,
          changelog: remote.changelog || "",
          features: remote.features || [],
          date: remote.date || "",
          downloadUrl: remote.downloadUrl || null,
          requiredMigrations: remote.requiredMigrations || [],
        });
      }
    } catch {
      // سيرفر التحديثات غير متاح — نتحقق من GitHub مباشرة
    }
    
    // الطريقة 2: فحص من GitHub API
    try {
      const ghRes = await fetch(
        "https://raw.githubusercontent.com/aalilamebarki/laweyrewith/main/version.json",
        { signal: AbortSignal.timeout(8000) }
      );
      if (ghRes.ok) {
        const remote = await ghRes.json() as any;
        const available = isNewer(remote.version, local.version);
        return res.json({
          currentVersion: local.version,
          latestVersion: remote.version,
          available,
          changelog: remote.changelog || "",
          features: remote.features || [],
          date: remote.date || "",
          downloadUrl: `https://github.com/aalilamebarki/laweyrewith/archive/main.tar.gz`,
          requiredMigrations: remote.requiredMigrations || [],
        });
      }
    } catch {}

    // لا يمكن الوصول لأي مصدر
    res.json({
      currentVersion: local.version,
      latestVersion: local.version,
      available: false,
      error: "تعذر الاتصال بسيرفر التحديثات",
    });
  } catch (err: any) {
    console.error("[updates/check]", err.message);
    res.status(500).json({ error: "خطأ في فحص التحديثات" });
  }
});

// ─── تطبيق التحديث ─────────────────────────────────────────────────────────

router.post("/apply", requireAuth, async (req: Request, res: Response) => {
  try {
    // التحقق من أن المستخدم admin
    const userId = req.user!.userId;
    const userRow = await dbQuery(
      `SELECT role FROM users WHERE id = $1`,
      [userId]
    );
    if (userRow.rows[0]?.role !== "admin") {
      return res.status(403).json({ error: "يجب أن تكون مدير النظام لتطبيق التحديثات" });
    }

    // التحقق من وجود سكريبت التحديث
    const scriptPath = path.resolve(__dirname, "../../scripts/auto-update.sh");
    if (!fs.existsSync(scriptPath)) {
      return res.status(404).json({ error: "سكريبت التحديث غير موجود" });
    }

    // تشغيل السكريبت في الخلفية
    const child = exec(`bash "${scriptPath}"`, {
      cwd: path.resolve(__dirname, "../../"),
      timeout: 120000, // 2 دقيقة max
      env: { ...process.env, FORCE_COLOR: "0" },
    });

    let output = "";

    child.stdout?.on("data", (data) => { output += data; });
    child.stderr?.on("data", (data) => { output += data; });

    child.on("close", async (code) => {
      // تسجيل نتيجة التحديث في DB
      try {
        await dbQuery(
          `INSERT INTO update_log (version, status, output, applied_by, applied_at)
           VALUES ($1, $2, $3, $4, NOW())`,
          [
            readLocalVersion().version,
            code === 0 ? "success" : "failed",
            output.substring(0, 5000),
            userId,
          ]
        );
      } catch {}
    });

    // رد فوري — التحديث يعمل في الخلفية
    res.json({
      started: true,
      message: "بدأ تطبيق التحديث. سيتم إعادة تشغيل السيرفر تلقائياً.",
      note: "قد تفقد الاتصال لبضع ثوانٍ أثناء إعادة التشغيل.",
    });
  } catch (err: any) {
    console.error("[updates/apply]", err.message);
    res.status(500).json({ error: "خطأ في تطبيق التحديث" });
  }
});

// ─── سجل التحديثات ──────────────────────────────────────────────────────────

router.get("/log", requireAuth, async (_req: Request, res: Response) => {
  try {
    const result = await dbQuery(
      `SELECT * FROM update_log ORDER BY applied_at DESC LIMIT 20`
    );
    res.json({ logs: result.rows });
  } catch {
    // الجدول قد لا يكون موجوداً بعد
    res.json({ logs: [] });
  }
});

export default router;
