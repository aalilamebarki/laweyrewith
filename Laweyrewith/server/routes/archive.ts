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
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cases' AND column_name='parent_case_id') THEN
          ALTER TABLE cases ADD COLUMN parent_case_id UUID REFERENCES cases(id) ON DELETE SET NULL;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cases' AND column_name='judgment_text') THEN
          ALTER TABLE cases ADD COLUMN judgment_text TEXT DEFAULT NULL;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='cases' AND column_name='joined_to_case_id') THEN
          ALTER TABLE cases ADD COLUMN joined_to_case_id UUID REFERENCES cases(id) ON DELETE SET NULL;
        END IF;
      END
      $$;
    `);
    await dbQuery(`CREATE INDEX IF NOT EXISTS idx_cases_category ON cases (case_category) WHERE case_category IS NOT NULL`);
    await dbQuery(`CREATE INDEX IF NOT EXISTS idx_cases_archived ON cases (is_archived, archived_at DESC) WHERE is_archived = true`);
    await dbQuery(`CREATE INDEX IF NOT EXISTS idx_cases_archive_ref ON cases (archive_ref) WHERE archive_ref IS NOT NULL`);
    await dbQuery(`CREATE INDEX IF NOT EXISTS idx_cases_parent_case ON cases (parent_case_id) WHERE parent_case_id IS NOT NULL`);
    await dbQuery(`CREATE INDEX IF NOT EXISTS idx_cases_joined_to ON cases (joined_to_case_id) WHERE joined_to_case_id IS NOT NULL`);

    await dbQuery(`
      UPDATE cases SET case_category = 'primary'
      WHERE case_category IN ('notification', 'execution')
        AND case_category IS NOT NULL
    `);

    migrated = true;
    console.log("[archive] ✅ Schema ready (judicial stages)");
  } catch (err: any) {
    console.error("[archive] Migration error:", err.message);
  }
}

router.use(async (_req, _res, next) => {
  await ensureSchema();
  next();
});

const VALID_CATEGORIES = ["primary", "appeal", "cassation"] as const;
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
        `SELECT c.*, json_build_object('full_name', cl.full_name, 'phone', cl.phone) as clients,
         (SELECT json_build_object('id', pc.id, 'title', pc.title, 'case_number', pc.case_number, 'case_category', pc.case_category)
          FROM cases pc WHERE pc.id = c.parent_case_id) as parent_case,
         (SELECT json_agg(json_build_object('id', cc.id, 'title', cc.title, 'case_number', cc.case_number, 'case_category', cc.case_category, 'is_archived', cc.is_archived))
          FROM cases cc WHERE cc.parent_case_id = c.id) as child_cases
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
      `SELECT id, case_category, case_number, court, title, client_id FROM cases WHERE id = $1 AND assigned_to = $2`,
      [req.params.id, userId]
    );
    if (!caseRow) return res.status(404).json({ error: "Dossier non trouvé" });

    const year = new Date().getFullYear();
    const typeCode = caseRow.case_category === "appeal" ? "IST"
      : caseRow.case_category === "cassation" ? "NQD"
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

