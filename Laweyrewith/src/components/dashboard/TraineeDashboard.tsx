import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import {
  Gavel, CalendarDays, FileSignature, ChevronRight,
  Clock, FolderOpen, Scale, ListTodo, Flag,
} from 'lucide-react';
import { format, isToday, isTomorrow, differenceInDays } from 'date-fns';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import { displayCaseNumber } from '@/lib/formatters';

interface CaseRow {
  id: string;
  title: string;
  case_number: string | null;
  status: string;
  court: string | null;
  case_type: string | null;
  clients: { full_name: string } | null;
}

interface SessionRow {
  id: string;
  case_id: string;
  session_date: string;
  session_time: string | null;
  court_room: string | null;
  cases: {
    title: string;
    case_number: string | null;
    court: string | null;
    clients: { full_name: string } | null;
  } | null;
}

interface TaskRow {
  id: string;
  title: string;
  status: string;
  due_date: string | null;
  priority: string;
}

const priorityColors: Record<string, string> = {
  urgent: 'text-red-600',
  high: 'text-orange-500',
  medium: 'text-blue-500',
  low: 'text-slate-400',
};

async function fetchMyTasks(): Promise<TaskRow[]> {
  const body = await apiGet('/api/tasks/my');
  return (body.tasks ?? []) as TaskRow[];
}

const TraineeDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const today = format(new Date(), 'yyyy-MM-dd');
  const { t, lang } = useLanguage();

  const { data: assignedCases = [], isLoading: casesLoading } = useQuery<CaseRow[]>({
    queryKey: ['trainee_assigned_cases', user?.id],
    queryFn: async (): Promise<CaseRow[]> => {
      if (!user?.id) return [];
      const { data } = await apiGet('/api/crud/cases?status=active');
      return (data ?? []).slice(0, 10) as CaseRow[];
    },
    enabled: !!user?.id,
  });

  const assignedCaseIds = assignedCases.map(c => c.id);

  const { data: upcomingSessions = [], isLoading: sessionsLoading } = useQuery<SessionRow[]>({
    queryKey: ['trainee_sessions', user?.id, assignedCaseIds],
    queryFn: async (): Promise<SessionRow[]> => {
      if (!user?.id || assignedCaseIds.length === 0) return [];
      const { data } = await apiGet(`/api/crud/court-sessions?case_ids=${assignedCaseIds.join(',')}&from_date=${today}`);
      return (data ?? []).slice(0, 6) as SessionRow[];
    },
    enabled: !!user?.id && assignedCaseIds.length > 0,
  });

  const { data: myTasks = [], isLoading: tasksLoading } = useQuery<TaskRow[]>({
    queryKey: ['trainee_my_tasks'],
    queryFn: fetchMyTasks,
    staleTime: 60_000,
  });

  const pendingTasks = myTasks.filter(t => t.status !== 'done' && t.status !== 'completed');
  const overdueTasks = myTasks.filter(t => t.status === 'overdue');

  const getSessionLabel = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    if (isToday(d))    return { text: t('اليوم', "Aujourd'hui"), cls: 'bg-orange-600 text-white border-transparent' };
    if (isTomorrow(d)) return { text: t('غدا', 'Demain'),  cls: 'bg-amber-100 text-amber-700 border-amber-300' };
    const diff = differenceInDays(d, new Date());
    if (diff <= 7)     return { text: lang === 'ar' ? `${diff} ي` : `${diff}j`, cls: 'bg-muted text-muted-foreground border-border' };
    return null;
  };

  return (
    <div className="space-y-6">

      <div className="grid grid-cols-3 gap-3">
        <div
          className="p-4 rounded-xl border bg-indigo-50 dark:bg-indigo-950/50 border-indigo-100 dark:border-indigo-900/50 cursor-pointer hover:shadow-md transition-all"
          onClick={() => navigate('/dashboard/cases')}
        >
          <p className="text-3xl font-black text-foreground tabular-nums">{casesLoading ? '…' : assignedCases.length}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{t('ملف(ات) معينة', 'Dossier(s) assigné(s)')}</p>
        </div>
        <div
          className="p-4 rounded-xl border bg-blue-50 dark:bg-blue-950/50 border-blue-100 dark:border-blue-900/50 cursor-pointer hover:shadow-md transition-all"
          onClick={() => navigate('/dashboard/court-sessions')}
        >
          <p className="text-3xl font-black text-foreground tabular-nums">{sessionsLoading ? '…' : upcomingSessions.length}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{t('جلسة/جلسات قادمة', 'Audience(s) à venir')}</p>
        </div>
        <div
          className={cn(
            'p-4 rounded-xl border cursor-pointer hover:shadow-md transition-all',
            overdueTasks.length > 0
              ? 'bg-red-50 dark:bg-red-950/50 border-red-100 dark:border-red-900/50 ring-2 ring-red-400/30'
              : 'bg-violet-50 dark:bg-violet-950/50 border-violet-100 dark:border-violet-900/50',
          )}
          onClick={() => navigate('/dashboard/tasks')}
        >
          <p className="text-3xl font-black text-foreground tabular-nums">{tasksLoading ? '…' : pendingTasks.length}</p>
          <p className="text-xs text-muted-foreground mt-0.5">{t('مهمة/مهام معلقة', 'Tâche(s) en attente')}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <div className="h-5 w-5 rounded-md bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center">
                <FolderOpen className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
              </div>
              {t('ملفاتي المعينة', 'Mes dossiers assignés')}
              {!casesLoading && assignedCases.length > 0 && (
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">{assignedCases.length}</Badge>
              )}
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs h-7 px-2 gap-1" onClick={() => navigate('/dashboard/cases')}>
              {t('عرض الكل', 'Voir tout')} <ChevronRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {casesLoading ? (
              <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
            ) : assignedCases.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center gap-2">
                <Gavel className="h-8 w-8 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground">{t('لا توجد ملفات معينة حاليا', 'Aucun dossier assigné actuellement')}</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {assignedCases.map(c => (
                  <div
                    key={c.id}
                    className="group flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 cursor-pointer transition-all"
                    onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                  >
                    <div className="h-9 w-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 flex items-center justify-center shrink-0 border border-indigo-100 dark:border-indigo-900/40">
                      <Scale className="h-3.5 w-3.5 text-indigo-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{c.clients?.full_name ?? c.title}</p>
                      <p className="text-[10px] text-muted-foreground truncate">{c.case_number ? displayCaseNumber(c.case_number, lang) : c.court ?? '—'}</p>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors" />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <div className="h-5 w-5 rounded-md bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center">
                <Clock className="h-3 w-3 text-blue-600 dark:text-blue-400" />
              </div>
              {t('الجلسات القادمة لملفاتي', 'Prochaines audiences de mes dossiers')}
              {!sessionsLoading && upcomingSessions.length > 0 && (
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">{upcomingSessions.length}</Badge>
              )}
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs h-7 px-2 gap-1" onClick={() => navigate('/dashboard/court-sessions')}>
              {t('عرض الكل', 'Voir tout')} <ChevronRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {casesLoading || sessionsLoading ? (
              <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
            ) : upcomingSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-center gap-2">
                <CalendarDays className="h-8 w-8 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground">
                  {assignedCaseIds.length === 0 ? t('لا توجد ملفات معينة', 'Aucun dossier assigné') : t('لا توجد جلسات قادمة', 'Aucune audience à venir')}
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {upcomingSessions.map(s => {
                  const label = getSessionLabel(s.session_date);
                  const day = new Date(s.session_date + 'T00:00:00');
                  const urgent = isToday(day);
                  return (
                    <div
                      key={s.id}
                      className={cn(
                        'group flex items-center gap-3 p-3 rounded-xl border border-border/60 hover:bg-accent/40 cursor-pointer transition-all',
                        urgent && 'border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20',
                      )}
                      onClick={() => navigate(`/dashboard/cases/${s.case_id}`)}
                    >
                      <div className={cn('shrink-0 h-10 w-10 rounded-xl flex flex-col items-center justify-center border', urgent ? 'bg-blue-600 border-blue-600' : 'bg-muted/60 border-border/60')}>
                        <span className={cn('text-sm font-black leading-none tabular-nums', urgent ? 'text-white' : 'text-foreground')}>{day.getDate()}</span>
                        <span className={cn('text-[9px] leading-none', urgent ? 'text-blue-100' : 'text-muted-foreground')}>
                          {day.toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { month: 'short' })}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">
                          {s.cases?.clients?.full_name ?? s.cases?.title ?? '—'}
                        </p>
                        <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground mt-0.5 flex-wrap">
                          {s.session_time && <span dir="ltr" className="font-mono bg-muted/60 px-1 rounded">{s.session_time}</span>}
                          {s.cases?.court && <span className="truncate">· {s.cases.court}</span>}
                        </div>
                      </div>
                      {label && (
                        <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0 font-semibold shrink-0', label.cls)}>
                          {label.text}
                        </Badge>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {!tasksLoading && pendingTasks.length > 0 && (
        <Card className={cn('border-border/60 shadow-sm', overdueTasks.length > 0 && 'ring-2 ring-red-400/20')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <div className={cn('h-5 w-5 rounded-md flex items-center justify-center', overdueTasks.length > 0 ? 'bg-red-100 dark:bg-red-900/40' : 'bg-violet-100 dark:bg-violet-900/40')}>
                <ListTodo className={cn('h-3 w-3', overdueTasks.length > 0 ? 'text-red-600 dark:text-red-400' : 'text-violet-600 dark:text-violet-400')} />
              </div>
              {t('مهامي المعلقة', 'Mes tâches en attente')}
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">{pendingTasks.length}</Badge>
              {overdueTasks.length > 0 && (
                <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">{overdueTasks.length} {t('متأخرة', 'en retard')}</Badge>
              )}
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs text-muted-foreground h-7 px-2 gap-1 hover:text-foreground" onClick={() => navigate('/dashboard/tasks')}>
              {t('عرض الكل', 'Voir tout')} <ChevronRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            <div className="space-y-1.5">
              {pendingTasks.slice(0, 5).map(task => {
                const daysLeft = task.due_date ? differenceInDays(new Date(task.due_date), new Date()) : null;
                const isOverdue = task.status === 'overdue' || (daysLeft !== null && daysLeft < 0);
                return (
                  <div
                    key={task.id}
                    className={cn(
                      'group flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 cursor-pointer transition-all',
                      isOverdue && 'bg-red-50/50 dark:bg-red-950/20',
                    )}
                    onClick={() => navigate('/dashboard/tasks')}
                  >
                    <div className={cn('h-2 w-2 rounded-full shrink-0', isOverdue ? 'bg-red-500' : task.status === 'in_progress' ? 'bg-amber-500' : 'bg-blue-500')} />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{task.title}</p>
                      {task.due_date && (
                        <p className={cn('text-[10px] mt-0.5', daysLeft !== null && daysLeft < 0 ? 'text-red-500 font-medium' : daysLeft !== null && daysLeft <= 1 ? 'text-amber-500' : 'text-muted-foreground')}>
                          {daysLeft !== null && daysLeft < 0
                            ? (lang === 'ar' ? `متأخر بـ ${Math.abs(daysLeft)} يوم/أيام` : `En retard de ${Math.abs(daysLeft)} jour(s)`)
                            : daysLeft === 0
                              ? t('اليوم', "Aujourd'hui")
                              : daysLeft === 1
                                ? t('غدا', 'Demain')
                                : (lang === 'ar' ? `${daysLeft} أيام` : `${daysLeft} jours`)}
                        </p>
                      )}
                    </div>
                    <Flag className={cn('h-3 w-3 shrink-0', priorityColors[task.priority] ?? 'text-slate-400')} />
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex gap-2 flex-wrap">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate('/dashboard/document-generator')}>
          <FileSignature className="h-3.5 w-3.5" />
          {t('إنشاء مذكرة', 'Créer un mémoire')}
        </Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate('/dashboard/court-sessions')}>
          <CalendarDays className="h-3.5 w-3.5" />
          {t('جدول الجلسات', 'Agenda des audiences')}
        </Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate('/dashboard/tasks')}>
          <ListTodo className="h-3.5 w-3.5" />
          {t('مهامي', 'Mes tâches')}
        </Button>
      </div>
    </div>
  );
};

export default TraineeDashboard;
