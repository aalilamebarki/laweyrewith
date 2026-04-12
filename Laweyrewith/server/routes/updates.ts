/**
 * updates.ts — نظام التحديث التلقائي عن بُعد
 *
 * يوفر 4 endpoints:
 *  1. GET  /current  — الإصدار المثبّت حالياً
 *  2. GET  /check    — هل يوجد تحديث متاح؟
 *  3. POST /apply    — تطبيق التحديث (admin فقط)
 *  4. GET  /log      — سجل التحديثات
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

/** منع التحديثات المتزامنة */
let updateInProgress = false;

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
`).catch((err: Error) => {
  console.warn("[updates] Could not create update_log table:", err.message);
});

// ─── الأنواع ─────────────────────────────────────────────────────────────────

interface VersionInfo {
  version: string;
  changelog: string;
  date: string;
  features: string[];
  requiredMigrations?: string[];
  downloadUrl?: string;
}

interface RemoteVersionResponse {
  version: string;
  changelog?: string;
  features?: string[];
  date?: string;
  downloadUrl?: string;
  requiredMigrations?: string[];
}

// ─── المتغيرات ──────────────────────────────────────────────────────────────

/** عنوان سيرفر التحديثات المركزي */
const UPDATE_SERVER = process.env.UPDATE_SERVER_URL ?? "https://update.nibras.app";

/** المسار الثابت المسموح به فقط لسكريبت التحديث */
const ALLOWED_SCRIPT = path.resolve(__dirname, "../../scripts/auto-update.sh");

/** قراءة ملف version.json المحلي */
function readLocalVersion(): VersionInfo {
  try {
    const vPath = path.resolve(__dirname, "../../version.json");
    if (!fs.existsSync(vPath)) {
      return { version: "0.0.0", changelog: "", date: "", features: [] };
    }
    return JSON.parse(fs.readFileSync(vPath, "utf-8")) as VersionInfo;
  } catch {
    return { version: "0.0.0", changelog: "", date: "", features: [] };
  }
}

/** مقارنة إصدارين (semver بسيط) */
function isNewer(remote: string, local: string): boolean {
  const r = remote.split(".").map(Number);
  const l = local.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if ((r[i] ?? 0) > (l[i] ?? 0)) return true;
    if ((r[i] ?? 0) < (l[i] ?? 0)) return false;
  }
  return false;
}

// ─── الإصدار الحالي ─────────────────────────────────────────────────────────

router.get("/current", requireAuth, (_req: Request, res: Response) => {
  const local = readLocalVersion();
  res.json({
    version: local.version,
    changelog: local.changelog,
    date: local.date,
    features: local.features,
  });
});

// ─── فحص التحديثات ──────────────────────────────────────────────────────────

router.get("/check", requireAuth, async (_req: Request, res: Response) => {
  const local = readLocalVersion();

  // محاولة 1: سيرفر التحديثات المركزي
  try {
    const response = await fetch(`${UPDATE_SERVER}/api/releases/latest`, {
      headers: { "X-App": "nibras-lawyer" },
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) {
      const remote = (await response.json()) as RemoteVersionResponse;
      return res.json({
        currentVersion: local.version,
        latestVersion: remote.version,
        available: isNewer(remote.version, local.version),
        changelog: remote.changelog ?? "",
        features: remote.features ?? [],
        date: remote.date ?? "",
        downloadUrl: remote.downloadUrl ?? null,
        requiredMigrations: remote.requiredMigrations ?? [],
      });
    }
  } catch {
    // سيرفر التحديثات غير متاح — سنجرّب GitHub
  }

  // محاولة 2: GitHub raw
  try {
    const ghRes = await fetch(
      "https://raw.githubusercontent.com/aalilamebarki/laweyrewith/main/version.json",
      { signal: AbortSignal.timeout(8000) }
    );
    if (ghRes.ok) {
      const remote = (await ghRes.json()) as RemoteVersionResponse;
      return res.json({
        currentVersion: local.version,
        latestVersion: remote.version,
        available: isNewer(remote.version, local.version),
        changelog: remote.changelog ?? "",
        features: remote.features ?? [],
        date: remote.date ?? "",
        downloadUrl: "https://github.com/aalilamebarki/laweyrewith/archive/main.tar.gz",
        requiredMigrations: remote.requiredMigrations ?? [],
      });
    }
  } catch {
    // GitHub غير متاح
  }

  // كلا المصدرين غير متاحين
  res.json({
    currentVersion: local.version,
    latestVersion: local.version,
    available: false,
    error: "تعذر الاتصال بسيرفر التحديثات",
  });
});

// ─── تطبيق التحديث (admin فقط) ─────────────────────────────────────────────

router.post("/apply", requireAuth, async (req: Request, res: Response) => {
  const userId = req.user?.userId;
  if (!userId) {
    return res.status(401).json({ error: "غير مصرح" });
  }

  // التحقق من صلاحية admin
  const userRow = await dbQuery(`SELECT role FROM users WHERE id = $1`, [userId]).catch(
    () => null
  );
  if (userRow?.rows[0]?.role !== "admin") {
    return res.status(403).json({ error: "يجب أن تكون مدير النظام لتطبيق التحديثات" });
  }

  // منع تشغيل تحديثين في نفس الوقت
  if (updateInProgress) {
    return res.status(409).json({ error: "تحديث قيد التنفيذ بالفعل. يرجى الانتظار." });
  }

  // التحقق من وجود السكريبت في المسار المحدد فقط
  if (!fs.existsSync(ALLOWED_SCRIPT)) {
    return res.status(404).json({ error: "سكريبت التحديث غير موجود" });
  }

  updateInProgress = true;

  // تشغيل السكريبت المسموح به فقط (لا متغيرات من المستخدم)
  const child = exec(`bash "${ALLOWED_SCRIPT}"`, {
    cwd: path.resolve(__dirname, "../../"),
    timeout: 120_000,
    env: { ...process.env, FORCE_COLOR: "0" },
  });

  let output = "";
  child.stdout?.on("data", (chunk: string) => { output += chunk; });
  child.stderr?.on("data", (chunk: string) => { output += chunk; });

  child.on("close", (code) => {
    updateInProgress = false;
    const status = code === 0 ? "success" : "failed";
    const version = readLocalVersion().version;
    console.info(`[updates/apply] Script exited with code ${code} (${status})`);
    dbQuery(
      `INSERT INTO update_log (version, status, output, applied_by) VALUES ($1, $2, $3, $4)`,
      [version, status, output.substring(0, 5000), userId]
    ).catch((err: Error) => {
      console.warn("[updates/apply] Could not write log:", err.message);
    });
  });

  // رد فوري — التحديث يعمل في الخلفية
  res.json({
    started: true,
    message: "بدأ تطبيق التحديث. سيتم إعادة تشغيل السيرفر تلقائياً.",
    note: "قد تفقد الاتصال لبضع ثوانٍ أثناء إعادة التشغيل.",
  });
});

// ─── سجل التحديثات ──────────────────────────────────────────────────────────

router.get("/log", requireAuth, async (req: Request, res: Response) => {
  // سجل التحديثات متاح للمدير فقط (يحتوي على مخرجات الأوامر)
  const userId = req.user?.userId;
  const userRow = await dbQuery(`SELECT role FROM users WHERE id = $1`, [userId]).catch(
    () => null
  );
  if (userRow?.rows[0]?.role !== "admin") {
    return res.status(403).json({ error: "الوصول للمدير فقط" });
  }

  try {
    const result = await dbQuery(
      `SELECT id, version, status, applied_by, applied_at FROM update_log ORDER BY applied_at DESC LIMIT 20`
    );
    res.json({ logs: result.rows });
  } catch {
    // الجدول لم يُنشأ بعد — طبيعي في أول تشغيل
    res.json({ logs: [] });
  }
});

export default router;
