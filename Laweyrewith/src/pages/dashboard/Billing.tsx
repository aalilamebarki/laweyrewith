import { useState, useRef, Component, type ReactNode, type ErrorInfo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { PAYMENT_METHOD_META } from '@/components/shared';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Receipt, FileText, Plus, Download, FileDown, Loader2, QrCode, Search, Pencil,
  BookOpen, TrendingUp, Eye, Scale, Banknote, Building2,
  CreditCard, Calculator, PiggyBank, ChevronDown, CalendarDays,
  User, Briefcase, ShieldCheck, LayoutTemplate, Check, X, Printer,
} from 'lucide-react';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from '@/components/ui/dialog';
import { useInvoices, useLetterheadOptions, type InvoiceRecord, type LetterheadOption } from '@/hooks/useInvoices';
import { useFeeStatements, type FeeStatementRecord } from '@/hooks/useFeeStatements';
import { useLiquidationStatements, type LiquidationStatementRecord } from '@/hooks/useLiquidationStatements';
import { useAccountingEntries } from '@/hooks/useAccounting';
import { useToast } from '@/hooks/use-toast';
import { useLanguage } from '@/context/LanguageContext';
import { displayCaseNumber, formatCaseNumbersInText, formatDateShort, fmtMoney } from '@/lib/formatters';
import CreateInvoiceDialog from '@/components/invoices/CreateInvoiceDialog';
import CreateFeeStatementDialog from '@/components/invoices/CreateFeeStatementDialog';
import CreateLiquidationDialog from '@/components/liquidation/CreateLiquidationDialog';
import { storageFrom } from '@/lib/storageClient';

