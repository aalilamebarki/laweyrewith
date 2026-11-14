import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuth, AppRole } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { Plus, CalendarDays, Gavel, Users } from 'lucide-react';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale/fr';
import { ar } from 'date-fns/locale/ar';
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

interface GreetingHeaderProps {
  role: AppRole | null;
  userName: string;
  summaryData: SessionCountData | null;
  onNewCase: () => void;
}

const GreetingHeader = ({ role, userName, summaryData, onNewCase }: GreetingHeaderProps) => {
  const { t, lang } = useLanguage();

  const h = new Date().getHours();
  const greetingKey = h < 12 ? 'greeting.morning' : h < 17 ? 'greeting.afternoon' : 'greeting.evening';
  const greeting = t(greetingKey);

  const roleTitleKey = (role === 'director' || role === 'partner') ? 'greeting.roleTitle.master' : (role === 'clerk' || role === 'content_writer' || role === 'trainee' || role === 'procedures_clerk' || role === 'accountant') ? 'greeting.roleTitle.mr' : '';
  const roleTitle = roleTitleKey ? t(roleTitleKey) : '';

  const dateStr = format(new Date(), 'EEEE d MMMM yyyy', { locale: lang === 'ar' ? ar : fr });
  const showNewCase = role === 'director' || role === 'partner' || role === 'clerk';
  const showStats = role === 'director' || role === 'partner' || role === 'clerk';

  return (
    <div className="page-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <p className="text-sm text-muted-foreground mb-1">{dateStr}</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground tracking-tight">
            {greeting}, {roleTitle && <>{roleTitle} </>}
            <span className="text-primary">{userName}</span>
          </h1>
        </div>

        {showNewCase && (
          <Button onClick={onNewCase} className="gap-2 h-9 text-sm shadow-sm shrink-0">
            <Plus className="h-4 w-4" />
            {t('greeting.newCase')}
          </Button>
        )}
      </div>

      {showStats && summaryData && (
        <div className="grid grid-cols-3 gap-3 mb-6">
          {[
            { icon: CalendarDays, labelKey: 'greeting.todaySessions', value: summaryData.todaySessions, color: 'text-blue-600' },
            { icon: Gavel, labelKey: 'greeting.activeCases', value: summaryData.activeCases, color: 'text-indigo-600' },
            { icon: Users, labelKey: 'greeting.needsAttention', value: summaryData.needsAttention, color: 'text-amber-600' },
          ].map((s, i) => (
            <div key={i} className="bg-background rounded-xl border border-border/40 px-4 py-3">
              <div className="flex items-center gap-2 mb-1">
                <s.icon className={`h-4 w-4 ${s.color}`} />
                <span className="text-xs text-muted-foreground">{t(s.labelKey)}</span>
              </div>
              <p className="text-2xl font-bold text-foreground tabular-nums">{s.value}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

const DashboardHome = () => {
  const { user, role } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const showSummary = role === 'director' || role === 'partner' || role === 'clerk';

  const { data: summaryData } = useQuery<SessionCountData | null>({
    queryKey: ['dashboard_summary', user?.id],
    queryFn: async (): Promise<SessionCountData | null> => {
      if (!user?.id) return null;
      const stats = await apiGet<Record<string, number>>('/api/crud/dashboard-stats');
      return {
        todaySessions: stats.todaySessions ?? 0,
        activeCases: stats.activeCases ?? 0,
        needsAttention: stats.needsAttention ?? 0,
      };
    },
    enabled: !!user?.id && showSummary,
    staleTime: 3 * 60 * 1000,
  });

  const userName = user?.user_metadata?.full_name ?? user?.email?.split('@')[0] ?? t('dashboard.user');

  const renderRoleDashboard = () => {
    switch (role) {
      case 'director':
        return <DirectorDashboard />;
      case 'partner':
        return <DirectorDashboard isPartner />;
      case 'clerk':
      case 'content_writer':
        return <ClerkDashboard />;
      case 'trainee':
        return <TraineeDashboard />;
      case 'procedures_clerk':
        return <ProceduresClerkDashboard />;
      case 'accountant':
        return <AccountantDashboard />;
      default:
        return <ClerkDashboard />;
    }
  };

  const isDirectorOrPartner = role === 'director' || role === 'partner';

  return (
    <div className="space-y-0" data-testid="dashboard-home">
      {!isDirectorOrPartner && (
        <GreetingHeader
          role={role}
          userName={userName}
          summaryData={summaryData ?? null}
          onNewCase={() => navigate('/dashboard/cases')}
        />
      )}
      {renderRoleDashboard()}
    </div>
  );
};

export default DashboardHome;
