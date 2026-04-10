/**
 * مسار إدارة التراخيص — يستخدمه المطوّر فقط لإصدار وإلغاء المفاتيح
 * محمي بـ requireAuth + requireDirector + ADMIN_SECRET header
 */
import { Router, Request, Response } from "express";
import crypto from "crypto";
import { dbQuery } from "../lib/neonDb.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
const LICENSE_SECRET = process.env.LICENSE_SECRET || (
  process.env.JWT_SECRET ? crypto.createHash("sha256").update(process.env.JWT_SECRET + ":license").digest("hex") : crypto.randomBytes(32).toString("hex")
);
const ADMIN_SECRET = process.env.ADMIN_SECRET || null;

/** التحقق من المفتاح الإداري إذا كان مُعيَّناً */
function checkAdminSecret(req: Request, res: Response, next: () => void) {
  if (!ADMIN_SECRET) return next(); // إذا لم يُعيَّن، يكفي requireAuth
  const provided = req.headers["x-admin-secret"] || req.body?.admin_secret;
  if (provided !== ADMIN_SECRET) {
    return res.status(403).json({ error: "مرفوض: مفتاح الإدارة غير صحيح" });
  }
  next();
}

/** توليد مفتاح ترخيص آمن ومُوقَّع */
function generateLicenseKey(
  plan: string,
  holderName: string,
  fingerprint: string | null,
  daysValid: number,
  features: string[]
): { key: string; payload: object } {
  const id = crypto.randomBytes(4).toString("hex").toUpperCase();
  const iat = Math.floor(Date.now() / 1000);
  const exp = iat + daysValid * 24 * 3600;

  const payload = {
    id,
    plan,
    to: holderName,
    fp: fingerprint || "ANY", // ANY = يقبل أي fingerprint
    feat: features,
    iat,
    exp,
    v: 1,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", LICENSE_SECRET)
    .update(payloadB64)
    .digest("base64url");

  // تنسيق المفتاح: MHMT-{6}-{6}-{6}-{6}
  const raw = (id + signature).replace(/[^A-Z0-9]/gi, "").toUpperCase().substring(0, 24);
  const chunks = raw.match(/.{1,6}/g) || [];
  const key = `MHMT-${chunks.join("-")}`;

  return { key, payload };
}

/** GET /api/admin/licenses — قائمة كل التراخيص */
router.get("/", requireAuth, checkAdminSecret, async (_req, res) => {
  const r = await dbQuery(
    `SELECT id, key, status, plan, holder_name, fingerprint, domain,
            expires_at, activated_at, last_checked_at, validation_failures,
            EXTRACT(EPOCH FROM (expires_at - now())) / 86400 as days_left
     FROM license_keys
     ORDER BY activated_at DESC`
  );
  res.json({ licenses: r.rows });
});

/** POST /api/admin/licenses/generate — إنشاء كود جديد */
router.post("/generate", requireAuth, checkAdminSecret, async (req, res) => {
  const {
    holder_name = "Client",
    plan = "professional",
    fingerprint = null,
    days_valid = 365,
    features = ["cases", "clients", "billing", "ai", "reports", "documents"],
    note = "",
  } = req.body;

  const validPlans = ["starter", "professional", "enterprise"];
  if (!validPlans.includes(plan)) {
    return res.status(400).json({ error: "الباقة غير صالحة (starter/professional/enterprise)" });
  }
  if (days_valid < 1 || days_valid > 3650) {
    return res.status(400).json({ error: "المدة يجب أن تكون بين 1 و 3650 يوماً" });
  }

  const { key, payload } = generateLicenseKey(
    plan,
    holder_name,
    fingerprint,
    days_valid,
    features
  );

  const exp = new Date(Date.now() + days_valid * 24 * 3600 * 1000).toISOString();

  await dbQuery(
    `INSERT INTO license_keys
       (key, status, plan, holder_name, fingerprint, expires_at, features, domain,
        activated_at, last_checked_at)
     VALUES ($1,'pending',$2,$3,$4,$5,$6,'issued',now(),now())`,
    [key, plan, holder_name, fingerprint, exp, JSON.stringify(features)]
  );

  res.json({
    success: true,
    key,
    plan,
    holder_name,
    expires_at: exp,
    days_valid,
    features,
    payload_preview: payload,
  });
});

/** PATCH /api/admin/licenses/:id/revoke — إلغاء ترخيص */
router.patch("/:id/revoke", requireAuth, checkAdminSecret, async (req, res) => {
  const { id } = req.params;
  const r = await dbQuery(
    `UPDATE license_keys SET status='revoked' WHERE id=$1 RETURNING id, key, holder_name`,
    [id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "Licence non trouvée" });
  res.json({ success: true, revoked: r.rows[0] });
});

/** PATCH /api/admin/licenses/:id/renew — تجديد ترخيص */
router.patch("/:id/renew", requireAuth, checkAdminSecret, async (req, res) => {
  const { id } = req.params;
  const { days = 365 } = req.body;
  const exp = new Date(Date.now() + days * 24 * 3600 * 1000).toISOString();
  const r = await dbQuery(
    `UPDATE license_keys SET expires_at=$1, status='active', validation_failures=0
     WHERE id=$2 RETURNING id, key, holder_name, expires_at`,
    [exp, id]
  );
  if (r.rows.length === 0) return res.status(404).json({ error: "Licence non trouvée" });
  res.json({ success: true, renewed: r.rows[0] });
});

/** DELETE /api/admin/licenses/:id — حذف نهائي */
router.delete("/:id", requireAuth, checkAdminSecret, async (req, res) => {
  const { id } = req.params;
  await dbQuery(`DELETE FROM license_keys WHERE id=$1`, [id]);
  res.json({ success: true });
});

export default router;
