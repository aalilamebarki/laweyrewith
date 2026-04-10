import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import {
  TrendingUp, Receipt, FileText, BookOpen, Loader2, Download,
  ChevronDown, Banknote, PiggyBank, Calculator, ArrowUpRight,
} from 'lucide-react';
import { useAccountingEntries } from '@/hooks/useAccounting';
import { formatDateShort, fmtMoney } from '@/lib/formatters';
import { exportAccountingExcel, exportAccountingPDF } from '@/lib/export-accounting';
import { useLanguage } from '@/context/LanguageContext';


const currentYear = new Date().getFullYear();
const years = Array.from({ length: 5 }, (_, i) => currentYear - i);

const Finance = () => {
  const { t, lang } = useLanguage();
  const [year, setYear] = useState(currentYear);
  const { entries, loading, stats } = useAccountingEntries(year);

  const ENTRY_TYPE_META: Record<string, { label: string; color: string; dot: string }> = {
    invoice:       { label: t('وصل الدفع', 'Reçu de paiement'),    color: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800', dot: 'bg-emerald-500' },
    fee_statement: { label: t('مذكرة الأتعاب', 'Note d\'honoraires'), color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800',          dot: 'bg-blue-500' },
  };

  const PAYMENT_LABELS: Record<string, string> = {
    cash:     t('نقداً', 'Espèces'),
    check:    t('شيك', 'Chèque'),
    transfer: t('تحويل بنكي', 'Virement bancaire'),
    card:     t('بطاقة بنكية', 'Carte bancaire'),
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const taxRate = stats.totalHT > 0 ? ((stats.totalTax / stats.totalHT) * 100).toFixed(0) : '0';

  return (
    <div className="space-y-5">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
              <BookOpen className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            </div>
            {t('السجل المحاسبي', 'Registre comptable')}
          </h1>
          <p className="text-muted-foreground text-xs mt-1 ms-10">
            {lang === 'ar'
              ? `سجل مرقم وفق المعايير القانونية — سنة ${year}`
              : `Registre numéroté conforme aux normes légales — Exercice ${year}`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Select value={String(year)} onValueChange={v => setYear(Number(v))}>
            <SelectTrigger className="w-28 h-8 text-sm">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map(y => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" disabled={entries.length === 0}>
                <Download className="h-3.5 w-3.5" />
                {t('تصدير', 'Exporter')}
                <ChevronDown className="h-3 w-3 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => exportAccountingExcel(entries, year)} className="gap-2">
                <div className="h-4 w-4 rounded bg-green-600 flex items-center justify-center">
                  <span className="text-[8px] text-white font-bold">XL</span>
                </div>
                {t('تصدير Excel', 'Exporter Excel')}
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportAccountingPDF(entries, year)} className="gap-2">
                <div className="h-4 w-4 rounded bg-red-600 flex items-center justify-center">
                  <span className="text-[8px] text-white font-bold">PDF</span>
                </div>
                {t('تصدير PDF', 'Exporter PDF')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* ── KPI Cards ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="border-0 bg-gradient-to-br from-slate-700 to-slate-900 text-white shadow-md col-span-2 sm:col-span-1">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[10px] font-medium text-slate-300 uppercase tracking-wide">{t('المجموع شامل الضريبة', 'Total TTC')}</p>
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="text-2xl font-extrabold" dir="ltr">{fmtMoney(stats.totalTTC)}</p>
            <p className="text-[11px] text-slate-300 mt-0.5">MAD</p>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[10px] text-muted-foreground">{t('المبلغ قبل الضريبة', 'HT avant TVA')}</p>
              <Calculator className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <p className="text-lg font-bold text-foreground" dir="ltr">{fmtMoney(stats.totalHT)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">MAD</p>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[10px] text-muted-foreground">TVA {taxRate}%</p>
              <Receipt className="h-3.5 w-3.5 text-orange-400" />
            </div>
            <p className="text-lg font-bold text-orange-600 dark:text-orange-400" dir="ltr">{fmtMoney(stats.totalTax)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">MAD</p>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[10px] text-muted-foreground">{t('عدد القيود', "Nombre d'écritures")}</p>
              <PiggyBank className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <p className="text-2xl font-extrabold text-foreground">{stats.count}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">{t('قيد محاسبي', 'écriture comptable')}</p>
          </CardContent>
        </Card>
      </div>

      {/* ── Breakdown ── */}
      <div className="grid grid-cols-2 gap-3">
        <Card className="border border-emerald-200 dark:border-emerald-800">
          <CardContent className="pt-3 pb-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-emerald-100 dark:bg-emerald-900/50 flex items-center justify-center flex-shrink-0">
                <Receipt className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">{t('وصولات الدفع', 'Reçus de paiement')}</p>
                <p className="text-base font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">{fmtMoney(stats.totalInvoices)}</p>
              </div>
              <div className="ms-auto text-right">
                <p className="text-[10px] text-muted-foreground">{t('الحصة', 'Part')}</p>
                <p className="text-sm font-semibold text-foreground">
                  {stats.totalTTC > 0 ? ((stats.totalInvoices / stats.totalTTC) * 100).toFixed(0) : 0}%
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-blue-200 dark:border-blue-800">
          <CardContent className="pt-3 pb-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center flex-shrink-0">
                <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">{t('مذكرات الأتعاب', "Notes d'honoraires")}</p>
                <p className="text-base font-bold text-blue-700 dark:text-blue-400" dir="ltr">{fmtMoney(stats.totalFeeStatements)}</p>
              </div>
              <div className="ms-auto text-right">
                <p className="text-[10px] text-muted-foreground">{t('الحصة', 'Part')}</p>
                <p className="text-sm font-semibold text-foreground">
                  {stats.totalTTC > 0 ? ((stats.totalFeeStatements / stats.totalTTC) * 100).toFixed(0) : 0}%
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Ledger Table ── */}
      <Card className="border border-border">
        <CardHeader className="pb-0 pt-4 px-4">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Banknote className="h-4 w-4 text-muted-foreground" />
              {lang === 'ar'
                ? `دفتر القيود المحاسبية — ${year}`
                : `Journal des écritures comptables — ${year}`}
            </CardTitle>
            {entries.length > 0 && (
              <Badge variant="secondary" className="text-xs">{entries.length} {t('قيود', 'écritures')}</Badge>
            )}
          </div>
          <Separator className="mt-3" />
        </CardHeader>
        <CardContent className="p-0">
          {entries.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
              <div className="h-16 w-16 rounded-full bg-muted flex items-center justify-center mb-4">
                <BookOpen className="h-8 w-8 opacity-30" />
              </div>
              <p className="font-medium text-sm">{lang === 'ar' ? `لا توجد قيود محاسبية لسنة ${year}` : `Aucune écriture comptable pour ${year}`}</p>
              <p className="text-xs mt-1">{t('سيتم تسجيل القيود تلقائياً عند إنشاء الوصولات والمذكرات', 'Les écritures seront enregistrées automatiquement lors de la création des reçus et notes')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto touch-pan-x">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="text-start text-xs font-semibold w-10">#</TableHead>
                    <TableHead className="text-start text-xs font-semibold">{t('الرقم التسلسلي', 'N° séquentiel')}</TableHead>
                    <TableHead className="text-start text-xs font-semibold">{t('النوع', 'Type')}</TableHead>
                    <TableHead className="text-start text-xs font-semibold">{t('الموكل', 'Client')}</TableHead>
                    <TableHead className="text-start text-xs font-semibold">{t('البيان', 'Libellé')}</TableHead>
                    <TableHead className="text-start text-xs font-semibold">HT</TableHead>
                    <TableHead className="text-start text-xs font-semibold">TVA</TableHead>
                    <TableHead className="text-start text-xs font-semibold">TTC</TableHead>
                    <TableHead className="text-start text-xs font-semibold">{t('الدفع', 'Paiement')}</TableHead>
                    <TableHead className="text-start text-xs font-semibold">{t('التاريخ', 'Date')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((entry, idx) => {
                    const meta = ENTRY_TYPE_META[entry.entry_type] || { label: entry.entry_type, color: '', dot: 'bg-gray-400' };
                    return (
                      <TableRow key={entry.id} className="hover:bg-muted/30 transition-colors">
                        <TableCell className="text-xs text-muted-foreground py-2.5">{idx + 1}</TableCell>
                        <TableCell className="py-2.5">
                          <p className="text-xs font-bold font-mono text-foreground" dir="ltr">{entry.entry_number}</p>
                        </TableCell>
                        <TableCell className="py-2.5">
                          <Badge variant="outline" className={`text-[10px] gap-1 ${meta.color}`}>
                            <div className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                            {meta.label}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm py-2.5 font-medium">{entry.clients?.full_name || '—'}</TableCell>
                        <TableCell className="text-xs py-2.5 max-w-[140px]">
                          <p className="truncate text-muted-foreground">{entry.description || '—'}</p>
                        </TableCell>
                        <TableCell className="text-xs py-2.5 text-start" dir="ltr">
                          {fmtMoney(Number(entry.amount_ht))}
                        </TableCell>
                        <TableCell className="text-xs py-2.5 text-start text-orange-600 dark:text-orange-400" dir="ltr">
                          {fmtMoney(Number(entry.tax_amount))}
                        </TableCell>
                        <TableCell className="py-2.5 text-start">
                          <p className="text-sm font-extrabold text-foreground" dir="ltr">{fmtMoney(Number(entry.amount_ttc))}</p>
                        </TableCell>
                        <TableCell className="py-2.5">
                          <Badge variant="outline" className="text-[10px]">
                            {PAYMENT_LABELS[entry.payment_method || ''] || entry.payment_method || '—'}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs py-2.5 text-muted-foreground whitespace-nowrap">
                          {formatDateShort(entry.entry_date)}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>

              {/* ── Total row ── */}
              <div className="flex items-center justify-between px-4 py-3 border-t border-border bg-muted/30">
                <p className="text-sm font-semibold text-muted-foreground">{t('المجموع', 'Total')} — {year}</p>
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
                    <p className="text-[10px] text-muted-foreground font-medium">TTC</p>
                    <p className="text-base font-extrabold text-foreground" dir="ltr">{fmtMoney(stats.totalTTC)} MAD</p>
                  </div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};

export default Finance;
