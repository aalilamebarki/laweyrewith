import { Router } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete, dbQuery } from "../lib/neonDb.js";
import { resolveOfficeId } from "../lib/resolveOffice.js";
import { dispatchNotification } from "../lib/notificationDispatcher.js";

const PRE_LITIGATION_PATTERNS: { pattern: RegExp; deadlineType: string; days: number; followUpMessage: string }[] = [
  {
    pattern: /إنذار|انذار|indhar|mise.en.demeure/i,
    deadlineType: "notice",
    days: 15,
    followUpMessage: "انتهى أجل الإنذار — يجب تقديم المقال الافتتاحي أو اتخاذ الإجراء المناسب",
  },
  {
    pattern: /صلح|تسوية.*ودية|مصالحة|concili|risalat.solh/i,
    deadlineType: "conciliation",
    days: 30,
    followUpMessage: "انتهى أجل مسطرة الصلح — يجب رفع الدعوى أو اتخاذ الإجراء المناسب",
  },
];

const router = Router();

router.get("/generated-documents", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const case_id = req.query.case_id || req.query.caseId;
    const conditions: string[] = [`user_id = $1`];
    const params: any[] = [userId];
    let idx = 2;
    if (case_id) { conditions.push(`case_id = $${idx++}`); params.push(case_id); }
    const where = conditions.join(" AND ");
    const rows = await dbSelect(
      `SELECT * FROM generated_documents WHERE ${where} ORDER BY created_at DESC`,
      params
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/generated-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/generated-documents/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(`SELECT * FROM generated_documents WHERE id = $1 AND user_id = $2`, [req.params.id, userId]);
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/generated-documents", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body, user_id: userId };
    delete data.id;
    if (data.metadata && typeof data.metadata === 'object') {
      data.metadata = JSON.stringify(data.metadata);
    }
    const row = await dbInsert("generated_documents", data);

    if (data.case_id && data.doc_type) {
      try {
        await createPreLitigationDeadline(userId, data.case_id, data.doc_type, row.id);
      } catch (dlErr: any) {
        console.error("[auto-deadline] Non-blocking error:", dlErr.message);
      }
    }

    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/generated-documents POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

async function createPreLitigationDeadline(
  userId: string,
  caseId: string,
  docType: string,
  documentId: string
) {
  const normalizedType = docType.replace(/[\u064B-\u065F\u0670]/g, "");
  const match = PRE_LITIGATION_PATTERNS.find(p => p.pattern.test(normalizedType));
  if (!match) return;

  const officeId = await resolveOfficeId(userId);
  if (!officeId) return;

  const caseRow = await dbSelectOne(
    `SELECT id, title, case_number FROM cases WHERE id = $1 AND office_id = $2 LIMIT 1`,
    [caseId, officeId]
  );
  if (!caseRow) return;

  const today = new Date().toISOString().slice(0, 10);
  const deadlineDate = new Date();
  deadlineDate.setDate(deadlineDate.getDate() + match.days);
  const deadlineDateStr = deadlineDate.toISOString().slice(0, 10);

  const inserted = await dbQuery(
    `INSERT INTO legal_deadlines (case_id, deadline_type, notification_date, deadline_date, days_total, status, notes, created_by, office_id)
     SELECT $1, $2, $3, $4, $5, 'active', $6, $7, $8
     WHERE NOT EXISTS (
       SELECT 1 FROM legal_deadlines
       WHERE case_id = $1 AND deadline_type = $2 AND status = 'active' AND office_id = $8
     )
     RETURNING id`,
    [caseId, match.deadlineType, today, deadlineDateStr, match.days,
     `${match.followUpMessage} (مستند: ${documentId})`, userId, officeId]
  );

  if (!inserted.rows || inserted.rows.length === 0) return;

  const caseLabel = caseRow.title || caseRow.case_number || caseId;
  const typeLabel = match.deadlineType === "notice" ? "الإنذار" : "الصلح";

  await dispatchNotification({
    userId,
    caseId,
    message: `تم إنشاء أجل ${typeLabel} تلقائياً للملف "${caseLabel}" — ${match.days} يوم`,
    type: "case_status_update",
    pushTitle: `📋 أجل ${typeLabel} — ${match.days} يوم`,
    pushUrl: `/dashboard/legal-deadlines`,
    pushTag: `auto-deadline-${match.deadlineType}-${caseId}`,
  });

  console.log(`[auto-deadline] Created ${match.deadlineType} deadline for case ${caseId}, ${match.days} days`);
}

router.put("/generated-documents/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    if (data.metadata && typeof data.metadata === 'object') {
      data.metadata = JSON.stringify(data.metadata);
    }
    const rows = await dbUpdate("generated_documents", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/generated-documents/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("generated_documents", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/document-templates", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const rows = await dbSelect(
      `SELECT * FROM document_templates WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/document-templates/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(`SELECT * FROM document_templates WHERE id = $1 AND user_id = $2`, [req.params.id, userId]);
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/document-templates", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body, user_id: userId };
    delete data.id;
    const row = await dbInsert("document_templates", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/document-templates POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/document-templates/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    const rows = await dbUpdate("document_templates", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/document-templates/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("document_templates", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/reference-documents", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const rows = await dbSelect(
      `SELECT * FROM reference_documents WHERE user_id = $1 ORDER BY created_at DESC NULLS LAST`,
      [userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/reference-documents/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(`SELECT * FROM reference_documents WHERE id = $1 AND user_id = $2`, [req.params.id, userId]);
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/reference-documents", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body, user_id: userId };
    delete data.id;
    const row = await dbInsert("reference_documents", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/reference-documents POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/reference-documents/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    const rows = await dbUpdate("reference_documents", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/reference-documents/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("reference_documents", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/document-attachments", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { document_id } = req.query;
    let rows;
    if (document_id) {
      const doc = await dbSelectOne(`SELECT id FROM generated_documents WHERE id = $1 AND user_id = $2`, [document_id, userId]);
      if (!doc) return res.json({ data: [] });
      rows = await dbSelect(`SELECT * FROM document_attachments WHERE document_id = $1 ORDER BY created_at DESC`, [document_id]);
    } else {
      rows = await dbSelect(
        `SELECT da.* FROM document_attachments da
         JOIN generated_documents gd ON gd.id = da.document_id
         WHERE gd.user_id = $1
         ORDER BY da.created_at DESC LIMIT 100`,
        [userId]
      );
    }
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/document-attachments GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/document-attachments", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const doc = await dbSelectOne(`SELECT id FROM generated_documents WHERE id = $1 AND user_id = $2`, [req.body.document_id, userId]);
    if (!doc) return res.status(403).json({ error: "Forbidden" });
    const data = { ...req.body };
    delete data.id;
    const row = await dbInsert("document_attachments", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/document-attachments POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/legal-documents", async (req, res) => {
  try {
    const { doc_type, category, search, limit: lim } = req.query;
    const conditions: string[] = [];
    const params: any[] = [];
    let idx = 1;

    if (doc_type) { conditions.push(`doc_type = $${idx++}`); params.push(doc_type); }
    if (category) { conditions.push(`category = $${idx++}`); params.push(category); }
    if (search) {
      conditions.push(`(title ILIKE $${idx} OR content ILIKE $${idx})`);
      params.push(`%${search}%`);
      idx++;
    }

    const where = conditions.length ? "WHERE " + conditions.join(" AND ") : "";
    const limitClause = lim ? `LIMIT $${idx++}` : "LIMIT 100";
    if (lim) params.push(parseInt(lim as string, 10));

    const rows = await dbSelect(
      `SELECT * FROM legal_documents ${where} ORDER BY created_at DESC ${limitClause}`,
      params
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/legal-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/legal-documents/categories/list", async (req, res) => {
  try {
    const { rows } = await dbQuery(
      `SELECT DISTINCT category FROM legal_documents WHERE category IS NOT NULL ORDER BY category`
    );
    res.json({ data: rows.map((r: any) => r.category) });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/legal-documents/types/list", async (req, res) => {
  try {
    const { rows } = await dbQuery(
      `SELECT DISTINCT doc_type FROM legal_documents WHERE doc_type IS NOT NULL ORDER BY doc_type`
    );
    res.json({ data: rows.map((r: any) => r.doc_type) });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/legal-documents/:id", async (req, res) => {
  try {
    const row = await dbSelectOne(`SELECT * FROM legal_documents WHERE id = $1`, [req.params.id]);
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-documents]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/legal-documents-stats", async (req, res) => {
  try {
    const { rows } = await dbQuery(
      `SELECT doc_type, COUNT(*)::int as count FROM legal_documents GROUP BY doc_type`
    );
    const stats: Record<string, number> = {};
    let total = 0;
    for (const r of rows) {
      stats[r.doc_type] = r.count;
      total += r.count;
    }
    stats.total = total;

    const { rows: pdfRows } = await dbQuery(
      `SELECT COUNT(*)::int as count FROM legal_documents WHERE local_pdf_path IS NOT NULL AND local_pdf_path != 'fetch_failed' AND local_pdf_path != 'upload_failed'`
    );
    stats.withLocalPdf = pdfRows[0]?.count || 0;

    const { rows: pageRows } = await dbQuery(
      `SELECT MAX(resource_page_id)::int as last_page FROM legal_documents WHERE resource_page_id IS NOT NULL`
    );
    stats.lastPage = pageRows[0]?.last_page || 0;

    res.json({ data: stats });
  } catch (err: any) {
    console.error("[crud/legal-documents-stats]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
