import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Users, TrendingUp, AlertTriangle, CheckCircle2, Receipt } from 'lucide-react';
import type { ClientLedgerEntry } from '@/hooks/useClientLedger';
import { formatAmount } from '@/lib/formatters';
import { useLanguage } from '@/context/LanguageContext';

interface Props {
  entries: ClientLedgerEntry[];
  globalStats: {
    totalAgreed: number;
    totalPaid: number;
    totalRemaining: number;
    collectionRate: number;
    clientsWithDebt: number;
  };
}

const ClientLedgerTab = ({ entries, globalStats }: Props) => {
  const { t, lang } = useLanguage();
  const currency = lang === 'ar' ? 'د.م' : 'DH';

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground">{t('إجمالي الالتزامات', 'Total des créances')}</p>
                <p className="text-lg font-bold text-foreground">{formatAmount(globalStats.totalAgreed)} {currency}</p>
              </div>
              <Users className="h-5 w-5 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground">{t('المحصّل', 'Encaissé')}</p>
                <p className="text-lg font-bold text-primary">{formatAmount(globalStats.totalPaid)} {currency}</p>
              </div>
              <TrendingUp className="h-5 w-5 text-primary" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground">{t('المتبقي', 'Restant')}</p>
                <p className="text-lg font-bold text-destructive">{formatAmount(globalStats.totalRemaining)} {currency}</p>
              </div>
              <AlertTriangle className="h-5 w-5 text-destructive" />
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4 pb-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-[10px] text-muted-foreground">{t('نسبة التحصيل', 'Taux de recouvrement')}</p>
                <p className="text-lg font-bold text-foreground">{globalStats.collectionRate}%</p>
              </div>
              <CheckCircle2 className="h-5 w-5 text-primary" />
            </div>
            <Progress value={globalStats.collectionRate} className="h-1.5 mt-2" />
          </CardContent>
        </Card>
      </div>

      {entries.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-muted-foreground">
            <Users className="h-10 w-10 mx-auto mb-3 opacity-30" />
            <p>{t('لا توجد حسابات موكلين حالياً', 'Aucun compte client pour le moment')}</p>
            <p className="text-xs mt-1">{t('أنشئ بيانات أتعاب وإيصالات لعرضها هنا', 'Créez des relevés d\'honoraires et des reçus pour les afficher ici')}</p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="md:hidden space-y-3">
            {entries.map(entry => (
              <Card key={entry.clientId}>
                <CardContent className="pt-4 pb-3 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-semibold text-foreground text-sm">{entry.clientName}</p>
                      <div className="flex gap-2 mt-1">
                        <Badge variant="outline" className="text-[10px]">{entry.statementsCount} {t('بيان(ات)', 'relevé(s)')}</Badge>
                        <Badge variant="outline" className="text-[10px]">{entry.receiptsCount} {t('إيصال(ات)', 'reçu(s)')}</Badge>
                      </div>
                    </div>
                    {entry.remaining > 0 ? (
                      <Badge variant="destructive" className="text-[10px]">{t('متبقي', 'Restant')}</Badge>
                    ) : (
                      <Badge className="text-[10px] bg-primary/10 text-primary border-primary/20" variant="outline">{t('مؤدى', 'Payé')}</Badge>
                    )}
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-[10px] text-muted-foreground">{t('المتفق عليه', 'Convenu')}</p>
                      <p className="text-xs font-bold">{formatAmount(entry.totalAgreed)} {currency}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">{t('المدفوع', 'Payé')}</p>
                      <p className="text-xs font-bold text-primary">{formatAmount(entry.totalPaid)} {currency}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">{t('المتبقي', 'Restant')}</p>
                      <p className="text-xs font-bold text-destructive">{formatAmount(entry.remaining)} {currency}</p>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Progress value={entry.progress} className="h-2" />
                    <p className="text-[10px] text-muted-foreground text-center">{entry.progress}% {t('مؤدى', 'payé')}</p>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="hidden md:block">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="text-start">{t('الموكل', 'Client')}</TableHead>
                      <TableHead className="text-start">{t('المتفق عليه', 'Convenu')}</TableHead>
                      <TableHead className="text-start">{t('المدفوع', 'Payé')}</TableHead>
                      <TableHead className="text-start">{t('المتبقي', 'Restant')}</TableHead>
                      <TableHead className="text-start">{t('التقدم', 'Progression')}</TableHead>
                      <TableHead className="text-start">{t('البيانات', 'Relevés')}</TableHead>
                      <TableHead className="text-start">{t('الإيصالات', 'Reçus')}</TableHead>
                      <TableHead className="text-start">{t('الحالة', 'Statut')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {entries.map(entry => (
                      <TableRow key={entry.clientId}>
                        <TableCell className="font-semibold">{entry.clientName}</TableCell>
                        <TableCell>{formatAmount(entry.totalAgreed)} {currency}</TableCell>
                        <TableCell className="text-primary font-medium">{formatAmount(entry.totalPaid)} {currency}</TableCell>
                        <TableCell className="font-bold text-destructive">{formatAmount(entry.remaining)} {currency}</TableCell>
                        <TableCell className="min-w-[120px]">
                          <div className="flex items-center gap-2">
                            <Progress value={entry.progress} className="h-2 flex-1" />
                            <span className="text-xs text-muted-foreground w-8">{entry.progress}%</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-center">{entry.statementsCount}</TableCell>
                        <TableCell className="text-center">{entry.receiptsCount}</TableCell>
                        <TableCell>
                          {entry.remaining > 0 ? (
                            <Badge variant="destructive" className="text-[10px]">{t('متبقي', 'Restant')}</Badge>
                          ) : entry.totalAgreed > 0 ? (
                            <Badge className="text-[10px] bg-primary/10 text-primary border-primary/20" variant="outline">
                              <CheckCircle2 className="h-3 w-3 me-1" />
                              {t('مؤدى', 'Payé')}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-[10px]">—</Badge>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
};

export default ClientLedgerTab;
