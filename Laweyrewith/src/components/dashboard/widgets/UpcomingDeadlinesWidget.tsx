import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { Shield, ChevronRight, AlertTriangle, Clock } from 'lucide-react';
import { differenceInDays, format, addDays } from 'date-fns';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import { toLocalDate } from '@/lib/formatters';

interface DeadlineRow {
  id: string;
  deadline_type: string;
  deadline_date: string;
  status: string;
  notes: string | null;
  cases: { title: string; case_number: string | null } | null;
}

interface UrgencyInfo {
  label: string;
  cls: string;
  dotCls: string;
}

const UpcomingDeadlinesWidget = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, lang } = useLanguage();
  const today = format(new Date(), 'yyyy-MM-dd');
  const inSevenDays = format(addDays(new Date(), 7), 'yyyy-MM-dd');

  const getUrgencyInfo = (dateStr: string): UrgencyInfo => {
    const days = differenceInDays(toLocalDate(dateStr), new Date());
    if (days === 0) return { label: t('اليوم', "Aujourd'hui"), cls: 'bg-red-600 text-white border-transparent', dotCls: 'bg-red-500' };
    if (days === 1) return { label: t('غدا', 'Demain'), cls: 'bg-orange-100 text-orange-700 border-orange-300 dark:bg-orange-900/30 dark:text-orange-400', dotCls: 'bg-orange-500' };
    if (days <= 3) return { label: lang === 'ar' ? `${days} أيام` : `${days} jours`, cls: 'bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-900/30 dark:text-amber-400', dotCls: 'bg-amber-500' };
    return { label: lang === 'ar' ? `${days} يوم` : `${days} jours`, cls: 'bg-muted text-muted-foreground border-border', dotCls: 'bg-blue-400' };
  };

  const { data: deadlines = [], isLoading } = useQuery<DeadlineRow[]>({
    queryKey: ['upcoming_deadlines_widget', user?.id],
    queryFn: async (): Promise<DeadlineRow[]> => {
      if (!user?.id) return [];
      const { data } = await apiGet(`/api/crud/legal-deadlines?status=active&gte=${today}&lte=${inSevenDays}`);
      return (data ?? []) as DeadlineRow[];
    },
    staleTime: 2 * 60 * 1000,
  });

  const criticalCount = deadlines.filter(d => {
    const days = differenceInDays(toLocalDate(d.deadline_date), new Date());
    return days <= 1;
  }).length;

  return (
    <Card className={cn('border-border/60 shadow-sm', criticalCount > 0 && 'ring-2 ring-red-400/20')}>
      <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
        <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
          <div className={cn(
            'h-5 w-5 rounded-md flex items-center justify-center',
            criticalCount > 0 ? 'bg-red-100 dark:bg-red-900/40' : 'bg-red-50 dark:bg-red-950/40',
          )}>
            <Shield className={cn('h-3 w-3', criticalCount > 0 ? 'text-red-600 dark:text-red-400' : 'text-red-500 dark:text-red-400')} />
          </div>
          {t('الآجال القانونية القادمة', 'Prochaines échéances légales')}
          {deadlines.length > 0 && (
            <Badge variant={criticalCount > 0 ? 'destructive' : 'secondary'} className="h-4 px-1.5 text-[10px]">
              {deadlines.length}
            </Badge>
          )}
        </CardTitle>
        <Button
          variant="ghost"
          size="sm"
          className="text-xs text-muted-foreground h-7 px-2 gap-1 hover:text-foreground"
          onClick={() => navigate('/dashboard/legal-deadlines')}
        >
          {t('الكل', 'Tout')} <ChevronRight className="h-3 w-3" />
        </Button>
      </CardHeader>
      <CardContent className="px-5 pb-4">
        {isLoading ? (
          <div className="space-y-2">
            {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}
          </div>
        ) : deadlines.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center gap-2">
            <div className="h-10 w-10 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 flex items-center justify-center">
              <Shield className="h-5 w-5 text-emerald-500" />
            </div>
            <p className="text-sm text-muted-foreground">{t('لا توجد آجال في الأيام السبعة القادمة', 'Aucune échéance dans les 7 prochains jours')}</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {deadlines.map((d) => {
              const urgency = getUrgencyInfo(d.deadline_date);
              const days = differenceInDays(toLocalDate(d.deadline_date), new Date());
              const caseRef = d.cases as { title: string; case_number: string | null } | null;
              return (
                <div
                  key={d.id}
                  className="group flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 cursor-pointer transition-all"
                  onClick={() => navigate('/dashboard/legal-deadlines')}
                >
                  <div className={cn('h-2 w-2 rounded-full shrink-0', urgency.dotCls)} />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">{d.deadline_type}</p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {caseRef?.title
                        ? caseRef.title
                        : caseRef?.case_number
                          ? <span className="font-mono">{caseRef.case_number}</span>
                          : '—'}
                      {d.notes ? ` · ${d.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {days === 0 && <AlertTriangle className="h-3 w-3 text-red-500" />}
                    {days === 1 && <Clock className="h-3 w-3 text-orange-500" />}
                    <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0 font-semibold', urgency.cls)}>
                      {urgency.label}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default UpcomingDeadlinesWidget;
