import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth, AppRole } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Plus, RefreshCw, Sparkles } from 'lucide-react';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';
import TraineeDashboard from '@/components/dashboard/TraineeDashboard';
import ProceduresClerkDashboard from '@/components/dashboard/ProceduresClerkDashboard';
import AccountantDashboard from '@/components/dashboard/AccountantDashboard';
import DirectorDashboard from '@/components/dashboard/DirectorDashboard';
import ClerkDashboard from '@/components/dashboard/ClerkDashboard';

interface SessionCountData {
  todaySessions: number;
  activeCases: number;
  needsAttention: number;
}

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 12) return 'صباح الخير';
  if (h < 17) return 'مساء الخير';
  return 'مساء النور';
}

function getRoleTitle(role: AppRole | null): string {
  if (role === 'director' || role === 'partner') return 'الأستاذ';
  if (role === 'clerk' || role === 'trainee' || role === 'procedures_clerk' || role === 'accountant') return 'السيد';
  return '';
}

interface GreetingHeaderProps {
  role: AppRole | null;
  userName: string;
  summaryData: SessionCountData | null;
  onNewCase: () => void;
  onNeedsSync: () => void;
}

const GreetingHeader = ({ role, userName, summaryData, onNewCase, onNeedsSync }: GreetingHeaderProps) => {
  const greeting = getGreeting();
  const roleTitle = getRoleTitle(role);
  const dateStr = format(new Date(), 'EEEE، d MMMM yyyy', { locale: ar });
  const showStats = role === 'director' || role === 'partner' || role === 'clerk';
  const showNewCase = role === 'director' || role === 'partner' || role === 'clerk';
  const needsAttention = summaryData?.needsAttention ?? 0;

  return (
    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
      <div>
        <div className="flex items-center gap-2 mb-1">
          <Sparkles className="h-4 w-4 text-primary" />
          <p className="text-xs text-primary font-medium">{dateStr}</p>
        </div>
        <h1 className="text-2xl font-bold text-foreground tracking-tight">
          {greeting}،{' '}
          {roleTitle && <>{roleTitle}{' '}</>}
          <span className="text-primary">{userName}</span>
        </h1>
        {showStats && summaryData && (
          <p className="text-sm text-muted-foreground mt-1">
            لديك{' '}
            <span className="font-semibold text-foreground">{summaryData.todaySessions}</span>
            {' '}جلسة اليوم و
            <span className="font-semibold text-foreground"> {summaryData.activeCases}</span>
            {' '}ملف نشط
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {needsAttention > 0 && (role === 'director' || role === 'partner' || role === 'clerk') && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5 text-amber-600 border-amber-300 hover:bg-amber-50 dark:border-amber-700 dark:hover:bg-amber-950/30 h-8 text-xs"
            onClick={onNeedsSync}
            data-testid="btn-needs-sync"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            {needsAttention} تحتاج مزامنة
          </Button>
        )}
        {showNewCase && (
          <Button
            size="sm"
            className="gap-1.5 h-8 text-xs shadow-sm shadow-primary/20"
            onClick={onNewCase}
            data-testid="btn-new-case"
          >
            <Plus className="h-3.5 w-3.5" />
            ملف جديد
          </Button>
        )}
      </div>
    </div>
  );
};

const DashboardHome = () => {
  const { user, role } = useAuth();
  const navigate = useNavigate();
  const today = format(new Date(), 'yyyy-MM-dd');

  const showSummary = role === 'director' || role === 'partner' || role === 'clerk';

  const { data: summaryData } = useQuery<SessionCountData | null>({
    queryKey: ['dashboard_summary', user?.id],
    queryFn: async (): Promise<SessionCountData | null> => {
      if (!user?.id) return null;
      const [todayRes, casesRes, staleRes] = await Promise.all([
        supabase.from('court_sessions').select('id', { count: 'exact', head: true }).eq('session_date', today),
        supabase.from('cases').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        supabase.from('cases').select('id', { count: 'exact', head: true }).eq('status', 'active')
          .or(`last_synced_at.is.null,last_synced_at.lt.${new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString()}`),
      ]);
      return {
        todaySessions: todayRes.count ?? 0,
        activeCases: casesRes.count ?? 0,
        needsAttention: staleRes.count ?? 0,
      };
    },
    enabled: !!user?.id && showSummary,
    staleTime: 3 * 60 * 1000,
  });

  const userName = user?.user_metadata?.full_name ?? user?.email?.split('@')[0] ?? 'المستخدم';

  const renderRoleDashboard = () => {
    switch (role) {
      case 'director':
        return <DirectorDashboard />;
      case 'partner':
        return <DirectorDashboard isPartner />;
      case 'clerk':
        return <ClerkDashboard />;
      case 'trainee':
        return <TraineeDashboard />;
      case 'procedures_clerk':
        return <ProceduresClerkDashboard />;
      case 'accountant':
        return <AccountantDashboard />;
      default:
        return (
          <div className="text-center py-20 text-muted-foreground text-sm">
            جاري تحميل لوحة التحكم…
          </div>
        );
    }
  };

  return (
    <div className="space-y-6" data-testid="dashboard-home">
      <GreetingHeader
        role={role}
        userName={userName}
        summaryData={summaryData ?? null}
        onNewCase={() => navigate('/dashboard/cases')}
        onNeedsSync={() => navigate('/dashboard/cases')}
      />
      {renderRoleDashboard()}
    </div>
  );
};

export default DashboardHome;
