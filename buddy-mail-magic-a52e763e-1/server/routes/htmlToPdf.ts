/**
 * POST /api/html-to-pdf
 *
 * Accepts a raw HTML string in the request body,
 * writes it to a temp file, converts it to PDF via LibreOffice,
 * and streams the PDF back to the client.
 *
 * Request body (JSON):
 *   { "html": "<full html string>" }
 *
 * Response: application/pdf binary
 */
import express from 'express';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { randomBytes } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';

const execFileAsync = promisify(execFile);
const router = express.Router();

const LIBREOFFICE = process.env.LIBREOFFICE_BIN || 'libreoffice';

router.post('/', async (req: express.Request, res: express.Response) => {
  const { html } = req.body as { html?: string };

  if (!html || typeof html !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "html" field.' });
    return;
  }

  const tmpDir  = await fs.mkdtemp(path.join(os.tmpdir(), 'html-pdf-'));
  const htmlPath = path.join(tmpDir, `receipt_${randomBytes(6).toString('hex')}.html`);
  const pdfPath  = htmlPath.replace(/\.html$/, '.pdf');

  try {
    await fs.writeFile(htmlPath, html, 'utf8');

    await execFileAsync(LIBREOFFICE, [
      '--headless',
      '--convert-to', 'pdf',
      '--outdir', tmpDir,
      htmlPath,
    ], { timeout: 30_000 });

    const pdfBuffer = await fs.readFile(pdfPath);

    res.set({
      'Content-Type':        'application/pdf',
      'Content-Disposition': 'attachment; filename="receipt.pdf"',
      'Content-Length':      pdfBuffer.length.toString(),
    });
    res.send(pdfBuffer);

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[htmlToPdf] Conversion error:', msg);
    res.status(500).json({ error: 'PDF conversion failed.', detail: msg });
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => { /* ignore */ });
  }
});

export default router;
