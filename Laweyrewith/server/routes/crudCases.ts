import { Router } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete, dbQuery } from "../lib/neonDb.js";
import { enqueueCaseSync, isMahakimSyncHours, getNextBusinessMorning } from "../lib/mahakimScheduler.js";
import { normalizeMoroccanPhone, normalizeCIN, normalizeCaseNumberForStorage } from "../../src/lib/formatters.js";
import { inferCourtLevel } from "../../src/lib/court-mapping.js";

/** ابحث عن موكل مكرر للمستخدم بنفس الهاتف (E.164) أو نفس البطاقة الوطنية. */
async function findDuplicateClient(
  userId: string,
  phoneNorm: string | null,
  cin: string | null,
  excludeId?: string,
) {
  const conds: string[] = [`user_id = $1`];
  const params: any[] = [userId];
  let idx = 2;
  const ors: string[] = [];
  if (phoneNorm) { ors.push(`phone_normalized = $${idx++}`); params.push(phoneNorm); }
  const cinNorm = normalizeCIN(cin);
  if (cinNorm) {
    // Compare on the normalized form so "AB 12345" == "ab-12345" == "AB12345".
    ors.push(`UPPER(REGEXP_REPLACE(COALESCE(cin, ''), '[\\s\\-._/\\\\]', '', 'g')) = $${idx++}`);
    params.push(cinNorm);
  }
  if (ors.length === 0) return null;
  conds.push(`(${ors.join(" OR ")})`);
  if (excludeId) { conds.push(`id <> $${idx++}`); params.push(excludeId); }
  return await dbSelectOne(
    `SELECT id, full_name, phone, cin, address FROM clients WHERE ${conds.join(" AND ")} LIMIT 1`,
    params,
  );
}

const router = Router();

/**
 * Office-wide access (decision D-010): staff of an office see and edit the office's cases, clients and
 * sessions, not only the ones assigned to them. A "client" account, or a user with no office, keeps
 * the per-user scope. Deleting a case stays with its assignee or the director.
 */
const OFFICE_STAFF = new Set(["director", "partner", "clerk", "trainee", "procedures_clerk", "accountant", "admin"]);
function officeScope(req: any): string | null {
  const u = req.user;
  return u?.officeId && OFFICE_STAFF.has(u.role || "") ? u.officeId : null;
}

// Ensure case_saved_filters table exists (idempotent)
async function ensureSavedFiltersTable() {
  await dbQuery(`
    CREATE TABLE IF NOT EXISTS case_saved_filters (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id text NOT NULL,
      name text NOT NULL,
      filters jsonb NOT NULL DEFAULT '{}',
      created_at timestamptz DEFAULT now()
    )
  `, []);
}
ensureSavedFiltersTable().catch(e => console.error("[case_saved_filters] schema error:", e.message));

