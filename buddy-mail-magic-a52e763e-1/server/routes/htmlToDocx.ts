/**
 * POST /api/html-to-docx
 *
 * Accepts a raw HTML string, converts it to DOCX via LibreOffice,
 * and streams the DOCX back to the client.
 *
 * Request body (JSON):
 *   { "html": "<full html string>", "filename"?: "output.docx" }
 *
 * Response: application/vnd.openxmlformats-officedocument.wordprocessingml.document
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
  const { html, filename } = req.body as { html?: string; filename?: string };

  if (!html || typeof html !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "html" field.' });
    return;
  }

  const tmpDir   = await fs.mkdtemp(path.join(os.tmpdir(), 'html-docx-'));
  const htmlPath = path.join(tmpDir, `doc_${randomBytes(6).toString('hex')}.html`);
  const docxPath = htmlPath.replace(/\.html$/, '.docx');

  try {
    await fs.writeFile(htmlPath, html, 'utf8');

    await execFileAsync(LIBREOFFICE, [
      '--headless',
      '--convert-to', 'docx',
      '--outdir', tmpDir,
      htmlPath,
    ], { timeout: 30_000 });

    const docxBuffer = await fs.readFile(docxPath);
    const outName    = filename || 'document.docx';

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
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => { /* ignore */ });
  }
});

export default router;
