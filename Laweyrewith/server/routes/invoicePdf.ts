/**
 * GET /api/invoice-pdf/:uuid
 *
 * Public endpoint — no auth required.
 * Serves the stored receipt PDF for a given signature_uuid.
 *
 * DB lookup uses Neon. File served from local filesystem (uploads/invoices/).
 */
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { dbSelectOne } from '../lib/neonDb.js';

const router = express.Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INVOICES_DIR = path.resolve(__dirname, '../../uploads/invoices');

fs.mkdirSync(INVOICES_DIR, { recursive: true });

router.get('/:uuid', async (req: express.Request, res: express.Response) => {
  const { uuid } = req.params;

  if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid)) {
    res.status(400).send('رمز غير صالح');
    return;
  }

  try {
    const row = await dbSelectOne(
      `SELECT invoice_number, pdf_path FROM invoices WHERE signature_uuid=$1 LIMIT 1`,
      [uuid]
    );

    if (!row) {
      res.status(404).send('الوصل غير موجود');
      return;
    }

    const { pdf_path, invoice_number } = row as { invoice_number: string; pdf_path: string | null };

    if (!pdf_path) {
      res.status(404).send('ملف PDF غير متاح بعد — يرجى مراجعة المحامي');
      return;
    }

    const fileName = path.basename(pdf_path);
    const filePath = path.join(INVOICES_DIR, fileName);

    if (!fs.existsSync(filePath)) {
      res.status(404).send('تعذّر تحميل الوصل');
      return;
    }

    const pdfBuffer = fs.readFileSync(filePath);

    res.set({
      'Content-Type':           'application/pdf',
      'Content-Disposition':    `inline; filename="وصل-${invoice_number}.pdf"`,
      'Content-Length':         pdfBuffer.length.toString(),
      'Cache-Control':          'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options':        'SAMEORIGIN',
    });
    res.send(pdfBuffer);

  } catch (err) {
    console.error('[invoicePdf]', err instanceof Error ? err.message : String(err));
    res.status(500).send('خطأ في الخادم');
  }
});

export default router;