router.get("/cases/saved-filters", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { rows } = await dbQuery(
      `SELECT id, name, filters, created_at FROM case_saved_filters WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/cases/saved-filters GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/cases/saved-filters", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { name, filters } = req.body;
    if (!name || !filters) return res.status(400).json({ error: "name and filters required" });
    const { rows } = await dbQuery(
      `INSERT INTO case_saved_filters (user_id, name, filters) VALUES ($1, $2, $3) RETURNING id, name, filters, created_at`,
      [userId, String(name).slice(0, 100), JSON.stringify(filters)]
    );
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud/cases/saved-filters POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/cases/saved-filters/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    await dbQuery(
      `DELETE FROM case_saved_filters WHERE id = $1 AND user_id = $2`,
      [req.params.id, userId]
    );
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud/cases/saved-filters DELETE]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/cases/stats", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { rows } = await dbQuery(
      `SELECT status, COUNT(*)::int as count
       FROM cases
       WHERE (assigned_to = $1 OR ($2::uuid IS NOT NULL AND office_id = $2::uuid)) AND (is_archived IS NOT TRUE)
       GROUP BY status`,
      [userId, officeScope(req)]
    );
    const stats: Record<string, number> = { active: 0, pending: 0, appealed: 0, closed: 0 };
    for (const row of rows) {
      stats[row.status] = row.count;
    }
    res.json(stats);
  } catch (err: any) {
    console.error("[crud/cases/stats]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/cases", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const {
      status, client_id, search, page, pageSize, count,
      case_type, court, court_is_null, assigned_lawyer_id, category,
      date_from, date_to, sort_by, sort_order,
    } = req.query;
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;

    conditions.push(`(c.is_archived IS NOT TRUE)`);
    if (status) { conditions.push(`c.status = $${idx++}`); params.push(status); }
    if (client_id) { conditions.push(`c.client_id = $${idx++}`); params.push(client_id); }
    if (case_type) { conditions.push(`c.case_type = $${idx++}`); params.push(case_type); }
    if (court_is_null === 'true') { conditions.push(`c.court IS NULL`); }
    else if (court) { conditions.push(`c.court = $${idx++}`); params.push(court); }
    if (assigned_lawyer_id) { conditions.push(`c.assigned_to = $${idx++}`); params.push(assigned_lawyer_id); }
    if (category) { conditions.push(`c.case_category = $${idx++}`); params.push(category); }
    if (date_from) { conditions.push(`c.created_at >= $${idx++}`); params.push(date_from); }
    if (date_to) { conditions.push(`c.created_at <= $${idx++}`); params.push(date_to + 'T23:59:59.999Z'); }
    if (search) {
      conditions.push(`(c.title ILIKE $${idx} OR c.case_number ILIKE $${idx} OR cl.full_name ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const ALLOWED_SORT = ['created_at', 'title', 'case_number', 'court', 'status'];
    const sortCol = ALLOWED_SORT.includes(sort_by as string) ? (sort_by as string) : 'created_at';
    const sortDir = sort_order === 'asc' ? 'ASC' : 'DESC';
    const orderClause = `c.${sortCol} ${sortDir}`;

    const where = conditions.length ? "AND " + conditions.join(" AND ") : "";

    if (count === "exact" && page && pageSize) {
      const pg = parseInt(page as string, 10) || 1;
      const ps = Math.min(parseInt(pageSize as string, 10) || 20, 200);
      const offset = (pg - 1) * ps;

      const [{ rows }, countResult] = await Promise.all([
        dbQuery(
          `SELECT c.*, json_build_object('full_name', cl.full_name) as clients,
                  COALESCE(jc.joined_count, 0)::int AS joined_cases_count
           FROM cases c
           LEFT JOIN clients cl ON cl.id = c.client_id
           LEFT JOIN LATERAL (
             SELECT COUNT(*)::int AS joined_count FROM cases j WHERE j.joined_to_case_id = c.id AND (j.is_archived IS NOT TRUE)
           ) jc ON true
           WHERE (c.assigned_to = $${idx} OR ($${idx + 3}::uuid IS NOT NULL AND c.office_id = $${idx + 3}::uuid)) ${where}
           ORDER BY ${orderClause} LIMIT $${idx + 1} OFFSET $${idx + 2}`,
          [...params, userId, ps, offset, officeScope(req)]
        ),
        dbQuery(
          `SELECT COUNT(*)::int as total FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id
           WHERE (c.assigned_to = $${idx} OR ($${idx + 1}::uuid IS NOT NULL AND c.office_id = $${idx + 1}::uuid)) ${where}`,
          [...params, userId, officeScope(req)]
        ),
      ]);
      res.json({ data: rows, totalCount: countResult.rows[0]?.total ?? 0 });
    } else {
      const { rows } = await dbQuery(
        `SELECT c.*, json_build_object('full_name', cl.full_name) as clients,
                COALESCE(jc.joined_count, 0)::int AS joined_cases_count
         FROM cases c
         LEFT JOIN clients cl ON cl.id = c.client_id
         LEFT JOIN LATERAL (
           SELECT COUNT(*)::int AS joined_count FROM cases j WHERE j.joined_to_case_id = c.id AND (j.is_archived IS NOT TRUE)
         ) jc ON true
         WHERE (c.assigned_to = $${idx} OR ($${idx + 1}::uuid IS NOT NULL AND c.office_id = $${idx + 1}::uuid)) ${where}
         ORDER BY ${orderClause}`,
        [...params, userId, officeScope(req)]
      );
      res.json({ data: rows });
    }
  } catch (err: any) {
    console.error("[crud/cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/cases/by-court", async (req, res) => {
  try {
    const userId = req.user!.userId;

    const { rows: totalRow } = await dbQuery(
      `SELECT COUNT(*)::int AS total FROM cases WHERE (assigned_to = $1 OR ($2::uuid IS NOT NULL AND office_id = $2::uuid)) AND status = 'active' AND (is_archived IS NOT TRUE)`,
      [userId, officeScope(req)]
    );
    const totalActive = totalRow[0]?.total || 0;

    const { rows } = await dbQuery(
      `SELECT
         c.court,
         COUNT(*)::int AS case_count,
         MIN(ns.session_date) AS next_session_date
       FROM cases c
       LEFT JOIN LATERAL (
         SELECT cs.session_date
         FROM court_sessions cs
         WHERE cs.case_id = c.id AND cs.session_date >= CURRENT_DATE
         ORDER BY cs.session_date ASC
         LIMIT 1
       ) ns ON true
       WHERE (c.assigned_to = $1 OR ($2::uuid IS NOT NULL AND c.office_id = $2::uuid)) AND c.status = 'active' AND (c.is_archived IS NOT TRUE)
       GROUP BY c.court
       HAVING COUNT(*) >= 1
       ORDER BY case_count DESC`,
      [userId, officeScope(req)]
    );

    let typeBreakdown: Record<string, { case_type: string; count: number }[]> = {};

    if (totalActive > 100) {
      const { rows: typeRows } = await dbQuery(
        `SELECT
           c.court,
           COALESCE(c.case_type, 'أخرى') AS case_type,
           COUNT(*)::int AS type_count
         FROM cases c
         WHERE (c.assigned_to = $1 OR ($2::uuid IS NOT NULL AND c.office_id = $2::uuid)) AND c.status = 'active' AND (c.is_archived IS NOT TRUE)
         GROUP BY c.court, c.case_type
         ORDER BY c.court, type_count DESC`,
        [userId, officeScope(req)]
      );
      for (const r of typeRows as any[]) {
        const courtKey = r.court || '__none__';
        if (!typeBreakdown[courtKey]) typeBreakdown[courtKey] = [];
        typeBreakdown[courtKey].push({ case_type: r.case_type, count: r.type_count });
      }
    }

    const courtSummaries = rows.map((r: any) => ({
      court: r.court || null,
      case_count: r.case_count,
      next_session_date: r.next_session_date || null,
      type_breakdown: typeBreakdown[r.court || '__none__'] || [],
    }));

    res.json({ data: courtSummaries, total_active: totalActive, show_types: totalActive > 100 });
  } catch (err: any) {
    console.error("[crud/cases/by-court]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/cases/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(
      `SELECT c.*,
              json_build_object('full_name', cl.full_name, 'phone', cl.phone, 'email', cl.email, 'cin', cl.cin, 'address', cl.address) as clients,
              CASE WHEN c.linked_case_id IS NOT NULL THEN
                json_build_object('id', lc.id, 'case_number', lc.case_number, 'case_type', lc.case_type, 'court', lc.court, 'status', lc.status, 'title', lc.title)
              ELSE NULL END as linked_case
       FROM cases c
       LEFT JOIN clients cl ON cl.id = c.client_id
       LEFT JOIN cases lc ON lc.id = c.linked_case_id
       WHERE c.id = $1 AND (c.assigned_to = $2 OR ($3::uuid IS NOT NULL AND c.office_id = $3::uuid))`,
      [req.params.id, userId, officeScope(req)]
    );
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/cases/:id]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/cases", async (req, res) => {
  try {
    const userId = req.user!.userId;
    // one storage format "number/code/year" (the form sometimes sent "year/code/number"):
    // otherwise search, duplicate detection and Mahakim matching miss the same file
    if (typeof req.body.case_number === "string" && req.body.case_number.trim()) {
      req.body.case_number = normalizeCaseNumberForStorage(req.body.case_number);
    }
    if (req.body.client_id) {
      const cl = await dbSelectOne(
        `SELECT id FROM clients WHERE id = $1 AND (user_id = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`,
        [req.body.client_id, userId, officeScope(req)],
      );
      if (!cl) return res.status(403).json({ error: "Forbidden — client not owned" });
    }

    // ── منع تكرار رقم الملف في نفس المحكمة للمستخدم ──
    if (req.body.case_number && req.body.court) {
      const duplicate = await dbSelectOne(
        `SELECT id FROM cases WHERE (assigned_to = $1 OR ($4::uuid IS NOT NULL AND office_id = $4::uuid)) AND case_number = $2 AND court = $3`,
        [userId, req.body.case_number, req.body.court, officeScope(req)]
      );
      if (duplicate) {
        return res.status(409).json({
          error: `هذا الملف موجود فعلا في ${req.body.court} — رقم ${req.body.case_number}`,
        });
      }
    }

    // ── توليد المرجع الداخلي تلقائيا إن لم يدخل ──
    if (!req.body.internal_ref) {
      const year = new Date().getFullYear();
      const countRow = await dbSelectOne<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM cases WHERE (assigned_to = $1 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid)) AND EXTRACT(YEAR FROM created_at) = $2`,
        [userId, year, officeScope(req)]
      );
      const seq = ((countRow?.total ?? 0) + 1).toString().padStart(3, '0');
      req.body.internal_ref = `${seq}/${year}`;
    }

    const data = { ...req.body, assigned_to: userId, ...(req.user!.officeId ? { office_id: req.user!.officeId } : {}) };
    delete data.id;

    // ── ملء تلقائي ذكي: استنتاج درجة المحكمة من اسمها إن لم تحدد ──
    if (!data.court_level && data.court) {
      const inferred = inferCourtLevel(data.court);
      if (inferred) data.court_level = inferred;
    }

    const row = await dbInsert("cases", data);

    // ── جلب تلقائي عند تسجيل الملف (إذا كان رقم الملف موجودا) ──
    if (row?.id && row?.case_number) {
      const withinHours = isMahakimSyncHours();
      const scheduledAfter = withinHours ? null : getNextBusinessMorning();
      enqueueCaseSync(row.id, userId, row.case_number).catch(() => {});
      console.log(
        `[cases/create] ملف جديد ${row.case_number} — ` +
        (withinHours ? "جدول للمزامنة فورا" : `مجدل للمزامنة ${scheduledAfter?.toISOString()}`)
      );
    }

    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/cases POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/cases/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    // one storage format "number/code/year" (the form sometimes sent "year/code/number"):
    // otherwise search, duplicate detection and Mahakim matching miss the same file
    if (typeof req.body.case_number === "string" && req.body.case_number.trim()) {
      req.body.case_number = normalizeCaseNumberForStorage(req.body.case_number);
    }
    if (req.body.client_id) {
      const cl = await dbSelectOne(
        `SELECT id FROM clients WHERE id = $1 AND (user_id = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`,
        [req.body.client_id, userId, officeScope(req)],
      );
      if (!cl) return res.status(403).json({ error: "Forbidden — client not owned" });
    }

    // ── منع تكرار رقم الملف في نفس المحكمة (باستثناء الملف الحالي) ──
    if (req.body.case_number && req.body.court) {
      const duplicate = await dbSelectOne(
        `SELECT id FROM cases WHERE (assigned_to = $1 OR ($5::uuid IS NOT NULL AND office_id = $5::uuid)) AND case_number = $2 AND court = $3 AND id != $4`,
        [userId, req.body.case_number, req.body.court, req.params.id, officeScope(req)]
      );
      if (duplicate) {
        return res.status(409).json({
          error: `هذا الملف موجود فعلا في ${req.body.court} — رقم ${req.body.case_number}`,
        });
      }
    }

    const data = { ...req.body };
    delete data.id;
    delete data.assigned_to;

    // Auto-fill court level from court name if missing/blank.
    if (!data.court_level && data.court) {
      const inferred = inferCourtLevel(data.court);
      if (inferred) data.court_level = inferred;
    }

    const target = await dbSelectOne<any>(
      `SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`,
      [req.params.id, userId, officeScope(req)],
    );
    if (!target) return res.status(404).json({ error: "Not found" });
    const rows = await dbUpdate("cases", { id: req.params.id }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud/cases PUT]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/cases/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    // the assignee, or the director of the case's office
    let count = await dbDelete("cases", { id: req.params.id, assigned_to: userId });
    if (count === 0 && req.user!.role === "director" && req.user!.officeId) {
      count = await dbDelete("cases", { id: req.params.id, office_id: req.user!.officeId });
    }
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud/cases DELETE]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/clients", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { search, page, pageSize, count } = req.query;
    const conditions: string[] = [`(user_id = $1 OR ($2::uuid IS NOT NULL AND office_id = $2::uuid))`];
    const params: any[] = [userId, officeScope(req)];
    let idx = 3;

    if (search) {
      conditions.push(`(full_name ILIKE $${idx} OR phone ILIKE $${idx} OR email ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const where = conditions.join(" AND ");

    if (count === "exact" && page && pageSize) {
      const pg = parseInt(page as string, 10) || 1;
      const ps = Math.min(parseInt(pageSize as string, 10) || 20, 200);
      const offset = (pg - 1) * ps;

      const [{ rows }, countResult] = await Promise.all([
        dbQuery(
          `SELECT * FROM clients WHERE ${where} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
          [...params, ps, offset]
        ),
        dbQuery(`SELECT COUNT(*)::int as total FROM clients WHERE ${where}`, params),
      ]);
      res.json({ data: rows, totalCount: countResult.rows[0]?.total ?? 0 });
    } else {
      const rows = await dbSelect(`SELECT * FROM clients WHERE ${where} ORDER BY full_name`, params);
      res.json({ data: rows });
    }
  } catch (err: any) {
    console.error("[crud/clients]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

// Live duplicate check (used by quick-add dialogs across web + mobile).
// IMPORTANT: must be declared BEFORE "/clients/:id" so Express does not capture
// "check-duplicate" as an :id parameter.
router.get("/clients/check-duplicate", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const phoneNorm = normalizeMoroccanPhone(req.query.phone as string | undefined);
    const cin = (req.query.cin as string | undefined) || null;
    const excludeId = (req.query.exclude as string | undefined) || undefined;
    const existing = await findDuplicateClient(userId, phoneNorm, cin, excludeId);
    res.json({ duplicate: !!existing, existing_client: existing || null });
  } catch (err: any) {
    console.error("[crud/clients/check-duplicate]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/clients/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(
      `SELECT * FROM clients WHERE id = $1 AND (user_id = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`,
      [req.params.id, userId, officeScope(req)],
    );
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/clients", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body, user_id: userId, ...(req.user!.officeId ? { office_id: req.user!.officeId } : {}) };
    delete data.id;

    // Normalize phone to E.164 +212 and detect duplicates by phone OR CIN.
    const phoneNorm = normalizeMoroccanPhone(data.phone);
    if (phoneNorm) data.phone_normalized = phoneNorm;
    const existing = await findDuplicateClient(userId, phoneNorm, data.cin || null);
    if (existing) {
      return res.status(409).json({
        error: `موكل بنفس ${phoneNorm && existing.phone ? "الهاتف" : "البطاقة الوطنية"} موجود فعلا: ${existing.full_name}`,
        existing_client: existing,
      });
    }

    const row = await dbInsert("clients", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/clients POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/clients/bulk-assign", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: "ids required" });
    const placeholders = ids.map((_: any, i: number) => `$${i + 2}`).join(",");
    await dbQuery(
      `UPDATE clients SET user_id = $1 WHERE id IN (${placeholders}) AND user_id IS NULL`,
      [userId, ...ids]
    );
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/clients/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;

    // Re-normalize phone & re-check duplicates against other clients of same user.
    if ("phone" in data) {
      const phoneNorm = normalizeMoroccanPhone(data.phone);
      data.phone_normalized = phoneNorm; // may be null — that's fine
      const existing = await findDuplicateClient(userId, phoneNorm, data.cin || null, req.params.id);
      if (existing) {
        return res.status(409).json({
          error: `موكل آخر بنفس ${phoneNorm && existing.phone ? "الهاتف" : "البطاقة الوطنية"} موجود: ${existing.full_name}`,
          existing_client: existing,
        });
      }
    } else if (data.cin) {
      const existing = await findDuplicateClient(userId, null, data.cin, req.params.id);
      if (existing) {
        return res.status(409).json({
          error: `موكل آخر بنفس البطاقة الوطنية موجود: ${existing.full_name}`,
          existing_client: existing,
        });
      }
    }

    const rows = await dbUpdate("clients", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud/clients PUT]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/clients/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("clients", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/court-sessions", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { date, search, page, pageSize, count, case_id } = req.query;
    // الجلسات مرتبطة بالملفات — يجب أن يراها مالك الملف حتى لو أنشئت من السكدلر بـ user_id آخر (مثلا UUID صفري)
    const conditions: string[] = [`(cs.user_id = $1 OR EXISTS (SELECT 1 FROM cases ck WHERE ck.id = cs.case_id AND (ck.assigned_to = $1 OR ($2::uuid IS NOT NULL AND ck.office_id = $2::uuid))))`];
    const params: any[] = [userId, officeScope(req)];
    let idx = 3;

    if (case_id) { conditions.push(`cs.case_id = $${idx++}`); params.push(case_id); }
    const { case_ids } = req.query;
    if (case_ids) {
      const ids = Array.isArray(case_ids) ? case_ids as string[] : (case_ids as string).split(",");
      if (ids.length > 0) {
        const placeholders = ids.map((_: string, i: number) => `$${idx + i}`).join(",");
        conditions.push(`cs.case_id IN (${placeholders})`);
        params.push(...ids);
        idx += ids.length;
      }
    }
    if (date) { conditions.push(`cs.session_date = $${idx++}`); params.push(date); }
    const { from_date } = req.query;
    if (from_date) { conditions.push(`(cs.session_date >= $${idx++} OR cs.session_date IS NULL)`); params.push(from_date); }

    if (search) {
      const { rows: matchCases } = await dbQuery(
        `SELECT id FROM cases WHERE (assigned_to = $1 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid)) AND (title ILIKE $2 OR court ILIKE $2)`,
        [userId, `%${search}%`, officeScope(req)]
      );
      const caseIds = matchCases.map((r: any) => r.id);
      let orParts = `cs.required_action ILIKE $${idx} OR cs.court_room ILIKE $${idx}`;
      params.push(`%${search}%`);
      idx++;
      if (caseIds.length > 0) {
        const placeholders = caseIds.map((_: any, i: number) => `$${idx + i}`).join(",");
        orParts += ` OR cs.case_id IN (${placeholders})`;
        params.push(...caseIds);
        idx += caseIds.length;
      }
      conditions.push(`(${orParts})`);
    }

    const where = conditions.join(" AND ");
    const joinSql = `
      SELECT cs.*,
        json_build_object(
          'title', ca.title, 'case_number', ca.case_number, 'court', ca.court,
          'opposing_party', ca.opposing_party,
          'clients', CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name) ELSE NULL END
        ) as cases
      FROM court_sessions cs
      LEFT JOIN cases ca ON ca.id = cs.case_id
      LEFT JOIN clients cl ON cl.id = ca.client_id
      WHERE ${where}`;

    if (count === "exact" && page && pageSize) {
      const pg = parseInt(page as string, 10) || 1;
      const ps = Math.min(parseInt(pageSize as string, 10) || 20, 200);
      const offset = (pg - 1) * ps;

      const [{ rows }, countResult] = await Promise.all([
        dbQuery(
          `${joinSql} ORDER BY cs.session_date ASC, cs.session_time ASC NULLS FIRST LIMIT $${idx} OFFSET $${idx + 1}`,
          [...params, ps, offset]
        ),
        dbQuery(`SELECT COUNT(*)::int as total FROM court_sessions cs WHERE ${where}`, params),
      ]);
      res.json({ data: rows, totalCount: countResult.rows[0]?.total ?? 0 });
    } else {
      const { rows } = await dbQuery(`${joinSql} ORDER BY cs.session_date ASC`, params);
      res.json({ data: rows });
    }
  } catch (err: any) {
    console.error("[crud/court-sessions]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/court-sessions/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(
      `SELECT cs.*,
        json_build_object(
          'title', ca.title, 'case_number', ca.case_number, 'court', ca.court,
          'opposing_party', ca.opposing_party,
          'clients', CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name) ELSE NULL END
        ) as cases
      FROM court_sessions cs
      LEFT JOIN cases ca ON ca.id = cs.case_id
      LEFT JOIN clients cl ON cl.id = ca.client_id
      WHERE cs.id = $1 AND (cs.user_id = $2 OR ca.assigned_to = $2 OR ($3::uuid IS NOT NULL AND ca.office_id = $3::uuid))`,
      [req.params.id, userId, officeScope(req)]
    );
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/court-sessions", async (req, res) => {
  try {
    const userId = req.user!.userId;
    if (req.body.case_id) {
      const ca = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`, [req.body.case_id, userId, officeScope(req)]);
      if (!ca) return res.status(403).json({ error: "Forbidden — case not owned" });
    }
    const data = { ...req.body, user_id: userId, ...(req.user!.officeId ? { office_id: req.user!.officeId } : {}) };
    delete data.id;
    const row = await dbInsert("court_sessions", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/court-sessions POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/court-sessions/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    if (req.body.case_id) {
      const ca = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`, [req.body.case_id, userId, officeScope(req)]);
      if (!ca) return res.status(403).json({ error: "Forbidden — case not owned" });
    }
    // التحقق من الملكية: إما أن الجلسة باسم المستخدم، أو أن الملف المرتبط مملوك له
    const owned = await dbSelectOne(
      `SELECT cs.id FROM court_sessions cs
       LEFT JOIN cases ca ON ca.id = cs.case_id
       WHERE cs.id = $1 AND (cs.user_id = $2 OR ca.assigned_to = $2 OR ($3::uuid IS NOT NULL AND ca.office_id = $3::uuid))`,
      [req.params.id, userId, officeScope(req)]
    );
    if (!owned) return res.status(404).json({ error: "Not found" });
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    const rows = await dbUpdate("court_sessions", { id: req.params.id }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/court-sessions/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const owned = await dbSelectOne(
      `SELECT cs.id FROM court_sessions cs
       LEFT JOIN cases ca ON ca.id = cs.case_id
       WHERE cs.id = $1 AND (cs.user_id = $2 OR ca.assigned_to = $2 OR ($3::uuid IS NOT NULL AND ca.office_id = $3::uuid))`,
      [req.params.id, userId, officeScope(req)]
    );
    if (!owned) return res.status(404).json({ error: "Not found" });
    const count = await dbDelete("court_sessions", { id: req.params.id });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/case-opponents", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { case_id } = req.query;
    if (!case_id) return res.status(400).json({ error: "case_id required" });
    const ownerCheck = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`, [case_id, userId, officeScope(req)]);
    if (!ownerCheck) return res.status(403).json({ error: "Forbidden" });
    const rows = await dbSelect(`SELECT * FROM case_opponents WHERE case_id = $1 ORDER BY sort_order`, [case_id]);
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/case-opponents", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const body = req.body;
    if (Array.isArray(body)) {
      if (body.length === 0) return res.json({ data: [] });
      const caseId = body[0].case_id;
      if (!caseId) return res.status(400).json({ error: "case_id required" });
      const allSameCaseId = body.every((item: any) => item.case_id === caseId);
      if (!allSameCaseId) return res.status(400).json({ error: "All items must have the same case_id" });
      const ownerCheck = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`, [caseId, userId, officeScope(req)]);
      if (!ownerCheck) return res.status(403).json({ error: "Forbidden" });
      const results = [];
      for (const item of body) {
        const d = { ...item, case_id: caseId };
        delete d.id;
        results.push(await dbInsert("case_opponents", d));
      }
      res.json({ data: results });
    } else {
      const ownerCheck = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`, [body.case_id, userId, officeScope(req)]);
      if (!ownerCheck) return res.status(403).json({ error: "Forbidden" });
      const data = { ...body };
      delete data.id;
      const row = await dbInsert("case_opponents", data);
      res.json({ data: row });
    }
  } catch (err: any) {
    console.error("[crud/case-opponents POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

// ═══════════════════════════════════════════════════════════════════════════════
// تطبيع الاسم العربي — مطابق للمنطق في CaseParties.tsx
// ═══════════════════════════════════════════════════════════════════════════════
function normalizeAr(s: string): string {
  let t = (s || '')
    .normalize('NFKC')
    .replace(/[\u064B-\u065F\u0640\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/gu, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    .replace(/[\u0649\u0620\u06CC]/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/[\u0624\u0626]/g, '')
    .replace(/\u0621/g, '')
    .trim()
    .toLowerCase();
  for (const p of ['بنت', 'بن', 'ابن', 'ابو', 'ابي', 'ام']) {
    t = t.replace(new RegExp(`${p}(?=[\\u0600-\\u06FF])`, 'g'), `${p} `);
  }
  return t.replace(/\s+/g, ' ').trim();
}

// ═══════════════════════════════════════════════════════════════════════════════
// ربط مجموعة أطراف كموكلين مع إنشاء سجلات في جدول clients تلقائيا
// مع منع التكرار داخل الملف وداخل جدول الموكلين
// ═══════════════════════════════════════════════════════════════════════════════
router.put("/case-opponents/batch-link-clients", async (req, res) => {
  try {
    // 1. اختبار الاتصال بقاعدة البيانات
    await dbQuery("SELECT 1");

    const userId = req.user!.userId;
    const { ids, case_id } = req.body;

    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: "ids required" });
    if (!case_id) return res.status(400).json({ error: "case_id required" });

    // 2. التحقق من ملكية الملف
    const caseRow = await dbSelectOne(
      `SELECT id, client_id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`,
      [case_id, userId, officeScope(req)]
    );
    if (!caseRow) return res.status(403).json({ error: "Forbidden" });

    // 3. التحقق من أن الأطراف تنتمي لهذا الملف
    const ownerCheck = await dbQuery(
      `SELECT id FROM case_opponents WHERE id = ANY($1::uuid[]) AND case_id = $2`,
      [ids, case_id]
    );
    if (ownerCheck.rows.length !== ids.length) return res.status(403).json({ error: "بعض الأطراف لا تنتمي لهذا الملف" });

    // 4. جلب الأطراف المحددة
    const selectedResult = await dbQuery(
      `SELECT id, name, phone, address, party_type, lawyer_role FROM case_opponents WHERE id = ANY($1::uuid[])`,
      [ids]
    );
    const selected = selectedResult.rows;

    // 5. جلب الموكلين الموجودين في الملف (للكشف عن التكرار)
    const existingClientsResult = await dbQuery(
      `SELECT id, name FROM case_opponents WHERE case_id = $1 AND lawyer_role = 'client'`,
      [case_id]
    );
    const existingInCase = existingClientsResult.rows as { id: string; name: string }[];

    // 6. جلب قاعدة الموكلين للمستخدم (للمطابقة ومنع تكرار الإنشاء)
    const userClientsResult = await dbQuery(
      `SELECT id, full_name, phone, address FROM clients WHERE user_id = $1`,
      [userId]
    );
    const userClients = userClientsResult.rows as { id: string; full_name: string; phone: string | null; address: string | null }[];

    // 7. معالجة كل طرف بذكاء
    const stats = { assigned: 0, skipped: 0, created_clients: 0, linked_clients: 0, skipped_names: [] as string[] };
    let firstClientId: string | null = caseRow.client_id as string | null;

    for (const party of selected) {
      const norm = normalizeAr(party.name);

      // منع التكرار: هل يوجد موكل آخر (ليس نفسه) بنفس الاسم المطبع في الملف؟
      const alreadyClientInCase = existingInCase.some(ec => ec.id !== party.id && normalizeAr(ec.name) === norm);
      if (alreadyClientInCase) {
        stats.skipped++;
        stats.skipped_names.push(party.name);
        continue;
      }

      // مطابقة موكل موجود في قاعدة البيانات
      let clientId: string;
      const matched = userClients.find(c => normalizeAr(c.full_name) === norm);

      if (matched) {
        clientId = matched.id;
        stats.linked_clients++;
      } else {
        // إنشاء سجل موكل جديد
        const newClient = await dbInsert("clients", {
          full_name: party.name.trim(),
          phone: party.phone || null,
          address: party.address || null,
          user_id: userId,
        });
        clientId = newClient.id;
        stats.created_clients++;
        // إضافته لمصفوفة المحلية لمنع إنشاء مكرر في نفس الدفعة
        userClients.push({ id: clientId, full_name: party.name, phone: party.phone, address: party.address });
      }

      // تحديث الطرف: تعيين lawyer_role
      await dbQuery(
        `UPDATE case_opponents SET lawyer_role = 'client' WHERE id = $1`,
        [party.id]
      );

      // إضافة للقائمة المحلية لمنع التكرار في نفس الدفعة
      existingInCase.push({ id: party.id, name: party.name });

      if (!firstClientId) firstClientId = clientId;
      stats.assigned++;
    }

    // 8. تحديث client_id في الملف إذا لم يكن محددا
    if (firstClientId && !caseRow.client_id) {
      await dbQuery(`UPDATE cases SET client_id = $1 WHERE id = $2`, [firstClientId, case_id]);
    }

    // 9. حساب وتحديث الخصم في الملف
    const allPartiesResult = await dbQuery(
      `SELECT id, name, party_type, lawyer_role FROM case_opponents WHERE case_id = $1 ORDER BY sort_order`,
      [case_id]
    );
    const allParties = allPartiesResult.rows;
    const clientParty = allParties.find(p => p.lawyer_role === 'client');
    if (clientParty) {
      const opposingType = clientParty.party_type === 'plaintiff' ? 'defendant' : 'plaintiff';
      const opponents = allParties.filter(p => p.party_type === opposingType && p.name?.trim());
      if (opponents.length > 0) {
        const first = opponents[0].name.trim();
        const label = opponents.length === 1 ? first : `${first.split(' ').slice(0, 2).join(' ')} ومن معهم`;
        await dbQuery(
          `UPDATE cases SET opposing_party = $1 WHERE id = $2 AND (opposing_party IS NULL OR opposing_party = '')`,
          [label, case_id]
        );
      }
    }

    console.log(`[batch-link-clients] ملف ${case_id}: ${stats.assigned} موكل، ${stats.created_clients} سجل جديد، ${stats.linked_clients} مرتبط، ${stats.skipped} مكرر`);
    res.json({ success: true, ...stats });
  } catch (err: any) {
    console.error("[batch-link-clients] خطأ:", err.message);
    res.status(500).json({ error: "Internal error: " + err.message });
  }
});

router.put("/case-opponents/batch-role", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { ids, lawyer_role } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: "ids required" });
    const validRoles = ['client', 'opponent', 'joined_party_by_lawyer', null];
    if (!validRoles.includes(lawyer_role)) return res.status(400).json({ error: "Invalid lawyer_role" });
    const placeholders = ids.map((_, i) => `$${i + 2}`).join(',');
    const ownerCheck = await dbQuery(
      `SELECT co.id FROM case_opponents co JOIN cases c ON c.id = co.case_id WHERE co.id IN (${placeholders}) AND c.assigned_to = $1`,
      [userId, ...ids]
    );
    if (ownerCheck.rows.length !== ids.length) return res.status(403).json({ error: "Forbidden" });
    await dbQuery(
      `UPDATE case_opponents SET lawyer_role = $1 WHERE id = ANY($2::uuid[])`,
      [lawyer_role, ids]
    );
    res.json({ success: true, updated: ids.length });
  } catch (err: any) {
    console.error("[crud-cases] batch-role error:", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/case-opponents/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const opp = await dbSelectOne(`SELECT co.id FROM case_opponents co JOIN cases c ON c.id = co.case_id WHERE co.id = $1 AND (c.assigned_to = $2 OR ($3::uuid IS NOT NULL AND c.office_id = $3::uuid))`, [req.params.id, userId, officeScope(req)]);
    if (!opp) return res.status(403).json({ error: "Forbidden" });
    const data = { ...req.body };
    delete data.id;
    const rows = await dbUpdate("case_opponents", { id: req.params.id }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/case-opponents/by-case/:caseId", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const ownerCheck = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`, [req.params.caseId, userId, officeScope(req)]);
    if (!ownerCheck) return res.status(403).json({ error: "Forbidden" });
    await dbQuery(`DELETE FROM case_opponents WHERE case_id = $1`, [req.params.caseId]);
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/case-opponents/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const opp = await dbSelectOne(`SELECT co.id FROM case_opponents co JOIN cases c ON c.id = co.case_id WHERE co.id = $1 AND (c.assigned_to = $2 OR ($3::uuid IS NOT NULL AND c.office_id = $3::uuid))`, [req.params.id, userId, officeScope(req)]);
    if (!opp) return res.status(403).json({ error: "Forbidden" });
    const count = await dbDelete("case_opponents", { id: req.params.id });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/case-procedures", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { case_id, limit: qLimit } = req.query;
    if (case_id) {
      const ownerCheck = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`, [case_id, userId, officeScope(req)]);
      if (!ownerCheck) return res.status(403).json({ error: "Forbidden" });
      const rows = await dbSelect(
        `SELECT * FROM case_procedures WHERE case_id = $1 ORDER BY action_date DESC NULLS LAST, created_at DESC`,
        [case_id]
      );
      return res.json({ data: rows });
    }
    const lim = Math.min(parseInt(qLimit as string, 10) || 20, 200);
    const rows = await dbSelect(
      `SELECT cp.*, json_build_object('title', c.title, 'case_number', c.case_number, 'court', c.court) as cases
       FROM case_procedures cp
       JOIN cases c ON c.id = cp.case_id
       WHERE (c.assigned_to = $1 OR ($3::uuid IS NOT NULL AND c.office_id = $3::uuid))
       ORDER BY cp.created_at DESC
       LIMIT $2`,
      [userId, lim, officeScope(req)]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/case-procedures", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const body = req.body;
    const ownerCheck = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`, [body.case_id, userId, officeScope(req)]);
    if (!ownerCheck) return res.status(403).json({ error: "Forbidden" });
    const data = { ...body };
    delete data.id;
    const row = await dbInsert("case_procedures", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/case-procedures POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/case-procedures/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const proc = await dbSelectOne(`SELECT cp.id FROM case_procedures cp JOIN cases c ON c.id = cp.case_id WHERE cp.id = $1 AND (c.assigned_to = $2 OR ($3::uuid IS NOT NULL AND c.office_id = $3::uuid))`, [req.params.id, userId, officeScope(req)]);
    if (!proc) return res.status(403).json({ error: "Forbidden" });
    const data = { ...req.body };
    delete data.id;
    const rows = await dbUpdate("case_procedures", { id: req.params.id }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/cases/:id/joined", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { rows } = await dbQuery(
      `SELECT c.id, c.title, c.case_number, c.case_type, c.court, c.status, c.client_id, c.created_at,
              json_build_object('full_name', cl.full_name) as clients
       FROM cases c
       LEFT JOIN clients cl ON cl.id = c.client_id
       WHERE c.joined_to_case_id = $1 AND c.assigned_to = $2 AND (c.is_archived IS NOT TRUE)
       ORDER BY c.created_at ASC`,
      [req.params.id, userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/cases/:id/joined]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/cases/:id/join", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { joinToCaseId } = req.body;
    if (!joinToCaseId) return res.status(400).json({ error: "joinToCaseId required" });

    if (req.params.id === joinToCaseId) {
      return res.status(400).json({ error: "Cannot join a case to itself" });
    }

    const mainCase = await dbSelectOne(
      `SELECT id FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid))`, [joinToCaseId, userId, officeScope(req)]
    );
    if (!mainCase) return res.status(404).json({ error: "Main case not found" });

    const childCase = await dbSelectOne(
      `SELECT id, joined_to_case_id FROM cases WHERE id = $1 AND assigned_to = $2`,
      [req.params.id, userId]
    );
    if (!childCase) return res.status(404).json({ error: "Case not found" });

    const mainIsChild = await dbSelectOne(
      `SELECT id FROM cases WHERE id = $1 AND joined_to_case_id IS NOT NULL`,
      [joinToCaseId]
    );
    if (mainIsChild) {
      return res.status(400).json({ error: "Cannot join to a case that is itself joined to another case" });
    }

    await dbQuery(
      `UPDATE cases SET joined_to_case_id = $1, updated_at = NOW() WHERE id = $2 AND assigned_to = $3`,
      [joinToCaseId, req.params.id, userId]
    );

    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud/cases/:id/join]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/cases/:id/join", async (req, res) => {
  try {
    const userId = req.user!.userId;
    await dbQuery(
      `UPDATE cases SET joined_to_case_id = NULL, updated_at = NOW() WHERE id = $1 AND assigned_to = $2`,
      [req.params.id, userId]
    );
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud/cases/:id/unjoin]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/public-cases", async (req, res) => {
  try {
    const { search } = req.query;
    if (!search || String(search).trim().length < 2) {
      return res.json({ data: [] });
    }
    const rows = await dbSelect(
      `SELECT id, case_number, title, status, court, updated_at
       FROM cases
       WHERE case_number ILIKE $1
       ORDER BY updated_at DESC
       LIMIT 10`,
      [`%${search}%`]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/public-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
