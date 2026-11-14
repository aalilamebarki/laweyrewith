import { Router } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete } from "../lib/neonDb.js";

const router = Router();

router.get("/invoices", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const officeId = req.user!.officeId || null;
    const rows = await dbSelect(
      `SELECT i.*,
        CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name, 'cin', cl.cin, 'phone', cl.phone) ELSE NULL END as clients,
        CASE WHEN ca.id IS NOT NULL THEN json_build_object('title', ca.title, 'case_number', ca.case_number, 'case_type', ca.case_type) ELSE NULL END as cases,
        CASE WHEN lh.id IS NOT NULL THEN json_build_object(
          'lawyer_name', lh.lawyer_name, 'name_fr', lh.name_fr, 'title_ar', lh.title_ar, 'title_fr', lh.title_fr,
          'bar_name_ar', lh.bar_name_ar, 'bar_name_fr', lh.bar_name_fr, 'address', lh.address, 'city', lh.city,
          'phone', lh.phone, 'email', lh.email, 'header_data', lh.header_data, 'template_path', lh.template_path
        ) ELSE NULL END as letterheads,
        CASE WHEN fs.id IS NOT NULL THEN json_build_object('statement_number', fs.statement_number, 'total_amount', fs.total_amount, 'lawyer_fees', fs.lawyer_fees) ELSE NULL END as fee_statements
      FROM invoices i
      LEFT JOIN clients cl ON cl.id = i.client_id
      LEFT JOIN cases ca ON ca.id = i.case_id
      LEFT JOIN letterheads lh ON lh.id = i.letterhead_id
      LEFT JOIN fee_statements fs ON fs.id = i.fee_statement_id
      WHERE ${officeId ? `(i.office_id = $2 OR i.user_id = $1)` : `i.user_id = $1`}
      ORDER BY i.created_at DESC`,
      officeId ? [userId, officeId] : [userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/invoices]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/invoices/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(
      `SELECT i.*,
        CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name, 'full_name_fr', cl.full_name_fr, 'cin', cl.cin, 'phone', cl.phone) ELSE NULL END as clients,
        CASE WHEN ca.id IS NOT NULL THEN json_build_object('title', ca.title, 'case_number', ca.case_number, 'case_type', ca.case_type) ELSE NULL END as cases,
        CASE WHEN lh.id IS NOT NULL THEN json_build_object(
          'lawyer_name', lh.lawyer_name, 'name_fr', lh.name_fr, 'title_ar', lh.title_ar, 'title_fr', lh.title_fr,
          'bar_name_ar', lh.bar_name_ar, 'bar_name_fr', lh.bar_name_fr, 'address', lh.address, 'city', lh.city,
          'phone', lh.phone, 'email', lh.email, 'header_data', lh.header_data, 'template_path', lh.template_path
        ) ELSE NULL END as letterheads,
        CASE WHEN fs.id IS NOT NULL THEN json_build_object('statement_number', fs.statement_number, 'total_amount', fs.total_amount, 'lawyer_fees', fs.lawyer_fees) ELSE NULL END as fee_statements
      FROM invoices i
      LEFT JOIN clients cl ON cl.id = i.client_id
      LEFT JOIN cases ca ON ca.id = i.case_id
      LEFT JOIN letterheads lh ON lh.id = i.letterhead_id
      LEFT JOIN fee_statements fs ON fs.id = i.fee_statement_id
      WHERE i.id = $1 AND i.user_id = $2`,
      [req.params.id, userId]
    );
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/invoices", async (req, res) => {
  try {
    const userId = req.user!.userId;
    if (req.body.client_id) {
      const cl = await dbSelectOne(`SELECT id FROM clients WHERE id = $1 AND user_id = $2`, [req.body.client_id, userId]);
      if (!cl) return res.status(403).json({ error: "Forbidden — client not owned" });
    }
    if (req.body.case_id) {
      const ca = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`, [req.body.case_id, userId]);
      if (!ca) return res.status(403).json({ error: "Forbidden — case not owned" });
    }
    if (req.body.letterhead_id) {
      const lh = await dbSelectOne(`SELECT id FROM letterheads WHERE id = $1 AND user_id = $2`, [req.body.letterhead_id, userId]);
      if (!lh) return res.status(403).json({ error: "Forbidden — letterhead not owned" });
    }
    if (req.body.fee_statement_id) {
      const fs = await dbSelectOne(`SELECT id FROM fee_statements WHERE id = $1 AND user_id = $2`, [req.body.fee_statement_id, userId]);
      if (!fs) return res.status(403).json({ error: "Forbidden — fee statement not owned" });
    }
    let invoiceNumber = req.body.invoice_number;
    if (!invoiceNumber) {
      const seqResult = await dbSelectOne<{ next_accounting_number: string }>(
        `SELECT next_accounting_number($1, 'invoice')`, [userId]
      );
      invoiceNumber = seqResult?.next_accounting_number || `${new Date().getFullYear()}-0001`;
    }
    const data = { ...req.body, user_id: userId, invoice_number: invoiceNumber };
    delete data.id;
    const row = await dbInsert("invoices", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/invoices POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/invoices/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    if (req.body.client_id) {
      const cl = await dbSelectOne(`SELECT id FROM clients WHERE id = $1 AND user_id = $2`, [req.body.client_id, userId]);
      if (!cl) return res.status(403).json({ error: "Forbidden — client not owned" });
    }
    if (req.body.case_id) {
      const ca = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`, [req.body.case_id, userId]);
      if (!ca) return res.status(403).json({ error: "Forbidden — case not owned" });
    }
    if (req.body.letterhead_id) {
      const lh = await dbSelectOne(`SELECT id FROM letterheads WHERE id = $1 AND user_id = $2`, [req.body.letterhead_id, userId]);
      if (!lh) return res.status(403).json({ error: "Forbidden — letterhead not owned" });
    }
    if (req.body.fee_statement_id) {
      const fs = await dbSelectOne(`SELECT id FROM fee_statements WHERE id = $1 AND user_id = $2`, [req.body.fee_statement_id, userId]);
      if (!fs) return res.status(403).json({ error: "Forbidden — fee statement not owned" });
    }
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    const rows = await dbUpdate("invoices", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/invoices/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("invoices", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/fee-statements", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const officeId = req.user!.officeId || null;
    const rows = await dbSelect(
      `SELECT fs.*,
        CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name, 'cin', cl.cin, 'phone', cl.phone) ELSE NULL END as clients,
        CASE WHEN ca.id IS NOT NULL THEN json_build_object('title', ca.title, 'case_number', ca.case_number, 'court', ca.court, 'case_type', ca.case_type) ELSE NULL END as cases,
        CASE WHEN lh.id IS NOT NULL THEN json_build_object(
          'lawyer_name', lh.lawyer_name, 'name_fr', lh.name_fr, 'title_ar', lh.title_ar, 'title_fr', lh.title_fr,
          'bar_name_ar', lh.bar_name_ar, 'bar_name_fr', lh.bar_name_fr, 'address', lh.address, 'city', lh.city,
          'phone', lh.phone, 'email', lh.email, 'header_data', lh.header_data, 'template_path', lh.template_path
        ) ELSE NULL END as letterheads,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', fsi.id, 'fee_statement_id', fsi.fee_statement_id, 'case_id', fsi.case_id,
            'description', fsi.description, 'amount', fsi.amount, 'sort_order', fsi.sort_order
          ) ORDER BY fsi.sort_order)
          FROM fee_statement_items fsi WHERE fsi.fee_statement_id = fs.id
        ), '[]'::json) as fee_statement_items,
        COALESCE((
          SELECT json_agg(json_build_object(
            'id', fsc.id, 'fee_statement_id', fsc.fee_statement_id, 'case_id', fsc.case_id,
            'lawyer_fees', fsc.lawyer_fees, 'tax_rate', fsc.tax_rate, 'tax_amount', fsc.tax_amount,
            'subtotal', fsc.subtotal, 'total_amount', fsc.total_amount,
            'cases', CASE WHEN ca2.id IS NOT NULL THEN json_build_object('title', ca2.title, 'case_number', ca2.case_number, 'court', ca2.court, 'case_type', ca2.case_type) ELSE NULL END
          ))
          FROM fee_statement_cases fsc
          LEFT JOIN cases ca2 ON ca2.id = fsc.case_id
          WHERE fsc.fee_statement_id = fs.id
        ), '[]'::json) as fee_statement_cases
      FROM fee_statements fs
      LEFT JOIN clients cl ON cl.id = fs.client_id
      LEFT JOIN cases ca ON ca.id = fs.case_id
      LEFT JOIN letterheads lh ON lh.id = fs.letterhead_id
      WHERE ${officeId ? `(fs.office_id = $2 OR fs.user_id = $1)` : `fs.user_id = $1`}
      ORDER BY fs.created_at DESC`,
      officeId ? [userId, officeId] : [userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/fee-statements]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/fee-statements/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(
      `SELECT fs.*,
        CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name, 'cin', cl.cin, 'phone', cl.phone) ELSE NULL END as clients,
        CASE WHEN ca.id IS NOT NULL THEN json_build_object('title', ca.title, 'case_number', ca.case_number) ELSE NULL END as cases
      FROM fee_statements fs
      LEFT JOIN clients cl ON cl.id = fs.client_id
      LEFT JOIN cases ca ON ca.id = fs.case_id
      WHERE fs.id = $1 AND fs.user_id = $2`,
      [req.params.id, userId]
    );
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/fee-statements/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    if (req.body.client_id) {
      const cl = await dbSelectOne(`SELECT id FROM clients WHERE id = $1 AND user_id = $2`, [req.body.client_id, userId]);
      if (!cl) return res.status(403).json({ error: "Forbidden — client not owned" });
    }
    if (req.body.case_id) {
      const ca = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`, [req.body.case_id, userId]);
      if (!ca) return res.status(403).json({ error: "Forbidden — case not owned" });
    }
    if (req.body.letterhead_id) {
      const lh = await dbSelectOne(`SELECT id FROM letterheads WHERE id = $1 AND user_id = $2`, [req.body.letterhead_id, userId]);
      if (!lh) return res.status(403).json({ error: "Forbidden — letterhead not owned" });
    }
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    const rows = await dbUpdate("fee_statements", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/fee-statements/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("fee_statements", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/accounting-entries", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const year = parseInt((req.query.fiscal_year || req.query.year) as string, 10) || new Date().getFullYear();
    const rows = await dbSelect(
      `SELECT ae.*,
        CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name) ELSE NULL END as clients
      FROM accounting_entries ae
      LEFT JOIN clients cl ON cl.id = ae.client_id
      WHERE ae.user_id = $1 AND ae.fiscal_year = $2
      ORDER BY ae.created_at DESC`,
      [userId, year]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/accounting-entries]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/accounting-entries/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(
      `SELECT ae.*, CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name) ELSE NULL END as clients
       FROM accounting_entries ae LEFT JOIN clients cl ON cl.id = ae.client_id
       WHERE ae.id = $1 AND ae.user_id = $2`,
      [req.params.id, userId]
    );
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/accounting-entries", async (req, res) => {
  try {
    const userId = req.user!.userId;
    if (req.body.client_id) {
      const cl = await dbSelectOne(`SELECT id FROM clients WHERE id = $1 AND user_id = $2`, [req.body.client_id, userId]);
      if (!cl) return res.status(403).json({ error: "Forbidden — client not owned" });
    }
    const data = { ...req.body, user_id: userId };
    delete data.id;
    const row = await dbInsert("accounting_entries", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/accounting-entries POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/letterheads", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const rows = await dbSelect(
      `SELECT * FROM letterheads WHERE user_id = $1 ORDER BY created_at DESC`,
      [userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/letterheads/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const row = await dbSelectOne(`SELECT * FROM letterheads WHERE id = $1 AND user_id = $2`, [req.params.id, userId]);
    if (!row) return res.status(404).json({ error: "Not found" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/letterheads", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body, user_id: userId };
    delete data.id;
    if (data.header_data && typeof data.header_data === 'object') {
      data.header_data = JSON.stringify(data.header_data);
    }
    const row = await dbInsert("letterheads", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/letterheads POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/letterheads/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    if (data.header_data && typeof data.header_data === 'object') {
      data.header_data = JSON.stringify(data.header_data);
    }
    const rows = await dbUpdate("letterheads", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/letterheads/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("letterheads", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/invoice-receipts-audit", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { invoice_id, ...rest } = req.body;
    if (invoice_id) {
      const inv = await dbSelectOne(`SELECT id FROM invoices WHERE id = $1 AND user_id = $2`, [invoice_id, userId]);
      if (!inv) return res.status(403).json({ error: "Forbidden" });
    }
    const row = await dbInsert("invoice_receipts_audit", {
      invoice_id: invoice_id || null,
      user_id: userId,
      action: rest.action || 'receipt_generated',
      metadata: JSON.stringify(rest),
    });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/invoice-receipts-audit POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/invoice-receipts-audit", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const rows = await dbSelect(
      `SELECT * FROM invoice_receipts_audit WHERE user_id = $1 ORDER BY created_at DESC LIMIT 500`,
      [userId]
    );
    res.json({ data: rows });
  } catch (err: any) {
    if (err.code === '42P01') {
      return res.json({ data: [] });
    }
    console.error("[crud/invoice-receipts-audit GET]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/fee-statements", async (req, res) => {
  try {
    const userId = req.user!.userId;
    if (req.body.client_id) {
      const cl = await dbSelectOne(`SELECT id FROM clients WHERE id = $1 AND user_id = $2`, [req.body.client_id, userId]);
      if (!cl) return res.status(403).json({ error: "Forbidden — client not owned" });
    }
    if (req.body.case_id) {
      const ca = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`, [req.body.case_id, userId]);
      if (!ca) return res.status(403).json({ error: "Forbidden — case not owned" });
    }
    if (req.body.letterhead_id) {
      const lh = await dbSelectOne(`SELECT id FROM letterheads WHERE id = $1 AND user_id = $2`, [req.body.letterhead_id, userId]);
      if (!lh) return res.status(403).json({ error: "Forbidden — letterhead not owned" });
    }
    const data = { ...req.body, user_id: userId };
    delete data.id;
    const row = await dbInsert("fee_statements", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/fee-statements POST]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/fee-statement-items", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { fee_statement_id } = req.query;
    if (!fee_statement_id) return res.status(400).json({ error: "fee_statement_id required" });
    const fs = await dbSelectOne(`SELECT id FROM fee_statements WHERE id = $1 AND user_id = $2`, [fee_statement_id, userId]);
    if (!fs) return res.status(403).json({ error: "Forbidden" });
    const rows = await dbSelect(`SELECT * FROM fee_statement_items WHERE fee_statement_id = $1 ORDER BY sort_order`, [fee_statement_id]);
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/fee-statement-items", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const fs = await dbSelectOne(`SELECT id FROM fee_statements WHERE id = $1 AND user_id = $2`, [req.body.fee_statement_id, userId]);
    if (!fs) return res.status(403).json({ error: "Forbidden" });
    const data = { ...req.body };
    delete data.id;
    const row = await dbInsert("fee_statement_items", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/fee-statement-items/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const own = await dbSelectOne(`SELECT fsi.id FROM fee_statement_items fsi JOIN fee_statements fs ON fs.id = fsi.fee_statement_id WHERE fsi.id = $1 AND fs.user_id = $2`, [req.params.id, userId]);
    if (!own) return res.status(403).json({ error: "Forbidden" });
    const data = { ...req.body };
    delete data.id;
    const rows = await dbUpdate("fee_statement_items", { id: req.params.id }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/fee-statement-items/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const own = await dbSelectOne(`SELECT fsi.id FROM fee_statement_items fsi JOIN fee_statements fs ON fs.id = fsi.fee_statement_id WHERE fsi.id = $1 AND fs.user_id = $2`, [req.params.id, userId]);
    if (!own) return res.status(403).json({ error: "Forbidden" });
    const count = await dbDelete("fee_statement_items", { id: req.params.id });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/fee-statement-cases", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const { fee_statement_id } = req.query;
    if (!fee_statement_id) return res.status(400).json({ error: "fee_statement_id required" });
    const fs = await dbSelectOne(`SELECT id FROM fee_statements WHERE id = $1 AND user_id = $2`, [fee_statement_id, userId]);
    if (!fs) return res.status(403).json({ error: "Forbidden" });
    const rows = await dbSelect(
      `SELECT fsc.*, json_build_object('title', ca.title, 'case_number', ca.case_number, 'court', ca.court) as cases
       FROM fee_statement_cases fsc LEFT JOIN cases ca ON ca.id = fsc.case_id
       WHERE fsc.fee_statement_id = $1`, [fee_statement_id]);
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/fee-statement-cases", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const fs = await dbSelectOne(`SELECT id FROM fee_statements WHERE id = $1 AND user_id = $2`, [req.body.fee_statement_id, userId]);
    if (!fs) return res.status(403).json({ error: "Forbidden" });
    if (req.body.case_id) {
      const ca = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`, [req.body.case_id, userId]);
      if (!ca) return res.status(403).json({ error: "Forbidden — case not owned" });
    }
    const data = { ...req.body };
    delete data.id;
    const row = await dbInsert("fee_statement_cases", data);
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/fee-statement-cases/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const own = await dbSelectOne(`SELECT fsc.id FROM fee_statement_cases fsc JOIN fee_statements fs ON fs.id = fsc.fee_statement_id WHERE fsc.id = $1 AND fs.user_id = $2`, [req.params.id, userId]);
    if (!own) return res.status(403).json({ error: "Forbidden" });
    if (req.body.case_id) {
      const ca = await dbSelectOne(`SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`, [req.body.case_id, userId]);
      if (!ca) return res.status(403).json({ error: "Forbidden — case not owned" });
    }
    const data = { ...req.body };
    delete data.id;
    const rows = await dbUpdate("fee_statement_cases", { id: req.params.id }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/fee-statement-cases/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const own = await dbSelectOne(`SELECT fsc.id FROM fee_statement_cases fsc JOIN fee_statements fs ON fs.id = fsc.fee_statement_id WHERE fsc.id = $1 AND fs.user_id = $2`, [req.params.id, userId]);
    if (!own) return res.status(403).json({ error: "Forbidden" });
    const count = await dbDelete("fee_statement_cases", { id: req.params.id });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/accounting-entries/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    if (req.body.client_id) {
      const cl = await dbSelectOne(`SELECT id FROM clients WHERE id = $1 AND user_id = $2`, [req.body.client_id, userId]);
      if (!cl) return res.status(403).json({ error: "Forbidden — client not owned" });
    }
    const data = { ...req.body };
    delete data.id;
    delete data.user_id;
    const rows = await dbUpdate("accounting_entries", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/accounting-entries/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("accounting_entries", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[crud-financial]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/verify-invoice/:uuid", async (req, res) => {
  try {
    const { uuid } = req.params;
    if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid)) {
      return res.status(400).json({ error: "رمز غير صالح" });
    }
    const row = await dbSelectOne(
      `SELECT i.invoice_number, i.amount, i.payment_method, i.created_at, i.status, i.pdf_path,
        CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name) ELSE NULL END as clients,
        CASE WHEN lh.id IS NOT NULL THEN json_build_object('lawyer_name', lh.lawyer_name) ELSE NULL END as letterheads
       FROM invoices i
       LEFT JOIN clients cl ON cl.id = i.client_id
       LEFT JOIN letterheads lh ON lh.id = i.letterhead_id
       WHERE i.signature_uuid = $1
       LIMIT 1`,
      [uuid]
    );
    if (!row) return res.status(404).json({ error: "الوصل غير موجود" });
    res.json({ data: row });
  } catch (err: any) {
    console.error("[crud/verify-invoice]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

// ───────────────────────── liquidation_statements ─────────────────────────────
router.get("/liquidation-statements", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const rows = await dbSelect(
      `SELECT ls.*,
        CASE WHEN cl.id IS NOT NULL THEN json_build_object('full_name', cl.full_name, 'cin', cl.cin, 'phone', cl.phone) ELSE NULL END as clients,
        CASE WHEN ca.id IS NOT NULL THEN json_build_object('title', ca.title, 'case_number', ca.case_number, 'court', ca.court, 'case_type', ca.case_type) ELSE NULL END as cases,
        CASE WHEN lh.id IS NOT NULL THEN json_build_object(
          'lawyer_name', lh.lawyer_name, 'name_fr', lh.name_fr, 'title_ar', lh.title_ar, 'title_fr', lh.title_fr,
          'bar_name_ar', lh.bar_name_ar, 'bar_name_fr', lh.bar_name_fr, 'address', lh.address, 'city', lh.city,
          'phone', lh.phone, 'email', lh.email, 'header_data', lh.header_data, 'template_path', lh.template_path
        ) ELSE NULL END as letterheads
      FROM liquidation_statements ls
      LEFT JOIN clients cl    ON cl.id = ls.client_id
      LEFT JOIN cases ca      ON ca.id = ls.case_id
      LEFT JOIN letterheads lh ON lh.id = ls.letterhead_id
      WHERE ls.user_id = $1
      ORDER BY ls.created_at DESC`,
      [userId],
    );
    res.json({ data: rows });
  } catch (err: any) {
    console.error("[crud/liquidation-statements]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/liquidation-statements/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const data = { ...req.body, pdf_path: req.body.pdf_path } as Record<string, unknown>;
    delete data.user_id;
    delete data.id;
    delete data.signature_uuid;
    delete data.statement_number;
    const rows = await dbUpdate("liquidation_statements", { id: req.params.id, user_id: userId }, data);
    if (rows.length === 0) return res.status(404).json({ error: "Not found" });
    res.json({ data: rows[0] });
  } catch (err: any) {
    console.error("[crud/liquidation-statements PUT]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.delete("/liquidation-statements/:id", async (req, res) => {
  try {
    const userId = req.user!.userId;
    const count = await dbDelete("liquidation_statements", { id: req.params.id, user_id: userId });
    if (count === 0) return res.status(404).json({ error: "Not found" });
    res.json({ deleted: true });
  } catch (err: any) {
    console.error("[crud/liquidation-statements DELETE]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
