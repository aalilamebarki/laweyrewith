/**
 * Public fee-statement download routes — no auth required.
 * Mounted in server/index.ts under /api/fee-statement-public.
 *
 * GET  /api/fee-statement-public/data/:uuid
 *   Returns the FeeStatementRecord JSON (with joined client / case /
 *   letterhead / fee_statement_items / fee_statement_cases) for a given
 *   signature_uuid. Used by the public verify page so that the frontend can
 *   client-side render the HTML and request a Word copy.
 *
 * POST /api/fee-statement-public/docx/:uuid   body: { html: string }
 *   Validates that the uuid matches an existing fee statement, then converts
 *   the supplied HTML to a DOCX file and streams it back. The uuid gating
 *   prevents the endpoint from being abused as an open HTML→DOCX converter.
 */
import express from 'express';
import { dbSelectOne } from '../lib/neonDb.js';
import { convertHtmlToDocxBuffer } from './htmlToDocx.js';

const router = express.Router();

const UUID_RE = /^[0-9a-f-]{36}$/i;

router.get('/data/:uuid', async (req: express.Request, res: express.Response) => {
  const { uuid } = req.params;

  if (!uuid || !UUID_RE.test(uuid)) {
    res.status(400).json({ error: 'Code invalide' });
    return;
  }

  try {
    const row = await dbSelectOne(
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
      LEFT JOIN clients cl    ON cl.id = fs.client_id
      LEFT JOIN cases ca      ON ca.id = fs.case_id
      LEFT JOIN letterheads lh ON lh.id = fs.letterhead_id
      WHERE fs.signature_uuid = $1
      LIMIT 1`,
      [uuid],
    );

    if (!row) {
      res.status(404).json({ error: "Relevé d'honoraires non trouvé" });
      return;
    }

    res.set('Cache-Control', 'no-store');
    res.json({ data: row });
  } catch (err) {
    console.error('[feeStatementDocx/data]', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Erreur du serveur' });
  }
});

router.post('/docx/:uuid', async (req: express.Request, res: express.Response) => {
  const { uuid } = req.params;
  const { html } = (req.body ?? {}) as { html?: string };

  if (!uuid || !UUID_RE.test(uuid)) {
    res.status(400).json({ error: 'Code invalide' });
    return;
  }
  if (!html || typeof html !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "html" field.' });
    return;
  }

  try {
    const row = await dbSelectOne<{ statement_number: string }>(
      `SELECT statement_number FROM fee_statements WHERE signature_uuid = $1 LIMIT 1`,
      [uuid],
    );
    if (!row) {
      res.status(404).json({ error: "Relevé d'honoraires non trouvé" });
      return;
    }

    const docxBuffer = await convertHtmlToDocxBuffer(html);
    const outName    = `releve-honoraires-${row.statement_number}.docx`;

    res.set({
      'Content-Type':        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(outName)}"`,
      'Content-Length':      docxBuffer.length.toString(),
      'Cache-Control':       'no-store',
    });
    res.send(docxBuffer);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('[feeStatementDocx/docx]', detail);
    res.status(500).json({ error: 'DOCX conversion failed.', detail });
  }
});

export default router;
