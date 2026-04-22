/**
 * Public legal-request download routes — no auth required.
 * Mounted in server/index.ts under /api/requests-public.
 *
 * GET  /api/requests-public/data/:sealCode
 *   Returns the stored RequestHtmlData JSON for a given seal_code. Used by the
 *   public verify page so the frontend can client-side render the HTML and
 *   request a Word copy.
 *
 * POST /api/requests-public/docx/:sealCode   body: { html: string }
 *   Validates that the seal_code matches an existing request seal, then
 *   converts the supplied HTML to a DOCX file and streams it back. The seal
 *   gating prevents the endpoint from being abused as an open HTML→DOCX
 *   converter.
 */
import express from 'express';
import { dbSelectOne } from '../lib/neonDb.js';
import { convertHtmlToDocxBuffer } from './htmlToDocx.js';

const router = express.Router();

const SEAL_RE = /^[A-Za-z0-9_-]{8,128}$/;

router.get('/data/:sealCode', async (req: express.Request, res: express.Response) => {
  const { sealCode } = req.params;

  if (!sealCode || !SEAL_RE.test(sealCode)) {
    res.status(400).json({ error: 'Code invalide' });
    return;
  }

  try {
    const row = await dbSelectOne<{
      seal_code: string;
      request_label: string;
      case_number: string | null;
      client_name: string | null;
      request_data: unknown;
      created_at: string;
    }>(
      `SELECT seal_code, request_label, case_number, client_name, request_data, created_at
         FROM request_seals
        WHERE seal_code = $1
        LIMIT 1`,
      [sealCode],
    );

    if (!row) {
      res.status(404).json({ error: 'Demande non trouvée' });
      return;
    }
    // Light shape check — the verify page calls generateRequestHtml(data) and
    // would crash on malformed payloads; reject early instead.
    const data = row.request_data as Record<string, unknown> | null;
    if (
      !data ||
      typeof data !== 'object' ||
      Array.isArray(data) ||
      typeof data.requestType !== 'string' ||
      !Array.isArray((data as { opponents?: unknown }).opponents)
    ) {
      res.status(404).json({ error: 'Données de régénération indisponibles pour cette demande.' });
      return;
    }

    res.set('Cache-Control', 'no-store');
    res.json({
      data,
      meta: {
        seal_code:    row.seal_code,
        request_label: row.request_label,
        case_number:  row.case_number,
        client_name:  row.client_name,
        created_at:   row.created_at,
      },
    });
  } catch (err) {
    console.error('[requestsDocx/data]', err instanceof Error ? err.message : String(err));
    res.status(500).json({ error: 'Erreur du serveur' });
  }
});

router.post('/docx/:sealCode', async (req: express.Request, res: express.Response) => {
  const { sealCode } = req.params;
  const { html } = (req.body ?? {}) as { html?: string };

  if (!sealCode || !SEAL_RE.test(sealCode)) {
    res.status(400).json({ error: 'Code invalide' });
    return;
  }
  if (!html || typeof html !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "html" field.' });
    return;
  }

  try {
    const row = await dbSelectOne<{ request_label: string; case_number: string | null }>(
      `SELECT request_label, case_number FROM request_seals WHERE seal_code = $1 LIMIT 1`,
      [sealCode],
    );
    if (!row) {
      res.status(404).json({ error: 'Demande non trouvée' });
      return;
    }

    const docxBuffer = await convertHtmlToDocxBuffer(html);
    const safeLabel = (row.request_label || 'request').replace(/[/\\:*?"<>|]/g, '-');
    const safeNum   = (row.case_number   || '').replace(/[/\\:*?"<>|]/g, '-');
    const outName   = safeNum ? `${safeLabel} — ${safeNum}.docx` : `${safeLabel}.docx`;

    res.set({
      'Content-Type':        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(outName)}"`,
      'Content-Length':      docxBuffer.length.toString(),
      'Cache-Control':       'no-store',
    });
    res.send(docxBuffer);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('[requestsDocx/docx]', detail);
    res.status(500).json({ error: 'DOCX conversion failed.', detail });
  }
});

export default router;
