import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiPublicGet } from '@/lib/api';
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
    apiPublicGet<{ data: InvoiceData }>(`/api/crud/verify-invoice/${uuid}`)
      .then(res => {
        setInvoice(res?.data ?? null);
        setLoading(false);
      })
      .catch(err => {
        console.error('[VerifyInvoice] fetch:', err);
        setInvoice(null);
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
      <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50 gap-4 p-6" dir="ltr">
        <div className="h-20 w-20 rounded-full bg-red-100 flex items-center justify-center">
          <ShieldX className="h-10 w-10 text-red-500" />
        </div>
        <h1 className="text-xl font-bold text-red-600">Reçu introuvable</h1>
        <p className="text-sm text-gray-500 text-center">Aucun reçu correspondant à ce code n'a été trouvé</p>
      </div>
    );
  }

  const pdfUrl = `/api/invoice-pdf/${uuid}`;

  return (
    <div className="flex flex-col min-h-screen bg-gray-100" dir="ltr">

      {/* ── Verification banner ── */}
      <div className="bg-white border-b shadow-sm px-4 py-3 flex items-center gap-3 shrink-0">
        <div className="h-9 w-9 rounded-full bg-green-100 flex items-center justify-center shrink-0">
          <ShieldCheck className="h-5 w-5 text-green-600" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-green-700 leading-tight">Reçu vérifié ✓</p>
          <p className="text-xs text-gray-500 truncate">
            {invoice.letterheads?.lawyer_name && `${invoice.letterheads.lawyer_name} — `}
            {invoice.invoice_number}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-base font-bold text-primary" dir="ltr">{fmtMoney(Number(invoice.amount))} <span className="text-xs font-normal">MAD</span></p>
        </div>
      </div>

      {/* ── PDF viewer ── */}
      {invoice.pdf_path ? (
        <iframe
          src={pdfUrl}
          className="flex-1 w-full border-0"
          title="Reçu de paiement"
          style={{ minHeight: 'calc(100vh - 60px)' }}
        />
      ) : (
        <div className="flex flex-col items-center justify-center flex-1 p-8 gap-4 text-center">
          <ShieldCheck className="h-16 w-16 text-green-500" />
          <h2 className="text-lg font-bold text-green-700">Reçu vérifié</h2>
          <p className="text-sm text-gray-600">N° du reçu : <span className="font-mono font-bold">{invoice.invoice_number}</span></p>
          <p className="text-sm text-gray-600">Client : <span className="font-semibold">{invoice.clients?.full_name}</span></p>
          <p className="text-xl font-bold text-primary">{fmtMoney(Number(invoice.amount))} MAD</p>
          <p className="text-xs text-gray-400 mt-4">Fichier PDF non encore disponible — veuillez contacter l'avocat</p>
        </div>
      )}
    </div>
  );
};

export default VerifyInvoice;
