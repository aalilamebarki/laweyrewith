import { useState } from 'react';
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
  Receipt, Plus, Download, Loader2, QrCode, Search, FileText,
  MoreVertical, ArrowUpRight, Banknote, CreditCard, Building2, ShieldCheck, Eye,
} from 'lucide-react';
import { useInvoices, type InvoiceRecord } from '@/hooks/useInvoices';
import { useToast } from '@/hooks/use-toast';
import { formatDateShort, fmtMoney } from '@/lib/formatters';
import CreateInvoiceDialog from '@/components/invoices/CreateInvoiceDialog';
import { useLanguage } from '@/context/LanguageContext';

const Invoices = () => {
  const { t, lang } = useLanguage();
  const { invoices, loading, refetch } = useInvoices();
  const { toast } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);

  const PAYMENT_META: Record<string, { label: string; icon: unknown; color: string }> = {
    cash:     { label: t('نقداً', 'Espèces'),         icon: Banknote,    color: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800' },
    check:    { label: t('شيك', 'Chèque'),           icon: FileText,    color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800' },
    transfer: { label: t('تحويل بنكي', 'Virement bancaire'),   icon: Building2,   color: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-900/30 dark:text-violet-400 dark:border-violet-800' },
    card:     { label: t('بطاقة بنكية', 'Carte bancaire'),  icon: CreditCard,  color: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800' },
  };

  const filtered = invoices.filter(inv =>
    !search ||
    inv.invoice_number.toLowerCase().includes(search.toLowerCase()) ||
    inv.clients?.full_name?.includes(search) ||
    inv.cases?.title?.includes(search)
  );

  const totalAmount  = filtered.reduce((s, inv) => s + Number(inv.amount), 0);
  const cashTotal    = filtered.filter(i => i.payment_method === 'cash').reduce((s, i) => s + Number(i.amount), 0);
  const transferTotal = filtered.filter(i => i.payment_method === 'transfer').reduce((s, i) => s + Number(i.amount), 0);

  const downloadPdf = async (invoice: InvoiceRecord) => {
    setDownloading(`pdf-${invoice.id}`);
    try { const { downloadInvoicePdf } = await import('@/lib/dynamic-pdf-downloads'); await downloadInvoicePdf(invoice); }
    catch (e: unknown) { toast({ title: t('خطأ في التحميل', 'Erreur de téléchargement'), description: e.message, variant: 'destructive' }); }
    finally { setDownloading(null); }
  };

  const downloadDocx = async (invoice: InvoiceRecord) => {
    setDownloading(`docx-${invoice.id}`);
    try { const { exportInvoiceDocx } = await import('@/lib/generate-invoice-docx'); await exportInvoiceDocx(invoice); }
    catch (e: unknown) { toast({ title: t('خطأ في التحميل', 'Erreur de téléchargement'), description: e.message, variant: 'destructive' }); }
    finally { setDownloading(null); }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-5">

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-emerald-100 dark:bg-emerald-900/40 flex items-center justify-center">
              <Receipt className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            </div>
            {t('وصولات الدفع', 'Reçus de paiement')}
          </h1>
          <p className="text-muted-foreground text-xs mt-1 ms-10">{t('سجل وصولات الأتعاب بتوقيع إلكتروني قابل للتحقق', 'Registre des reçus d\'honoraires avec signature électronique vérifiable')}</p>
        </div>
        <Button onClick={() => setDialogOpen(true)} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm">
          <Plus className="h-4 w-4" />
          {t('وصل جديد', 'Nouveau reçu')}
        </Button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border-0 bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-md">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] font-medium text-emerald-100 uppercase tracking-wide">{t('المجموع العام', 'Total général')}</p>
            <p className="text-2xl font-extrabold mt-1" dir="ltr">
              {fmtMoney(totalAmount)}
            </p>
            <p className="text-[11px] text-emerald-100 mt-0.5">MAD</p>
          </CardContent>
        </Card>
        <Card className="border-0 bg-gradient-to-br from-slate-700 to-slate-900 text-white shadow-md">
          <CardContent className="pt-4 pb-4">
            <p className="text-[10px] font-medium text-slate-300 uppercase tracking-wide">{t('عدد الوصولات', 'Nombre de reçus')}</p>
            <p className="text-2xl font-extrabold mt-1">{filtered.length}</p>
            <p className="text-[11px] text-slate-300 mt-0.5">{t('وصل مؤرشف', 'reçus archivés')}</p>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-1.5 mb-1">
              <Banknote className="h-3.5 w-3.5 text-emerald-500" />
              <p className="text-[10px] text-muted-foreground">{t('نقداً', 'Espèces')}</p>
            </div>
            <p className="text-lg font-bold text-foreground" dir="ltr">
              {fmtMoney(cashTotal)}
              <span className="text-xs font-normal text-muted-foreground ms-1">MAD</span>
            </p>
          </CardContent>
        </Card>
        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center gap-1.5 mb-1">
              <Building2 className="h-3.5 w-3.5 text-violet-500" />
              <p className="text-[10px] text-muted-foreground">{t('تحويل بنكي', 'Virement bancaire')}</p>
            </div>
            <p className="text-lg font-bold text-foreground" dir="ltr">
              {fmtMoney(transferTotal)}
              <span className="text-xs font-normal text-muted-foreground ms-1">MAD</span>
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={t('بحث برقم الوصل أو اسم الموكل...', 'Rechercher par n° de reçu ou nom du client...')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          className="ps-9 text-sm bg-background"
        />
      </div>

      {filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center justify-center py-16 text-muted-foreground">
            <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
              <Receipt className="h-8 w-8 opacity-30" />
            </div>
            <p className="font-medium text-sm">{t('لا توجد وصولات حالياً', 'Aucun reçu pour le moment')}</p>
            <p className="text-xs mt-1">{t('ابدأ بإنشاء أول وصل دفع', 'Commencez par créer votre premier reçu de paiement')}</p>
            <Button onClick={() => setDialogOpen(true)} size="sm" className="mt-4 gap-1.5">
              <Plus className="h-3.5 w-3.5" /> {t('وصل جديد', 'Nouveau reçu')}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map(inv => {
            const pm = PAYMENT_META[inv.payment_method] || { label: inv.payment_method, icon: Banknote, color: '' };
            const PayIcon = pm.icon;
            const isPdfLoading  = downloading === `pdf-${inv.id}`;
            const isDocxLoading = downloading === `docx-${inv.id}`;

            return (
              <Card key={inv.id} className="border border-border hover:border-emerald-300 dark:hover:border-emerald-700 hover:shadow-sm transition-all duration-150">
                <CardContent className="p-0">
                  <div className="flex items-stretch">
                    <div className="w-1 rounded-l-lg bg-emerald-500 flex-shrink-0" />

                    <div className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-2 p-3 pe-4">
                      <div className="min-w-[90px]">
                        <p className="text-[10px] text-muted-foreground">{t('رقم الوصل', 'N° du reçu')}</p>
                        <p className="text-sm font-bold text-foreground font-mono" dir="ltr">{inv.invoice_number}</p>
                      </div>

                      <Separator orientation="vertical" className="h-8 hidden sm:block" />

                      <div className="flex-1 min-w-[120px]">
                        <p className="text-[10px] text-muted-foreground">{t('الموكل', 'Client')}</p>
                        <p className="text-sm font-semibold text-foreground">{inv.clients?.full_name || '—'}</p>
                        {inv.cases?.title && (
                          <p className="text-[10px] text-muted-foreground truncate max-w-[180px]">{inv.cases.title}</p>
                        )}
                      </div>

                      <Separator orientation="vertical" className="h-8 hidden sm:block" />

                      <div className="text-end min-w-[100px]">
                        <p className="text-[10px] text-muted-foreground">{t('المبلغ', 'Montant')}</p>
                        <p className="text-lg font-extrabold text-emerald-600 dark:text-emerald-400" dir="ltr">
                          {fmtMoney(Number(inv.amount))}
                          <span className="text-xs font-normal text-muted-foreground ms-1">MAD</span>
                        </p>
                      </div>

                      <div>
                        <Badge variant="outline" className={`gap-1 text-xs ${pm.color}`}>
                          <PayIcon className="h-3 w-3" />
                          {pm.label}
                        </Badge>
                      </div>

                      <div className="text-xs text-muted-foreground hidden sm:block">
                        {formatDateShort(inv.created_at)}
                      </div>

                      <div className="flex items-center gap-1 ms-auto">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5 text-xs"
                          asChild
                          title={t('معاينة الوصل', 'Aperçu du reçu')}
                        >
                          <Link to={`/invoice-preview/${inv.id}`}>
                            <Eye className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">{t('معاينة', 'Aperçu')}</span>
                          </Link>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5 text-xs border-red-200 text-red-700 hover:bg-red-50 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-950"
                          onClick={() => downloadPdf(inv)}
                          disabled={isPdfLoading}
                          title={t('تحميل PDF', 'Télécharger PDF')}
                        >
                          {isPdfLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                          <span className="hidden sm:inline">PDF</span>
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8 gap-1.5 text-xs border-blue-200 text-blue-700 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 dark:hover:bg-blue-950"
                          onClick={() => downloadDocx(inv)}
                          disabled={isDocxLoading}
                          title={t('تحميل Word', 'Télécharger Word')}
                        >
                          {isDocxLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileText className="h-3.5 w-3.5" />}
                          <span className="hidden sm:inline">Word</span>
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-44">
                            <DropdownMenuItem asChild>
                              <Link to={`/verify/${inv.signature_uuid}`} className="flex items-center gap-2">
                                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                                {t('التحقق من الوصل', 'Vérifier le reçu')}
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem className="text-[10px] text-muted-foreground" dir="ltr">
                              <QrCode className="h-3 w-3 me-1" />
                              {inv.signature_uuid?.slice(0, 16)}...
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <CreateInvoiceDialog open={dialogOpen} onOpenChange={setDialogOpen} onCreated={refetch} />
    </div>
  );
};

export default Invoices;
