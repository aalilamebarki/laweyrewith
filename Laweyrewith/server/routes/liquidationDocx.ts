/**
 * Public liquidation-statement download routes — no auth required.
 * Mounted in server/index.ts under /api/liquidation-public.
 *
 * GET  /api/liquidation-public/data/:uuid
 *   Returns the LiquidationStatementRecord JSON (with joined client / case /
 *   letterhead) for a given signature_uuid. Used by the public verify page so
 *   that the frontend can client-side render the HTML and request a Word copy.
 *
 * POST /api/liquidation-public/docx/:uuid   body: { html: string }
 *   Validates that the uuid matches an existing liquidation statement, then
 *   converts the supplied HTML to a DOCX file and streams it back. The uuid
 *   gating prevents the endpoint from being abused as an open HTML→DOCX
 *   converter.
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
      WHERE ls.signature_uuid = $1
      LIMIT 1`,
      [uuid],
    );

    if (!row) {
      res.status(404).json({ error: 'Relevé de liquidation non trouvé' });
      return;
    }

    res.set('Cache-Control', 'no-store');
    res.json({ data: row });
  } catch (err) {
    console.error('[liquidationDocx/data]', err instanceof Error ? err.message : String(err));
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
      `SELECT statement_number FROM liquidation_statements WHERE signature_uuid = $1 LIMIT 1`,
      [uuid],
    );
    if (!row) {
      res.status(404).json({ error: 'Relevé de liquidation non trouvé' });
      return;
    }

    const docxBuffer = await convertHtmlToDocxBuffer(html);
    const outName    = `liquidation-${row.statement_number}.docx`;

    res.set({
      'Content-Type':        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(outName)}"`,
      'Content-Length':      docxBuffer.length.toString(),
      'Cache-Control':       'no-store',
    });
    res.send(docxBuffer);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('[liquidationDocx/docx]', detail);
    res.status(500).json({ error: 'DOCX conversion failed.', detail });
  }
});

export default router;
