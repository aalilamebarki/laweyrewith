import { Router } from "express";
import { dbQuery, dbSelectOne, dbInsert } from "../lib/neonDb.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();
router.use(requireAuth);

let migrated = false;
export async function ensureArchiveSchema() { return ensureSchema(); }
async function ensureSchema() {
  if (migrated) return;
  try {
    await dbQuery(`
      DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cases' AND column_name='case_category') THEN
          ALTER TABLE cases ADD COLUMN case_category TEXT DEFAULT NULL;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cases' AND column_name='is_archived') THEN
          ALTER TABLE cases ADD COLUMN is_archived BOOLEAN DEFAULT false;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cases' AND column_name='archived_at') THEN
          ALTER TABLE cases ADD COLUMN archived_at TIMESTAMPTZ DEFAULT NULL;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cases' AND column_name='archive_ref') THEN
          ALTER TABLE cases ADD COLUMN archive_ref TEXT DEFAULT NULL;
        END IF;
      END
      $$;
    `);
    await dbQuery(`CREATE INDEX IF NOT EXISTS idx_cases_category ON cases (case_category) WHERE case_category IS NOT NULL`);
    await dbQuery(`CREATE INDEX IF NOT EXISTS idx_cases_archived ON cases (is_archived, archived_at DESC) WHERE is_archived = true`);
    await dbQuery(`CREATE INDEX IF NOT EXISTS idx_cases_archive_ref ON cases (archive_ref) WHERE archive_ref IS NOT NULL`);
    migrated = true;
    console.log("[archive] ✅ Schema ready");
  } catch (err: any) {
    console.error("[archive] Migration error:", err.message);
  }
}

router.use(async (_req, _res, next) => {
  await ensureSchema();
  next();
});

const VALID_CATEGORIES = ["primary", "notification", "execution"] as const;
type CaseCategory = (typeof VALID_CATEGORIES)[number];

function isValidCategory(v: unknown): v is CaseCategory {
  return typeof v === "string" && VALID_CATEGORIES.includes(v as CaseCategory);
}

