import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import {
  Gavel, Users, Clock, CalendarDays, AlertTriangle,
  Plus, RefreshCw, FolderOpen, ChevronLeft,
  Activity, TrendingUp, Scale, FileText, FileSignature,
  Sparkles, Circle, Landmark, Briefcase, ShieldCheck,
  ListTodo, Flag, Shield, DollarSign, Receipt,
} from 'lucide-react';
import { format, isToday, isTomorrow, differenceInDays } from 'date-fns';
import { ar } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import TraineeDashboard from '@/components/dashboard/TraineeDashboard';
import ProceduresClerkDashboard from '@/components/dashboard/ProceduresClerkDashboard';
import AccountantDashboard from '@/components/dashboard/AccountantDashboard';
import FinancialSummaryWidget from '@/components/dashboard/widgets/FinancialSummaryWidget';
import TeamActivityWidget from '@/components/dashboard/widgets/TeamActivityWidget';
import UpcomingDeadlinesWidget from '@/components/dashboard/widgets/UpcomingDeadlinesWidget';
import { AppRole } from '@/hooks/useAuth';

async function fetchMyTasks() {
  const { data: { session } } = await supabase.auth.getSession();
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${session?.access_token || ''}`,
  };
  const res = await fetch('/api/tasks/my', { headers });
  const data = await res.json();
  return data.tasks || [];
}

const priorityColors: Record<string, string> = {
  urgent: 'text-red-600',
  high: 'text-orange-500',
  medium: 'text-blue-500',
  low: 'text-slate-400',
};

const MyTasksWidget = ({ navigate }: { navigate: (path: string) => void }) => {
  const { data: myTasks = [], isLoading: tasksLoading } = useQuery({
    queryKey: ['dashboard_my_tasks'],
    queryFn: fetchMyTasks,
    staleTime: 60_000,
  });

  const overdueTasks = myTasks.filter((t: any) => t.status === 'overdue');

  if (tasksLoading) return null;
  if (myTasks.length === 0) return null;

  return (
    <Card className={cn('border-border/60 shadow-sm', overdueTasks.length > 0 && 'ring-2 ring-red-400/20')}>
      <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
        <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
          <div className={cn('h-5 w-5 rounded-md flex items-center justify-center', overdueTasks.length > 0 ? 'bg-red-100 dark:bg-red-900/40' : 'bg-violet-100 dark:bg-violet-900/40')}>
            <ListTodo className={cn('h-3 w-3', overdueTasks.length > 0 ? 'text-red-600 dark:text-red-400' : 'text-violet-600 dark:text-violet-400')} />
          </div>
          مهامي
          {myTasks.length > 0 && (
            <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">{myTasks.length}</Badge>
          )}
          {overdueTasks.length > 0 && (
            <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">{overdueTasks.length} متأخرة</Badge>
          )}
        </CardTitle>
        <Button
          variant="ghost"
          size="sm"
          className="text-xs text-muted-foreground h-7 px-2 gap-1 hover:text-foreground"
          onClick={() => navigate('/dashboard/tasks')}
        >
          عرض الكل <ChevronLeft className="h-3 w-3" />
        </Button>
      </CardHeader>
      <CardContent className="px-5 pb-4">
        <div className="space-y-1.5">
          {myTasks.slice(0, 5).map((task: any) => {
            const daysLeft = task.due_date ? differenceInDays(new Date(task.due_date), new Date()) : null;
            const isOverdue = task.status === 'overdue' || (daysLeft !== null && daysLeft < 0);
            return (
              <div
                key={task.id}
                className={cn(
                  'group flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 cursor-pointer transition-all',
                  isOverdue && 'bg-red-50/50 dark:bg-red-950/20 hover:bg-red-50 dark:hover:bg-red-950/30',
                )}
                onClick={() => navigate('/dashboard/tasks')}
              >
                <div className={cn('h-2 w-2 rounded-full shrink-0', task.status === 'overdue' ? 'bg-red-500' : task.status === 'in_progress' ? 'bg-amber-500' : 'bg-blue-500')} />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">{task.title}</p>
                  {task.due_date && (
                    <p className={cn('text-[10px] mt-0.5', daysLeft !== null && daysLeft < 0 ? 'text-red-500 font-medium' : daysLeft !== null && daysLeft <= 1 ? 'text-amber-500' : 'text-muted-foreground')}>
                      {daysLeft !== null && daysLeft < 0 ? `متأخر ${Math.abs(daysLeft)} يوم` : daysLeft === 0 ? 'اليوم' : daysLeft === 1 ? 'غداً' : `${daysLeft} يوم`}
                    </p>
                  )}
                </div>
                <Flag className={cn('h-3 w-3 shrink-0', priorityColors[task.priority] || 'text-slate-400')} />
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};

const GREETING_HEADER = ({
  greeting, dateStr, roleTitle, userName, statsData, statsLoading, navigate, role,
}: {
  greeting: string; dateStr: string; roleTitle: string; userName: string;
  statsData: any; statsLoading: boolean; navigate: (p: string) => void; role: AppRole | null;
}) => (
  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
    <div>
      <div className="flex items-center gap-2 mb-1">
        <Sparkles className="h-4 w-4 text-primary" />
        <p className="text-xs text-primary font-medium">{dateStr}</p>
      </div>
      <h1 className="text-2xl font-bold text-foreground tracking-tight">
        {greeting}، {roleTitle && <>{roleTitle}{' '}</>}<span className="text-primary">{userName}</span>
      </h1>
      {(role === 'director' || role === 'partner' || role === 'clerk') && (
        <p className="text-sm text-muted-foreground mt-1">
          لديك{' '}
          <span className="font-semibold text-foreground">{statsData?.todaySessions ?? '…'}</span>
          {' '}جلسة اليوم و
          <span className="font-semibold text-foreground"> {statsData?.activeCases ?? '…'}</span>
          {' '}ملف نشط
        </p>
      )}
    </div>

    <div className="flex items-center gap-2 shrink-0">
      {(statsData?.needsAttention ?? 0) > 0 && (
        <Button
          size="sm"
          variant="outline"
          className="gap-1.5 text-amber-600 border-amber-300 hover:bg-amber-50 dark:border-amber-700 dark:hover:bg-amber-950/30 h-8 text-xs"
          onClick={() => navigate('/dashboard/cases')}
          data-testid="btn-needs-sync"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {statsData?.needsAttention} تحتاج مزامنة
        </Button>
      )}
      {(role === 'director' || role === 'partner' || role === 'clerk') && (
        <Button
          size="sm"
          className="gap-1.5 h-8 text-xs shadow-sm shadow-primary/20"
          onClick={() => navigate('/dashboard/cases')}
          data-testid="btn-new-case"
        >
          <Plus className="h-3.5 w-3.5" />
          ملف جديد
        </Button>
      )}
    </div>
  </div>
);

const getRoleQuickActions = (role: AppRole | null, navigate: (p: string) => void) => {
  const allActions = {
    newFile:      { icon: Plus,          label: 'ملف جديد',       desc: 'إنشاء ملف قضائي',   cls: 'text-primary',     onClick: () => navigate('/dashboard/cases') },
    newSession:   { icon: CalendarDays,  label: 'جلسة جديدة',     desc: 'إضافة موعد جلسة',   cls: 'text-cyan-600',    onClick: () => navigate('/dashboard/court-sessions') },
    newClient:    { icon: Users,         label: 'موكل جديد',       desc: 'تسجيل موكل',        cls: 'text-emerald-600', onClick: () => navigate('/dashboard/clients') },
    newDoc:       { icon: FileSignature, label: 'مستند جديد',     desc: 'توليد وثيقة',        cls: 'text-purple-600',  onClick: () => navigate('/dashboard/document-generator') },
    newInvoice:   { icon: Receipt,       label: 'إضافة فاتورة',   desc: 'إصدار فاتورة',       cls: 'text-green-600',   onClick: () => navigate('/dashboard/billing') },
    newDeadline:  { icon: Shield,        label: 'أجل قانوني',      desc: 'تسجيل أجل',          cls: 'text-red-600',     onClick: () => navigate('/dashboard/legal-deadlines') },
    tasks:        { icon: ListTodo,      label: 'المهام',          desc: 'عرض مهامي',          cls: 'text-violet-600',  onClick: () => navigate('/dashboard/tasks') },
    billing:      { icon: DollarSign,    label: 'الفوترة',         desc: 'المالية والفواتير',  cls: 'text-green-600',   onClick: () => navigate('/dashboard/billing') },
  };

  if (role === 'director') {
    return [allActions.newFile, allActions.newSession, allActions.newClient, allActions.newDoc, allActions.newInvoice, allActions.newDeadline];
  }
  if (role === 'partner') {
    return [allActions.newFile, allActions.newSession, allActions.newClient, allActions.newDoc, allActions.newInvoice];
  }
  if (role === 'clerk') {
    return [allActions.newFile, allActions.newSession, allActions.newClient, allActions.newDoc, allActions.newDeadline, allActions.tasks];
  }
  return [allActions.newFile, allActions.newSession, allActions.newClient, allActions.newDoc];
};

const DashboardHome = () => {
  const { user, role } = useAuth();
  const navigate = useNavigate();
  const today = format(new Date(), 'yyyy-MM-dd');

  const { data: statsData, isLoading: statsLoading } = useQuery({
    queryKey: ['dashboard_stats', user?.id],
    queryFn: async () => {
      if (!user?.id) return { activeCases: 0, clients: 0, todaySessions: 0, needsAttention: 0, closedCases: 0 };
      const [casesRes, clientsRes, todayRes, staleRes, closedRes] = await Promise.all([
        supabase.from('cases').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        supabase.from('clients').select('id', { count: 'exact', head: true }),
        supabase.from('court_sessions').select('id', { count: 'exact', head: true }).eq('session_date', today),
        supabase.from('cases').select('id', { count: 'exact', head: true }).eq('status', 'active').or(`last_synced_at.is.null,last_synced_at.lt.${new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString()}`),
        supabase.from('cases').select('id', { count: 'exact', head: true }).eq('status', 'closed'),
      ]);
      return {
        activeCases: casesRes.count ?? 0,
        clients: clientsRes.count ?? 0,
        todaySessions: todayRes.count ?? 0,
        needsAttention: staleRes.count ?? 0,
        closedCases: closedRes.count ?? 0,
      };
    },
    staleTime: 3 * 60 * 1000,
    placeholderData: { activeCases: 0, clients: 0, todaySessions: 0, needsAttention: 0, closedCases: 0 },
  });

  const { data: upcomingSessions = [], isLoading: sessionsLoading } = useQuery({
    queryKey: ['dashboard_upcoming_sessions', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('court_sessions')
        .select('*, cases(title, case_number, court, clients(full_name))')
        .gte('session_date', today)
        .order('session_date', { ascending: true })
        .limit(6);
      return data || [];
    },
    staleTime: 2 * 60 * 1000,
  });

  const { data: recentCases = [], isLoading: casesLoading } = useQuery({
    queryKey: ['dashboard_recent_cases', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('cases')
        .select('id, title, case_number, status, court, case_type, last_synced_at, clients(full_name), mahakim_status')
        .order('updated_at', { ascending: false })
        .limit(6);
      return data || [];
    },
    staleTime: 2 * 60 * 1000,
  });

  const { data: courtTypeDist } = useQuery({
    queryKey: ['dashboard_court_type_dist', user?.id],
    queryFn: async () => {
      if (!user?.id) return { civil: 0, commercial: 0, administrative: 0 };
      const { data } = await supabase.from('cases').select('court, case_type').eq('status', 'active');
      const dist = { civil: 0, commercial: 0, administrative: 0 };
      for (const c of data || []) {
        const t = (c.case_type || '').toLowerCase();
        const court = (c.court || '').toLowerCase();
        if (t.includes('تجاري') || court.includes('تجاري')) dist.commercial++;
        else if (t.includes('إداري') || court.includes('إداري')) dist.administrative++;
        else dist.civil++;
      }
      return dist;
    },
    staleTime: 3 * 60 * 1000,
  });

  const getCourtTypeBadge = (c: any) => {
    const t = (c.case_type || '').toLowerCase();
    const court = (c.court || '').toLowerCase();
    if (t.includes('تجاري') || court.includes('تجاري')) return { label: 'تجاري', cls: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400' };
    if (t.includes('إداري') || court.includes('إداري')) return { label: 'إداري', cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400' };
    return null;
  };

  const getSessionLabel = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    if (isToday(d))    return { text: 'اليوم', cls: 'bg-blue-600 text-white border-transparent' };
    if (isTomorrow(d)) return { text: 'غداً',  cls: 'bg-amber-100 text-amber-700 border-amber-300 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-700' };
    const diff = differenceInDays(d, new Date());
    if (diff <= 7)    return { text: `${diff}ي`, cls: 'bg-muted text-muted-foreground border-border' };
    return null;
  };

  const greetingHour = new Date().getHours();
  const greeting = greetingHour < 12 ? 'صباح الخير' : greetingHour < 17 ? 'مساء الخير' : 'مساء النور';
  const dateStr = format(new Date(), 'EEEE، d MMMM yyyy', { locale: ar });
  const userName = user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'المستخدم';
  const roleTitle = (role === 'director' || role === 'partner') ? 'الأستاذ' : (role === 'clerk' || role === 'trainee' || role === 'procedures_clerk' || role === 'accountant') ? 'السيد' : '';

  const isDirectorOrPartner = role === 'director' || role === 'partner';

  const statCards = [
    {
      icon: CalendarDays,
      label: 'جلسات اليوم',
      value: statsData?.todaySessions ?? 0,
      sub: 'جلسة مقررة',
      iconCls: 'text-blue-600 dark:text-blue-400',
      bgCls: 'bg-blue-50 dark:bg-blue-950/50',
      borderCls: 'border-blue-100 dark:border-blue-900/50',
      onClick: () => navigate('/dashboard/court-sessions'),
      urgent: (statsData?.todaySessions ?? 0) > 0,
    },
    {
      icon: Gavel,
      label: 'الملفات النشطة',
      value: statsData?.activeCases ?? 0,
      sub: 'ملف قضائي',
      iconCls: 'text-indigo-600 dark:text-indigo-400',
      bgCls: 'bg-indigo-50 dark:bg-indigo-950/50',
      borderCls: 'border-indigo-100 dark:border-indigo-900/50',
      onClick: () => navigate('/dashboard/cases'),
    },
    ...(role !== 'clerk' ? [{
      icon: Users,
      label: 'الموكلين',
      value: statsData?.clients ?? 0,
      sub: 'موكل مسجّل',
      iconCls: 'text-emerald-600 dark:text-emerald-400',
      bgCls: 'bg-emerald-50 dark:bg-emerald-950/50',
      borderCls: 'border-emerald-100 dark:border-emerald-900/50',
      onClick: () => navigate('/dashboard/clients'),
    }] : []),
    {
      icon: AlertTriangle,
      label: 'تحتاج مزامنة',
      value: statsData?.needsAttention ?? 0,
      sub: 'منذ +72 ساعة',
      iconCls: 'text-amber-600 dark:text-amber-400',
      bgCls: 'bg-amber-50 dark:bg-amber-950/50',
      borderCls: 'border-amber-100 dark:border-amber-900/50',
      onClick: () => navigate('/dashboard/cases'),
      warn: (statsData?.needsAttention ?? 0) > 0,
    },
  ];

  const quickActions = getRoleQuickActions(role, navigate);

  const statusMap: Record<string, { label: string; cls: string }> = {
    active:   { label: 'نشط',     cls: 'bg-emerald-500' },
    closed:   { label: 'مغلق',    cls: 'bg-slate-400' },
    pending:  { label: 'معلق',    cls: 'bg-amber-500' },
    appealed: { label: 'استئناف', cls: 'bg-blue-500' },
    archived: { label: 'مؤرشف',  cls: 'bg-neutral-400' },
  };

  if (role === 'trainee') {
    return (
      <div className="space-y-6" data-testid="dashboard-home">
        <GREETING_HEADER greeting={greeting} dateStr={dateStr} roleTitle={roleTitle} userName={userName} statsData={statsData} statsLoading={statsLoading} navigate={navigate} role={role} />
        <TraineeDashboard />
      </div>
    );
  }

  if (role === 'procedures_clerk') {
    return (
      <div className="space-y-6" data-testid="dashboard-home">
        <GREETING_HEADER greeting={greeting} dateStr={dateStr} roleTitle={roleTitle} userName={userName} statsData={statsData} statsLoading={statsLoading} navigate={navigate} role={role} />
        <ProceduresClerkDashboard />
      </div>
    );
  }

  if (role === 'accountant') {
    return (
      <div className="space-y-6" data-testid="dashboard-home">
        <GREETING_HEADER greeting={greeting} dateStr={dateStr} roleTitle={roleTitle} userName={userName} statsData={statsData} statsLoading={statsLoading} navigate={navigate} role={role} />
        <AccountantDashboard />
      </div>
    );
  }

  return (
    <div className="space-y-6" data-testid="dashboard-home">

      {/* ── Header ── */}
      <GREETING_HEADER greeting={greeting} dateStr={dateStr} roleTitle={roleTitle} userName={userName} statsData={statsData} statsLoading={statsLoading} navigate={navigate} role={role} />

      {/* ── Stats Grid ── */}
      <div className={cn('grid gap-3', role === 'clerk' ? 'grid-cols-3' : 'grid-cols-2 lg:grid-cols-4')}>
        {statCards.map((stat, i) => (
          <button
            key={i}
            className={cn(
              'group text-right p-4 rounded-2xl border cursor-pointer transition-all duration-200',
              'hover:shadow-md hover:-translate-y-0.5 active:scale-[0.99]',
              stat.bgCls, stat.borderCls,
              stat.urgent && 'ring-2 ring-blue-500/30',
              (stat as any).warn && stat.value > 0 && 'ring-2 ring-amber-500/30',
            )}
            onClick={stat.onClick}
            data-testid={`stat-card-${i}`}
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
                عرض <ChevronLeft className="h-2.5 w-2.5" />
              </span>
            </div>
          </button>
        ))}
      </div>

      {/* ── Financial Summary (director/partner only) ── */}
      {isDirectorOrPartner && <FinancialSummaryWidget />}

      {/* ── Court Type Distribution ── */}
      {courtTypeDist && (courtTypeDist.civil + courtTypeDist.commercial + courtTypeDist.administrative) > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {[
            { icon: Landmark,   label: 'مدني / جنائي', count: courtTypeDist.civil,           color: 'text-blue-600 dark:text-blue-400',    bg: 'bg-blue-50 dark:bg-blue-950/50',    border: 'border-blue-100 dark:border-blue-900/50' },
            { icon: Briefcase,  label: 'تجاري',          count: courtTypeDist.commercial,      color: 'text-amber-600 dark:text-amber-400',  bg: 'bg-amber-50 dark:bg-amber-950/50',  border: 'border-amber-100 dark:border-amber-900/50' },
            { icon: ShieldCheck, label: 'إداري',          count: courtTypeDist.administrative, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/50', border: 'border-emerald-100 dark:border-emerald-900/50' },
          ].map((item, i) => (
            <div key={i} className={cn('flex items-center gap-2.5 p-3 rounded-xl border', item.bg, item.border)}>
              <div className="h-8 w-8 rounded-lg flex items-center justify-center bg-background/60 shadow-sm">
                <item.icon className={cn('h-4 w-4', item.color)} />
              </div>
              <div>
                <p className="text-lg font-black text-foreground leading-none tabular-nums">{item.count}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5">{item.label}</p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Quick Actions (role-specific) ── */}
      <div>
        <p className="text-[11px] font-bold text-muted-foreground/60 uppercase tracking-widest mb-2">إجراءات سريعة</p>
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
          {quickActions.map((action, i) => (
            <button
              key={i}
              onClick={action.onClick}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-border bg-card hover:bg-accent hover:border-border/80 transition-all shrink-0 group"
              data-testid={`quick-action-${i}`}
            >
              <div className="h-7 w-7 rounded-lg bg-muted group-hover:bg-background flex items-center justify-center transition-colors shrink-0">
                <action.icon className={cn('h-3.5 w-3.5', action.cls)} />
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold text-foreground leading-none">{action.label}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5 leading-none">{action.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* ── Main Content: Sessions + Cases ── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">

        {/* Upcoming Sessions */}
        <Card className="lg:col-span-3 border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <div className="h-5 w-5 rounded-md bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center">
                <Clock className="h-3 w-3 text-blue-600 dark:text-blue-400" />
              </div>
              الجلسات القادمة
              {!sessionsLoading && upcomingSessions.length > 0 && (
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">{upcomingSessions.length}</Badge>
              )}
              {!sessionsLoading && upcomingSessions.some((s: any) => isToday(new Date(s.session_date + 'T00:00:00'))) && (
                <Badge variant="default" className="h-4 px-1.5 text-[10px] bg-blue-600">اليوم</Badge>
              )}
            </CardTitle>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground h-7 px-2 gap-1 hover:text-foreground"
              onClick={() => navigate('/dashboard/court-sessions')}
              data-testid="btn-view-all-sessions"
            >
              عرض الكل <ChevronLeft className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {sessionsLoading ? (
              <div className="space-y-2.5">
                {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)}
              </div>
            ) : upcomingSessions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-muted/60 flex items-center justify-center">
                  <CalendarDays className="h-5 w-5 text-muted-foreground/50" />
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">لا توجد جلسات قادمة</p>
                  <p className="text-xs text-muted-foreground/60 mt-0.5">أضف جلسات لتتبع مواعيدك</p>
                </div>
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => navigate('/dashboard/court-sessions')}>
                  <Plus className="h-3.5 w-3.5" /> إضافة جلسة
                </Button>
              </div>
            ) : (
              <div className="space-y-2">
                {upcomingSessions.map((s: any) => {
                  const label = getSessionLabel(s.session_date);
                  const day = new Date(s.session_date + 'T00:00:00');
                  const isUrgent = isToday(day);
                  return (
                    <div
                      key={s.id}
                      className={cn(
                        'group flex items-center gap-3 p-3 rounded-xl border border-border/60 hover:border-border hover:bg-accent/40 cursor-pointer transition-all',
                        isUrgent && 'border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20',
                      )}
                      onClick={() => navigate(`/dashboard/cases/${s.case_id}`)}
                      data-testid={`session-item-${s.id}`}
                    >
                      <div className={cn('shrink-0 h-11 w-11 rounded-xl flex flex-col items-center justify-center border', isUrgent ? 'bg-blue-600 border-blue-600' : 'bg-muted/60 border-border/60')}>
                        <span className={cn('text-[15px] font-black leading-none tabular-nums', isUrgent ? 'text-white' : 'text-foreground')}>{day.getDate()}</span>
                        <span className={cn('text-[9px] leading-none mt-0.5', isUrgent ? 'text-blue-100' : 'text-muted-foreground')}>
                          {day.toLocaleDateString('ar-MA', { month: 'short' })}
                        </span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{s.cases?.clients?.full_name || s.cases?.title || '—'}</p>
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground mt-0.5 flex-wrap">
                          {s.session_time && <span dir="ltr" className="font-mono bg-muted/60 px-1.5 py-0.5 rounded text-[10px]">{s.session_time}</span>}
                          {s.court_room && <span>· {s.court_room}</span>}
                          {s.cases?.court && <span className="truncate">· {s.cases.court}</span>}
                          {s.cases?.case_number && <span dir="ltr" className="text-[10px] text-muted-foreground/60">#{s.cases.case_number}</span>}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {label && (
                          <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0 font-semibold', label.cls)}>
                            {label.text}
                          </Badge>
                        )}
                        <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Cases */}
        <Card className="lg:col-span-2 border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
              <div className="h-5 w-5 rounded-md bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center">
                <FolderOpen className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
              </div>
              آخر الملفات
            </CardTitle>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-muted-foreground h-7 px-2 gap-1 hover:text-foreground"
              onClick={() => navigate('/dashboard/cases')}
              data-testid="btn-view-all-cases"
            >
              الكل <ChevronLeft className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {casesLoading ? (
              <div className="space-y-2.5">
                {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
              </div>
            ) : recentCases.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center gap-3">
                <div className="h-12 w-12 rounded-2xl bg-muted/60 flex items-center justify-center">
                  <Gavel className="h-5 w-5 text-muted-foreground/50" />
                </div>
                <div>
                  <p className="text-sm font-medium text-muted-foreground">لا توجد ملفات بعد</p>
                  <p className="text-xs text-muted-foreground/60 mt-0.5">ابدأ بإنشاء أول ملف قضائي</p>
                </div>
                <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => navigate('/dashboard/cases')}>
                  <Plus className="h-3.5 w-3.5" /> إضافة ملف
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {recentCases.map((c: any) => {
                  const s = statusMap[c.status] || { label: c.status, cls: 'bg-muted-foreground' };
                  const ctBadge = getCourtTypeBadge(c);
                  return (
                    <div
                      key={c.id}
                      className="group flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 cursor-pointer transition-all"
                      onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                      data-testid={`case-item-${c.id}`}
                    >
                      <div className="h-9 w-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 flex items-center justify-center shrink-0 border border-indigo-100 dark:border-indigo-900/40">
                        <Scale className="h-3.5 w-3.5 text-indigo-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{c.clients?.full_name || c.title || '—'}</p>
                        <p className="text-[10px] text-muted-foreground truncate">{c.case_number || c.court || '—'}</p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {ctBadge && (
                          <span className={cn('text-[9px] font-bold px-1.5 py-0.5 rounded-md', ctBadge.cls)}>
                            {ctBadge.label}
                          </span>
                        )}
                        <Circle className={cn('h-1.5 w-1.5 rounded-full fill-current', s.cls)} />
                        <ChevronLeft className="h-3 w-3 text-muted-foreground/30 group-hover:text-muted-foreground transition-colors" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* ── My Tasks Widget ── */}
      <MyTasksWidget navigate={navigate} />

      {/* ── Upcoming Deadlines (director/partner/clerk) ── */}
      <UpcomingDeadlinesWidget />

      {/* ── Team Activity (director/partner only) ── */}
      {isDirectorOrPartner && <TeamActivityWidget />}

      {/* ── Summary Bar ── */}
      {!statsLoading && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 px-5 py-3 rounded-xl border border-border/50 bg-muted/20 text-xs text-muted-foreground">
          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-blue-500" />
            <span>{statsData?.activeCases} ملف نشط</span>
          </div>
          <Separator orientation="vertical" className="h-3.5 hidden sm:block" />
          <div className="flex items-center gap-1.5">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-500" />
            <span>{statsData?.closedCases} ملف مُنجز</span>
          </div>
          <Separator orientation="vertical" className="h-3.5 hidden sm:block" />
          <div className="flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5 text-indigo-500" />
            <span>{statsData?.clients} موكل</span>
          </div>
          <div className="flex-1" />
          <span className="text-[10px] text-muted-foreground/60">
            آخر تحديث: {format(new Date(), 'HH:mm')}
          </span>
        </div>
      )}
    </div>
  );
};

export default DashboardHome;
