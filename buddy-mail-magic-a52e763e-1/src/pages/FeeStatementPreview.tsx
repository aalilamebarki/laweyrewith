import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, ArrowRight, Printer, FileText, FileDown, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { FeeStatementRecord } from '@/hooks/useFeeStatements';

const SELECT = '*, clients(full_name, cin, phone), cases(title, case_number, court, case_type), letterheads(lawyer_name, name_fr, title_ar, title_fr, bar_name_ar, bar_name_fr, address, city, phone, email, header_data, template_path), fee_statement_items(*), fee_statement_cases(*, cases(title, case_number, court, case_type))';

const NAVY = '#1a2a44';
const GOLD = '#c5a059';

const FeeStatementPreview = () => {
  const { id } = useParams<{ id: string }>();
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [html, setHtml] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [downloadingDocx, setDownloadingDocx] = useState(false);
  const [statement, setStatement] = useState<FeeStatementRecord | null>(null);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    supabase
      .from('fee_statements')
      .select(SELECT)
      .eq('id', id)
      .maybeSingle()
      .then(async ({ data }) => {
        if (!data) { setLoading(false); return; }
        const stmt = data as unknown as FeeStatementRecord;
        setStatement(stmt);
        setGenerating(true);
        try {
          const { generateFeeStatementHtml } = await import('@/lib/generate-fee-statement-html');
          const generated = await generateFeeStatementHtml(stmt);
          setHtml(generated);
        } catch (e) {
          console.error('HTML generation failed', e);
        } finally {
          setGenerating(false);
          setLoading(false);
        }
      });
  }, [id]);

  const handleDownloadPdf = async () => {
    if (!statement) return;
    setDownloading(true);
    try {
      const { downloadFeeStatementPdf } = await import('@/lib/dynamic-pdf-downloads');
      await downloadFeeStatementPdf(statement);
    } finally { setDownloading(false); }
  };

  const handleDownloadDocx = async () => {
    if (!statement) return;
    setDownloadingDocx(true);
    try {
      const { exportFeeStatementDocx } = await import('@/lib/export-fee-statement-docx');
      await exportFeeStatementDocx(statement);
    } finally { setDownloadingDocx(false); }
  };

  const handlePrint = () => {
    const iframe = document.getElementById('fee-statement-iframe') as HTMLIFrameElement | null;
    if (iframe?.contentWindow) {
      iframe.contentWindow.print();
    } else {
      window.print();
    }
  };

  if (loading || generating) {
    return (
      <div className="flex items-center justify-center min-h-screen" style={{ background: '#f4f1eb' }}>
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin" style={{ color: NAVY }} />
          <span className="text-sm" style={{ color: '#646464' }}>
            {generating ? 'جاري إنشاء البيان...' : 'جاري التحميل...'}
          </span>
        </div>
      </div>
    );
  }

  if (!statement || !html) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4" dir="rtl" style={{ background: '#f4f1eb' }}>
        <FileText className="h-16 w-16 opacity-20" style={{ color: NAVY }} />
        <p className="text-lg font-medium" style={{ color: NAVY }}>بيان الأتعاب غير موجود</p>
        <Link to="/dashboard/billing" className="text-sm underline" style={{ color: GOLD }}>
          العودة للفوترة
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: '#f4f1eb' }}>

      {/* ── Sticky action bar — identical to receipt (InvoicePreview) ── */}
      <div className="sticky top-0 z-50 backdrop-blur-md border-b flex-shrink-0"
        style={{ background: 'rgba(26,42,68,0.94)', borderColor: 'rgba(197,160,89,0.25)' }}>
        <div className="max-w-[210mm] mx-auto px-4 py-2.5 flex items-center justify-between" dir="rtl">
          <Link to="/dashboard/billing"
            className="text-sm flex items-center gap-2 transition-opacity hover:opacity-75"
            style={{ color: GOLD }}>
            <ArrowRight className="h-4 w-4" />
            العودة للفوترة
          </Link>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={handlePrint}
              className="gap-1.5 text-white/80 hover:text-white hover:bg-white/10">
              <Printer className="h-3.5 w-3.5" /> طباعة
            </Button>
            <Button variant="ghost" size="sm" onClick={handleDownloadDocx} disabled={downloadingDocx}
              className="gap-1.5 text-white/80 hover:text-white hover:bg-white/10">
              {downloadingDocx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
              Word
            </Button>
            <Button size="sm" onClick={handleDownloadPdf} disabled={downloading}
              className="gap-1.5 font-medium"
              style={{ backgroundColor: GOLD, color: NAVY }}>
              {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              PDF
            </Button>
          </div>
        </div>
      </div>

      {/* ── HTML preview in iframe — same as how receipt PDF looks ── */}
      <div className="flex-1 flex items-start justify-center py-8 px-2">
        <iframe
          id="fee-statement-iframe"
          srcDoc={html}
          className="w-full max-w-[210mm] shadow-2xl border-0 bg-white"
          style={{ minHeight: '297mm', height: '100%' }}
          title="بيان الأتعاب"
          sandbox="allow-same-origin allow-popups allow-scripts"
        />
      </div>
    </div>
  );
};

export default FeeStatementPreview;
