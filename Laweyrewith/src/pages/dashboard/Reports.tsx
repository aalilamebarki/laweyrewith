import { useState, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from '@/components/ui/table';
import { Loader2, FileBarChart, Download, TrendingUp, Receipt, DollarSign, Calendar } from 'lucide-react';
import { useAccountingEntries } from '@/hooks/useAccounting';
import { formatAmountDecimal } from '@/lib/formatters';
import { useLanguage } from '@/context/LanguageContext';

const currentYear = new Date().getFullYear();
const years = Array.from({ length: 5 }, (_, i) => currentYear - i);

interface QuarterData {
  quarter: number;
  invoiceCount: number;
  feeStatementCount: number;
  totalHT: number;
  totalTax: number;
  totalTTC: number;
  months: MonthData[];
}

interface MonthData {
  month: number;
  invoiceCount: number;
  feeStatementCount: number;
  totalHT: number;
  totalTax: number;
  totalTTC: number;
}

const QUARTER_MONTHS: Record<number, number[]> = {
  1: [1, 2, 3],
  2: [4, 5, 6],
  3: [7, 8, 9],
  4: [10, 11, 12],
};

const fmtNum = (n: number) => formatAmountDecimal(n);

const Reports = () => {
  const { t, lang } = useLanguage();
  const [year, setYear] = useState(currentYear);
  const { entries, loading } = useAccountingEntries(year);

  const QUARTER_LABELS: Record<number, string> = {
    1: t('الربع الأول (يناير – مارس)', '1er trimestre (Janvier – Mars)'),
    2: t('الربع الثاني (أبريل – يونيو)', '2e trimestre (Avril – Juin)'),
    3: t('الربع الثالث (يوليوز – شتنبر)', '3e trimestre (Juillet – Septembre)'),
    4: t('الربع الرابع (أكتوبر – دجنبر)', '4e trimestre (Octobre – Décembre)'),
  };

  const MONTH_NAMES: Record<number, string> = lang === 'ar'
    ? { 1: 'يناير', 2: 'فبراير', 3: 'مارس', 4: 'أبريل', 5: 'ماي', 6: 'يونيو', 7: 'يوليوز', 8: 'غشت', 9: 'شتنبر', 10: 'أكتوبر', 11: 'نونبر', 12: 'دجنبر' }
    : { 1: 'Janvier', 2: 'Février', 3: 'Mars', 4: 'Avril', 5: 'Mai', 6: 'Juin', 7: 'Juillet', 8: 'Août', 9: 'Septembre', 10: 'Octobre', 11: 'Novembre', 12: 'Décembre' };

  const quarterData = useMemo(() => {
    const quarters: QuarterData[] = [1, 2, 3, 4].map(q => {
      const months = QUARTER_MONTHS[q].map(m => {
        const monthEntries = entries.filter(e => {
          const d = new Date(e.entry_date);
          return d.getMonth() + 1 === m;
        });
        return {
          month: m,
          invoiceCount: monthEntries.filter(e => e.entry_type === 'invoice').length,
          feeStatementCount: monthEntries.filter(e => e.entry_type === 'fee_statement').length,
          totalHT: monthEntries.reduce((s, e) => s + Number(e.amount_ht), 0),
          totalTax: monthEntries.reduce((s, e) => s + Number(e.tax_amount), 0),
          totalTTC: monthEntries.reduce((s, e) => s + Number(e.amount_ttc), 0),
        };
      });
      return {
        quarter: q,
        invoiceCount: months.reduce((s, m) => s + m.invoiceCount, 0),
        feeStatementCount: months.reduce((s, m) => s + m.feeStatementCount, 0),
        totalHT: months.reduce((s, m) => s + m.totalHT, 0),
        totalTax: months.reduce((s, m) => s + m.totalTax, 0),
        totalTTC: months.reduce((s, m) => s + m.totalTTC, 0),
        months,
      };
    });
    return quarters;
  }, [entries]);

  const annualTotals = useMemo(() => ({
    invoiceCount: quarterData.reduce((s, q) => s + q.invoiceCount, 0),
    feeStatementCount: quarterData.reduce((s, q) => s + q.feeStatementCount, 0),
    totalHT: quarterData.reduce((s, q) => s + q.totalHT, 0),
    totalTax: quarterData.reduce((s, q) => s + q.totalTax, 0),
    totalTTC: quarterData.reduce((s, q) => s + q.totalTTC, 0),
  }), [quarterData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <FileBarChart className="h-5 w-5 text-primary" />
            {t('التقرير الضريبي السنوي', 'Rapport fiscal annuel')}
          </h1>
          <p className="text-muted-foreground text-xs mt-1">
            {lang === 'ar' ? `ملخص الإيرادات والضرائب المستحقة حسب الربع — السنة المالية ${year}` : `Résumé des revenus et taxes dues par trimestre — Année fiscale ${year}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5 text-xs"
            onClick={async () => { const { exportTaxReportPDF } = await import('@/lib/export-tax-report'); exportTaxReportPDF(quarterData, annualTotals, year); }}
            disabled={entries.length === 0}
          >
            <Download className="h-3.5 w-3.5" /> {t('تصدير PDF', 'Exporter PDF')}
          </Button>
          <Select value={String(year)} onValueChange={v => setYear(Number(v))}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map(y => (
                <SelectItem key={y} value={String(y)}>{y}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground">{t('إجمالي الإيرادات TTC', 'Total revenus TTC')}</p>
                <p className="text-lg font-bold text-primary">{fmtNum(annualTotals.totalTTC)} MAD</p>
              </div>
              <TrendingUp className="h-6 w-6 text-emerald-500" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground">{t('المبلغ بدون ضريبة HT', 'Montant hors taxe HT')}</p>
                <p className="text-lg font-bold text-foreground">{fmtNum(annualTotals.totalHT)} MAD</p>
              </div>
              <DollarSign className="h-6 w-6 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground">{t('إجمالي الضريبة المستحقة', 'Total TVA due')}</p>
                <p className="text-lg font-bold text-orange-600">{fmtNum(annualTotals.totalTax)} MAD</p>
              </div>
              <Receipt className="h-6 w-6 text-orange-500" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground">{t('عدد المستندات', 'Nombre de documents')}</p>
                <p className="text-lg font-bold text-foreground">
                  {annualTotals.invoiceCount + annualTotals.feeStatementCount}
                </p>
              </div>
              <Calendar className="h-6 w-6 text-blue-500" />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{t('تفاصيل الإيرادات والضرائب حسب الربع', 'Détail des revenus et taxes par trimestre')}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {entries.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <FileBarChart className="h-10 w-10 mx-auto mb-3 opacity-30" />
              <p>{t('لا توجد بيانات مالية لهذه السنة', 'Aucune donnée financière pour cette année')}</p>
            </div>
          ) : (
            <div className="overflow-x-auto touch-pan-x">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-start">{t('الفترة', 'Période')}</TableHead>
                    <TableHead className="text-start">{t('الوصولات', 'Reçus')}</TableHead>
                    <TableHead className="text-start">{t('كشوف الأتعاب', 'Relevés d\'honoraires')}</TableHead>
                    <TableHead className="text-start">{t('المبلغ HT', 'Montant HT')}</TableHead>
                    <TableHead className="text-start">{t('الضريبة المستحقة', 'TVA due')}</TableHead>
                    <TableHead className="text-start">{t('المبلغ TTC', 'Montant TTC')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {quarterData.map(q => (
                    <>
                      <TableRow key={`q-${q.quarter}`} className="bg-muted/40 font-semibold">
                        <TableCell className="text-sm font-bold text-primary">
                          {QUARTER_LABELS[q.quarter]}
                        </TableCell>
                        <TableCell className="font-bold">{q.invoiceCount}</TableCell>
                        <TableCell className="font-bold">{q.feeStatementCount}</TableCell>
                        <TableCell className="font-bold">{fmtNum(q.totalHT)} MAD</TableCell>
                        <TableCell className="font-bold text-orange-600">{fmtNum(q.totalTax)} MAD</TableCell>
                        <TableCell className="font-bold text-primary">{fmtNum(q.totalTTC)} MAD</TableCell>
                      </TableRow>
                      {q.months.map(m => (
                        <TableRow key={`m-${m.month}`} className="text-muted-foreground">
                          <TableCell className="text-xs ps-8">{MONTH_NAMES[m.month]}</TableCell>
                          <TableCell className="text-xs">{m.invoiceCount}</TableCell>
                          <TableCell className="text-xs">{m.feeStatementCount}</TableCell>
                          <TableCell className="text-xs">{fmtNum(m.totalHT)} MAD</TableCell>
                          <TableCell className="text-xs text-orange-600">{fmtNum(m.totalTax)} MAD</TableCell>
                          <TableCell className="text-xs">{fmtNum(m.totalTTC)} MAD</TableCell>
                        </TableRow>
                      ))}
                    </>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow className="bg-primary/10 font-bold">
                    <TableCell className="text-sm font-bold">{t('المجموع السنوي', 'Total annuel')}</TableCell>
                    <TableCell className="font-bold">{annualTotals.invoiceCount}</TableCell>
                    <TableCell className="font-bold">{annualTotals.feeStatementCount}</TableCell>
                    <TableCell className="font-bold">{fmtNum(annualTotals.totalHT)} MAD</TableCell>
                    <TableCell className="font-bold text-orange-600">{fmtNum(annualTotals.totalTax)} MAD</TableCell>
                    <TableCell className="font-bold text-primary">{fmtNum(annualTotals.totalTTC)} MAD</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {quarterData.map(q => (
          <Card key={q.quarter} className={q.totalTTC > 0 ? 'border-primary/30' : ''}>
            <CardHeader className="pb-2">
              <CardTitle className="text-xs flex items-center justify-between">
                <span>{QUARTER_LABELS[q.quarter]}</span>
                {q.totalTTC > 0 && (
                  <Badge variant="outline" className="bg-primary/10 text-primary text-[10px]">
                    {t('نشط', 'Actif')}
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">{t('الإيرادات HT', 'Revenus HT')}</span>
                <span className="font-semibold">{fmtNum(q.totalHT)} MAD</span>
              </div>
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground">{t('الضريبة المستحقة', 'TVA due')}</span>
                <span className="font-semibold text-orange-600">{fmtNum(q.totalTax)} MAD</span>
              </div>
              <div className="flex justify-between text-xs border-t pt-1">
                <span className="text-muted-foreground">{t('المجموع TTC', 'Total TTC')}</span>
                <span className="font-bold text-primary">{fmtNum(q.totalTTC)} MAD</span>
              </div>
              <div className="flex gap-3 text-[10px] text-muted-foreground">
                <span>{lang === 'ar' ? `${q.invoiceCount} وصل` : `${q.invoiceCount} reçu(s)`}</span>
                <span>{lang === 'ar' ? `${q.feeStatementCount} كشف أتعاب` : `${q.feeStatementCount} relevé(s) d'honoraires`}</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};

export default Reports;
