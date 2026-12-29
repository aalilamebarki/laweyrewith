import { Router } from "express";
import { dbQuery } from "../lib/neonDb.js";
import { requireAuth, requireManager } from "../middleware/auth.js";
import pg from "pg";

const router = Router();

const LICENSE_VALIDATION_URL = process.env.LICENSE_VALIDATION_URL || null;

function validateLicenseFormat(key: string): boolean {
  return /^MHMT-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/i.test(key.trim());
}

function generateOfflineExpiry(): string {
  const d = new Date();
  d.setFullYear(d.getFullYear() + 1);
  return d.toISOString();
}

router.post("/activate", requireAuth, requireManager, async (req, res) => {
  const { license_key, holder_name } = req.body;
  if (!license_key) return res.status(400).json({ error: "license_key مطلوب" });

  const key = license_key.trim().toUpperCase();

  if (!validateLicenseFormat(key)) {
    return res.status(422).json({
      error: "صيغة الكود غير صحيحة. الصيغة الصحيحة: MHMT-XXXX-XXXX-XXXX",
    });
  }

  let licenseData: {
    status: string;
    plan: string;
    expires_at: string;
    features: string[];
    holder_name?: string;
  };

  if (LICENSE_VALIDATION_URL) {
    try {
      const response = await fetch(`${LICENSE_VALIDATION_URL}/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        const err = await response.json().catch(() => ({}));
        return res
          .status(402)
          .json({ error: err.error || "الترخيص غير صالح أو منتهي الصلاحية" });
      }
      licenseData = await response.json();
    } catch {
      return res
        .status(503)
        .json({ error: "تعذر الوصول إلى خادم التحقق. تحقق من الاتصال." });
    }
  } else {
    licenseData = {
      status: "active",
      plan: "professional",
      expires_at: generateOfflineExpiry(),
      features: ["cases", "clients", "billing", "ai", "reports", "documents"],
      holder_name: holder_name || "",
    };
  }

  await dbQuery(
    `INSERT INTO license_keys (key, status, plan, holder_name, expires_at, features, activated_at, last_checked_at)
     VALUES ($1,$2,$3,$4,$5,$6,now(),now())
     ON CONFLICT (key) DO UPDATE
       SET status=$2, plan=$3, holder_name=$4, expires_at=$5, features=$6,
           activated_at=now(), last_checked_at=now()`,
    [
      key,
      licenseData.status,
      licenseData.plan,
      licenseData.holder_name || holder_name || "",
      licenseData.expires_at,
      JSON.stringify(licenseData.features),
    ]
  );

  res.json({
    success: true,
    license: {
      plan: licenseData.plan,
      expires_at: licenseData.expires_at,
      features: licenseData.features,
      key_preview: key.substring(0, 9) + "***",
    },
  });
});

router.get("/status", async (_req, res) => {
  try {
    const r = await dbQuery(
      `SELECT * FROM license_keys WHERE status='active' ORDER BY activated_at DESC LIMIT 1`
    );
    if (r.rows.length === 0) {
      return res.json({ active: false, message: "لا يوجد ترخيص مفعل" });
    }
    const lic = r.rows[0];
    const expired = lic.expires_at && new Date(lic.expires_at) < new Date();
    if (expired) {
      return res.json({
        active: false,
        message: "انتهت صلاحية الترخيص",
        expires_at: lic.expires_at,
      });
    }
    const daysLeft = lic.expires_at
      ? Math.max(
          0,
          Math.ceil(
            (new Date(lic.expires_at).getTime() - Date.now()) /
              (1000 * 60 * 60 * 24)
          )
        )
      : null;

    await dbQuery(
      `UPDATE license_keys SET last_checked_at=now() WHERE id=$1`,
      [lic.id]
    );

    res.json({
      active: true,
      plan: lic.plan,
      holder_name: lic.holder_name,
      expires_at: lic.expires_at,
      days_left: daysLeft,
      key_preview: lic.key.substring(0, 9) + "***",
      features: lic.features,
    });
  } catch (err: any) {
    res.status(500).json({ error: "خطأ في جلب حالة الترخيص" });
  }
});

router.post("/test-db", requireAuth, requireManager, async (req, res) => {
  const { database_url } = req.body;
  if (!database_url)
    return res.status(400).json({ error: "database_url مطلوب" });

  const { Pool } = pg;
  const pool = new Pool({
    connectionString: database_url,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 6000,
    max: 1,
  });

  try {
    const result = await pool.query(
      "SELECT version() as ver, current_database() as db"
    );
    await pool.end();
    const info = result.rows[0];
    res.json({
      success: true,
      message: "تم الاتصال بقاعدة البيانات بنجاح",
      database: info.db,
      version: info.ver?.split(" ").slice(0, 2).join(" "),
    });
  } catch (err: any) {
    await pool.end().catch(() => {});
    res.status(400).json({
      success: false,
      error: err.message?.split("\n")[0] || "فشل الاتصال",
    });
  }
});

router.delete("/deactivate", requireAuth, requireManager, async (req, res) => {
  try {
    await dbQuery(`UPDATE license_keys SET status='inactive'`);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: "خطأ في إلغاء الترخيص" });
  }
});

export default router;