/* ── Error Boundary ──────────────────────────────── */
class BillingErrorBoundary extends Component<{ children: ReactNode }, { error: string | null }> {
  constructor(props: { children: ReactNode }) { super(props); this.state = { error: null }; }
  static getDerivedStateFromError(error: Error) { return { error: error.message }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('[Billing crash]', error, info); }
  render() {
    if (this.state.error) {
      return (
        <div className="p-6 rounded-lg border border-red-200 bg-red-50 dark:bg-red-950 dark:border-red-800 text-center space-y-3">
          <p className="font-bold text-red-700 dark:text-red-400">خطأ أثناء تحميل صفحة الفوترة</p>
          <p className="text-xs text-red-600 dark:text-red-300 font-mono break-all" dir="ltr">{this.state.error}</p>
          <button onClick={() => this.setState({ error: null })} className="text-xs text-red-700 dark:text-red-400 underline">إعادة المحاولة</button>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ── helpers ─────────────────────────────────────── */

const PAYMENT_META = PAYMENT_METHOD_META;

const getCaseNums = (s: FeeStatementRecord, lang?: 'ar' | 'fr') => {
  if (s.fee_statement_cases && s.fee_statement_cases.length > 0)
    return s.fee_statement_cases.map(fc => fc.cases?.case_number ? displayCaseNumber(fc.cases.case_number, lang) : null).filter(Boolean).join(' / ');
  return s.cases?.case_number ? displayCaseNumber(s.cases.case_number, lang) : null;
};

const currentYear = new Date().getFullYear();
const years = Array.from({ length: 5 }, (_, i) => currentYear - i);

/* ── Skeleton ─────────────────────────────────────── */
const BillingSkeleton = () => (
  <div className="space-y-5">
    <div className="flex items-center justify-between">
      <div className="space-y-2"><Skeleton className="h-7 w-48" /><Skeleton className="h-4 w-64" /></div>
      <Skeleton className="h-9 w-32" />
    </div>
    <Skeleton className="h-10 w-full sm:w-80" />
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {[1,2,3,4].map(i => <Card key={i}><CardContent className="pt-4 pb-4"><Skeleton className="h-3 w-20 mb-2" /><Skeleton className="h-6 w-16" /></CardContent></Card>)}
    </div>
    <div className="space-y-2">
      {[1,2,3].map(i => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
    </div>
  </div>
);

/* ════════════════════════════════════════════════════ */
const Billing = () => {
  const { invoices, loading: invLoading, refetch: refetchInv } = useInvoices();
  const { statements, loading: fsLoading, refetch: refetchFs } = useFeeStatements();
  const { statements: liqStatements, loading: liqLoading, refetch: refetchLiq } = useLiquidationStatements();
  const letterheads = useLetterheadOptions();
  const { toast } = useToast();
  const { t, lang } = useLanguage();

  const ENTRY_TYPE_META: Record<string, { label: string; dot: string }> = {
    invoice:       { label: t('billing.receiptPayment'), dot: 'bg-emerald-500' },
    fee_statement: { label: t('billing.feeStatement'),   dot: 'bg-blue-500'    },
  };

  const [searchParams, setSearchParams]   = useSearchParams();
  const VALID_TABS = ['invoices', 'fee-statements', 'liquidation', 'accounting'] as const;
  const rawTab = searchParams.get('tab');
  const pathTab = typeof window !== 'undefined'
    && window.location.pathname.includes('liquidation-statements')
    ? 'liquidation'
    : null;
  const activeTab = rawTab && (VALID_TABS as readonly string[]).includes(rawTab)
    ? rawTab
    : (pathTab ?? 'invoices');
  const setActiveTab = (tab: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', tab);
    setSearchParams(next, { replace: true });
  };
  const [invDialogOpen, setInvDialogOpen] = useState(false);
  const [fsDialogOpen, setFsDialogOpen]   = useState(false);
  const [editStatement, setEditStatement] = useState<FeeStatementRecord | null>(null);
  const [liqDialogOpen, setLiqDialogOpen] = useState(false);
  const [editLiq, setEditLiq] = useState<LiquidationStatementRecord | null>(null);
  const [downloadingLiq, setDownloadingLiq] = useState<string | null>(null);
  const [downloadingLiqDocx, setDownloadingLiqDocx] = useState<string | null>(null);
  const [liqSearch, setLiqSearch] = useState('');
  const [search, setSearch]               = useState('');
  const [downloading, setDownloading]     = useState<string | null>(null);
  const [downloadingFsPdf, setDownloadingFsPdf] = useState<string | null>(null);
  const [downloadingFsDocx, setDownloadingFsDocx] = useState<string | null>(null);
  const [previewing, setPreviewing]       = useState<string | null>(null);
  const [previewHtml, setPreviewHtml]     = useState<string | null>(null);
  const [previewInvRecord, setPreviewInvRecord] = useState<InvoiceRecord | null>(null);
  const [previewFsHtml, setPreviewFsHtml] = useState<string | null>(null);
  const [previewFsRecord, setPreviewFsRecord] = useState<FeeStatementRecord | null>(null);

  const [lhPickerOpen, setLhPickerOpen]   = useState(false);
  const [pendingDocxInv, setPendingDocxInv] = useState<InvoiceRecord | null>(null);
  const [selectedLhId, setSelectedLhId]   = useState<string | null>(null);
  const previewIframeRef   = useRef<HTMLIFrameElement>(null);
  const previewFsIframeRef = useRef<HTMLIFrameElement>(null);

  const [accYear, setAccYear] = useState(currentYear);
  const { entries, loading: accLoading, stats } = useAccountingEntries(accYear);

  const filteredInvoices = invoices.filter(inv =>
    !search ||
    inv.invoice_number.toLowerCase().includes(search.toLowerCase()) ||
    inv.clients?.full_name?.includes(search) ||
    inv.cases?.title?.includes(search)
  );

  const filteredStatements = statements.filter(s =>
    !search ||
    s.statement_number.toLowerCase().includes(search.toLowerCase()) ||
    s.clients?.full_name?.includes(search) ||
    s.cases?.title?.includes(search)
  );

  const totalInvoices   = filteredInvoices.reduce((acc, i) => acc + Number(i.amount), 0);
  const totalStatements = filteredStatements.reduce((acc, s) => acc + Number(s.total_amount), 0);

  /* ── async actions ── */
  const dlInvoicePdf = async (inv: InvoiceRecord) => {
    setDownloading(inv.id);
    try {
      if (inv.pdf_path) {
        const { data, error } = await storageFrom('invoices')
          .createSignedUrl(inv.pdf_path, 60);
        if (!error && data?.signedUrl) {
          const link = document.createElement('a');
          link.href = data.signedUrl;
          link.download = `recu_paiement_${inv.clients?.full_name || ''}_${inv.invoice_number}.pdf`;
          link.click();
          return;
        }
      }
      const { downloadInvoicePdf } = await import('@/lib/dynamic-pdf-downloads');
      await downloadInvoicePdf(inv);
    }
    catch (e: unknown) { toast({ title: t('billing.error'), description: String(e instanceof Error ? e.message : e), variant: 'destructive' }); }
    finally { setDownloading(null); }
  };

  const previewInv = async (inv: InvoiceRecord) => {
    setPreviewing(inv.id);
    try {
      const { generateReceiptHtml } = await import('@/lib/generate-receipt-html');
      const effectiveInv = inv.letterheads
        ? inv
        : { ...inv, letterheads: letterheads[0]
            ? { lawyer_name: letterheads[0].lawyer_name, name_fr: letterheads[0].name_fr,
                title_ar: letterheads[0].title_ar, title_fr: letterheads[0].title_fr,
                bar_name_ar: letterheads[0].bar_name_ar, bar_name_fr: letterheads[0].bar_name_fr,
                address: letterheads[0].address, city: letterheads[0].city,
                phone: letterheads[0].phone, email: letterheads[0].email,
                header_data: letterheads[0].header_data, template_path: letterheads[0].template_path }
            : null };
      const rawHtml = await generateReceiptHtml(effectiveInv as InvoiceRecord);
      const html = rawHtml.replace('</head>', `<style>
        @media screen{
          html,body{margin:0;padding:0;background:#525659;display:flex;flex-direction:column;align-items:center;min-height:100vh;}
          #receipt{background:#fff;margin:24px auto;box-shadow:0 4px 24px rgba(0,0,0,.5);transform-origin:top center;}
        }
        @media print{
          html,body{background:#fff!important;margin:0!important;padding:0!important;display:block!important;}
          #receipt{margin:0!important;box-shadow:none!important;transform:none!important;}
        }
      </style>
      <script>
      (function(){
        function fit(){
          var el=document.getElementById('receipt');if(!el)return;
          var vw=window.innerWidth,rw=el.scrollWidth;
          if(vw>=rw+16){el.style.transform='';el.style.marginBottom='';return;}
          var s=(vw-8)/rw;
          el.style.transform='scale('+s+')';
          el.style.marginBottom=(el.offsetHeight*(s-1))+'px';
        }
        window.addEventListener('load',fit);window.addEventListener('resize',fit);
      })();
      </script></head>`);
      setPreviewHtml(html);
      setPreviewInvRecord(effectiveInv as InvoiceRecord);
    }
    catch (e: unknown) { toast({ title: t('billing.error'), description: String(e instanceof Error ? e.message : e), variant: 'destructive' }); }
    finally { setPreviewing(null); }
  };

  const triggerDocxDownload = async (inv: InvoiceRecord, lh?: LetterheadOption | null) => {
    setDownloading(`docx-${inv.id}`);
    try {
      const { downloadInvoiceDocx } = await import('@/lib/dynamic-pdf-downloads');
      const overrideLh = lh
        ? { lawyer_name: lh.lawyer_name, name_fr: lh.name_fr, title_ar: lh.title_ar, title_fr: lh.title_fr,
            bar_name_ar: lh.bar_name_ar, bar_name_fr: lh.bar_name_fr, address: lh.address, city: lh.city,
            phone: lh.phone, email: lh.email, header_data: lh.header_data, template_path: lh.template_path }
        : undefined;
      await downloadInvoiceDocx(inv, overrideLh);
    }
    catch (e: unknown) { toast({ title: t('billing.error'), description: String(e), variant: 'destructive' }); }
    finally { setDownloading(null); }
  };

  const dlInvoiceDocx = (inv: InvoiceRecord) => {
    if (letterheads.length > 1) {
      setPendingDocxInv(inv);
      setSelectedLhId(inv.letterhead_id || letterheads[0]?.id || null);
      setLhPickerOpen(true);
    } else {
      triggerDocxDownload(inv, letterheads[0]);
    }
  };

  const confirmLhAndDownload = () => {
    if (!pendingDocxInv) return;
    const lh = letterheads.find(l => l.id === selectedLhId) ?? null;
    setLhPickerOpen(false);
    triggerDocxDownload(pendingDocxInv, lh);
    setPendingDocxInv(null);
  };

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
    }
    catch (e: unknown) { toast({ title: t('billing.error'), description: String(e instanceof Error ? e.message : e), variant: 'destructive' }); }
    finally { setPreviewing(null); }
  };

  const openEditFs    = (s: FeeStatementRecord) => { setEditStatement(s); setFsDialogOpen(true); };
  const openCreateFs  = () => { setEditStatement(null); setFsDialogOpen(true); };
  const closeFsDialog = (open: boolean) => { setFsDialogOpen(open); if (!open) setEditStatement(null); };

  if (invLoading || fsLoading || accLoading) return <BillingSkeleton />;
  void liqLoading;

  /* ── KPI aggregates (after loading guard) ── */
  const cashTotal     = filteredInvoices.filter(i => i.payment_method === 'cash').reduce((acc, i) => acc + Number(i.amount), 0);
  const transferTotal = filteredInvoices.filter(i => i.payment_method === 'transfer').reduce((acc, i) => acc + Number(i.amount), 0);
  const fsTaxTotal    = filteredStatements.reduce((acc, s) => acc + Number(s.tax_amount), 0);
  const fsFeesTotal   = filteredStatements.reduce((acc, s) => acc + Number(s.lawyer_fees), 0);
  const taxRateLabel  = stats.totalHT > 0 ? Math.round((stats.totalTax / stats.totalHT) * 100) + '%' : '0%';

  return (
    <>
    <div className="space-y-5">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center flex-shrink-0">
              <Scale className="h-4 w-4 text-primary" />
            </div>
            {t('billing.title')}
          </h1>
          <p className="text-muted-foreground text-xs mt-1 ms-10">{t('billing.subtitle')}</p>
        </div>
        {activeTab === 'invoices' && (
          <Button onClick={() => setInvDialogOpen(true)} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm">
            <Plus className="h-4 w-4" /> {t('billing.newReceipt')}
          </Button>
        )}
        {activeTab === 'fee-statements' && (
          <Button onClick={openCreateFs} className="gap-2 bg-blue-600 hover:bg-blue-700 text-white shadow-sm">
            <Plus className="h-4 w-4" /> {t('billing.newStatement')}
          </Button>
        )}
        {activeTab === 'liquidation' && (
          <Button onClick={() => { setEditLiq(null); setLiqDialogOpen(true); }} className="gap-2 bg-amber-600 hover:bg-amber-700 text-white shadow-sm">
            <Plus className="h-4 w-4" /> {t('بيان تصفية', 'Liquidation')}
          </Button>
        )}
      </div>

      {/* ── Tabs ── */}
      <Tabs value={activeTab} onValueChange={v => { setActiveTab(v); setSearch(''); }}>
        <TabsList className="grid grid-cols-2 h-auto gap-1 w-full sm:flex sm:w-auto sm:gap-0">
          <TabsTrigger value="invoices" className="gap-1.5 py-2 sm:py-1.5 sm:flex-none">
            <Receipt className="h-4 w-4" />
            {t('billing.receipts')}
            <Badge variant="secondary" className="text-[10px] h-4 px-1">{invoices.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="fee-statements" className="gap-1.5 py-2 sm:py-1.5 sm:flex-none">
            <FileText className="h-4 w-4" />
            {t('billing.feeStatements')}
            <Badge variant="secondary" className="text-[10px] h-4 px-1">{statements.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="liquidation" className="gap-1.5 py-2 sm:py-1.5 sm:flex-none">
            <Scale className="h-4 w-4" />
            {t('بيان التصفية', 'Liquidation')}
            <Badge variant="secondary" className="text-[10px] h-4 px-1">{liqStatements.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="accounting" className="gap-1.5 py-2 sm:py-1.5 sm:flex-none">
            <BookOpen className="h-4 w-4" />
            {t('billing.ledger')}
          </TabsTrigger>
        </TabsList>

        {/* ══ TAB 1 — Reçus de paiement ══ */}
        <TabsContent value="invoices" className="space-y-4 mt-4">

          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="border-0 bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-md col-span-2 sm:col-span-1">
              <CardContent className="pt-4 pb-4">
                <p className="text-[10px] font-medium text-emerald-100 uppercase tracking-wide">{t('billing.totalGeneral')}</p>
                <p className="text-2xl font-extrabold mt-1" dir="ltr">{fmtMoney(totalInvoices)}</p>
                <p className="text-[11px] text-emerald-100 mt-0.5">MAD</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-4">
                <p className="text-[10px] text-muted-foreground">{t('billing.receiptCount')}</p>
                <p className="text-2xl font-extrabold text-foreground">{filteredInvoices.length}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{t('billing.archivedReceipts')}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-1.5 mb-1">
                  <Banknote className="h-3.5 w-3.5 text-emerald-500" />
                  <p className="text-[10px] text-muted-foreground">{t('billing.cash')}</p>
                </div>
                <p className="text-lg font-bold" dir="ltr">{fmtMoney(cashTotal)} <span className="text-xs font-normal text-muted-foreground">MAD</span></p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center gap-1.5 mb-1">
                  <Building2 className="h-3.5 w-3.5 text-violet-500" />
                  <p className="text-[10px] text-muted-foreground">{t('billing.bankTransfer')}</p>
                </div>
                <p className="text-lg font-bold" dir="ltr">{fmtMoney(transferTotal)} <span className="text-xs font-normal text-muted-foreground">MAD</span></p>
              </CardContent>
            </Card>
          </div>

          {/* Search */}
          <div className="relative max-w-sm">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t('billing.searchReceipt')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="ps-9 text-sm"
            />
          </div>

          {/* Invoice Cards */}
          {filteredInvoices.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
                  <Receipt className="h-8 w-8 opacity-30" />
                </div>
                <p className="font-medium text-sm">{t('billing.noReceipts')}</p>
                <p className="text-xs mt-1">{t('billing.noReceiptsHint')}</p>
                <Button onClick={() => setInvDialogOpen(true)} size="sm" className="mt-4 gap-1.5">
                  <Plus className="h-3.5 w-3.5" /> {t('billing.newReceipt')}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">
              {filteredInvoices.map(inv => {
                const pm = PAYMENT_META[inv.payment_method];
                const pmLabel = pm ? (lang === 'ar' ? pm.label.ar : pm.label.fr) : inv.payment_method;
                const pmClass = pm ? pm.className : '';
                return (
                  <Card key={inv.id} className="border border-border hover:shadow-sm transition-shadow">
                    <CardContent className="p-0">
                      <div className="flex items-stretch">
                        <div className="w-1 rounded-s-lg bg-emerald-500 flex-shrink-0" />
                        <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-2 p-3">

                          <div className="min-w-[90px]">
                            <p className="text-[10px] text-muted-foreground">{t('billing.receiptNo')}</p>
                            <p className="text-sm font-bold font-mono" dir="ltr">{inv.invoice_number}</p>
                          </div>

                          <div className="flex-1 min-w-[120px]">
                            <p className="text-[10px] text-muted-foreground flex items-center gap-1"><User className="h-3 w-3" /> {t('billing.client')}</p>
                            <p className="text-sm font-semibold">{inv.clients?.full_name || '—'}</p>
                            {inv.cases?.title && <p className="text-[10px] text-muted-foreground truncate max-w-[180px]">{formatCaseNumbersInText(inv.cases.title, lang)}</p>}
                          </div>

                          <div className="min-w-[100px]">
                            <p className="text-[10px] text-muted-foreground">{t('billing.amount')}</p>
                            <p className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400" dir="ltr">
                              {fmtMoney(Number(inv.amount))} <span className="text-xs font-normal text-muted-foreground">MAD</span>
                            </p>
                          </div>

                          <div className="flex flex-col gap-1">
                            <Badge variant="outline" className={`text-xs ${pmClass}`}>{pmLabel}</Badge>
                            <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                              <CalendarDays className="h-3 w-3" />{formatDateShort(inv.created_at)}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 ms-auto">
                            <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title={t('billing.previewPdf')} onClick={() => previewInv(inv)} disabled={previewing === inv.id}>
                              {previewing === inv.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                            </Button>
                            <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => dlInvoicePdf(inv)} disabled={downloading === inv.id} title={t('billing.downloadPdf')}>
                              {downloading === inv.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                              <span className="hidden sm:inline">PDF</span>
                            </Button>
                            <Button variant="ghost" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => dlInvoiceDocx(inv)} disabled={downloading === `docx-${inv.id}`} title={t('billing.downloadWord')}>
                              {downloading === `docx-${inv.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                              <span className="hidden sm:inline">Word</span>
                            </Button>
                            <Link to={`/verify/${inv.signature_uuid}`}>
                              <Button variant="ghost" size="sm" className="h-8 w-8 p-0" title={t('billing.verifyReceipt')}>
                                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                              </Button>
                            </Link>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* ══ TAB 2 — Notes d'honoraires ══ */}
        <TabsContent value="fee-statements" className="space-y-4 mt-4">

          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="border-0 bg-gradient-to-br from-blue-500 to-blue-700 text-white shadow-md col-span-2 sm:col-span-1">
              <CardContent className="pt-4 pb-4">
                <p className="text-[10px] font-medium text-blue-100 uppercase tracking-wide">{t('billing.totalTTC')}</p>
                <p className="text-2xl font-extrabold mt-1" dir="ltr">{fmtMoney(totalStatements)}</p>
                <p className="text-[11px] text-blue-100 mt-0.5">MAD</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-4">
                <p className="text-[10px] text-muted-foreground">{t('billing.statementCount')}</p>
                <p className="text-2xl font-extrabold text-foreground">{filteredStatements.length}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{t('billing.feeStatementsLabel')}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-4">
                <p className="text-[10px] text-muted-foreground">{t('billing.feesHT')}</p>
                <p className="text-lg font-bold" dir="ltr">{fmtMoney(fsFeesTotal)}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{t('billing.beforeVAT')}</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-4">
                <p className="text-[10px] text-muted-foreground">{t('billing.vat')}</p>
                <p className="text-lg font-bold text-orange-600 dark:text-orange-400" dir="ltr">{fmtMoney(fsTaxTotal)}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{t('billing.totalVAT')}</p>
              </CardContent>
            </Card>
          </div>

          {/* Search */}
          <div className="relative max-w-sm">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t('billing.searchStatement')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="ps-9 text-sm"
            />
          </div>

          {/* Statement Cards */}
          {filteredStatements.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
                  <Scale className="h-8 w-8 opacity-30" />
                </div>
                <p className="font-medium text-sm">{t('billing.noStatements')}</p>
                <p className="text-xs mt-1">{t('billing.noStatementsHint')}</p>
                <Button onClick={openCreateFs} size="sm" className="mt-4 gap-1.5">
                  <Plus className="h-3.5 w-3.5" /> {t('billing.newStatement')}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredStatements.map(s => {
                const caseNums  = getCaseNums(s, lang);
                const expTotal  = (s.fee_statement_items || []).reduce((acc, i) => acc + Number(i.amount), 0);
                const caseCount = s.fee_statement_cases?.length || (s.case_id ? 1 : 0);

                return (
                  <Card key={s.id} className="border border-border hover:border-blue-300 dark:hover:border-blue-700 hover:shadow-md transition-all overflow-hidden">
                    <CardContent className="p-0">

                      {/* Header */}
                      <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-border/60 bg-muted/20">
                        <div className="flex items-center gap-3 flex-wrap">
                          <div className="flex items-center gap-2">
                            <div className="h-8 w-8 rounded-md bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center flex-shrink-0">
                              <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                            </div>
                            <div>
                              <p className="text-[9px] text-muted-foreground uppercase tracking-wide">{t('billing.statementNo')}</p>
                              <p className="text-sm font-bold font-mono" dir="ltr">{s.statement_number}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-muted-foreground" />
                            <span className="text-sm font-semibold">{s.clients?.full_name || '—'}</span>
                          </div>
                          {caseCount > 0 && (
                            <Badge variant="secondary" className="text-[10px] gap-1">
                              <Briefcase className="h-2.5 w-2.5" />
                              {caseCount} {caseCount === 1 ? t('billing.case') : t('billing.cases')}
                            </Badge>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                          <CalendarDays className="h-3.5 w-3.5" />
                          {formatDateShort(s.created_at)}
                        </div>
                      </div>

                      {/* Body */}
                      <div className="flex flex-wrap">
                        {caseNums && (
                          <div className="px-4 py-3 border-e border-border/60 min-w-[160px] flex-1">
                            <p className="text-[10px] text-muted-foreground mb-1">{t('billing.caseNumbers')}</p>
                            {s.fee_statement_cases && s.fee_statement_cases.length > 0 ? (
                              <div className="space-y-0.5">
                                {s.fee_statement_cases.slice(0, 3).map(fc => (
                                  <p key={fc.id} className="text-xs font-medium case-number-ltr">
                                    {displayCaseNumber(fc.cases?.case_number, lang) || '—'}
                                    {fc.cases?.court && <span className="text-muted-foreground text-[10px] ms-1">— {fc.cases.court}</span>}
                                  </p>
                                ))}
                                {s.fee_statement_cases.length > 3 && (
                                  <p className="text-[10px] text-muted-foreground">+{s.fee_statement_cases.length - 3} {t('billing.others')}</p>
                                )}
                              </div>
                            ) : (
                              <p className="text-xs font-medium case-number-ltr">{caseNums}</p>
                            )}
                          </div>
                        )}

                        <div className="flex flex-1 flex-wrap">
                          {expTotal > 0 && (
                            <div className="px-4 py-3 border-e border-border/60 text-center">
                              <p className="text-[10px] text-muted-foreground">{t('billing.expenses')}</p>
                              <p className="text-sm font-semibold" dir="ltr">{fmtMoney(expTotal)}</p>
                              <p className="text-[9px] text-muted-foreground">MAD</p>
                            </div>
                          )}
                          <div className="px-4 py-3 border-e border-border/60 text-center">
                            <p className="text-[10px] text-muted-foreground">{t('billing.feesHT')}</p>
                            <p className="text-sm font-semibold" dir="ltr">{fmtMoney(Number(s.lawyer_fees))}</p>
                            <p className="text-[9px] text-muted-foreground">MAD</p>
                          </div>
                          <div className="px-4 py-3 border-e border-border/60 text-center">
                            <p className="text-[10px] text-muted-foreground">{t('billing.vat')} {s.tax_rate}%</p>
                            <p className="text-sm font-semibold text-orange-600 dark:text-orange-400" dir="ltr">{fmtMoney(Number(s.tax_amount))}</p>
                            <p className="text-[9px] text-muted-foreground">MAD</p>
                          </div>
                          <div className="px-4 py-3 text-center bg-blue-50 dark:bg-blue-950/30">
                            <p className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">{t('billing.totalTTC')}</p>
                            <p className="text-base font-extrabold text-blue-700 dark:text-blue-300" dir="ltr">{fmtMoney(Number(s.total_amount))}</p>
                            <p className="text-[9px] text-blue-500">MAD</p>
                          </div>
                        </div>
                      </div>

                      {/* Footer */}
                      <div className="flex items-center justify-between px-4 py-2 border-t border-border/60 bg-muted/10">
                        <div className="flex items-center gap-1 flex-wrap">
                          <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => openEditFs(s)}>
                            <Pencil className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t('billing.edit')}</span>
                          </Button>
                          <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950" onClick={() => previewFs(s)} disabled={previewing === s.id}>
                            {previewing === s.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Eye className="h-3.5 w-3.5" />}
                            <span className="hidden sm:inline">{t('billing.preview')}</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 gap-1.5 text-xs text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                            onClick={async () => {
                              setDownloadingFsPdf(s.id);
                              try {
                                const effectiveS = s.letterheads ? s : { ...s, letterheads: letterheads[0] || null };
                                const { downloadFeeStatementPdf } = await import('@/lib/dynamic-pdf-downloads');
                                await downloadFeeStatementPdf(effectiveS);
                              } catch (err: unknown) {
                                toast({ title: t('billing.error'), description: err instanceof Error ? err.message : t('billing.downloadFailed'), variant: 'destructive' });
                              } finally {
                                setDownloadingFsPdf(null);
                              }
                            }}
                            disabled={downloadingFsPdf === s.id}
                          >
                            {downloadingFsPdf === s.id
                              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              : <Download className="h-3.5 w-3.5" />}
                            <span className="hidden sm:inline">PDF</span>
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 gap-1.5 text-xs text-violet-600 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-950"
                            onClick={async () => {
                              setDownloadingFsDocx(s.id);
                              try {
                                const effectiveS = s.letterheads ? s : { ...s, letterheads: letterheads[0] || null };
                                const { downloadFeeStatementDocx } = await import('@/lib/dynamic-pdf-downloads');
                                await downloadFeeStatementDocx(effectiveS);
                              } catch (err: unknown) {
                                toast({ title: t('billing.error'), description: err instanceof Error ? err.message : t('billing.downloadFailed'), variant: 'destructive' });
                              } finally {
                                setDownloadingFsDocx(null);
                              }
                            }}
                            disabled={downloadingFsDocx === s.id}
                          >
                            {downloadingFsDocx === s.id
                              ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              : <FileDown className="h-3.5 w-3.5" />}
                            <span className="hidden sm:inline">Word</span>
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* ══ TAB 3 — Bayan Tasfiya / État de liquidation ══ */}
        <TabsContent value="liquidation" className="space-y-4 mt-4">
          {liqStatements.length > 0 && (
            <div className="flex items-center gap-2">
              <Input
                value={liqSearch}
                onChange={e => setLiqSearch(e.target.value)}
                placeholder={t("بحث برقم البيان أو الموكل أو ملف التنفيذ…", "Rechercher par n° de relevé, client ou dossier d'exécution…")}
                className="h-9 text-sm max-w-md"
              />
              {liqSearch && (
                <Button variant="ghost" size="sm" onClick={() => setLiqSearch('')} className="h-9 text-xs">
                  {t('مسح', 'Effacer')}
                </Button>
              )}
            </div>
          )}
          {liqLoading ? (
            <Card className="border-dashed">
              <CardContent className="flex items-center justify-center py-12 text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
              </CardContent>
            </Card>
          ) : liqStatements.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                <div className="h-16 w-16 rounded-full bg-amber-50 dark:bg-amber-950/30 flex items-center justify-center mb-4">
                  <Scale className="h-8 w-8 text-amber-600 opacity-60" />
                </div>
                <p className="font-medium text-sm">{t('لا توجد بيانات تصفية', 'Aucun état de liquidation')}</p>
                <p className="text-xs mt-1">{t('أنشئ أول بيان تصفية لتسوية الحساب مع الموكل', 'Créez un premier état pour solder le compte du client')}</p>
                <Button onClick={() => { setEditLiq(null); setLiqDialogOpen(true); }} size="sm" className="mt-4 gap-1.5 bg-amber-600 hover:bg-amber-700">
                  <Plus className="h-3.5 w-3.5" /> {t('بيان تصفية جديد', 'Nouvel état de liquidation')}
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {(liqSearch.trim()
                ? liqStatements.filter(ls => {
                    const q = liqSearch.trim().toLowerCase();
                    return (ls.statement_number || '').toLowerCase().includes(q)
                      || (ls.clients?.full_name || '').toLowerCase().includes(q)
                      || (ls.execution_file_number || '').toLowerCase().includes(q);
                  })
                : liqStatements
              ).map(ls => (
                <Card key={ls.id} className="border border-border hover:border-amber-300 dark:hover:border-amber-700 hover:shadow-md transition-all overflow-hidden">
                  <CardContent className="p-0">
                    <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-border/60 bg-muted/20">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div className="flex items-center gap-2">
                          <div className="h-8 w-8 rounded-md bg-amber-100 dark:bg-amber-900/50 flex items-center justify-center flex-shrink-0">
                            <Scale className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                          </div>
                          <div>
                            <p className="text-[9px] text-muted-foreground uppercase tracking-wide">{t('رقم البيان', 'N° d\'état')}</p>
                            <p className="text-sm font-bold font-mono" dir="ltr">{ls.statement_number}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <User className="h-3.5 w-3.5 text-muted-foreground" />
                          <span className="text-sm font-semibold">{ls.clients?.full_name || '—'}</span>
                        </div>
                        {ls.execution_file_number && (
                          <Badge variant="outline" className="text-[10px] gap-1 font-mono" dir="ltr">
                            {ls.execution_file_number}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <CalendarDays className="h-3.5 w-3.5" />
                        {formatDateShort(ls.created_at)}
                      </div>
                    </div>

                    <div className="flex flex-wrap">
                      <div className="px-4 py-3 border-e border-border/60 text-center">
                        <p className="text-[10px] text-muted-foreground">{t('أتعاب الدفاع', 'Honoraires')}</p>
                        <p className="text-sm font-semibold" dir="ltr">{fmtMoney(Number(ls.lawyer_fees))}</p>
                      </div>
                      <div className="px-4 py-3 border-e border-border/60 text-center">
                        <p className="text-[10px] text-muted-foreground">{t('المصاريف', 'Frais')}</p>
                        <p className="text-sm font-semibold" dir="ltr">{fmtMoney(Number(ls.court_fees) + Number(ls.travel_fees))}</p>
                      </div>
                      <div className="px-4 py-3 border-e border-border/60 text-center">
                        <p className="text-[10px] text-muted-foreground">{t('المجموع', 'Total')}</p>
                        <p className="text-sm font-semibold text-amber-700 dark:text-amber-400" dir="ltr">{fmtMoney(Number(ls.total_amount))}</p>
                      </div>
                      <div className="px-4 py-3 border-e border-border/60 text-center">
                        <p className="text-[10px] text-muted-foreground">{t('الوديعة', 'Provision')}</p>
                        <p className="text-sm font-semibold" dir="ltr">{fmtMoney(Number(ls.deposit_amount))}</p>
                      </div>
                      <div className={`px-4 py-3 text-center flex-1 ${Number(ls.balance_to_client) < 0 ? 'bg-red-50 dark:bg-red-950/30' : 'bg-emerald-50 dark:bg-emerald-950/30'}`}>
                        <p className={`text-[10px] font-medium ${Number(ls.balance_to_client) < 0 ? 'text-red-600 dark:text-red-400' : 'text-emerald-600 dark:text-emerald-400'}`}>{t('المتبقي للموكل', 'Solde client')}</p>
                        <p className={`text-base font-extrabold ${Number(ls.balance_to_client) < 0 ? 'text-red-700 dark:text-red-300' : 'text-emerald-700 dark:text-emerald-300'}`} dir="ltr">{fmtMoney(Number(ls.balance_to_client))}</p>
                        <p className="text-[9px] text-muted-foreground">MAD</p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 px-4 py-2 border-t border-border/60 bg-muted/10 flex-wrap">
                      <Button variant="ghost" size="sm" className="h-7 gap-1.5 text-xs" onClick={() => { setEditLiq(ls); setLiqDialogOpen(true); }}>
                        <Pencil className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t('تعديل', 'Modifier')}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950"
                        onClick={() => window.open(`/api/liquidation/${ls.signature_uuid}`, '_blank')}
                      >
                        <Eye className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t('معاينة', 'Aperçu')}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950"
                        onClick={async () => {
                          if (!window.confirm(t(`حذف بيان التصفية رقم ${ls.statement_number}؟ لا يمكن التراجع.`, `Supprimer l'état n° ${ls.statement_number} ? Action irréversible.`))) return;
                          try {
                            const res = await fetch(`/api/crud/liquidation-statements/${ls.id}`, {
                              method: 'DELETE',
                              headers: { Authorization: `Bearer ${localStorage.getItem('auth_token') || ''}` },
                            });
                            if (!res.ok) throw new Error('Delete failed');
                            toast({ title: t('تم الحذف', 'Supprimé'), description: t(`بيان ${ls.statement_number} حذف`, `État ${ls.statement_number} supprimé`) });
                            refetchLiq();
                          } catch (err: unknown) {
                            toast({ title: t('billing.error'), description: err instanceof Error ? err.message : 'فشل الحذف', variant: 'destructive' });
                          }
                        }}
                      >
                        <FileText className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t('حذف', 'Supprimer')}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-purple-600 hover:bg-purple-50 dark:text-purple-400 dark:hover:bg-purple-950"
                        onClick={async () => {
                          const url = `${window.location.origin}/verify-liquidation/${ls.signature_uuid}`;
                          try {
                            await navigator.clipboard.writeText(url);
                            toast({ title: t('تم النسخ', 'Copié'), description: t('تم نسخ رابط النسخة العمومية', 'Lien public copié') });
                          } catch {
                            window.prompt('انسخ الرابط:', url);
                          }
                        }}
                      >
                        <FileText className="h-3.5 w-3.5" /><span className="hidden sm:inline">{t('رابط عمومي', 'Lien public')}</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-emerald-600 hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950"
                        disabled={downloadingLiq === ls.id}
                        onClick={async () => {
                          setDownloadingLiq(ls.id);
                          try {
                            const lsForGen: LiquidationStatementRecord = ls.letterheads
                              ? ls
                              : { ...ls, letterheads: letterheads[0]
                                  ? { lawyer_name: letterheads[0].lawyer_name, name_fr: letterheads[0].name_fr,
                                      title_ar: letterheads[0].title_ar, title_fr: letterheads[0].title_fr,
                                      bar_name_ar: letterheads[0].bar_name_ar, bar_name_fr: letterheads[0].bar_name_fr,
                                      address: letterheads[0].address, city: letterheads[0].city,
                                      phone: letterheads[0].phone, email: letterheads[0].email,
                                      header_data: letterheads[0].header_data, template_path: letterheads[0].template_path }
                                  : null };
                            const { generateLiquidationHtml } = await import('@/lib/generate-liquidation-html');
                            const html = await generateLiquidationHtml(lsForGen);
                            const res = await fetch('/api/html-to-pdf', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('auth_token') || ''}` },
                              body: JSON.stringify({ html }),
                            });
                            if (!res.ok) throw new Error('PDF failed');
                            const blob = await res.blob();
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement('a');
                            a.href = url;
                            a.download = `bayan-tasfiya-${ls.statement_number}.pdf`;
                            a.click();
                            URL.revokeObjectURL(url);
                          } catch (err: unknown) {
                            toast({ title: t('billing.error'), description: err instanceof Error ? err.message : t('billing.downloadFailed'), variant: 'destructive' });
                          } finally {
                            setDownloadingLiq(null);
                          }
                        }}
                      >
                        {downloadingLiq === ls.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                        <span className="hidden sm:inline">PDF</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1.5 text-xs text-sky-600 hover:bg-sky-50 dark:text-sky-400 dark:hover:bg-sky-950"
                        disabled={downloadingLiqDocx === ls.id}
                        onClick={async () => {
                          setDownloadingLiqDocx(ls.id);
                          try {
                            const lsForGen: LiquidationStatementRecord = ls.letterheads
                              ? ls
                              : { ...ls, letterheads: letterheads[0]
                                  ? { lawyer_name: letterheads[0].lawyer_name, name_fr: letterheads[0].name_fr,
                                      title_ar: letterheads[0].title_ar, title_fr: letterheads[0].title_fr,
                                      bar_name_ar: letterheads[0].bar_name_ar, bar_name_fr: letterheads[0].bar_name_fr,
                                      address: letterheads[0].address, city: letterheads[0].city,
                                      phone: letterheads[0].phone, email: letterheads[0].email,
                                      header_data: letterheads[0].header_data, template_path: letterheads[0].template_path }
                                  : null };
                            const { downloadLiquidationDocx } = await import('@/lib/dynamic-pdf-downloads');
                            await downloadLiquidationDocx(lsForGen);
                          } catch (err: unknown) {
                            toast({ title: t('billing.error'), description: err instanceof Error ? err.message : t('billing.downloadFailed'), variant: 'destructive' });
                          } finally {
                            setDownloadingLiqDocx(null);
                          }
                        }}
                      >
                        {downloadingLiqDocx === ls.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                        <span className="hidden sm:inline">Word</span>
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* ══ TAB 4 — Registre comptable ══ */}
        <TabsContent value="accounting" className="space-y-4 mt-4">

          {/* Controls */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <Select value={String(accYear)} onValueChange={v => setAccYear(Number(v))}>
                <SelectTrigger className="w-28 h-8 text-sm"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {years.map(y => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}
                </SelectContent>
              </Select>
              <span className="text-xs text-muted-foreground">{t('billing.fiscalYear')}</span>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={async () => { const { exportAccountingExcel } = await import('@/lib/export-accounting'); exportAccountingExcel(entries, accYear); }} disabled={entries.length === 0}>
                <Download className="h-3.5 w-3.5" /> Excel
              </Button>
              <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={async () => { const { exportAccountingPDF } = await import('@/lib/export-accounting'); exportAccountingPDF(entries, accYear); }} disabled={entries.length === 0}>
                <Download className="h-3.5 w-3.5" /> PDF
              </Button>
            </div>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="border-0 bg-gradient-to-br from-slate-700 to-slate-900 text-white shadow-md col-span-2 sm:col-span-1">
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] font-medium text-slate-300 uppercase tracking-wide">{t('billing.totalTTC')}</p>
                  <TrendingUp className="h-4 w-4 text-emerald-400" />
                </div>
                <p className="text-2xl font-extrabold" dir="ltr">{fmtMoney(stats.totalTTC)}</p>
                <p className="text-[11px] text-slate-300 mt-0.5">MAD</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] text-muted-foreground">{t('billing.htBeforeVAT')}</p>
                  <Calculator className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                <p className="text-lg font-bold" dir="ltr">{fmtMoney(stats.totalHT)}</p>
                <p className="text-[10px] text-muted-foreground">MAD</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] text-muted-foreground">{t('billing.vat')} {taxRateLabel}</p>
                  <Receipt className="h-3.5 w-3.5 text-orange-400" />
                </div>
                <p className="text-lg font-bold text-orange-600 dark:text-orange-400" dir="ltr">{fmtMoney(stats.totalTax)}</p>
                <p className="text-[10px] text-muted-foreground">MAD</p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-4 pb-4">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[10px] text-muted-foreground">{t('billing.entryCount')}</p>
                  <PiggyBank className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                <p className="text-2xl font-extrabold">{stats.count}</p>
                <p className="text-[10px] text-muted-foreground">{t('billing.entries')}</p>
              </CardContent>
            </Card>
          </div>

          {/* Breakdown cards */}
          <div className="grid grid-cols-2 gap-3">
            <Card className="border border-emerald-200 dark:border-emerald-800">
              <CardContent className="pt-3 pb-3 flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center flex-shrink-0">
                  <Receipt className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground">{t('billing.paymentReceipts')}</p>
                  <p className="text-base font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">{fmtMoney(stats.totalInvoices)}</p>
                </div>
                <div className="ms-auto text-end">
                  <p className="text-[10px] text-muted-foreground">{t('billing.share')}</p>
                  <p className="text-sm font-semibold">
                    {stats.totalTTC > 0 ? Math.round((stats.totalInvoices / stats.totalTTC) * 100) : 0}%
                  </p>
                </div>
              </CardContent>
            </Card>
            <Card className="border border-blue-200 dark:border-blue-800">
              <CardContent className="pt-3 pb-3 flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center flex-shrink-0">
                  <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                </div>
                <div>
                  <p className="text-[10px] text-muted-foreground">{t('billing.feeStatements')}</p>
                  <p className="text-base font-bold text-blue-700 dark:text-blue-400" dir="ltr">{fmtMoney(stats.totalFeeStatements)}</p>
                </div>
                <div className="ms-auto text-end">
                  <p className="text-[10px] text-muted-foreground">{t('billing.share')}</p>
                  <p className="text-sm font-semibold">
                    {stats.totalTTC > 0 ? Math.round((stats.totalFeeStatements / stats.totalTTC) * 100) : 0}%
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Ledger Table */}
          <Card>
            <CardHeader className="pb-2 pt-4 px-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Banknote className="h-4 w-4 text-muted-foreground" />
                  {t('billing.journalTitle')} — {accYear}
                </CardTitle>
                {entries.length > 0 && <Badge variant="secondary" className="text-xs">{entries.length} {t('billing.entries')}</Badge>}
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {entries.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                  <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
                    <BookOpen className="h-8 w-8 opacity-30" />
                  </div>
                  <p className="text-sm font-medium">{t('billing.noEntries')} {accYear}</p>
                  <p className="text-xs mt-1">{t('billing.noEntriesHint')}</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/40 hover:bg-muted/40">
                        <TableHead className="text-start text-xs">#</TableHead>
                        <TableHead className="text-start text-xs">{t('billing.colNo')}</TableHead>
                        <TableHead className="text-start text-xs">{t('billing.colType')}</TableHead>
                        <TableHead className="text-start text-xs">{t('billing.colClient')}</TableHead>
                        <TableHead className="text-start text-xs">{t('billing.colDescription')}</TableHead>
                        <TableHead className="text-start text-xs">{t('billing.colHT')}</TableHead>
                        <TableHead className="text-start text-xs">{t('billing.colVAT')}</TableHead>
                        <TableHead className="text-start text-xs">{t('billing.colTTC')}</TableHead>
                        <TableHead className="text-start text-xs">{t('billing.colPayment')}</TableHead>
                        <TableHead className="text-start text-xs">{t('billing.colDate')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {entries.map((entry, idx) => {
                        const meta = ENTRY_TYPE_META[entry.entry_type] || { label: entry.entry_type, dot: 'bg-gray-400' };
                        const pmEntry = PAYMENT_META[entry.payment_method || ''];
                        const pmLabel = pmEntry ? (lang === 'ar' ? pmEntry.label.ar : pmEntry.label.fr) : (entry.payment_method || '—');
                        return (
                          <TableRow key={entry.id} className="hover:bg-muted/30">
                            <TableCell className="text-xs text-muted-foreground py-2.5">{idx + 1}</TableCell>
                            <TableCell className="py-2.5">
                              <p className="text-xs font-bold font-mono" dir="ltr">{entry.entry_number}</p>
                            </TableCell>
                            <TableCell className="py-2.5">
                              <Badge variant="outline" className="text-[10px] gap-1">
                                <div className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                                {meta.label}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-sm py-2.5 font-medium">{entry.clients?.full_name || '—'}</TableCell>
                            <TableCell className="py-2.5 max-w-[130px]">
                              <p className="text-xs text-muted-foreground truncate">{entry.description || '—'}</p>
                            </TableCell>
                            <TableCell className="text-xs py-2.5 text-start" dir="ltr">{fmtMoney(Number(entry.amount_ht))}</TableCell>
                            <TableCell className="text-xs py-2.5 text-start text-orange-600 dark:text-orange-400" dir="ltr">{fmtMoney(Number(entry.tax_amount))}</TableCell>
                            <TableCell className="py-2.5 text-start">
                              <p className="text-sm font-extrabold" dir="ltr">{fmtMoney(Number(entry.amount_ttc))}</p>
                            </TableCell>
                            <TableCell className="py-2.5">
                              <Badge variant="outline" className="text-[10px]">{pmLabel}</Badge>
                            </TableCell>
                            <TableCell className="text-xs py-2.5 text-muted-foreground whitespace-nowrap">
                              {formatDateShort(entry.entry_date)}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>

                  {/* Totals row */}
                  <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/30">
                    <p className="text-sm font-semibold text-muted-foreground">{t('billing.total')} — {accYear}</p>
                    <div className="flex items-center gap-6">
                      <div className="text-right">
                        <p className="text-[10px] text-muted-foreground">HT</p>
                        <p className="text-sm font-bold" dir="ltr">{fmtMoney(stats.totalHT)} MAD</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-muted-foreground">TVA</p>
                        <p className="text-sm font-bold text-orange-600" dir="ltr">{fmtMoney(stats.totalTax)} MAD</p>
                      </div>
                      <div className="text-right">
                        <p className="text-[10px] text-muted-foreground">TTC</p>
                        <p className="text-base font-extrabold" dir="ltr">{fmtMoney(stats.totalTTC)} MAD</p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <CreateInvoiceDialog open={invDialogOpen} onOpenChange={setInvDialogOpen} onCreated={refetchInv} />
      <CreateFeeStatementDialog open={fsDialogOpen} onOpenChange={closeFsDialog} onCreated={refetchFs} editData={editStatement} />
      <CreateLiquidationDialog open={liqDialogOpen} onOpenChange={(o) => { setLiqDialogOpen(o); if (!o) setEditLiq(null); }} onSaved={refetchLiq} editStatement={editLiq} />

      {/* Letterhead Picker Dialog */}
      <Dialog open={lhPickerOpen} onOpenChange={setLhPickerOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <LayoutTemplate className="h-4 w-4 text-primary" />
              {t('billing.chooseHeader')}
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {t('billing.chooseHeaderDesc')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            {letterheads.map(lh => (
              <button
                key={lh.id}
                onClick={() => setSelectedLhId(lh.id)}
                className={`w-full flex items-center justify-between gap-3 p-3 rounded-lg border text-start transition-colors ${
                  selectedLhId === lh.id
                    ? 'border-primary bg-primary/5'
                    : 'border-border hover:border-primary/40 hover:bg-muted/40'
                }`}
              >
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{lh.lawyer_name}</p>
                  {lh.bar_name_ar && (
                    <p className="text-xs text-muted-foreground truncate">{t('billing.barOf')} {lh.bar_name_ar}</p>
                  )}
                  {lh.city && (
                    <p className="text-xs text-muted-foreground truncate">{lh.city}</p>
                  )}
                </div>
                {selectedLhId === lh.id && (
                  <Check className="h-4 w-4 text-primary flex-shrink-0" />
                )}
              </button>
            ))}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setLhPickerOpen(false)}>{t('billing.cancel')}</Button>
            <Button size="sm" onClick={confirmLhAndDownload} disabled={!selectedLhId}>
              <Download className="h-3.5 w-3.5 me-1.5" />
              {t('billing.download')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>

    {/* ── Receipt Preview ──────────────────────────── */}
    {previewHtml && (
      <div
        className="fixed inset-0 z-50 flex flex-col bg-[#525659]"
        role="dialog"
        aria-modal="true"
        aria-label={t('billing.receiptPreview')}
      >
        {/* Toolbar */}
        <div className="flex items-center justify-between bg-white border-b px-3 py-2 shrink-0 gap-2">
          <span className="font-semibold text-sm text-gray-700 truncate">{t('billing.receiptPreview')}</span>
          <div className="flex items-center gap-2">
            {/* PDF download */}
            {previewInvRecord && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                disabled={downloading === previewInvRecord.id}
                onClick={() => previewInvRecord && dlInvoicePdf(previewInvRecord)}
              >
                {downloading === previewInvRecord.id
                  ? <Loader2 className="h-3 w-3 animate-spin" />
                  : <Download className="h-3 w-3" />}
                PDF
              </Button>
            )}
            {/* Word download */}
            {previewInvRecord && (
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs gap-1.5"
                disabled={downloading === `docx-${previewInvRecord.id}`}
                onClick={() => previewInvRecord && triggerDocxDownload(previewInvRecord)}
              >
                {downloading === `docx-${previewInvRecord.id}`
                  ? <Loader2 className="h-3 w-3 animate-spin" />
                  : <FileText className="h-3 w-3" />}
                Word
              </Button>
            )}
            {/* Print */}
            <Button
              size="sm"
              variant="default"
              className="h-8 text-xs gap-1.5"
              onClick={() => previewIframeRef.current?.contentWindow?.print()}
            >
              <Printer className="h-3 w-3" />
              {t('billing.print')}
            </Button>
            <button
              onClick={() => { setPreviewHtml(null); setPreviewInvRecord(null); }}
              className="rounded-full p-1.5 hover:bg-gray-100 transition-colors shrink-0"
              aria-label={t('billing.close')}
            >
              <X className="h-5 w-5 text-gray-600" />
            </button>
          </div>
        </div>
        {/* A4 preview in iframe */}
        <iframe
          ref={previewIframeRef}
          srcDoc={previewHtml}
          className="flex-1 w-full border-0"
          title={t('billing.receiptPreview')}
          sandbox="allow-same-origin allow-scripts allow-modals"
        />
      </div>
    )}

    {/* ── Fee Statement Preview ─────────────────────── */}
    {previewFsHtml && (
      <div
        className="fixed inset-0 z-50 flex flex-col bg-[#525659]"
        role="dialog"
        aria-modal="true"
        aria-label={t('billing.fsPreview')}
      >
        {/* Toolbar */}
        <div className="flex items-center justify-between bg-white border-b px-3 py-2 shrink-0 gap-2">
          <span className="font-semibold text-sm text-gray-700 truncate">{t('billing.fsPreview')}</span>
          <div className="flex items-center gap-2">
            {/* PDF download */}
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
                    toast({ title: t('billing.error'), description: String(e instanceof Error ? e.message : e), variant: 'destructive' });
                  } finally { setDownloading(null); }
                }}
              >
                {downloading === `fs-pdf-${previewFsRecord.id}`
                  ? <Loader2 className="h-3 w-3 animate-spin" />
                  : <Download className="h-3 w-3" />}
                PDF
              </Button>
            )}
            {/* Word download */}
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
                    toast({ title: t('billing.error'), description: String(e instanceof Error ? e.message : e), variant: 'destructive' });
                  } finally { setDownloading(null); }
                }}
              >
                {downloading === `fs-docx-${previewFsRecord.id}`
                  ? <Loader2 className="h-3 w-3 animate-spin" />
                  : <FileText className="h-3 w-3" />}
                Word
              </Button>
            )}
            {/* Print */}
            <Button
              size="sm"
              variant="default"
              className="h-8 text-xs gap-1.5"
              onClick={() => previewFsIframeRef.current?.contentWindow?.print()}
            >
              <Printer className="h-3 w-3" />
              {t('billing.print')}
            </Button>
            <button
              onClick={() => { setPreviewFsHtml(null); setPreviewFsRecord(null); }}
              className="rounded-full p-1.5 hover:bg-gray-100 transition-colors shrink-0"
              aria-label={t('billing.close')}
            >
              <X className="h-5 w-5 text-gray-600" />
            </button>
          </div>
        </div>
        {/* A4 preview in iframe */}
        <iframe
          ref={previewFsIframeRef}
          srcDoc={previewFsHtml}
          className="flex-1 w-full border-0"
          title={t('billing.fsPreview')}
          sandbox="allow-same-origin allow-scripts allow-modals"
        />
      </div>
    )}
    </>
  );
};

const BillingWithBoundary = () => (
  <BillingErrorBoundary>
    <Billing />
  </BillingErrorBoundary>
);

export default BillingWithBoundary;
