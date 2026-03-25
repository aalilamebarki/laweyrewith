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
import { formatDateShort } from '@/lib/formatters';
import { exportAccountingExcel, exportAccountingPDF } from '@/lib/export-accounting';

const ENTRY_TYPE_META: Record<string, { label: string; color: string; dot: string }> = {
  invoice:       { label: 'وصل أداء',    color: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800', dot: 'bg-emerald-500' },
  fee_statement: { label: 'بيان الأتعاب', color: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800',          dot: 'bg-blue-500' },
};

const PAYMENT_LABELS: Record<string, string> = {
  cash:     'نقداً',
  check:    'شيك',
  transfer: 'تحويل بنكي',
  card:     'بطاقة بنكية',
};

const fmt = (n: number) => n.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const currentYear = new Date().getFullYear();
const years = Array.from({ length: 5 }, (_, i) => currentYear - i);

const Finance = () => {
  const [year, setYear] = useState(currentYear);
  const { entries, loading, stats } = useAccountingEntries(year);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const taxRate = stats.totalHT > 0 ? ((stats.totalTax / stats.totalHT) * 100).toFixed(0) : '0';

  return (
    <div className="space-y-5" dir="rtl">

      {/* ── Header ── */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
              <BookOpen className="h-4 w-4 text-slate-600 dark:text-slate-400" />
            </div>
            السجل المحاسبي
          </h1>
          <p className="text-muted-foreground text-xs mt-1 mr-10">
            سجل مرقم وفق المعايير القانونية — السنة المالية {year}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Year selector */}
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

          {/* Export dropdown */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" disabled={entries.length === 0}>
                <Download className="h-3.5 w-3.5" />
                تصدير
                <ChevronDown className="h-3 w-3 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuItem onClick={() => exportAccountingExcel(entries, year)} className="gap-2">
                <div className="h-4 w-4 rounded bg-green-600 flex items-center justify-center">
                  <span className="text-[8px] text-white font-bold">XL</span>
                </div>
                تصدير Excel
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => exportAccountingPDF(entries, year)} className="gap-2">
                <div className="h-4 w-4 rounded bg-red-600 flex items-center justify-center">
                  <span className="text-[8px] text-white font-bold">PDF</span>
                </div>
                تصدير PDF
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
              <p className="text-[10px] font-medium text-slate-300 uppercase tracking-wide">الإجمالي TTC</p>
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="text-2xl font-extrabold" dir="ltr">{fmt(stats.totalTTC)}</p>
            <p className="text-[11px] text-slate-300 mt-0.5">درهم مغربي</p>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[10px] text-muted-foreground">HT قبل الضريبة</p>
              <Calculator className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <p className="text-lg font-bold text-foreground" dir="ltr">{fmt(stats.totalHT)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">درهم</p>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[10px] text-muted-foreground">الضريبة TVA {taxRate}%</p>
              <Receipt className="h-3.5 w-3.5 text-orange-400" />
            </div>
            <p className="text-lg font-bold text-orange-600 dark:text-orange-400" dir="ltr">{fmt(stats.totalTax)}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">درهم</p>
          </CardContent>
        </Card>

        <Card className="border border-border">
          <CardContent className="pt-4 pb-4">
            <div className="flex items-center justify-between mb-1">
              <p className="text-[10px] text-muted-foreground">عدد القيود</p>
              <PiggyBank className="h-3.5 w-3.5 text-muted-foreground" />
            </div>
            <p className="text-2xl font-extrabold text-foreground">{stats.count}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">قيد محاسبي</p>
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
                <p className="text-[10px] text-muted-foreground">وصولات الأداء</p>
                <p className="text-base font-bold text-emerald-700 dark:text-emerald-400" dir="ltr">{fmt(stats.totalInvoices)}</p>
              </div>
              <div className="mr-auto text-right">
                <p className="text-[10px] text-muted-foreground">النسبة</p>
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
                <p className="text-[10px] text-muted-foreground">بيانات الأتعاب</p>
                <p className="text-base font-bold text-blue-700 dark:text-blue-400" dir="ltr">{fmt(stats.totalFeeStatements)}</p>
              </div>
              <div className="mr-auto text-right">
                <p className="text-[10px] text-muted-foreground">النسبة</p>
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
              دفتر القيود المحاسبية — {year}
            </CardTitle>
            {entries.length > 0 && (
              <Badge variant="secondary" className="text-xs">{entries.length} قيد</Badge>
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
              <p className="font-medium text-sm">لا توجد قيود محاسبية لسنة {year}</p>
              <p className="text-xs mt-1">ستُسجَّل القيود تلقائياً عند إنشاء الوصولات والبيانات</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableHead className="text-right text-xs font-semibold w-10">#</TableHead>
                    <TableHead className="text-right text-xs font-semibold">الرقم التسلسلي</TableHead>
                    <TableHead className="text-right text-xs font-semibold">النوع</TableHead>
                    <TableHead className="text-right text-xs font-semibold">الموكل</TableHead>
                    <TableHead className="text-right text-xs font-semibold">البيان</TableHead>
                    <TableHead className="text-right text-xs font-semibold">HT</TableHead>
                    <TableHead className="text-right text-xs font-semibold">TVA</TableHead>
                    <TableHead className="text-right text-xs font-semibold">TTC</TableHead>
                    <TableHead className="text-right text-xs font-semibold">الأداء</TableHead>
                    <TableHead className="text-right text-xs font-semibold">التاريخ</TableHead>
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
                        <TableCell className="text-xs py-2.5 text-right" dir="ltr">
                          {fmt(Number(entry.amount_ht))}
                        </TableCell>
                        <TableCell className="text-xs py-2.5 text-right text-orange-600 dark:text-orange-400" dir="ltr">
                          {fmt(Number(entry.tax_amount))}
                        </TableCell>
                        <TableCell className="py-2.5 text-right">
                          <p className="text-sm font-extrabold text-foreground" dir="ltr">{fmt(Number(entry.amount_ttc))}</p>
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
                <p className="text-sm font-semibold text-muted-foreground">المجموع — {year}</p>
                <div className="flex items-center gap-6">
                  <div className="text-right">
                    <p className="text-[10px] text-muted-foreground">HT</p>
                    <p className="text-sm font-bold" dir="ltr">{fmt(stats.totalHT)} د</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-muted-foreground">TVA</p>
                    <p className="text-sm font-bold text-orange-600" dir="ltr">{fmt(stats.totalTax)} د</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] text-muted-foreground font-medium">TTC</p>
                    <p className="text-base font-extrabold text-foreground" dir="ltr">{fmt(stats.totalTTC)} د</p>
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
