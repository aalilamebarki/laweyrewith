import { Router, type Request, type Response, type NextFunction } from "express";
import { dbQuery, dbSelect, dbSelectOne } from "../lib/neonDb.js";

const router = Router();

const PRIVILEGED_ROLES = new Set([
  "admin",
  "owner",
  "superadmin",
  "director",
  "partner",
]);

function requirePrivileged(req: Request, res: Response, next: NextFunction) {
  const role = (req.user as any)?.role;
  if (!role || !PRIVILEGED_ROLES.has(String(role).toLowerCase())) {
    return res.status(403).json({ error: "صلاحيات غير كافية لتعديل رموز الملفات" });
  }
  next();
}

/**
 * Single source of truth for the ~300 official case-type codes (رموز الملفات).
 * Front-end (web + mobile) reads from here instead of hardcoded TS maps.
 */

router.get("/case-type-codes", async (req, res) => {
  try {
    const { category, search, active } = req.query;
    const where: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (active !== "false") where.push(`is_active = TRUE`);
    if (category) { where.push(`category = $${idx++}`); params.push(category); }
    if (search) {
      where.push(`(code ILIKE $${idx} OR label_ar ILIKE $${idx} OR label_fr ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const rows = await dbSelect(
      `SELECT code, label_ar, label_fr, category, level, is_active
         FROM case_type_codes
         ${where.length ? "WHERE " + where.join(" AND ") : ""}
         ORDER BY code ASC`,
      params,
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/case-type-codes GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/case-type-codes/:code", async (req, res) => {
  try {
    const row = await dbSelectOne(
      `SELECT code, label_ar, label_fr, category, level, is_active
         FROM case_type_codes WHERE code = $1`,
      [req.params.code],
    );
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/case-type-codes/:code]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/case-type-codes", requirePrivileged, async (req, res) => {
  try {
    const { code, label_ar, label_fr, category, level, is_active } = req.body || {};
    if (!code || !/^\d{4}$/.test(String(code))) {
      return res.status(400).json({ error: "code (4 digits) required" });
    }
    if (!label_ar || !String(label_ar).trim()) {
      return res.status(400).json({ error: "label_ar required" });
    }
    const { rows } = await dbQuery(
      `INSERT INTO case_type_codes (code, label_ar, label_fr, category, level, is_active)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, TRUE))
       ON CONFLICT (code) DO UPDATE SET
         label_ar   = EXCLUDED.label_ar,
         label_fr   = EXCLUDED.label_fr,
         category   = EXCLUDED.category,
         level      = EXCLUDED.level,
         is_active  = EXCLUDED.is_active,
         updated_at = NOW()
       RETURNING code, label_ar, label_fr, category, level, is_active`,
      [String(code), String(label_ar).trim(), label_fr || null, category || null, level || null, is_active],
    );
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud/case-type-codes POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.patch("/case-type-codes/:code", requirePrivileged, async (req, res) => {
  try {
    const fields: string[] = [];
    const params: any[] = [];
    let idx = 1;
    for (const k of ["label_ar", "label_fr", "category", "level", "is_active"]) {
      if (k in (req.body || {})) {
        fields.push(`${k} = $${idx++}`);
        params.push((req.body as any)[k]);
      }
    }
    if (fields.length === 0) return res.status(400).json({ error: "No fields to update" });
    params.push(req.params.code);
    const { rows } = await dbQuery(
      `UPDATE case_type_codes SET ${fields.join(", ")}, updated_at = NOW()
        WHERE code = $${idx} RETURNING code, label_ar, label_fr, category, level, is_active`,
      params,
    );
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud/case-type-codes PATCH]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/case-type-codes/:code", requirePrivileged, async (req, res) => {
  try {
    // Soft-delete: keeps history & avoids breaking historical cases.
    const { rowCount } = await dbQuery(
      `UPDATE case_type_codes SET is_active = FALSE, updated_at = NOW() WHERE code = $1`,
      [req.params.code],
    );
    if (!rowCount) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud/case-type-codes DELETE]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
