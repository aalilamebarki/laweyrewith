import { useState, useRef } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import {
  FileText, Plus, Loader2, Search, Pencil, Download, FileDown,
  Scale, CalendarDays, User, Briefcase, Eye, Printer, X,
} from 'lucide-react';
import { useFeeStatements, type FeeStatementRecord } from '@/hooks/useFeeStatements';
import { useLetterheadOptions } from '@/hooks/useInvoices';
import { useToast } from '@/hooks/use-toast';
import { formatDateShort, fmtMoney, displayCaseNumber } from '@/lib/formatters';
import { downloadFeeStatementPdf, downloadFeeStatementDocx } from '@/lib/dynamic-pdf-downloads';
import CreateFeeStatementDialog from '@/components/invoices/CreateFeeStatementDialog';
import { useLanguage } from '@/context/LanguageContext';


const getCaseNumbers = (s: FeeStatementRecord, lang?: 'ar' | 'fr') => {
  if (s.fee_statement_cases && s.fee_statement_cases.length > 0)
    return s.fee_statement_cases.map(fc => fc.cases?.case_number ? displayCaseNumber(fc.cases.case_number, lang) : null).filter(Boolean).join(' / ');
  return s.cases?.case_number ? displayCaseNumber(s.cases.case_number, lang) : null;
};

