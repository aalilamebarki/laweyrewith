import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, ShieldCheck, ShieldX } from 'lucide-react';
import { fmtMoney } from '@/lib/formatters';

interface InvoiceData {
  invoice_number: string;
  amount: number;
  payment_method: string;
  created_at: string;
  status: string;
  pdf_path: string | null;
  clients?: { full_name: string } | null;
  letterheads?: { lawyer_name: string } | null;
}

const VerifyInvoice = () => {
  const { uuid } = useParams<{ uuid: string }>();
  const [loading, setLoading]   = useState(true);
  const [invoice, setInvoice]   = useState<InvoiceData | null>(null);

  useEffect(() => {
    if (!uuid) return;
    supabase
      .from('invoices')
      .select('invoice_number, amount, payment_method, created_at, status, pdf_path, clients(full_name), letterheads(lawyer_name)')
      .eq('signature_uuid', uuid)
      .maybeSingle()
      .then(({ data }) => {
        setInvoice(data as InvoiceData | null);
        setLoading(false);
      });
  }, [uuid]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-gray-50">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 gap-4 p-6" dir="rtl">
        <div className="h-20 w-20 rounded-full bg-red-100 flex items-center justify-center">
          <ShieldX className="h-10 w-10 text-red-500" />
        </div>
        <h1 className="text-xl font-bold text-red-600">وصل غير موجود</h1>
        <p className="text-sm text-gray-500 text-center">لم يتم العثور على وصل مطابق لهذا الرمز</p>
      </div>
    );
  }

  const pdfUrl = `/api/invoice-pdf/${uuid}`;

  return (
    <div className="flex flex-col min-h-screen bg-gray-100" dir="rtl">

      {/* ── Verification banner ── */}
      <div className="bg-white border-b shadow-sm px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="h-9 w-9 rounded-full bg-green-100 flex items-center justify-center shrink-0">
          <ShieldCheck className="h-5 w-5 text-green-600" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-green-700 leading-tight">وصل موثّق ✓</p>
          <p className="text-xs text-gray-500 truncate">
            {invoice.letterheads?.lawyer_name && `${invoice.letterheads.lawyer_name} — `}
            {invoice.invoice_number}
          </p>
        </div>
        <div className="text-left shrink-0">
          <p className="text-base font-bold text-primary">{fmtMoney(Number(invoice.amount))} <span className="text-xs font-normal">د.م</span></p>
        </div>
      </div>

      {/* ── PDF viewer ── */}
      {invoice.pdf_path ? (
        <iframe
          src={pdfUrl}
          className="flex-1 w-full border-0"
          title="وصل الأداء"
          style={{ minHeight: 'calc(100vh - 60px)' }}
        />
      ) : (
        /* Fallback: no PDF stored yet */
        <div className="flex flex-col items-center justify-center flex-1 p-8 gap-4 text-center">
          <ShieldCheck className="h-16 w-16 text-green-500" />
          <h2 className="text-lg font-bold text-green-700">وصل موثّق</h2>
          <p className="text-sm text-gray-600">رقم الوصل: <span className="font-mono font-bold">{invoice.invoice_number}</span></p>
          <p className="text-sm text-gray-600">الموكل: <span className="font-semibold">{invoice.clients?.full_name}</span></p>
          <p className="text-xl font-bold text-primary">{fmtMoney(Number(invoice.amount))} درهم</p>
          <p className="text-xs text-gray-400 mt-4">ملف PDF غير متاح بعد — يرجى مراجعة المحامي</p>
        </div>
      )}
    </div>
  );
};

export default VerifyInvoice;
