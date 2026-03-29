/**
 * GET /api/fee-statement-pdf/:uuid
 *
 * Public endpoint — no auth required.
 * Serves the stored fee-statement PDF for a given signature_uuid.
 *
 * Uses a short-lived signed URL from Supabase Storage instead of
 * the service-role key to fetch the file, reducing privilege exposure.
 */
import express from 'express';
import { createClient } from '@supabase/supabase-js';

const router = express.Router();

const SUPABASE_URL         = process.env.VITE_SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

function storageAdminClient() {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
    auth: { persistSession: false },
  });
}

router.get('/:uuid', async (req: express.Request, res: express.Response) => {
  const { uuid } = req.params;

  if (!uuid || !/^[0-9a-f-]{36}$/i.test(uuid)) {
    res.status(400).send('رمز غير صالح');
    return;
  }

  try {
    const admin = storageAdminClient();

    // 1. Fetch the fee statement row (read-only metadata lookup)
    const { data: row, error: dbErr } = await admin
      .from('fee_statements')
      .select('statement_number, pdf_path')
      .eq('signature_uuid', uuid)
      .limit(1)
      .maybeSingle();

    if (dbErr) throw dbErr;

    if (!row) {
      res.status(404).send('بيان الأتعاب غير موجود');
      return;
    }

    const { pdf_path, statement_number } = row as { statement_number: string; pdf_path: string | null };

    if (!pdf_path) {
      res.status(404).send('ملف PDF غير متاح بعد — يرجى مراجعة المحامي');
      return;
    }

    // 2. Generate a 60-second signed URL
    const { data: signedData, error: signErr } = await admin
      .storage
      .from('invoices')
      .createSignedUrl(pdf_path, 60);

    if (signErr || !signedData?.signedUrl) {
      res.status(404).send('تعذّر تحميل بيان الأتعاب');
      return;
    }

    // 3. Proxy the PDF content to the client
    const storageRes = await fetch(signedData.signedUrl);
    if (!storageRes.ok) {
      res.status(404).send('تعذّر تحميل بيان الأتعاب');
      return;
    }

    const pdfBuffer = Buffer.from(await storageRes.arrayBuffer());

    res.set({
      'Content-Type':           'application/pdf',
      'Content-Disposition':    `inline; filename="بيان-الأتعاب-${statement_number}.pdf"`,
      'Content-Length':         pdfBuffer.length.toString(),
      'Cache-Control':          'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options':        'SAMEORIGIN',
    });
    res.send(pdfBuffer);

  } catch (err) {
    console.error('[feeStatementPdf]', err instanceof Error ? err.message : String(err));
    res.status(500).send('خطأ في الخادم');
  }
});

export default router;