const FeeStatements = () => {
  const { t, lang } = useLanguage();
  const { statements, loading, refetch } = useFeeStatements();
  const { letterheads } = useLetterheadOptions();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editStatement, setEditStatement] = useState<FeeStatementRecord | null>(null);
  const [search, setSearch] = useState('');
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState<string | null>(null);
  const [downloadingDocx, setDownloadingDocx] = useState<string | null>(null);
  const [previewFsHtml, setPreviewFsHtml] = useState<string | null>(null);
  const [previewFsRecord, setPreviewFsRecord] = useState<FeeStatementRecord | null>(null);
  const previewFsIframeRef = useRef<HTMLIFrameElement>(null);

  const filtered = statements.filter(s =>
    !search ||
    s.statement_number.toLowerCase().includes(search.toLowerCase()) ||
    s.clients?.full_name?.includes(search) ||
    s.cases?.title?.includes(search)
  );

  const totalFees    = filtered.reduce((sum, s) => sum + Number(s.lawyer_fees), 0);
  const totalTax     = filtered.reduce((sum, s) => sum + Number(s.tax_amount), 0);
  const totalAmount  = filtered.reduce((sum, s) => sum + Number(s.total_amount), 0);

  const previewFs = async (s: FeeStatementRecord) => {
    setPreviewing(s.id);
    try {
      const { generateFeeStatementHtml } = await import('@/lib/generate-fee-statement-html');
      const effectiveS = s.letterheads
        ? s
        : { ...s, letterheads: letterheads[0]
            ? { lawyer_name: letterheads[0].lawyer_name, name_fr: letterheads[0].name_fr,
                title_ar: letterheads[0].title_ar, title_fr: letterheads[0].title_fr,
                bar_name_ar: letterheads[0].bar_name_ar, bar_name_fr: letterheads[0].bar_name_fr,
                address: letterheads[0].address, city: letterheads[0].city,
                phone: letterheads[0].phone, email: letterheads[0].email,
                header_data: letterheads[0].header_data, template_path: letterheads[0].template_path }
            : null };
      const rawHtml = await generateFeeStatementHtml(effectiveS as FeeStatementRecord);
      const html = rawHtml.replace('</head>', `<style>
        @media screen{
          html,body{margin:0;padding:0;background:#525659;display:flex;flex-direction:column;align-items:center;min-height:100vh;}
          #doc{background:#fff;margin:24px auto;box-shadow:0 4px 24px rgba(0,0,0,.5);transform-origin:top center;}
        }
        @media print{
          html,body{background:#fff!important;margin:0!important;padding:0!important;display:block!important;}
          #doc{margin:0!important;box-shadow:none!important;transform:none!important;}
        }
      </style>
      <script>
      (function(){
        function fit(){
          var el=document.getElementById('doc');if(!el)return;
          var vw=window.innerWidth,rw=el.scrollWidth;
          if(vw>=rw+16){el.style.transform='';el.style.marginBottom='';return;}
          var s=(vw-8)/rw;
          el.style.transform='scale('+s+')';
          el.style.marginBottom=(el.offsetHeight*(s-1))+'px';
        }
        window.addEventListener('load',fit);window.addEventListener('resize',fit);
      })();
      </script></head>`);
      setPreviewFsHtml(html);
      setPreviewFsRecord(effectiveS as FeeStatementRecord);
    } catch (e: unknown) {
      toast({ title: t('خطأ في المعاينة', "Erreur d'aperçu"), description: (e as Error).message, variant: 'destructive' });
    } finally { setPreviewing(null); }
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
    <>
    <div className="space-y-5">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center">
              <Scale className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            {t('مذكرات الأتعاب والمصاريف', "Notes d'honoraires et frais")}
          </h1>
          <p className="text-muted-foreground text-xs mt-1 ms-10">{t('مذكرات تفصيلية لأتعاب المحامي والمصاريف القضائية', "Notes détaillées des honoraires d'avocat et frais judiciaires")}</p>
        </div>
        <Button onClick={openCreate} className="gap-2 bg-blue-600 hover:bg-blue-700 text-white shadow-sm">
          <Plus className="h-4 w-4" />
          {t('مذكرة جديدة', 'Nouvelle note')}
        </Button>
      </div>

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border-0 bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-md col-span-2 sm:col-span-1">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] font-medium text-blue-100 uppercase tracking-wide">{t('المجموع الإجمالي شامل الضريبة', 'Total général TTC')}</p>
            <p className="text-2xl font-extrabold mt-1" dir="ltr">{fmtMoney(totalAmount)}</p>
            <p className="text-[11px] text-blue-100 mt-0.5">MAD</p>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] text-muted-foreground">{t('عدد المذكرات', 'Nombre de notes')}</p>
            <p className="text-2xl font-extrabold text-foreground">{filtered.length}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{t('مذكرات أتعاب', "notes d'honoraires")}</p>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] text-muted-foreground">{t('الأتعاب قبل الضريبة', 'Honoraires HT')}</p>
            <p className="text-lg font-bold text-foreground" dir="ltr">{fmtMoney(totalFees)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{t('قبل الضريبة', 'avant TVA')}</p>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] text-muted-foreground">TVA</p>
            <p className="text-lg font-bold text-orange-600 dark:text-orange-400" dir="ltr">{fmtMoney(totalTax)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{t('إجمالي الضريبة', 'total TVA')}</p>
          </CardContent>
        </Card>
      </div>

      {/* ── Search ── */}
      <div className="relative max-w-sm">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={t('ابحث برقم المذكرة أو اسم الموكل...', 'Rechercher par n° de note ou nom du client...')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="ps-9 text-sm bg-background"
        />
      </div>

      {/* ── Fee Statement Cards ── */}
      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
              <Scale className="h-8 w-8 opacity-30" />
            </div>
            <p className="font-medium text-sm">{t('لا توجد مذكرات أتعاب حاليا', "Aucune note d'honoraires pour le moment")}</p>
            <p className="text-xs mt-1">{t('ابدأ بإنشاء أول مذكرة أتعاب', "Commencez par créer votre première note d'honoraires")}</p>
            <Button onClick={openCreate} size="sm" className="mt-4 gap-1.5">
              <Plus className="h-3.5 w-3.5" /> {t('مذكرة جديدة', 'Nouvelle note')}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map(s => {
            const caseNums  = getCaseNumbers(s, lang);
            const expTotal  = (s.fee_statement_items || []).reduce((sum, i) => sum + Number(i.amount), 0);
            const caseCount = s.fee_statement_cases?.length || (s.case_id ? 1 : 0);

            return (
              <Card key={s.id} className="border border-border hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-md transition-all duration-150 overflow-hidden">
                <CardContent className="p-0">
                  {/* ── Top bar ── */}
                  <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-border/60 bg-muted/20">
                    <div className="flex items-center gap-3">
                      <div className="flex items-center gap-2">
                        <div className="h-8 w-8 rounded-md bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center flex-shrink-0">
                          <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                        </div>
                        <div>
                          <p className="text-[9px] text-muted-foreground uppercase tracking-wide">{t('رقم المذكرة', 'N° de note')}</p>
                          <p className="text-sm font-bold text-foreground font-mono" dir="ltr">{s.statement_number}</p>
                        </div>
                      </div>
                      <Separator orientation="vertical" className="h-6" />
                      <div className="flex items-center gap-1.5">
                        <User className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                        <span className="text-sm font-semibold text-foreground">{s.clients?.full_name || '—'}</span>
                      </div>
                      {caseCount > 0 && (
                        <Badge variant="secondary" className="text-[10px] gap-1">
                          <Briefcase className="h-2.5 w-2.5" />
                          {caseCount} {caseCount === 1 ? t('ملف', 'dossier') : t('ملفات', 'dossiers')}
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <CalendarDays className="h-3.5 w-3.5" />
                      {formatDateShort(s.created_at)}
                    </div>
                  </div>

                  {/* ── Body ── */}
                  <div className="flex flex-wrap items-center gap-x-0 gap-y-0 p-0">
                    {(caseNums || s.fee_statement_cases?.length) ? (
                      <div className="px-4 py-3 border-b sm:border-b-0 sm:border-r border-border/60 min-w-[160px] flex-1">
                        <p className="text-[10px] text-muted-foreground mb-0.5">{t('أرقام الملفات', 'N° des dossiers')}</p>
                        {s.fee_statement_cases && s.fee_statement_cases.length > 0 ? (
                          <div className="space-y-0.5">
                            {s.fee_statement_cases.slice(0, 3).map(fc => (
                              <p key={fc.id} className="text-xs text-foreground font-medium case-number-ltr">
                                {displayCaseNumber(fc.cases?.case_number, lang) || '—'}
                                {fc.cases?.court && <span className="text-muted-foreground text-[10px] ms-1">— {fc.cases.court}</span>}
                              </p>
                            ))}
                            {s.fee_statement_cases.length > 3 && (
                              <p className="text-[10px] text-muted-foreground">+{s.fee_statement_cases.length - 3} {t('أخرى', 'autres')}</p>
                            )}
                          </div>
                        ) : (
                          <p className="text-xs font-medium case-number-ltr">{caseNums || '—'}</p>
                        )}
                      </div>
                    ) : null}

                    {/* Montants */}
                    <div className="flex flex-1 flex-wrap">
                      {expTotal > 0 && (
                        <div className="px-4 py-3 border-r border-border/60 text-center">
                          <p className="text-[10px] text-muted-foreground">{t('المصاريف', 'Frais')}</p>
                          <p className="text-sm font-semibold text-foreground" dir="ltr">{fmtMoney(expTotal)}</p>
                          <p className="text-[9px] text-muted-foreground">MAD</p>
                        </div>
                      )}
                      <div className="px-4 py-3 border-r border-border/60 text-center">
                        <p className="text-[10px] text-muted-foreground">{t('الأتعاب', 'Honoraires HT')}</p>
                        <p className="text-sm font-semibold text-foreground" dir="ltr">{fmtMoney(Number(s.lawyer_fees))}</p>
                        <p className="text-[9px] text-muted-foreground">MAD</p>
                      </div>
                      <div className="px-4 py-3 border-r border-border/60 text-center">
                        <p className="text-[10px] text-muted-foreground">TVA {s.tax_rate}%</p>
                        <p className="text-sm font-semibold text-orange-600 dark:text-orange-400" dir="ltr">{fmtMoney(Number(s.tax_amount))}</p>
                        <p className="text-[9px] text-muted-foreground">MAD</p>
                      </div>
                      <div className="px-4 py-3 text-center bg-blue-50 dark:bg-blue-950/30">
                        <p className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">{t('المجموع شامل الضريبة', 'Total TTC')}</p>
                        <p className="text-base font-extrabold text-blue-700 dark:text-blue-300" dir="ltr">{fmtMoney(Number(s.total_amount))}</p>
                        <p className="text-[9px] text-blue-500">MAD</p>
                      </div>
                    </div>
                  </div>

                  {/* ── Footer: Actions ── */}
                  <div className="flex flex-wrap items-center px-4 py-2 border-t border-border/60 bg-muted/10 gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => openEdit(s)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">{t('تعديل', 'Modifier')}</span>
                    </Button>

                    <Separator orientation="vertical" className="hidden sm:block h-4" />

                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1.5 text-xs text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950"
                      onClick={() => previewFs(s)}
                      disabled={previewing === s.id}
                    >
                      {previewing === s.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <Eye className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">{t('معاينة', 'Aperçu')}</span>
                    </Button>

                    <Separator orientation="vertical" className="hidden sm:block h-4" />

                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1.5 text-xs text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                      onClick={async () => {
                        setDownloadingPdf(s.id);
                        try {
                          const effectiveS = s.letterheads
                            ? s
                            : { ...s, letterheads: letterheads[0] || null };
                          await downloadFeeStatementPdf(effectiveS);
                        } catch (err: unknown) {
                          toast({ title: t('خطأ', 'Erreur'), description: err instanceof Error ? err.message : t('فشل التحميل', 'Échec du téléchargement'), variant: 'destructive' });
                        } finally {
                          setDownloadingPdf(null);
                        }
                      }}
                      disabled={downloadingPdf === s.id}
                    >
                      {downloadingPdf === s.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <Download className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">PDF</span>
                    </Button>

                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 gap-1.5 text-xs text-violet-600 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-950"
                      onClick={async () => {
                        setDownloadingDocx(s.id);
                        try {
                          const effectiveS = s.letterheads
                            ? s
                            : { ...s, letterheads: letterheads[0] || null };
                          await downloadFeeStatementDocx(effectiveS);
                        } catch (err: unknown) {
                          toast({ title: t('خطأ', 'Erreur'), description: err instanceof Error ? err.message : t('فشل التحميل', 'Échec du téléchargement'), variant: 'destructive' });
                        } finally {
                          setDownloadingDocx(null);
                        }
                      }}
                      disabled={downloadingDocx === s.id}
                    >
                      {downloadingDocx === s.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <FileDown className="h-3.5 w-3.5" />}
                      <span className="hidden sm:inline">Word</span>
                    </Button>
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
    </div>

    {/* ── Fee Statement Preview Overlay ── */}
    {previewFsHtml && (
      <div
        className="fixed inset-0 z-50 flex flex-col bg-[#525659]"
        role="dialog"
        aria-modal="true"
        aria-label={t('معاينة مذكرة الأتعاب', "Aperçu de la note d'honoraires")}
      >
        <div className="flex items-center justify-between bg-white border-b px-3 py-2 shrink-0 gap-2">
          <span className="font-semibold text-sm text-gray-700 truncate">{t('معاينة مذكرة الأتعاب', "Aperçu de la note d'honoraires")}</span>
          <div className="flex items-center gap-2">
            {previewFsRecord && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                disabled={downloading === `fs-pdf-${previewFsRecord.id}`}
                onClick={async () => {
                  if (!previewFsRecord) return;
                  setDownloading(`fs-pdf-${previewFsRecord.id}`);
                  try {
                    const { downloadFeeStatementPdf } = await import('@/lib/dynamic-pdf-downloads');
                    await downloadFeeStatementPdf(previewFsRecord);
                  } catch (e: unknown) {
                    toast({ title: t('خطأ', 'Erreur'), description: String(e instanceof Error ? e.message : e), variant: 'destructive' });
                  } finally { setDownloading(null); }
                }}
              >
                {downloading === `fs-pdf-${previewFsRecord.id}`
                  ? <Loader2 className="h-3 w-3 animate-spin" />
                  : <Download className="h-3 w-3" />}
                PDF
              </Button>
            )}
            {previewFsRecord && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                disabled={downloading === `fs-docx-${previewFsRecord.id}`}
                onClick={async () => {
                  if (!previewFsRecord) return;
                  setDownloading(`fs-docx-${previewFsRecord.id}`);
                  try {
                    const { downloadFeeStatementDocx } = await import('@/lib/dynamic-pdf-downloads');
                    await downloadFeeStatementDocx(previewFsRecord);
                  } catch (e: unknown) {
                    toast({ title: t('خطأ', 'Erreur'), description: String(e instanceof Error ? e.message : e), variant: 'destructive' });
                  } finally { setDownloading(null); }
                }}
              >
                {downloading === `fs-docx-${previewFsRecord.id}`
                  ? <Loader2 className="h-3 w-3 animate-spin" />
                  : <FileText className="h-3 w-3" />}
                Word
              </Button>
            )}
            <Button
              size="sm"
              variant="default"
              className="h-8 text-xs gap-1.5"
              onClick={() => previewFsIframeRef.current?.contentWindow?.print()}
            >
              <Printer className="h-3 w-3" />
              {t('طباعة', 'Imprimer')}
            </Button>
            <button
              onClick={() => { setPreviewFsHtml(null); setPreviewFsRecord(null); }}
              className="rounded-full p-1.5 hover:bg-gray-100 transition-colors shrink-0"
              aria-label={t('إغلاق', 'Fermer')}
            >
              <X className="h-5 w-5 text-gray-600" />
            </button>
          </div>
        </div>
        <iframe
          ref={previewFsIframeRef}
          srcDoc={previewFsHtml}
          className="flex-1 w-full border-0"
          title={t('معاينة مذكرة الأتعاب', "Aperçu de la note d'honoraires")}
          sandbox="allow-same-origin allow-scripts allow-modals"
        />
      </div>
    )}
    </>
  );
};

export default FeeStatements;
