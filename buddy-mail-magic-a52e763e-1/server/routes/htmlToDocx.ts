/**
 * POST /api/html-to-docx
 *
 * Accepts a raw HTML string, converts it to DOCX via html-to-docx (pure Node.js),
 * and streams the DOCX back to the client.
 *
 * Request body (JSON):
 *   { "html": "<full html string>", "filename"?: "output.docx" }
 *
 * Response: application/vnd.openxmlformats-officedocument.wordprocessingml.document
 */
import express from 'express';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const HTMLtoDOCX = require('html-to-docx') as (
  html: string,
  header: null,
  options: Record<string, unknown>
) => Promise<Buffer>;

const router = express.Router();

router.post('/', async (req: express.Request, res: express.Response) => {
  const { html, filename } = req.body as { html?: string; filename?: string };

  if (!html || typeof html !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "html" field.' });
    return;
  }

  try {
    const docxBuffer = await HTMLtoDOCX(html, null, {
      orientation:         'portrait',
      margins: { top: 720, right: 720, bottom: 720, left: 720 },
      font:                'Arial',
      fontSize:            24,
      complexScriptsFont:  'Arial',
      table:               { row: { cantSplit: true } },
      footer:              false,
      pageNumber:          false,
      decodeUnicode:       true,
    });

    const outName = filename || 'document.docx';

    res.set({
      'Content-Type':        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(outName)}"`,
      'Content-Length':      docxBuffer.length.toString(),
    });
    res.send(docxBuffer);

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[htmlToDocx] Conversion error:', msg);
    res.status(500).json({ error: 'DOCX conversion failed.', detail: msg });
  }
});

export default router;
