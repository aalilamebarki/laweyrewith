import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { getAuthToken } from '@/lib/authClient';
import { useLanguage } from '@/context/LanguageContext';
import {
  Gavel, Users, CalendarDays, AlertTriangle,
  Plus, FolderOpen, ChevronRight,
  Scale, FileSignature,
  Circle, Landmark, Briefcase, ShieldCheck,
  ListTodo, Flag, Shield, Receipt, Clock,
} from 'lucide-react';
import { format, isToday, isTomorrow, differenceInDays } from 'date-fns';
import { cn } from '@/lib/utils';
import FinancialSummaryWidget from '@/components/dashboard/widgets/FinancialSummaryWidget';
import TeamActivityWidget from '@/components/dashboard/widgets/TeamActivityWidget';
import UpcomingDeadlinesWidget from '@/components/dashboard/widgets/UpcomingDeadlinesWidget';

interface StatsData {
  activeCases: number;
  clients: number;
  todaySessions: number;
  needsAttention: number;
  closedCases: number;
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

interface CourtTypeDist {
  civil: number;
  commercial: number;
  administrative: number;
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

interface DirectorDashboardProps {
  isPartner?: boolean;
}

const DirectorDashboard = ({ isPartner = false }: DirectorDashboardProps) => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, lang } = useLanguage();
  const today = format(new Date(), 'yyyy-MM-dd');

  const statusMap: Record<string, { label: string; cls: string }> = {
    active:   { label: t('نشط', 'Actif'),       cls: 'bg-emerald-500' },
    closed:   { label: t('مغلق', 'Clos'),        cls: 'bg-slate-400' },
    pending:  { label: t('قيد الانتظار', 'En attente'), cls: 'bg-amber-500' },
    appealed: { label: t('استئناف', 'En appel'),  cls: 'bg-blue-500' },
    archived: { label: t('مؤرشف', 'Archivé'),    cls: 'bg-neutral-400' },
  };

  const { data: statsData, isLoading: statsLoading } = useQuery<StatsData>({
    queryKey: ['director_stats', user?.id],
    queryFn: async (): Promise<StatsData> => {
      if (!user?.id) return { activeCases: 0, clients: 0, todaySessions: 0, needsAttention: 0, closedCases: 0 };
      const [dashStats, clientsRes, casesRes] = await Promise.all([
        apiGet<{ activeCases: number; totalCases: number; closedCases: number; todaySessions: number }>('/api/crud/dashboard-stats'),
        apiGet<{ data: any[] }>('/api/crud/clients'),
        apiGet<{ data: any[] }>('/api/crud/cases'),
      ]);
      const staleThreshold = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
      const needsAttention = (casesRes.data || []).filter((c: any) =>
        c.status === 'active' && (!c.last_synced_at || c.last_synced_at < staleThreshold)
      ).length;
      return {
        activeCases: dashStats.activeCases ?? 0,
        clients: (clientsRes.data || []).length,
        todaySessions: dashStats.todaySessions ?? 0,
        needsAttention,
        closedCases: dashStats.closedCases ?? 0,
      };
    },
    staleTime: 3 * 60 * 1000,
    placeholderData: { activeCases: 0, clients: 0, todaySessions: 0, needsAttention: 0, closedCases: 0 },
  });

  const { data: upcomingSessions = [], isLoading: sessionsLoading } = useQuery<SessionRow[]>({
    queryKey: ['director_upcoming_sessions', user?.id],
    queryFn: async (): Promise<SessionRow[]> => {
      if (!user?.id) return [];
      const { data } = await apiGet<{ data: SessionRow[] }>(`/api/crud/court-sessions?from_date=${today}`);
      return (data ?? []).slice(0, 6);
    },
    staleTime: 2 * 60 * 1000,
  });

  const { data: recentCases = [], isLoading: casesLoading } = useQuery<CaseRow[]>({
    queryKey: ['director_recent_cases', user?.id],
    queryFn: async (): Promise<CaseRow[]> => {
      if (!user?.id) return [];
      const { data } = await apiGet<{ data: CaseRow[] }>('/api/crud/cases');
      return (data ?? []).slice(0, 6);
    },
    staleTime: 2 * 60 * 1000,
  });

