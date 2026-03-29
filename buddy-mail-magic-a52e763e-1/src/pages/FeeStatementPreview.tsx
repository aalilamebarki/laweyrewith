import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Loader2, ArrowRight, Printer, FileText, FileDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { FeeStatementRecord } from '@/hooks/useFeeStatements';

const SELECT = '*, clients(full_name, cin, phone), cases(title, case_number, court, case_type), letterheads(lawyer_name, name_fr, title_ar, title_fr, bar_name_ar, bar_name_fr, address, city, phone, email, header_data, template_path), fee_statement_items(*), fee_statement_cases(*, cases(title, case_number, court, case_type))';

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

  const handleDownload = async () => {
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
    if (!html) return;
    const w = window.open('', '_blank');
    if (w) { w.document.write(html); w.document.close(); w.print(); }
  };

  if (loading || generating) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-3" style={{ background: '#f8f9fb' }}>
        <Loader2 className="h-8 w-8 animate-spin" style={{ color: '#5b7fa6' }} />
        <span className="text-sm text-gray-500">{loading ? 'جاري تحميل البيان...' : 'جاري إنشاء المستند...'}</span>
      </div>
    );
  }

  if (!statement || !html) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4" dir="rtl" style={{ background: '#f8f9fb' }}>
        <FileText className="h-16 w-16 opacity-20 text-gray-400" />
        <p className="text-lg font-medium text-gray-600">بيان الأتعاب غير موجود</p>
        <Link to="/dashboard/billing" className="text-sm underline text-blue-600">العودة للفوترة</Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col" style={{ background: '#e8ecf0' }} dir="rtl">

      {/* ── Toolbar ── */}
      <div className="flex items-center justify-between px-4 py-2 shadow-sm sticky top-0 z-10"
           style={{ background: '#1a3a5c' }}>
        <div className="flex items-center gap-2">
          <Link to="/dashboard/billing">
            <Button size="sm" variant="ghost"
                    className="text-white hover:bg-white/10 gap-1.5 text-xs h-8">
              <ArrowRight className="h-3.5 w-3.5" />
              رجوع
            </Button>
          </Link>
          <span className="text-white/60 text-xs hidden sm:inline">بيان الأتعاب — {statement.statement_number}</span>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost"
                  className="text-white hover:bg-white/10 gap-1.5 text-xs h-8"
                  onClick={handlePrint}>
            <Printer className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">طباعة</span>
          </Button>
          <Button size="sm" variant="ghost"
                  className="text-white hover:bg-white/10 gap-1.5 text-xs h-8"
                  onClick={handleDownloadDocx} disabled={downloadingDocx}>
            {downloadingDocx ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            Word
          </Button>
          <Button size="sm" variant="ghost"
                  className="text-white hover:bg-white/10 gap-1.5 text-xs h-8"
                  onClick={handleDownload} disabled={downloading}>
            {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
            PDF
          </Button>
        </div>
      </div>

      {/* ── A4 Preview ── */}
      <div className="flex-1 flex items-start justify-center p-6 overflow-auto">
        <iframe
          srcDoc={html}
          className="shadow-2xl border-0 bg-white"
          style={{ width: '210mm', minHeight: '297mm' }}
          title="معاينة بيان الأتعاب"
          sandbox="allow-same-origin allow-popups"
        />
      </div>

    </div>
  );
};

export default FeeStatementPreview;
