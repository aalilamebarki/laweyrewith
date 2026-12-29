import { Router } from "express";
import crypto from "crypto";
import bcrypt from "bcrypt";
import { dbQuery } from "../lib/neonDb.js";
import {
  getFingerprint,
  getOrCreateInstallId,
  isSystemSetup,
  markSetupComplete,
} from "../lib/installFingerprint.js";

const router = Router();

// Once setup is complete the wizard's write steps are closed: they create directors, offices and
// licenses, and init-db connects to any database URL it is given.
router.use(async (req, res, next) => {
  if (req.method === "GET") return next();
  try {
    if (await isSystemSetup()) return res.status(403).json({ error: "النظام مهيأ مسبقا / Déjà configuré" });
  } catch {
    return res.status(503).json({ error: "Database unavailable" });
  }
  next();
});

/** GET /api/setup/status — هل النظام مهيأ؟ */
router.get("/status", async (_req, res) => {
  try {
    const setup = await isSystemSetup();
    const fingerprint = await getFingerprint();
    const installId = await getOrCreateInstallId();

    // فحص وجود ترخيص نشط
    const licRes = await dbQuery(
      `SELECT status, plan, expires_at, days_left_calc
       FROM (
         SELECT status, plan, expires_at,
           GREATEST(0, EXTRACT(EPOCH FROM (expires_at - now())) / 86400)::int as days_left_calc
         FROM license_keys WHERE status='active'
         ORDER BY activated_at DESC LIMIT 1
       ) sub`
    );
    const hasLicense = licRes.rows.length > 0 && licRes.rows[0].status === "active";

    res.json({
      setup_complete: setup,
      has_license: hasLicense,
      license: hasLicense ? licRes.rows[0] : null,
      fingerprint_preview: fingerprint.substring(0, 8) + "...",
      install_id_preview: installId.substring(0, 8) + "...",
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/** GET /api/setup/fingerprint — الحصول على البصمة الكاملة لطلب الترخيص */
router.get("/fingerprint", async (_req, res) => {
  try {
    const fp = await getFingerprint();
    const id = await getOrCreateInstallId();
    res.json({ fingerprint: fp, install_id: id });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

/** POST /api/setup/init-db — تهيئة قاعدة البيانات وتشغيل المهاجرات */
router.post("/init-db", async (req, res) => {
  const { database_url } = req.body;

  // إذا أعطي DATABASE_URL مختلف، نختبره أولا
  const dbUrl = database_url || process.env.NEON_DATABASE_URL;
  if (!dbUrl) {
    return res.status(400).json({ error: "NEON_DATABASE_URL غير محدد" });
  }

  try {
    // اختبار الاتصال
    const { default: pg } = await import("pg");
    const testPool = new pg.Pool({
      connectionString: dbUrl,
      ssl: { rejectUnauthorized: false },
      connectionTimeoutMillis: 8000,
      max: 1,
    });
    await testPool.query("SELECT 1");
    await testPool.end();

    // التحقق من وجود الجداول الأساسية
    const tables = await dbQuery(
      `SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN ('auth_users','profiles','user_roles','offices','cases','clients')`
    );
    const tableCount = parseInt(tables.rows[0].count);

    res.json({
      success: true,
      tables_found: tableCount,
      message:
        tableCount >= 6
          ? "قاعدة البيانات مهيأة بالكامل"
          : `تم الاتصال — وجدت ${tableCount}/6 جداول أساسية`,
    });
  } catch (err: any) {
    res.status(400).json({
      success: false,
      error: err.message?.split("\n")[0] || "فشل الاتصال",
    });
  }
});

/** POST /api/setup/activate-license — تفعيل الترخيص مع ربط البصمة */
router.post("/activate-license", async (req, res) => {
  const { license_key, holder_name } = req.body;
  if (!license_key) return res.status(400).json({ error: "الكود مطلوب" });

  const key = license_key.trim().toUpperCase();
  const validPattern = /^MHMT-[A-Z0-9]{4,}-[A-Z0-9]{4,}-[A-Z0-9]{4,}/i;
  if (!validPattern.test(key)) {
    return res.status(422).json({
      error: "صيغة الكود غير صحيحة. الصيغة المطلوبة: MHMT-XXXX-XXXX-XXXX",
    });
  }

  const fingerprint = await getFingerprint();
  const validationUrl = process.env.LICENSE_VALIDATION_URL;

  let licenseData: {
    status: string;
    plan: string;
    expires_at: string;
    features: string[];
    holder_name: string;
    days_left?: number;
  };

  if (validationUrl) {
    // التحقق من السيرفر المركزي
    try {
      const response = await fetch(`${validationUrl}/v1/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key, fingerprint }),
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        return res.status(402).json({
          error: (err as any).error || "الترخيص غير صالح أو منتهي الصلاحية",
          code: "LICENSE_REJECTED",
        });
      }
      licenseData = await response.json();
    } catch (err: any) {
      if (err.name === "TimeoutError" || err.name === "AbortError") {
        return res.status(503).json({
          error:
            "تعذر الوصول إلى خادم التحقق. تحقق من اتصالك بالإنترنت.",
          code: "VALIDATION_TIMEOUT",
        });
      }
      return res.status(503).json({
        error: "فشل التواصل مع خادم التحقق",
        code: "VALIDATION_ERROR",
      });
    }
  } else {
    // وضع offline — الترخيص صالح بصيغة صحيحة
    const exp = new Date();
    exp.setFullYear(exp.getFullYear() + 1);
    licenseData = {
      status: "active",
      plan: "professional",
      expires_at: exp.toISOString(),
      features: ["cases", "clients", "billing", "ai", "reports", "documents"],
      holder_name: holder_name || "",
    };
  }

  // حفظ الترخيص مع ربطه بالبصمة
  await dbQuery(
    `INSERT INTO license_keys
       (key, status, plan, holder_name, expires_at, features, fingerprint,
        domain, activated_at, last_checked_at, last_validated_at, validation_failures)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,now(),now(),now(),0)
     ON CONFLICT (key) DO UPDATE
       SET status=$2, plan=$3, holder_name=$4, expires_at=$5, features=$6,
           fingerprint=$7, domain=$8, activated_at=now(),
           last_checked_at=now(), last_validated_at=now(), validation_failures=0`,
    [
      key,
      licenseData.status,
      licenseData.plan,
      licenseData.holder_name || holder_name || "",
      licenseData.expires_at,
      JSON.stringify(licenseData.features || []),
      fingerprint,
      process.env.PUBLIC_DOMAIN || "localhost",
    ]
  );

  res.json({ success: true, plan: licenseData.plan, expires_at: licenseData.expires_at });
});

/** POST /api/setup/create-admin — إنشاء حساب المدير */
router.post("/create-admin", async (req, res) => {
  const { email, password, full_name, office_name } = req.body;

  if (!email || !password || !full_name || !office_name) {
    return res.status(400).json({ error: "جميع الحقول مطلوبة" });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: "كلمة المرور يجب أن تكون 8 أحرف على الأقل" });
  }

  // التحقق من عدم وجود مسؤول مسبقا
  const existing = await dbQuery(
    `SELECT COUNT(*) FROM user_roles WHERE role = 'director'`
  );
  if (parseInt(existing.rows[0].count) > 0) {
    // نسمح بإعادة الإعداد فقط إذا كان setup_complete = false
    const setupDone = await isSystemSetup();
    if (setupDone) {
      return res.status(409).json({ error: "يوجد مسؤول مسبقا. أكمل الإعداد." });
    }
  }

  const hashed = await bcrypt.hash(password, 12);

  // إنشاء المكتب
  const officeRes = await dbQuery(
    `INSERT INTO offices (name) VALUES ($1)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [office_name]
  );

  let officeId: string;
  if (officeRes.rows.length > 0) {
    officeId = officeRes.rows[0].id;
  } else {
    const existing = await dbQuery(`SELECT id FROM offices LIMIT 1`);
    officeId = existing.rows[0]?.id;
  }

  // إنشاء المستخدم أو تحديثه
  const userRes = await dbQuery(
    `INSERT INTO auth_users (email, hashed_password, full_name)
     VALUES ($1,$2,$3)
     ON CONFLICT (email) DO UPDATE
       SET hashed_password=$2, full_name=$3
     RETURNING id`,
    [email.toLowerCase().trim(), hashed, full_name]
  );
  const userId = userRes.rows[0].id;

  // ربط profile
  await dbQuery(
    `INSERT INTO profiles (user_id, full_name, office_id)
     VALUES ($1,$2,$3)
     ON CONFLICT (user_id) DO UPDATE SET office_id=$3, full_name=$2`,
    [userId, full_name, officeId]
  );

  // منح دور مدير
  await dbQuery(
    `INSERT INTO user_roles (user_id, role, office_id)
     VALUES ($1,'director',$2)
     ON CONFLICT (user_id, role) DO UPDATE SET office_id=$2`,
    [userId, officeId]
  );

  // تحديث اسم المكتب في site_settings
  await dbQuery(
    `UPDATE site_settings SET office_name=$1 WHERE id=(SELECT id FROM site_settings LIMIT 1)`,
    [office_name]
  );

  res.json({ success: true, user_id: userId, office_id: officeId });
});

/** POST /api/setup/complete — إنهاء الإعداد */
router.post("/complete", async (_req, res) => {
  try {
    // التحقق من اكتمال المتطلبات
    const adminCheck = await dbQuery(
      `SELECT COUNT(*) FROM user_roles WHERE role='director'`
    );
    if (parseInt(adminCheck.rows[0].count) === 0) {
      return res.status(400).json({ error: "يجب إنشاء حساب المدير أولا" });
    }

    await markSetupComplete();
    res.json({ success: true, message: "تم إعداد النظام بنجاح! يمكنك الآن تسجيل الدخول." });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
