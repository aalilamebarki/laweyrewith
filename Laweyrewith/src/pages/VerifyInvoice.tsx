import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { apiPublicGet } from '@/lib/api';
import { Loader2, ShieldCheck, ShieldX, Download } from 'lucide-react';
import { fmtMoney } from '@/lib/formatters';
import type { InvoiceRecord } from '@/hooks/useInvoices';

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
  const [downloadingDocx, setDownloadingDocx] = useState(false);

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

  const handleDownloadDocx = async () => {
    if (!uuid || downloadingDocx) return;
    setDownloadingDocx(true);
    try {
      // 1. Fetch the full invoice record (public endpoint, gated by uuid)
      const dataRes = await fetch(`/api/invoice-public/data/${uuid}`);
      if (!dataRes.ok) throw new Error('Impossible de charger les données');
      const { data } = await dataRes.json() as { data: InvoiceRecord };

      // 2. Render the same HTML used for the PDF, client-side
      const { generateReceiptHtml } = await import('@/lib/generate-receipt-html');
      const html = await generateReceiptHtml(data);

      // 3. Convert to DOCX via the public, uuid-gated endpoint
      const docxRes = await fetch(`/api/invoice-public/docx/${uuid}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ html }),
      });
      if (!docxRes.ok) throw new Error('La conversion Word a échoué');

      const blob = await docxRes.blob();
      const clientName = data.clients?.full_name || '';
      const filename = `وصل_أداء_${clientName}_${data.invoice_number}.docx`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error('[VerifyInvoice] docx download failed', err);
      alert(err instanceof Error ? err.message : 'Le téléchargement a échoué');
    } finally {
      setDownloadingDocx(false);
    }
  };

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

      {/* ── Download bar ── */}
      {invoice.pdf_path && (
        <div className="bg-blue-50 border-b border-blue-100 px-4 py-2 flex items-center justify-end gap-2 flex-wrap">
          <a
            href={pdfUrl}
            download={`recu-${invoice.invoice_number}.pdf`}
            className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium bg-white border border-blue-200 text-blue-700 hover:bg-blue-100 transition-colors"
          >
            <Download className="h-3.5 w-3.5" /> PDF
          </a>
          <button
            type="button"
            onClick={handleDownloadDocx}
            disabled={downloadingDocx}
            className="inline-flex items-center gap-1.5 h-7 px-3 rounded-md text-xs font-medium bg-white border border-sky-200 text-sky-700 hover:bg-sky-100 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            {downloadingDocx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Word
          </button>
        </div>
      )}

      {/* ── PDF viewer ── */}
      {invoice.pdf_path ? (
        <iframe
          src={pdfUrl}
          className="flex-1 w-full border-0"
          title="Reçu de paiement"
          style={{ minHeight: 'calc(100vh - 100px)' }}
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