router.post("/cases/:id/archive-and-escalate", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { nextStage, judgmentText } = req.body;

    if (!nextStage || !["appeal", "cassation"].includes(nextStage)) {
      return res.status(400).json({ error: "Invalid next stage" });
    }

    const caseRow = await dbSelectOne<any>(
      `SELECT * FROM cases WHERE id = $1 AND assigned_to = $2`,
      [req.params.id, userId]
    );
    if (!caseRow) return res.status(404).json({ error: "Dossier non trouvé" });

    if (caseRow.is_archived) {
      return res.status(400).json({ error: "Case is already archived" });
    }

    if (nextStage === "appeal" && caseRow.case_category !== "primary") {
      return res.status(400).json({ error: "Only primary cases can escalate to appeal" });
    }
    if (nextStage === "cassation" && caseRow.case_category !== "appeal") {
      return res.status(400).json({ error: "Only appeal cases can escalate to cassation" });
    }

    const year = new Date().getFullYear();
    const typeCode = caseRow.case_category === "appeal" ? "IST"
      : caseRow.case_category === "cassation" ? "NQD"
      : "IBT";

    const seqResult = await dbSelectOne<{ cnt: number }>(
      `SELECT COUNT(*)::int as cnt FROM cases WHERE assigned_to = $1 AND is_archived = true AND EXTRACT(YEAR FROM archived_at) = $2`,
      [userId, year]
    );
    const seq = ((seqResult?.cnt ?? 0) + 1).toString().padStart(4, "0");
    const archiveRef = `ARCH-${year}-${typeCode}-${seq}`;

    await dbQuery('BEGIN', []);

    try {
      await dbQuery(
        `UPDATE cases SET is_archived = true, archived_at = NOW(), archive_ref = $1, judgment_text = $2, updated_at = NOW()
         WHERE id = $3 AND assigned_to = $4`,
        [archiveRef, judgmentText || null, req.params.id, userId]
      );

      const stageLabel = nextStage === "appeal" ? "استئناف" : "نقض";
      const newCaseTitle = `${caseRow.title} (${stageLabel})`;

      const newCase = await dbInsert("cases", {
        title: newCaseTitle,
        case_type: caseRow.case_type,
        court: caseRow.court,
        court_level: nextStage === "appeal" ? "appeal" : "cassation",
        status: "active",
        case_category: nextStage,
        client_id: caseRow.client_id,
        opposing_party: caseRow.opposing_party,
        assigned_to: userId,
        parent_case_id: caseRow.id,
        judgment_text: judgmentText || null,
        is_archived: false,
      });

      await dbQuery('COMMIT', []);

      res.json({
        archived: { id: caseRow.id, archiveRef },
        newCase: newCase,
      });
    } catch (txErr) {
      await dbQuery('ROLLBACK', []);
      throw txErr;
    }
  } catch (err: any) {
    console.error("[archive/archive-and-escalate]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/cases/:id/linked-cases", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const caseId = req.params.id;

    const currentCase = await dbSelectOne<any>(
      `SELECT id, parent_case_id FROM cases WHERE id = $1 AND assigned_to = $2`,
      [caseId, userId]
    );
    if (!currentCase) return res.status(404).json({ error: "Dossier non trouvé" });

    let rootId = caseId;
    let parentId = currentCase.parent_case_id;
    while (parentId) {
      const parent = await dbSelectOne<any>(
        `SELECT id, parent_case_id FROM cases WHERE id = $1 AND assigned_to = $2`,
        [parentId, userId]
      );
      if (!parent) break;
      rootId = parent.id;
      parentId = parent.parent_case_id;
    }

    const { rows: chain } = await dbQuery(
      `WITH RECURSIVE case_chain AS (
        SELECT c.*, cl.full_name as client_name, 0 as depth
        FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id
        WHERE c.id = $1 AND c.assigned_to = $2
        UNION ALL
        SELECT c2.*, cl2.full_name as client_name, cc.depth + 1
        FROM cases c2
        LEFT JOIN clients cl2 ON cl2.id = c2.client_id
        INNER JOIN case_chain cc ON c2.parent_case_id = cc.id
        WHERE c2.assigned_to = $2
      )
      SELECT * FROM case_chain ORDER BY depth ASC`,
      [rootId, userId]
    );

    res.json({ chain });
  } catch (err: any) {
    console.error("[archive/linked-cases]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/cases/:id/import-documents", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { sourceCaseId, documentIds } = req.body;

    const targetCase = await dbSelectOne<any>(
      `SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`,
      [req.params.id, userId]
    );
    if (!targetCase) return res.status(404).json({ error: "Target case not found" });

    const sourceCase = await dbSelectOne<any>(
      `SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`,
      [sourceCaseId, userId]
    );
    if (!sourceCase) return res.status(404).json({ error: "Source case not found" });

    let imported = 0;

    if (documentIds && Array.isArray(documentIds) && documentIds.length > 0) {
      for (const docId of documentIds) {
        const doc = await dbSelectOne<any>(
          `SELECT * FROM generated_documents WHERE id = $1 AND case_id = $2 AND user_id = $3`,
          [docId, sourceCaseId, userId]
        );
        if (doc) {
          delete doc.id;
          delete doc.created_at;
          delete doc.updated_at;
          doc.case_id = req.params.id;
          if (doc.metadata && typeof doc.metadata === 'object') {
            doc.metadata = JSON.stringify(doc.metadata);
          }
          await dbInsert("generated_documents", doc);
          imported++;
        }
      }
    } else {
      const { rows: docs } = await dbQuery(
        `SELECT * FROM generated_documents WHERE case_id = $1 AND user_id = $2`,
        [sourceCaseId, userId]
      );
      for (const doc of docs) {
        delete doc.id;
        delete doc.created_at;
        delete doc.updated_at;
        doc.case_id = req.params.id;
        if (doc.metadata && typeof doc.metadata === 'object') {
          doc.metadata = JSON.stringify(doc.metadata);
        }
        await dbInsert("generated_documents", doc);
        imported++;
      }
    }

    res.json({ success: true, imported });
  } catch (err: any) {
    console.error("[archive/import-documents]", err.message);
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
        `SELECT c.*, json_build_object('full_name', cl.full_name, 'phone', cl.phone) as clients,
         (SELECT json_build_object('id', pc.id, 'title', pc.title, 'case_number', pc.case_number, 'case_category', pc.case_category)
          FROM cases pc WHERE pc.id = c.parent_case_id) as parent_case,
         (SELECT json_agg(json_build_object('id', cc.id, 'title', cc.title, 'case_number', cc.case_number, 'case_category', cc.case_category, 'is_archived', cc.is_archived))
          FROM cases cc WHERE cc.parent_case_id = c.id) as child_cases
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
      primary: "ابتدائي / Première instance",
      appeal: "استئنافي / Appel",
      cassation: "نقض / Cassation",
    };

    const yearGroups: Record<number, any[]> = {};
    for (const c of cases) {
      const y = c.archived_at ? new Date(c.archived_at).getFullYear() : new Date().getFullYear();
      if (!yearGroups[y]) yearGroups[y] = [];
      yearGroups[y].push(c);
    }

    const sortedYears = Object.keys(yearGroups).map(Number).sort((a, b) => b - a);

    if (sortedYears.length === 0) {
      const emptySheet = XLSX.utils.aoa_to_sheet([["لا توجد ملفات مؤرشفة / Aucun dossier archivé"]]);
      XLSX.utils.book_append_sheet(wb, emptySheet, "Vide");
    }

    for (const y of sortedYears) {
      const rows: any[][] = [
        [
          "مرجع الأرشيف / Réf.", "رقم الملف / N° dossier", "العنوان / Titre", "النوع / Type", "المرحلة / Phase",
          "المحكمة / Tribunal", "الحالة / Statut", "الموكل / Client", "الهاتف / Tél.", "ب.و.ط / CIN",
          "العنوان / Adresse", "الطرف المقابل / Partie adverse", "القاضي / Juge", "تاريخ التسجيل / Date enr.",
          "تاريخ الأرشفة / Date arch.", "الحكم / Jugement", "الإجراءات / Procédures"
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
          c.judgment_text ?? "",
          procText,
        ]);
      }

      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws["!cols"] = [
        { wch: 22 }, { wch: 18 }, { wch: 28 }, { wch: 14 }, { wch: 18 },
        { wch: 22 }, { wch: 10 }, { wch: 22 }, { wch: 16 }, { wch: 14 },
        { wch: 28 }, { wch: 22 }, { wch: 18 }, { wch: 14 },
        { wch: 14 }, { wch: 40 }, { wch: 50 },
      ];
      XLSX.utils.book_append_sheet(wb, ws, `أرشيف ${y}`);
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
         COUNT(*) FILTER (WHERE case_category = 'appeal' AND is_archived = false)::int as appeal_count,
         COUNT(*) FILTER (WHERE case_category = 'cassation' AND is_archived = false)::int as cassation_count,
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