router.get("/cases", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { category, search, page, pageSize } = req.query;
    const conditions: string[] = [`c.assigned_to = $1`];
    const params: any[] = [userId];
    let idx = 2;

    if (isValidCategory(category)) {
      conditions.push(`c.case_category = $${idx++}`);
      params.push(category);
    }

    conditions.push(`c.is_archived = false`);

    if (search) {
      conditions.push(`(c.title ILIKE $${idx} OR c.case_number ILIKE $${idx} OR cl.full_name ILIKE $${idx} OR c.opposing_party ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const where = conditions.join(" AND ");
    const pg_ = Math.max(1, parseInt(page as string, 10) || 1);
    const ps = Math.min(parseInt(pageSize as string, 10) || 25, 200);
    const offset = (pg_ - 1) * ps;

    const [{ rows }, countResult] = await Promise.all([
      dbQuery(
        `SELECT c.*, json_build_object('full_name', cl.full_name, 'phone', cl.phone) as clients
         FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id
         WHERE ${where}
         ORDER BY c.created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
        [...params, ps, offset]
      ),
      dbQuery(
        `SELECT COUNT(*)::int as total FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id WHERE ${where}`,
        params
      ),
    ]);

    res.json({ data: rows, totalCount: countResult.rows[0]?.total ?? 0 });
  } catch (err: any) {
    console.error("[archive/cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/cases/:id/category", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { category } = req.body;
    if (!isValidCategory(category)) {
      return res.status(400).json({ error: "Classification invalide" });
    }

    const { rows } = await dbQuery(
      `UPDATE cases SET case_category = $1, updated_at = NOW()
       WHERE id = $2 AND assigned_to = $3 RETURNING id`,
      [category, req.params.id, userId]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Dossier non trouvé" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[archive/category]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/cases/:id/archive", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const caseRow = await dbSelectOne<any>(
      `SELECT id, case_category, case_number, court FROM cases WHERE id = $1 AND assigned_to = $2`,
      [req.params.id, userId]
    );
    if (!caseRow) return res.status(404).json({ error: "Dossier non trouvé" });

    const year = new Date().getFullYear();
    const typeCode = caseRow.case_category === "notification" ? "TBL"
      : caseRow.case_category === "execution" ? "TNF"
      : "IBT";

    const seqResult = await dbSelectOne<{ cnt: number }>(
      `SELECT COUNT(*)::int as cnt FROM cases WHERE assigned_to = $1 AND is_archived = true AND EXTRACT(YEAR FROM archived_at) = $2`,
      [userId, year]
    );
    const seq = ((seqResult?.cnt ?? 0) + 1).toString().padStart(4, "0");
    const archiveRef = `ARCH-${year}-${typeCode}-${seq}`;

    const { rows } = await dbQuery(
      `UPDATE cases SET is_archived = true, archived_at = NOW(), archive_ref = $1, updated_at = NOW()
       WHERE id = $2 AND assigned_to = $3 RETURNING *`,
      [archiveRef, req.params.id, userId]
    );

    if (rows.length === 0) return res.status(404).json({ error: "Erreur d'archivage" });
    res.json({ data: rows[0], archiveRef });
  } catch (err: any) {
    console.error("[archive/archive]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/cases/:id/unarchive", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { rows } = await dbQuery(
      `UPDATE cases SET is_archived = false, archived_at = NULL, archive_ref = NULL, updated_at = NOW()
       WHERE id = $1 AND assigned_to = $2 RETURNING id`,
      [req.params.id, userId]
    );
    if (rows.length === 0) return res.status(404).json({ error: "Dossier non trouvé" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[archive/unarchive]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/central", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { year, category, search, page, pageSize } = req.query;
    const conditions: string[] = [`c.assigned_to = $1`, `c.is_archived = true`];
    const params: any[] = [userId];
    let idx = 2;

    if (year) {
      conditions.push(`EXTRACT(YEAR FROM c.archived_at) = $${idx++}`);
      params.push(parseInt(year as string, 10));
    }

    if (isValidCategory(category)) {
      conditions.push(`c.case_category = $${idx++}`);
      params.push(category);
    }

    if (search) {
      conditions.push(`(c.title ILIKE $${idx} OR c.case_number ILIKE $${idx} OR cl.full_name ILIKE $${idx} OR c.archive_ref ILIKE $${idx} OR c.opposing_party ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const where = conditions.join(" AND ");
    const pg_ = Math.max(1, parseInt(page as string, 10) || 1);
    const ps = Math.min(parseInt(pageSize as string, 10) || 25, 200);
    const offset = (pg_ - 1) * ps;

    const [{ rows }, countResult] = await Promise.all([
      dbQuery(
        `SELECT c.*, json_build_object('full_name', cl.full_name, 'phone', cl.phone) as clients
         FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id
         WHERE ${where}
         ORDER BY c.archived_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
        [...params, ps, offset]
      ),
      dbQuery(
        `SELECT COUNT(*)::int as total FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id WHERE ${where}`,
        params
      ),
    ]);

    res.json({ data: rows, totalCount: countResult.rows[0]?.total ?? 0 });
  } catch (err: any) {
    console.error("[archive/central]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/years", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { rows } = await dbQuery(
      `SELECT DISTINCT EXTRACT(YEAR FROM archived_at)::int as year
       FROM cases WHERE assigned_to = $1 AND is_archived = true AND archived_at IS NOT NULL
       ORDER BY year DESC`,
      [userId]
    );
    res.json({ years: rows.map((r: any) => r.year) });
  } catch (err: any) {
    console.error("[archive/years]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/export", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { year, category } = req.query;
    const conditions: string[] = [`c.assigned_to = $1`, `c.is_archived = true`];
    const params: any[] = [userId];
    let idx = 2;

    if (year) {
      conditions.push(`EXTRACT(YEAR FROM c.archived_at) = $${idx++}`);
      params.push(parseInt(year as string, 10));
    }
    if (isValidCategory(category)) {
      conditions.push(`c.case_category = $${idx++}`);
      params.push(category);
    }

    const where = conditions.join(" AND ");

    const { rows: cases } = await dbQuery(
      `SELECT c.*, cl.full_name as client_name, cl.phone as client_phone, cl.cin as client_cin,
              cl.address as client_address
       FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id
       WHERE ${where}
       ORDER BY c.archived_at DESC`,
      params
    );

    const { rows: allProcedures } = await dbQuery(
      `SELECT cp.case_id, cp.procedure_type, cp.description, cp.procedure_date
       FROM case_procedures cp
       INNER JOIN cases c ON c.id = cp.case_id
       WHERE c.assigned_to = $1 AND c.is_archived = true
       ORDER BY cp.procedure_date DESC`,
      [userId]
    );

    const procMap: Record<string, any[]> = {};
    for (const p of allProcedures) {
      if (!procMap[p.case_id]) procMap[p.case_id] = [];
      procMap[p.case_id].push(p);
    }

    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();

    const categoryLabels: Record<string, string> = {
      primary: "Primaire",
      notification: "Notification",
      execution: "Exécution",
    };

    const yearGroups: Record<number, any[]> = {};
    for (const c of cases) {
      const y = c.archived_at ? new Date(c.archived_at).getFullYear() : new Date().getFullYear();
      if (!yearGroups[y]) yearGroups[y] = [];
      yearGroups[y].push(c);
    }

    const sortedYears = Object.keys(yearGroups).map(Number).sort((a, b) => b - a);

    if (sortedYears.length === 0) {
      const emptySheet = XLSX.utils.aoa_to_sheet([["Aucun dossier archivé"]]);
      XLSX.utils.book_append_sheet(wb, emptySheet, "Vide");
    }

    for (const y of sortedYears) {
      const rows: any[][] = [
        [
          "Réf. archive", "N° dossier", "Titre", "Type de dossier", "Classification",
          "Tribunal", "Statut", "Client", "Tél. client", "N° CIN",
          "Adresse client", "Partie adverse", "Juge", "Date d'enregistrement",
          "Date d'archivage", "Dernière sync.", "Procédures"
        ],
      ];

      for (const c of yearGroups[y]) {
        const procs = procMap[c.id] || [];
        const procText = procs
          .map((p: any) => `${p.procedure_date ?? ""}: ${p.procedure_type ?? ""} - ${p.description ?? ""}`)
          .join(" | ");

        rows.push([
          c.archive_ref ?? "",
          c.case_number ?? "",
          c.title ?? "",
          c.case_type ?? "",
          categoryLabels[c.case_category] ?? "",
          c.court ?? "",
          c.status ?? "",
          c.client_name ?? "",
          c.client_phone ?? "",
          c.client_cin ?? "",
          c.client_address ?? "",
          c.opposing_party ?? "",
          c.mahakim_judge ?? "",
          c.mahakim_registration_date ?? "",
          c.archived_at ? new Date(c.archived_at).toLocaleDateString("fr-MA") : "",
          c.last_synced_at ? new Date(c.last_synced_at).toLocaleDateString("fr-MA") : "",
          procText,
        ]);
      }

      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = [
        { wch: 22 }, { wch: 18 }, { wch: 28 }, { wch: 14 }, { wch: 12 },
        { wch: 22 }, { wch: 10 }, { wch: 22 }, { wch: 16 }, { wch: 14 },
        { wch: 28 }, { wch: 22 }, { wch: 18 }, { wch: 14 },
        { wch: 14 }, { wch: 14 }, { wch: 50 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, `Archive ${y}`);
    }

    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="archive-report.xlsx"`);
    res.send(buf);
  } catch (err: any) {
    console.error("[archive/export]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/stats", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { rows } = await dbQuery(
      `SELECT 
         COUNT(*) FILTER (WHERE case_category = 'primary' AND is_archived = false)::int as primary_count,
         COUNT(*) FILTER (WHERE case_category = 'notification' AND is_archived = false)::int as notification_count,
         COUNT(*) FILTER (WHERE case_category = 'execution' AND is_archived = false)::int as execution_count,
         COUNT(*) FILTER (WHERE is_archived = true)::int as archived_count,
         COUNT(*) FILTER (WHERE case_category IS NULL AND is_archived = false)::int as uncategorized_count
       FROM cases WHERE assigned_to = $1`,
      [userId]
    );
    res.json(rows[0] ?? {});
  } catch (err: any) {
    console.error("[archive/stats]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
