/**
 * POST /api/docx-to-pdf
 *
 * Accepts a base64-encoded .docx file in the request body,
 * converts it to PDF using LibreOffice, and returns the PDF binary.
 *
 * Request body (JSON):
 *   { "docx": "<base64-string>", "filename"?: "name.docx" }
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
  const { docx: docxBase64 } = req.body as { docx?: string };

  if (!docxBase64 || typeof docxBase64 !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "docx" base64 field.' });
    return;
  }

  /* Write docx to a temp file */
  const tmpDir  = await fs.mkdtemp(path.join(os.tmpdir(), 'docx-pdf-'));
  const docxPath = path.join(tmpDir, `invoice_${randomBytes(6).toString('hex')}.docx`);
  const pdfPath  = docxPath.replace(/\.docx$/, '.pdf');

  try {
    await fs.writeFile(docxPath, Buffer.from(docxBase64, 'base64'));

    /* Run LibreOffice headless conversion */
    await execFileAsync(LIBREOFFICE, [
      '--headless',
      '--convert-to', 'pdf',
      '--outdir', tmpDir,
      docxPath,
    ], { timeout: 30_000 });

    /* Read the output PDF */
    const pdfBuffer = await fs.readFile(pdfPath);

    res.set({
      'Content-Type':        'application/pdf',
      'Content-Disposition': 'attachment; filename="invoice.pdf"',
      'Content-Length':      pdfBuffer.length.toString(),
    });
    res.send(pdfBuffer);

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[docxToPdf] Conversion error:', msg);
    res.status(500).json({ error: 'PDF conversion failed.', detail: msg });
  } finally {
    /* Cleanup temp files (best-effort) */
    await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {/* ignore */});
  }
});

export default router;
