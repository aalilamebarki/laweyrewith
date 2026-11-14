import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { getAuthToken } from '@/lib/authClient';
import { useLanguage } from '@/context/LanguageContext';
import {
  Gavel, CalendarDays, AlertTriangle,
  Plus, FolderOpen, ChevronRight,
  Activity, TrendingUp, Users, Scale, FileSignature,
  Circle, ListTodo, Flag, Shield, Clock,
} from 'lucide-react';
import { format, isToday, isTomorrow, differenceInDays } from 'date-fns';
import { cn } from '@/lib/utils';
import UpcomingDeadlinesWidget from '@/components/dashboard/widgets/UpcomingDeadlinesWidget';
import { displayCaseNumber } from '@/lib/formatters';

interface StatsData {
  activeCases: number;
  todaySessions: number;
  needsAttention: number;
  closedCases: number;
}

interface StatCard {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  sub: string;
  iconCls: string;
  bgCls: string;
  borderCls: string;
  onClick: () => void;
  urgent?: boolean;
  warn?: boolean;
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

interface CaseRow {
  id: string;
  title: string;
  case_number: string | null;
  status: string;
  court: string | null;
  case_type: string | null;
  clients: { full_name: string } | null;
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

async function fetchMyTasks() {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token ?? ''}`,
  };
  const res = await fetch('/api/tasks/my', { headers });
  const data = await res.json();
  return (data.tasks ?? []) as TaskRow[];
}

const ClerkDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, lang } = useLanguage();
  const today = format(new Date(), 'yyyy-MM-dd');

  const statusMap: Record<string, { label: string; cls: string }> = {
    active:   { label: t('نشط', 'Actif'),        cls: 'bg-emerald-500' },
    closed:   { label: t('مغلق', 'Clos'),         cls: 'bg-slate-400' },
    pending:  { label: t('قيد الانتظار', 'En attente'), cls: 'bg-amber-500' },
    appealed: { label: t('استئناف', 'En appel'),   cls: 'bg-blue-500' },
    archived: { label: t('مؤرشف', 'Archivé'),     cls: 'bg-neutral-400' },
  };

  const { data: statsData, isLoading: statsLoading } = useQuery<StatsData>({
    queryKey: ['clerk_stats', user?.id],
    queryFn: async (): Promise<StatsData> => {
      if (!user?.id) return { activeCases: 0, todaySessions: 0, needsAttention: 0, closedCases: 0 };
      const [dashStats, casesRes] = await Promise.all([
        apiGet<{ activeCases: number; closedCases: number; todaySessions: number }>('/api/crud/dashboard-stats'),
        apiGet<{ data: any[] }>('/api/crud/cases'),
      ]);
      const staleThreshold = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
      const needsAttention = (casesRes.data || []).filter((c: any) =>
        c.status === 'active' && (!c.last_synced_at || c.last_synced_at < staleThreshold)
      ).length;
      return {
        activeCases: dashStats.activeCases ?? 0,
        todaySessions: dashStats.todaySessions ?? 0,
        needsAttention,
        closedCases: dashStats.closedCases ?? 0,
      };
    },
    staleTime: 3 * 60 * 1000,
    placeholderData: { activeCases: 0, todaySessions: 0, needsAttention: 0, closedCases: 0 },
  });

  const { data: upcomingSessions = [], isLoading: sessionsLoading } = useQuery<SessionRow[]>({
    queryKey: ['clerk_upcoming_sessions', user?.id],
    queryFn: async (): Promise<SessionRow[]> => {
      if (!user?.id) return [];
      const { data } = await apiGet<{ data: SessionRow[] }>(`/api/crud/court-sessions?from_date=${today}`);
      return (data ?? []).slice(0, 6);
    },
    staleTime: 2 * 60 * 1000,
  });

  const { data: recentCases = [], isLoading: casesLoading } = useQuery<CaseRow[]>({
    queryKey: ['clerk_recent_cases', user?.id],
    queryFn: async (): Promise<CaseRow[]> => {
      if (!user?.id) return [];
      const { data } = await apiGet<{ data: CaseRow[] }>('/api/crud/cases');
      return (data ?? []).slice(0, 6);
    },
    staleTime: 2 * 60 * 1000,
  });

  const { data: myTasks = [], isLoading: tasksLoading } = useQuery<TaskRow[]>({
    queryKey: ['clerk_my_tasks'],
    queryFn: fetchMyTasks,
    staleTime: 60_000,
  });

  const overdueTasks = myTasks.filter(tk => tk.status === 'overdue');

  const getSessionLabel = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    if (isToday(d))    return { text: t('اليوم', "Aujourd'hui"), cls: 'bg-orange-600 text-white border-transparent' };
    if (isTomorrow(d)) return { text: t('غدا', 'Demain'),  cls: 'bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-700' };
    const diff = differenceInDays(d, new Date());
    if (diff <= 7)     return { text: lang === 'ar' ? `${diff}ي` : `${diff}j`, cls: 'bg-muted text-muted-foreground border-border' };
    return null;
  };

  const statCards: StatCard[] = [
    {
      icon: CalendarDays,
      label: t('جلسات اليوم', "Audiences du jour"),
      value: statsData?.todaySessions ?? 0,
      sub: t('جلسة(ات) مقررة', 'audience(s) prévue(s)'),
      iconCls: 'text-blue-600 dark:text-blue-400',
      bgCls: 'bg-blue-50 dark:bg-blue-950/50',
      borderCls: 'border-blue-100 dark:border-blue-900/50',
      onClick: () => navigate('/dashboard/court-sessions'),
      urgent: (statsData?.todaySessions ?? 0) > 0,
    },
    {
      icon: Gavel,
      label: t('ملفات نشطة', 'Dossiers actifs'),
      value: statsData?.activeCases ?? 0,
      sub: t('ملف(ات) قضائية', 'dossier(s) judiciaire(s)'),
      iconCls: 'text-indigo-600 dark:text-indigo-400',
      bgCls: 'bg-indigo-50 dark:bg-indigo-950/50',
      borderCls: 'border-indigo-100 dark:border-indigo-900/50',
      onClick: () => navigate('/dashboard/cases'),
    },
    {
      icon: AlertTriangle,
      label: t('تحتاج مزامنة', 'Synchronisation requise'),
      value: statsData?.needsAttention ?? 0,
      sub: t('منذ +72 ساعة', 'depuis +72 heures'),
      iconCls: 'text-amber-600 dark:text-amber-400',
      bgCls: 'bg-amber-50 dark:bg-amber-950/50',
      borderCls: 'border-amber-100 dark:border-amber-900/50',
      onClick: () => navigate('/dashboard/cases'),
      warn: (statsData?.needsAttention ?? 0) > 0,
    },
  ];

  const quickActions = [
    { icon: Plus,          label: t('ملف جديد', 'Nouveau dossier'),   desc: t('إنشاء ملف قضائي', 'Créer un dossier judiciaire'), cls: 'text-primary',     onClick: () => navigate('/dashboard/cases') },
    { icon: CalendarDays,  label: t('جلسة جديدة', 'Nouvelle audience'), desc: t('إضافة جلسة', "Ajouter une audience"),        cls: 'text-cyan-600',    onClick: () => navigate('/dashboard/court-sessions') },
    { icon: Users,         label: t('موكل جديد', 'Nouveau client'),    desc: t('تسجيل موكل', 'Enregistrer un client'),       cls: 'text-emerald-600', onClick: () => navigate('/dashboard/clients') },
    { icon: FileSignature, label: t('مستند جديد', 'Nouveau document'),  desc: t('إنشاء مستند', 'Générer un document'),         cls: 'text-purple-600',  onClick: () => navigate('/dashboard/document-generator') },
    { icon: Shield,        label: t('أجل قانوني', 'Délai légal'),       desc: t('تسجيل أجل', 'Enregistrer un délai'),        cls: 'text-red-600',     onClick: () => navigate('/dashboard/legal-deadlines') },
    { icon: ListTodo,      label: t('المهام', 'Tâches'),            desc: t('عرض مهامي', 'Voir mes tâches'),             cls: 'text-violet-600',  onClick: () => navigate('/dashboard/tasks') },
  ];

  return (
    <div className="space-y-6">

      <div className="grid grid-cols-3 gap-3">
        {statCards.map((stat, i) => (
          <button
            key={i}
            className={cn(
              'group text-start p-4 rounded-2xl border cursor-pointer transition-all duration-200',
              'hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99]',
              stat.bgCls, stat.borderCls,
              stat.urgent && 'ring-2 ring-orange-500/30',
              stat.warn && stat.value > 0 && 'ring-2 ring-amber-500/30',
            )}
            onClick={stat.onClick}
          >
            <div className="flex items-start justify-between">
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-muted-foreground truncate">{stat.label}</p>
                {statsLoading ? (
                  <Skeleton className="h-8 w-12 mt-1.5 rounded-lg" />
                ) : (
                  <p className="text-3xl font-black text-foreground mt-1 tabular-nums leading-none">{stat.value}</p>
                )}
                <p className="text-[10px] text-muted-foreground/70 mt-1">{stat.sub}</p>
              </div>
              <div className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0 bg-background/60 shadow-sm">
                <stat.icon className={cn('h-4 w-4', stat.iconCls)} />
              </div>
            </div>
            <div className="flex items-center justify-end mt-2">
              <span className={cn('text-[10px] flex items-center gap-0.5', stat.iconCls)}>
                {t('عرض', 'Voir')} <ChevronRight className="h-2.5 w-2.5" />
              </span>
            </div>
          </button>
        ))}
      </div>

      <div>
        <p className="text-[11px] font-bold text-muted-foreground/60 uppercase tracking-widest mb-2">{t('إجراءات سريعة', 'Actions rapides')}</p>
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
          {quickActions.map((action, i) => (
            <button
              key={i}
              onClick={action.onClick}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-border bg-card hover:bg-accent hover:border-border/80 transition-all shrink-0 group"
            >
              <div className="h-7 w-7 rounded-lg bg-muted group-hover:bg-background flex items-center justify-center transition-colors shrink-0">
                <action.icon className={cn('h-3.5 w-3.5', action.cls)} />
              </div>
              <div className="text-start">
                <p className="text-xs font-semibold text-foreground leading-none">{action.label}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5 leading-none">{action.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-3 border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <div className="h-5 w-5 rounded-md bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center">
                <Clock className="h-3 w-3 text-blue-600 dark:text-blue-400" />
              </div>
              {t('الجلسات القادمة', 'Prochaines audiences')}
              {!sessionsLoading && upcomingSessions.length > 0 && (
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">{upcomingSessions.length}</Badge>
              )}
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs text-muted-foreground h-7 px-2 gap-1 hover:text-foreground" onClick={() => navigate('/dashboard/court-sessions')}>
              {t('عرض الكل', 'Voir tout')} <ChevronRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {sessionsLoading ? (
              <div className="space-y-2.5">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}</div>
            ) : upcomingSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
                <CalendarDays className="h-8 w-8 text-muted-foreground/30" />
                <p className="text-sm font-medium text-muted-foreground">{t('لا توجد جلسات قادمة', 'Aucune audience à venir')}</p>
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => navigate('/dashboard/court-sessions')}>
                  <Plus className="h-3.5 w-3.5" /> {t('إضافة جلسة', 'Ajouter une audience')}
                </Button>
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
                        'group flex items-center gap-3 p-3 rounded-xl border border-border/60 hover:border-border hover:bg-accent/40 cursor-pointer transition-all',
                        urgent && 'border-orange-200 dark:border-orange-800 bg-orange-50/50 dark:bg-orange-950/20',
                      )}
                      onClick={() => navigate(`/dashboard/cases/${s.case_id}`)}
                    >
                      <div className={cn('shrink-0 h-11 w-11 rounded-xl flex flex-col items-center justify-center border', urgent ? 'bg-orange-600 border-orange-600' : 'bg-muted/60 border-border/60')}>
                        <span className={cn('text-[15px] font-black leading-none tabular-nums', urgent ? 'text-white' : 'text-foreground')}>{day.getDate()}</span>
                        <span className={cn('text-[9px] leading-none mt-0.5', urgent ? 'text-orange-100' : 'text-muted-foreground')}>
                          {day.toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { month: 'short' })}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">
                          {s.cases?.clients?.full_name ?? s.cases?.title ?? '—'}
                        </p>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5 flex-wrap">
                          {s.session_time && <span dir="ltr" className="font-mono bg-muted/60 px-1.5 py-0.5 rounded text-[10px]">{s.session_time}</span>}
                          {s.court_room && <span>· {s.court_room}</span>}
                          {s.cases?.court && <span className="truncate">· {s.cases.court}</span>}
                          {s.cases?.case_number && <span className="text-[10px] text-muted-foreground/60 case-number-ltr">#{displayCaseNumber(s.cases.case_number, lang)}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {label && (
                          <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0 font-semibold', label.cls)}>
                            {label.text}
                          </Badge>
                        )}
                        <ChevronRight className="h-3.5 w-3.5 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2 border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <div className="h-5 w-5 rounded-md bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center">
                <FolderOpen className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
              </div>
              {t('آخر الملفات', 'Derniers dossiers')}
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs text-muted-foreground h-7 px-2 gap-1 hover:text-foreground" onClick={() => navigate('/dashboard/cases')}>
              {t('الكل', 'Tout')} <ChevronRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {casesLoading ? (
              <div className="space-y-2.5">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
            ) : recentCases.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
                <Gavel className="h-8 w-8 text-muted-foreground/30" />
                <p className="text-sm font-medium text-muted-foreground">{t('لا توجد ملفات حاليا', 'Aucun dossier pour le moment')}</p>
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => navigate('/dashboard/cases')}>
                  <Plus className="h-3.5 w-3.5" /> {t('إضافة ملف', 'Ajouter un dossier')}
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {recentCases.map(c => {
                  const s = statusMap[c.status] ?? { label: c.status, cls: 'bg-muted-foreground' };
                  return (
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
                      <div className="flex items-center gap-1.5 shrink-0">
                        <Circle className={cn('h-1.5 w-1.5 rounded-full fill-current', s.cls)} />
                        <ChevronRight className="h-3 w-3 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {!tasksLoading && myTasks.length > 0 && (
        <Card className={cn('border-border/60 shadow-sm', overdueTasks.length > 0 && 'ring-2 ring-red-400/20')}>
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <div className={cn('h-5 w-5 rounded-md flex items-center justify-center', overdueTasks.length > 0 ? 'bg-red-100 dark:bg-red-900/40' : 'bg-violet-100 dark:bg-violet-900/40')}>
                <ListTodo className={cn('h-3 w-3', overdueTasks.length > 0 ? 'text-red-600 dark:text-red-400' : 'text-violet-600 dark:text-violet-400')} />
              </div>
              {t('مهامي', 'Mes tâches')}
              <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">{myTasks.length}</Badge>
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
              {myTasks.slice(0, 5).map(task => {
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
                    <div className={cn('h-2 w-2 rounded-full shrink-0', task.status === 'overdue' ? 'bg-red-500' : task.status === 'in_progress' ? 'bg-amber-500' : 'bg-blue-500')} />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{task.title}</p>
                      {task.due_date && (
                        <p className={cn('text-[10px] mt-0.5', daysLeft !== null && daysLeft < 0 ? 'text-red-500 font-medium' : daysLeft !== null && daysLeft <= 1 ? 'text-amber-500' : 'text-muted-foreground')}>
                          {daysLeft !== null && daysLeft < 0
                            ? (lang === 'ar' ? `متأخرة بـ ${Math.abs(daysLeft)} يوم` : `En retard de ${Math.abs(daysLeft)} jour(s)`)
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

      <UpcomingDeadlinesWidget />

      {!statsLoading && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3 rounded-xl border border-border/50 bg-muted/20 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-blue-500" />
            <span>{statsData?.activeCases} {t('ملف(ات) نشطة', 'dossier(s) actif(s)')}</span>
          </div>
          <Separator orientation="vertical" className="h-3.5 hidden sm:block" />
          <div className="flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
            <span>{statsData?.closedCases} {t('ملف(ات) مغلقة', 'dossier(s) terminé(s)')}</span>
          </div>
          <div className="flex-1" />
          <span className="text-[10px] text-muted-foreground/60">{t('آخر تحديث', 'Dernière mise à jour')} : {format(new Date(), 'HH:mm')}</span>
        </div>
      )}
    </div>
  );
};

export default ClerkDashboard;
