import { Router, Request, Response } from "express";
import { exec } from "child_process";
import { promisify } from "util";

const router = Router();
const execAsync = promisify(exec);

// ══════════════════════════════════════════════════════════════
// POST /api/admin/deploy  — سحب النسخة الجديدة من GitHub
// محمي بـ DEPLOY_SECRET في متغيرات البيئة
// ══════════════════════════════════════════════════════════════
router.post("/deploy", async (req: Request, res: Response) => {
  const DEPLOY_SECRET = process.env.DEPLOY_SECRET;

  // إذا لم يُضبط المفتاح السري → الميزة معطّلة
  if (!DEPLOY_SECRET) {
    return res.status(503).json({
      error: "ميزة التحديث غير مفعّلة — يرجى ضبط DEPLOY_SECRET في متغيرات البيئة",
    });
  }

  const { secret } = req.body || {};

  if (!secret || secret !== DEPLOY_SECRET) {
    return res.status(401).json({ error: "كلمة السر غير صحيحة" });
  }

  const log: string[] = [];

  try {
    // ❶ سحب الكود الجديد من GitHub
    const { stdout: pullOut, stderr: pullErr } = await execAsync(
      "git pull origin main 2>&1",
      { cwd: process.cwd(), timeout: 60_000 }
    );
    const pullOutput = pullOut || pullErr || "";
    log.push(`git pull:\n${pullOutput.trim()}`);

    const alreadyUpToDate = pullOutput.includes("Already up to date");

    if (alreadyUpToDate) {
      return res.json({
        status: "up_to_date",
        message: "المشروع محدَّث بالفعل — لا توجد تغييرات جديدة في GitHub",
        log,
      });
    }

    // ❷ تثبيت حزم Node إذا تغيّر package.json
    try {
      const { stdout: npmOut } = await execAsync(
        "npm install --production --silent 2>&1",
        { cwd: process.cwd(), timeout: 120_000 }
      );
      log.push(`npm install:\n${npmOut.trim() || "تم"}`);
    } catch (e: any) {
      log.push(`npm install (تحذير): ${e.message}`);
    }

    // ❸ تثبيت حزم Python إذا تغيّر requirements.txt
    try {
      const { stdout: pipOut } = await execAsync(
        "pip install -r scraper/requirements.txt -q 2>&1",
        { cwd: process.cwd(), timeout: 120_000 }
      );
      log.push(`pip install:\n${pipOut.trim() || "تم"}`);
    } catch (e: any) {
      log.push(`pip install (تحذير): ${e.message}`);
    }

    // ❹ إعادة تشغيل الخدمات عبر PM2 إن كان متاحاً
    let restarted = false;
    try {
      await execAsync("pm2 restart all 2>&1", { timeout: 30_000 });
      log.push("pm2: تم إعادة تشغيل جميع الخدمات");
      restarted = true;
    } catch {
      log.push("pm2: غير متاح — يرجى إعادة تشغيل الخادم يدوياً أو عبر لوحة التحكم");
    }

    return res.json({
      status: "updated",
      message: restarted
        ? "✅ تم تحديث النسخة وإعادة تشغيل الخدمات"
        : "✅ تم سحب الكود الجديد — يرجى إعادة تشغيل الخادم لتطبيق التغييرات",
      restarted,
      log,
    });
  } catch (err: any) {
    log.push(`خطأ: ${err.message}`);
    return res.status(500).json({ error: err.message, log });
  }
});

// GET /api/admin/deploy/status — فحص الحالة الحالية
router.get("/deploy/status", async (_req: Request, res: Response) => {
  try {
    const { stdout: hashOut } = await execAsync("git rev-parse --short HEAD 2>&1", {
      cwd: process.cwd(), timeout: 10_000,
    });
    const { stdout: logOut } = await execAsync(
      "git log -1 --format='%s | %ar' 2>&1",
      { cwd: process.cwd(), timeout: 10_000 }
    );
    const { stdout: branchOut } = await execAsync("git branch --show-current 2>&1", {
      cwd: process.cwd(), timeout: 10_000,
    });
    return res.json({
      commit: hashOut.trim(),
      branch: branchOut.trim(),
      last_commit: logOut.trim().replace(/'/g, ""),
      deploy_enabled: !!process.env.DEPLOY_SECRET,
    });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