  const { data: courtTypeDist } = useQuery<CourtTypeDist>({
    queryKey: ['director_court_type_dist', user?.id],
    queryFn: async (): Promise<CourtTypeDist> => {
      if (!user?.id) return { civil: 0, commercial: 0, administrative: 0 };
      const { data } = await apiGet<{ data: any[] }>('/api/crud/cases');
      const activeCases = (data ?? []).filter((c: any) => c.status === 'active');
      const dist: CourtTypeDist = { civil: 0, commercial: 0, administrative: 0 };
      for (const c of activeCases) {
        const ct = (c.case_type ?? '').toLowerCase();
        const court = (c.court ?? '').toLowerCase();
        if (ct.includes('commercial') || court.includes('commercial')) dist.commercial++;
        else if (ct.includes('administratif') || court.includes('administratif')) dist.administrative++;
        else dist.civil++;
      }
      return dist;
    },
    staleTime: 3 * 60 * 1000,
  });

  const { data: myTasks = [], isLoading: tasksLoading } = useQuery<TaskRow[]>({
    queryKey: ['director_my_tasks'],
    queryFn: fetchMyTasks,
    staleTime: 60_000,
  });

  const overdueTasks = myTasks.filter(tk => tk.status === 'overdue');

  const getCourtTypeBadge = (c: CaseRow) => {
    const ct = (c.case_type ?? '').toLowerCase();
    const court = (c.court ?? '').toLowerCase();
    if (ct.includes('commercial') || court.includes('commercial')) return { label: t('تجاري', 'Commercial'), cls: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' };
    if (ct.includes('administratif') || court.includes('administratif')) return { label: t('إداري', 'Administratif'), cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400' };
    return null;
  };

  const getSessionLabel = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    if (isToday(d))    return { text: t('اليوم', "Aujourd'hui"), cls: 'bg-primary text-primary-foreground' };
    if (isTomorrow(d)) return { text: t('غداً', 'Demain'),  cls: 'bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400' };
    const diff = differenceInDays(d, new Date());
    if (diff <= 7)     return { text: lang === 'ar' ? `${diff} أيام` : `${diff} jours`, cls: 'bg-muted text-muted-foreground' };
    return null;
  };

  const statCards = [
    { icon: CalendarDays, label: t('جلسات اليوم', "Audiences du jour"), value: statsData?.todaySessions ?? 0, color: 'text-blue-600', onClick: () => navigate('/dashboard/court-sessions') },
    { icon: Gavel, label: t('ملفات نشطة', 'Dossiers actifs'), value: statsData?.activeCases ?? 0, color: 'text-indigo-600', onClick: () => navigate('/dashboard/cases') },
    { icon: Users, label: t('الموكلون', 'Clients'), value: statsData?.clients ?? 0, color: 'text-emerald-600', onClick: () => navigate('/dashboard/clients') },
    { icon: AlertTriangle, label: t('تحتاج متابعة', 'Nécessite un suivi'), value: statsData?.needsAttention ?? 0, color: 'text-amber-600', warn: true, onClick: () => navigate('/dashboard/cases') },
  ];

  const quickActions = [
    { icon: Plus,          label: t('ملف جديد', 'Nouveau dossier'),   onClick: () => navigate('/dashboard/cases') },
    { icon: CalendarDays,  label: t('جلسة جديدة', 'Nouvelle audience'), onClick: () => navigate('/dashboard/court-sessions') },
    { icon: Users,         label: t('موكل جديد', 'Nouveau client'),    onClick: () => navigate('/dashboard/clients') },
    { icon: FileSignature, label: t('مستند جديد', 'Nouveau document'),  onClick: () => navigate('/dashboard/document-generator') },
    { icon: Receipt,       label: t('فاتورة', 'Facture'),           onClick: () => navigate('/dashboard/billing') },
    ...(!isPartner ? [{ icon: Shield, label: t('أجل قانوني', 'Délai légal'), onClick: () => navigate('/dashboard/legal-deadlines') }] : []),
  ];

  return (
    <div className="space-y-6">

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map((stat, i) => (
          <button
            key={i}
            className={cn(
              'text-start p-4 rounded-xl bg-background border border-border/40 cursor-pointer transition-all duration-200',
              'hover:border-border hover:shadow-sm',
              stat.warn && (stat.value ?? 0) > 0 && 'border-amber-200 dark:border-amber-800',
            )}
            onClick={stat.onClick}
            data-testid={`stat-card-${i}`}
          >
            <div className="flex items-center gap-2 mb-2">
              <stat.icon className={cn('h-4 w-4', stat.color)} />
              <span className="text-xs text-muted-foreground">{stat.label}</span>
            </div>
            {statsLoading ? (
              <Skeleton className="h-8 w-12 rounded" />
            ) : (
              <p className="text-3xl font-bold text-foreground tabular-nums">{stat.value}</p>
            )}
          </button>
        ))}
      </div>

      <FinancialSummaryWidget />

      {courtTypeDist && (courtTypeDist.civil + courtTypeDist.commercial + courtTypeDist.administrative) > 0 && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { icon: Landmark,    label: t('مدني / جنائي', 'Civil / Pénal'),    count: courtTypeDist.civil,          color: 'text-blue-600' },
            { icon: Briefcase,   label: t('تجاري', 'Commercial'),       count: courtTypeDist.commercial,      color: 'text-amber-600' },
            { icon: ShieldCheck, label: t('إداري', 'Administratif'),    count: courtTypeDist.administrative,  color: 'text-emerald-600' },
          ].map((item, i) => (
            <div key={i} className="flex items-center gap-3 p-4 rounded-xl bg-background border border-border/40">
              <item.icon className={cn('h-5 w-5 shrink-0', item.color)} />
              <div>
                <p className="text-xl font-bold text-foreground tabular-nums">{item.count}</p>
                <p className="text-xs text-muted-foreground">{item.label}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      <div>
        <p className="text-xs font-semibold text-muted-foreground/60 uppercase tracking-wider mb-3">{t('إجراءات سريعة', 'Actions rapides')}</p>
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
          {quickActions.map((action, i) => (
            <button
              key={i}
              onClick={action.onClick}
              className="flex items-center gap-2 px-3 py-2 rounded-lg border border-border/40 bg-background hover:bg-muted/40 hover:border-border transition-all shrink-0 text-sm text-foreground"
              data-testid={`quick-action-${i}`}
            >
              <action.icon className="h-4 w-4 text-muted-foreground" />
              {action.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <Card className="lg:col-span-3 border-border/40 shadow-none bg-background">
          <CardHeader className="flex flex-row items-center justify-between pb-3 pt-5 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <Clock className="h-4 w-4 text-blue-600" />
              {t('الجلسات القادمة', 'Prochaines audiences')}
              {!sessionsLoading && upcomingSessions.length > 0 && (
                <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{upcomingSessions.length}</Badge>
              )}
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs text-muted-foreground h-7 px-2 gap-1" onClick={() => navigate('/dashboard/court-sessions')}>
              {t('الكل', 'Tout')} <ChevronRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {sessionsLoading ? (
              <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}</div>
            ) : upcomingSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center gap-2">
                <CalendarDays className="h-8 w-8 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground">{t('لا توجد جلسات قادمة', 'Aucune audience à venir')}</p>
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs mt-1" onClick={() => navigate('/dashboard/court-sessions')}>
                  <Plus className="h-3.5 w-3.5" /> {t('إضافة جلسة', 'Ajouter une audience')}
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {upcomingSessions.map(s => {
                  const label = getSessionLabel(s.session_date);
                  const day = new Date(s.session_date + 'T00:00:00');
                  const urgent = isToday(day);
                  return (
                    <div
                      key={s.id}
                      className={cn(
                        'group flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors',
                        urgent ? 'bg-primary/5 hover:bg-primary/10' : 'hover:bg-muted/40',
                      )}
                      onClick={() => navigate(`/dashboard/cases/${s.case_id}`)}
                    >
                      <div className={cn('shrink-0 h-10 w-10 rounded-lg flex flex-col items-center justify-center', urgent ? 'bg-primary text-primary-foreground' : 'bg-muted/60')}>
                        <span className={cn('text-sm font-bold leading-none tabular-nums', !urgent && 'text-foreground')}>{day.getDate()}</span>
                        <span className={cn('text-[9px] leading-none mt-0.5', urgent ? 'text-primary-foreground/70' : 'text-muted-foreground')}>
                          {day.toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { month: 'short' })}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {s.cases?.clients?.full_name ?? s.cases?.title ?? '—'}
                        </p>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground mt-0.5">
                          {s.session_time && <span dir="ltr" className="font-mono text-[11px]">{s.session_time}</span>}
                          {s.cases?.court && <span className="truncate">· {s.cases.court}</span>}
                        </div>
                      </div>
                      {label && (
                        <Badge variant="secondary" className={cn('text-[10px] px-1.5 py-0.5 font-medium shrink-0', label.cls)}>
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

        <Card className="lg:col-span-2 border-border/40 shadow-none bg-background">
          <CardHeader className="flex flex-row items-center justify-between pb-3 pt-5 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <FolderOpen className="h-4 w-4 text-indigo-600" />
              {t('آخر الملفات', 'Derniers dossiers')}
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs text-muted-foreground h-7 px-2 gap-1" onClick={() => navigate('/dashboard/cases')}>
              {t('الكل', 'Tout')} <ChevronRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {casesLoading ? (
              <div className="space-y-2">{[...Array(5)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}</div>
            ) : recentCases.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center gap-2">
                <Gavel className="h-8 w-8 text-muted-foreground/30" />
                <p className="text-sm text-muted-foreground">{t('لا توجد ملفات حالياً', 'Aucun dossier pour le moment')}</p>
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs mt-1" onClick={() => navigate('/dashboard/cases')}>
                  <Plus className="h-3.5 w-3.5" /> {t('إضافة ملف', 'Ajouter un dossier')}
                </Button>
              </div>
            ) : (
              <div className="space-y-0.5">
                {recentCases.map(c => {
                  const s = statusMap[c.status] ?? { label: c.status, cls: 'bg-muted-foreground' };
                  const ctBadge = getCourtTypeBadge(c);
                  return (
                    <div
                      key={c.id}
                      className="group flex items-center gap-3 p-2.5 rounded-lg hover:bg-muted/40 cursor-pointer transition-colors"
                      onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                    >
                      <Scale className="h-4 w-4 text-muted-foreground/50 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{c.clients?.full_name ?? c.title}</p>
                        <p className="text-[11px] text-muted-foreground truncate">{c.case_number ?? c.court ?? '—'}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {ctBadge && (
                          <span className={cn('text-[10px] font-medium px-1.5 py-0.5 rounded', ctBadge.cls)}>
                            {ctBadge.label}
                          </span>
                        )}
                        <Circle className={cn('h-2 w-2 rounded-full fill-current', s.cls)} />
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
        <Card className={cn('border-border/40 shadow-none bg-background', overdueTasks.length > 0 && 'border-red-200 dark:border-red-900/40')}>
          <CardHeader className="flex flex-row items-center justify-between pb-3 pt-5 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <ListTodo className={cn('h-4 w-4', overdueTasks.length > 0 ? 'text-red-500' : 'text-violet-600')} />
              {t('مهامي', 'Mes tâches')}
              <Badge variant="secondary" className="h-5 px-1.5 text-[10px]">{myTasks.length}</Badge>
              {overdueTasks.length > 0 && (
                <Badge variant="destructive" className="h-5 px-1.5 text-[10px]">{overdueTasks.length} {t('متأخرة', 'en retard')}</Badge>
              )}
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs text-muted-foreground h-7 px-2 gap-1" onClick={() => navigate('/dashboard/tasks')}>
              {t('الكل', 'Tout')} <ChevronRight className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            <div className="space-y-0.5">
              {myTasks.slice(0, 5).map(task => {
                const daysLeft = task.due_date ? differenceInDays(new Date(task.due_date), new Date()) : null;
                const isOverdue = task.status === 'overdue' || (daysLeft !== null && daysLeft < 0);
                return (
                  <div
                    key={task.id}
                    className={cn(
                      'group flex items-center gap-3 p-2.5 rounded-lg cursor-pointer transition-colors',
                      isOverdue ? 'bg-red-50/50 dark:bg-red-950/10 hover:bg-red-50 dark:hover:bg-red-950/20' : 'hover:bg-muted/40',
                    )}
                    onClick={() => navigate('/dashboard/tasks')}
                  >
                    <div className={cn('h-2 w-2 rounded-full shrink-0', task.status === 'overdue' ? 'bg-red-500' : task.status === 'in_progress' ? 'bg-amber-500' : 'bg-blue-500')} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{task.title}</p>
                      {task.due_date && (
                        <p className={cn('text-[11px] mt-0.5', daysLeft !== null && daysLeft < 0 ? 'text-red-500 font-medium' : daysLeft !== null && daysLeft <= 1 ? 'text-amber-500' : 'text-muted-foreground')}>
                          {daysLeft !== null && daysLeft < 0
                            ? (lang === 'ar' ? `متأخرة بـ ${Math.abs(daysLeft)} يوم` : `En retard de ${Math.abs(daysLeft)} jour(s)`)
                            : daysLeft === 0
                              ? t('اليوم', "Aujourd'hui")
                              : daysLeft === 1
                                ? t('غداً', 'Demain')
                                : (lang === 'ar' ? `${daysLeft} أيام` : `${daysLeft} jours`)}
                        </p>
                      )}
                    </div>
                    <Flag className={cn('h-3.5 w-3.5 shrink-0', priorityColors[task.priority] ?? 'text-slate-400')} />
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <UpcomingDeadlinesWidget />
      <TeamActivityWidget />
    </div>
  );
};

export default DirectorDashboard;
