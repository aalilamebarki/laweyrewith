import { useState, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  FileText, Plus, Download, Loader2, Search, Pencil, Eye,
  MoreVertical, Scale, CalendarDays, User, Briefcase, ChevronLeft,
  ShieldCheck, Printer, X,
} from 'lucide-react';
import DocxPreview, { type DocxPreviewHandle } from '@/components/DocxPreview';
import { useFeeStatements, type FeeStatementRecord } from '@/hooks/useFeeStatements';
import { useToast } from '@/hooks/use-toast';
import { formatDateShort } from '@/lib/formatters';
import CreateFeeStatementDialog from '@/components/invoices/CreateFeeStatementDialog';

const fmt = (n: number) => n.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const getCaseNumbers = (s: FeeStatementRecord) => {
  if (s.fee_statement_cases && s.fee_statement_cases.length > 0)
    return s.fee_statement_cases.map(fc => fc.cases?.case_number).filter(Boolean).join(' / ');
  return s.cases?.case_number || null;
};

const FeeStatements = () => {
  const { statements, loading, refetch } = useFeeStatements();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editStatement, setEditStatement] = useState<FeeStatementRecord | null>(null);
  const [search, setSearch] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [securePreviewing, setSecurePreviewing] = useState<string | null>(null);
  const docxPreviewRef = useRef<DocxPreviewHandle>(null);

  const filtered = statements.filter(s =>
    !search ||
    s.statement_number.toLowerCase().includes(search.toLowerCase()) ||
    s.clients?.full_name?.includes(search) ||
    s.cases?.title?.includes(search)
  );

  const totalFees    = filtered.reduce((sum, s) => sum + Number(s.lawyer_fees), 0);
  const totalTax     = filtered.reduce((sum, s) => sum + Number(s.tax_amount), 0);
  const totalAmount  = filtered.reduce((sum, s) => sum + Number(s.total_amount), 0);

  const previewSecure = async (s: FeeStatementRecord) => {
    setSecurePreviewing(s.id);
    try {
      const { generateFeeStatementHtml } = await import('@/lib/generate-fee-statement-html');
      const html = await generateFeeStatementHtml(s);
      setPreviewHtml(html);
    } catch (e: unknown) {
      toast({ title: 'خطأ في المعاينة', description: (e as Error).message, variant: 'destructive' });
    } finally { setSecurePreviewing(null); }
  };

  const previewDocx = async (s: FeeStatementRecord) => {
    setPreviewing(s.id);
    try {
      const { generateFeeStatementDocxBlob } = await import('@/lib/export-fee-statement-docx');
      const blob = await generateFeeStatementDocxBlob(s);
      await docxPreviewRef.current?.previewBlob(blob);
    } catch (e: unknown) {
      toast({ title: 'خطأ في المعاينة', description: (e as Error).message, variant: 'destructive' });
    } finally { setPreviewing(null); }
  };

  const downloadPdf = async (s: FeeStatementRecord) => {
    setDownloading(`pdf-${s.id}`);
    try { const { downloadFeeStatementPdf } = await import('@/lib/dynamic-pdf-downloads'); await downloadFeeStatementPdf(s); }
    catch (e: unknown) { toast({ title: 'خطأ في التحميل', description: e.message, variant: 'destructive' }); }
    finally { setDownloading(null); }
  };

  const downloadDocx = async (s: FeeStatementRecord) => {
    setDownloading(`docx-${s.id}`);
    try { const { exportFeeStatementDocx } = await import('@/lib/export-fee-statement-docx'); await exportFeeStatementDocx(s); }
    catch (e: unknown) { toast({ title: 'خطأ في التحميل', description: e.message, variant: 'destructive' }); }
    finally { setDownloading(null); }
  };

  const openEdit = (s: FeeStatementRecord) => { setEditStatement(s); setDialogOpen(true); };
  const openCreate = () => { setEditStatement(null); setDialogOpen(true); };
  const handleDialogClose = (open: boolean) => { setDialogOpen(open); if (!open) setEditStatement(null); };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5" dir="rtl">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center">
              <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            بيانات الأتعاب والمصاريف
          </h1>
          <p className="text-muted-foreground text-xs mt-1 mr-10">بيانات تفصيلية لأتعاب المحاماة والمصاريف القضائية</p>
        </div>
        <Button onClick={openCreate} className="gap-2 bg-blue-600 hover:bg-blue-700 text-white shadow-sm">
          <Plus className="h-4 w-4" />
          بيان جديد
        </Button>
      </div>

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border-0 bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-md col-span-2 sm:col-span-1">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] font-medium text-blue-100 uppercase tracking-wide">الإجمالي الكلي TTC</p>
            <p className="text-2xl font-extrabold mt-1" dir="ltr">{fmt(totalAmount)}</p>
            <p className="text-[11px] text-blue-100 mt-0.5">درهم مغربي</p>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] text-muted-foreground">عدد البيانات</p>
            <p className="text-2xl font-extrabold text-foreground">{filtered.length}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">بيان أتعاب</p>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] text-muted-foreground">الأتعاب HT</p>
            <p className="text-lg font-bold text-foreground" dir="ltr">{fmt(totalFees)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">قبل الضريبة</p>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] text-muted-foreground">الضريبة TVA</p>
            <p className="text-lg font-bold text-orange-600 dark:text-orange-400" dir="ltr">{fmt(totalTax)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">مجموع الضريبة</p>
          </CardContent>
        </Card>
      </div>

      {/* ── Search ── */}
      <div className="relative max-w-sm">
        <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="بحث برقم البيان أو اسم الموكل..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="pr-9 text-sm bg-background"
        />
      </div>

      {/* ── Fee Statement Cards ── */}
      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
              <Scale className="h-8 w-8 opacity-30" />
            </div>
            <p className="font-medium text-sm">لا توجد بيانات أتعاب بعد</p>
            <p className="text-xs mt-1">ابدأ بإنشاء أول بيان أتعاب</p>
            <Button onClick={openCreate} size="sm" className="mt-4 gap-1.5">
              <Plus className="h-3.5 w-3.5" /> بيان جديد
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(s => {
            const caseNums = getCaseNumbers(s);
            const expTotal = (s.fee_statement_items || []).reduce((sum, i) => sum + Number(i.amount), 0);
            const isPdfLoading  = downloading === `pdf-${s.id}`;
            const isDocxLoading = downloading === `docx-${s.id}`;
            const isPreviewing  = previewing === s.id;
            const caseCount = s.fee_statement_cases?.length || (s.case_id ? 1 : 0);

            return (
              <Card key={s.id} className="border border-border hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-md transition-all duration-150 overflow-hidden">
                <CardContent className="p-0">
                  {/* ── Top bar: رقم البيان + الموكل + إجراءات ── */}
                  <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-border/60 bg-muted/20">
                    <div className="flex items-center gap-3">
                      {/* رقم البيان */}
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-md bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center flex-shrink-0">
                          <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div>
                          <p className="text-[9px] text-muted-foreground uppercase tracking-wide">رقم البيان</p>
                          <p className="text-sm font-bold text-foreground font-mono" dir="ltr">{s.statement_number}</p>
                        </div>
                      </div>
                      <Separator orientation="vertical" className="h-6" />
                      {/* الموكل */}
                      <div className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                        <span className="text-sm font-semibold text-foreground">{s.clients?.full_name || '—'}</span>
                      </div>
                      {/* ملفات */}
                      {caseCount > 0 && (
                        <Badge variant="secondary" className="text-[10px] gap-1">
                          <Briefcase className="h-2.5 w-2.5" />
                          {caseCount} {caseCount === 1 ? 'ملف' : 'ملفات'}
                        </Badge>
                      )}
                    </div>
                    {/* التاريخ */}
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {formatDateShort(s.created_at)}
                    </div>
                  </div>

                  {/* ── Body ── */}
                  <div className="flex flex-wrap items-center gap-x-0 gap-y-0 p-0">
                    {/* أرقام الملفات */}
                    {(caseNums || s.fee_statement_cases?.length) ? (
                      <div className="px-4 py-3 border-b sm:border-b-0 sm:border-l border-border/60 min-w-[160px] flex-1">
                        <p className="text-[10px] text-muted-foreground mb-0.5">أرقام الملفات</p>
                        {s.fee_statement_cases && s.fee_statement_cases.length > 0 ? (
                          <div className="space-y-0.5">
                            {s.fee_statement_cases.slice(0, 3).map(fc => (
                              <p key={fc.id} className="text-xs text-foreground font-medium" dir="ltr">
                                {fc.cases?.case_number || '—'}
                                {fc.cases?.court && <span className="text-muted-foreground text-[10px] mr-1">— {fc.cases.court}</span>}
                              </p>
                            ))}
                            {s.fee_statement_cases.length > 3 && (
                              <p className="text-[10px] text-muted-foreground">+{s.fee_statement_cases.length - 3} أخرى</p>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs font-medium" dir="ltr">{caseNums || '—'}</p>
                        )}
                      </div>
                    ) : null}

                    {/* الأرقام المالية */}
                    <div className="flex flex-1 flex-wrap">
                      {expTotal > 0 && (
                        <div className="px-4 py-3 border-l border-border/60 text-center">
                          <p className="text-[10px] text-muted-foreground">مصاريف</p>
                          <p className="text-sm font-semibold text-foreground" dir="ltr">{fmt(expTotal)}</p>
                          <p className="text-[9px] text-muted-foreground">د</p>
                        </div>
                      )}
                      <div className="px-4 py-3 border-l border-border/60 text-center">
                        <p className="text-[10px] text-muted-foreground">أتعاب HT</p>
                        <p className="text-sm font-semibold text-foreground" dir="ltr">{fmt(Number(s.lawyer_fees))}</p>
                        <p className="text-[9px] text-muted-foreground">د</p>
                      </div>
                      <div className="px-4 py-3 border-l border-border/60 text-center">
                        <p className="text-[10px] text-muted-foreground">TVA {s.tax_rate}%</p>
                        <p className="text-sm font-semibold text-orange-600 dark:text-orange-400" dir="ltr">{fmt(Number(s.tax_amount))}</p>
                        <p className="text-[9px] text-muted-foreground">د</p>
                      </div>
                      <div className="px-4 py-3 text-center bg-blue-50 dark:bg-blue-950/30">
                        <p className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">المجموع TTC</p>
                        <p className="text-base font-extrabold text-blue-700 dark:text-blue-300" dir="ltr">{fmt(Number(s.total_amount))}</p>
                        <p className="text-[9px] text-blue-500">درهم</p>
                      </div>
                    </div>
                  </div>

                  {/* ── Footer: الإجراءات ── */}
                  <div className="flex items-center justify-between px-4 py-2 border-t border-border/60 bg-muted/10">
                    <div className="flex items-center gap-1.5">
                      {/* تعديل */}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => openEdit(s)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span className="hidden sm:inline">تعديل</span>
                      </Button>

                      <Separator orientation="vertical" className="h-4" />

                      {/* معاينة آمنة */}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                        onClick={() => previewSecure(s)}
                        disabled={securePreviewing === s.id}
                      >
                        {securePreviewing === s.id
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <ShieldCheck className="h-3.5 w-3.5" />}
                        <span className="hidden sm:inline">معاينة آمنة</span>
                      </Button>

                      <Separator orientation="vertical" className="h-4" />

                      {/* معاينة Word */}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950"
                        onClick={() => previewDocx(s)}
                        disabled={isPreviewing}
                      >
                        {isPreviewing
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <Eye className="h-3.5 w-3.5" />}
                        <span className="hidden sm:inline">Word</span>
                      </Button>

                      <Separator orientation="vertical" className="h-4" />

                      {/* PDF */}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
                        onClick={() => downloadPdf(s)}
                        disabled={isPdfLoading}
                      >
                        {isPdfLoading
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <Download className="h-3.5 w-3.5" />}
                        PDF
                      </Button>

                      <Separator orientation="vertical" className="h-4" />

                      {/* Word */}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-blue-700 hover:text-blue-800 hover:bg-blue-50 dark:text-blue-300 dark:hover:bg-blue-950"
                        onClick={() => downloadDocx(s)}
                        disabled={isDocxLoading}
                      >
                        {isDocxLoading
                          ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          : <FileText className="h-3.5 w-3.5" />}
                        Word
                      </Button>
                    </div>

                    {/* معاينة كاملة */}
                    <Link to={`/fee-statement-preview/${s.id}`}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1.5 text-xs border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 dark:hover:bg-blue-950"
                      >
                        <span className="hidden sm:inline">معاينة كاملة</span>
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <CreateFeeStatementDialog
        open={dialogOpen}
        onOpenChange={handleDialogClose}
        onCreated={refetch}
        editData={editStatement}
      />
      <DocxPreview ref={docxPreviewRef} title="معاينة بيان الأتعاب" />

      {/* ── Secure Preview Modal ── */}
      {previewHtml && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex flex-col"
          onClick={() => setPreviewHtml(null)}
        >
          {/* Toolbar */}
          <div
            className="flex-shrink-0 flex items-center justify-between bg-gray-900 px-4 py-2 gap-3"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-emerald-400" />
              <span className="text-white font-semibold text-sm">معاينة بيان الأتعاب الآمن</span>
              <span className="text-gray-400 text-xs">Note d'honoraires sécurisée</span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1.5 text-xs border-gray-600 text-gray-200 hover:bg-gray-700"
                onClick={() => {
                  const w = window.open('', '_blank');
                  if (w) { w.document.write(previewHtml); w.document.close(); w.print(); }
                }}
              >
                <Printer className="h-3.5 w-3.5" /> طباعة
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-7 w-7 p-0 text-gray-400 hover:text-white hover:bg-gray-700"
                onClick={() => setPreviewHtml(null)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* iframe */}
          <div className="flex-1 bg-gray-100 flex items-start justify-center p-4 overflow-auto" onClick={e => e.stopPropagation()}>
            <iframe
              srcDoc={previewHtml}
              className="w-[210mm] min-h-[297mm] shadow-2xl border-0 bg-white"
              title="معاينة بيان الأتعاب"
              sandbox="allow-same-origin allow-popups"
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default FeeStatements;
