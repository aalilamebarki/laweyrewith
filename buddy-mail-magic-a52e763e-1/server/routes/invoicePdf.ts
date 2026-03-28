/**
 * GET /api/invoice-pdf/:uuid
 *
 * Public endpoint — no auth required.
 * Serves the stored receipt PDF for a given signature_uuid.
 * The UUID is unguessable (v4), so only QR-code holders can access it.
 *
 * Response:
 *  - 200  application/pdf  (inline — shown in browser)
 *  - 404  if uuid not found or no pdf stored yet
 */
import express from 'express';

const router = express.Router();

const SUPABASE_URL         = process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

router.get('/:uuid', async (req: express.Request, res: express.Response) => {
  const { uuid } = req.params;

  if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid)) {
    res.status(400).send('رمز غير صالح');
    return;
  }

  try {
    // 1. Fetch the invoice row
    const apiRes = await fetch(
      `${SUPABASE_URL}/rest/v1/invoices?signature_uuid=eq.${encodeURIComponent(uuid)}&select=id,invoice_number,pdf_path&limit=1`,
      {
        headers: {
          apikey:        SUPABASE_SERVICE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
          Accept:        'application/json',
        },
      },
    );

    if (!apiRes.ok) throw new Error(`Supabase query failed: ${apiRes.status}`);
    const rows = await apiRes.json() as Array<{ id: string; invoice_number: string; pdf_path: string | null }>;

    if (!rows || rows.length === 0) {
      res.status(404).send('الوصل غير موجود');
      return;
    }

    const { pdf_path, invoice_number } = rows[0];

    if (!pdf_path) {
      res.status(404).send('ملف PDF غير متاح بعد — يرجى مراجعة المحامي');
      return;
    }

    // 2. Download from Supabase Storage using service key
    const storageRes = await fetch(
      `${SUPABASE_URL}/storage/v1/object/invoices/${pdf_path}`,
      {
        headers: {
          apikey:        SUPABASE_SERVICE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
        },
      },
    );

    if (!storageRes.ok) {
      res.status(404).send('تعذّر تحميل الوصل');
      return;
    }

    const pdfBuffer = Buffer.from(await storageRes.arrayBuffer());

    res.set({
      'Content-Type':           'application/pdf',
      'Content-Disposition':    `inline; filename="وصل-${invoice_number}.pdf"`,
      'Content-Length':         pdfBuffer.length.toString(),
      'Cache-Control':          'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(pdfBuffer);

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[invoicePdf]', msg);
    res.status(500).send('خطأ في الخادم');
  }
});

export default router;
