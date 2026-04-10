import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { Activity, ChevronRight, CalendarDays, Gavel, Users } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { fr } from 'date-fns/locale';
import { ar } from 'date-fns/locale/ar';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';

interface SessionActivityRow {
  id: string;
  user_id: string;
  updated_at: string;
  cases: { title: string; case_number: string | null } | null;
}

interface CaseActivityRow {
  id: string;
  title: string;
  case_number: string | null;
  updated_at: string;
  clients: { full_name: string } | null;
}

interface ClientActivityRow {
  id: string;
  full_name: string;
  created_at: string;
}

interface ProfileRow {
  user_id: string;
  full_name: string | null;
}

interface ActivityItem {
  id: string;
  type: 'session' | 'case' | 'client';
  title: string;
  subtitle: string;
  actor: string;
  time: string;
  iconCls: string;
  bgCls: string;
  Icon: React.ComponentType<{ className?: string }>;
  destination: string;
}

const TeamActivityWidget = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { t, lang } = useLanguage();

  const { data: activities = [], isLoading } = useQuery<ActivityItem[]>({
    queryKey: ['team_activity_widget', user?.id],
    queryFn: async (): Promise<ActivityItem[]> => {
      if (!user?.id) return [];

      const result = await apiGet('/api/crud/activity/team');
      const sessionRows = (result.sessions ?? []) as SessionActivityRow[];
      const caseRows = (result.cases ?? []) as CaseActivityRow[];
      const clientRows = (result.clients ?? []) as ClientActivityRow[];
      const profileMapRaw = (result.profileMap ?? {}) as Record<string, string>;

      const items: ActivityItem[] = [];

      for (const s of sessionRows) {
        const actorName = profileMapRaw[s.user_id] ?? t('عضو الفريق', "Membre de l'équipe");
        const caseRef = s.cases as { title: string; case_number: string | null } | null;
        items.push({
          id: `session-${s.id}`,
          type: 'session',
          title: caseRef?.title ?? t('جلسة', 'Audience'),
          subtitle: caseRef?.case_number ? t('ملف', 'Dossier') + ` #${caseRef.case_number}` : t('تحديث الجلسة', 'Mise à jour audience'),
          actor: actorName,
          time: s.updated_at,
          iconCls: 'text-blue-600 dark:text-blue-400',
          bgCls: 'bg-blue-50 dark:bg-blue-950/40 border-blue-100 dark:border-blue-900/40',
          Icon: CalendarDays,
          destination: '/dashboard/court-sessions',
        });
      }

      for (const c of caseRows) {
        const clientRef = c.clients as { full_name: string } | null;
        items.push({
          id: `case-${c.id}`,
          type: 'case',
          title: clientRef?.full_name ?? c.title,
          subtitle: c.case_number ? `#${c.case_number}` : t('تحديث الملف', 'Mise à jour dossier'),
          actor: t('تحديث حديث', 'Mise à jour récente'),
          time: c.updated_at,
          iconCls: 'text-indigo-600 dark:text-indigo-400',
          bgCls: 'bg-indigo-50 dark:bg-indigo-950/40 border-indigo-100 dark:border-indigo-900/40',
          Icon: Gavel,
          destination: '/dashboard/cases',
        });
      }

      for (const cl of clientRows) {
        items.push({
          id: `client-${cl.id}`,
          type: 'client',
          title: cl.full_name || t('موكل جديد', 'Nouveau client'),
          subtitle: t('تمت إضافة موكل', 'Client ajouté'),
          actor: t('تسجيل جديد', 'Nouvel enregistrement'),
          time: cl.created_at,
          iconCls: 'text-emerald-600 dark:text-emerald-400',
          bgCls: 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-100 dark:border-emerald-900/40',
          Icon: Users,
          destination: '/dashboard/clients',
        });
      }

      return items
        .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime())
        .slice(0, 7);
    },
    staleTime: 2 * 60 * 1000,
  });

  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
        <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
          <div className="h-5 w-5 rounded-md bg-violet-100 dark:bg-violet-900/40 flex items-center justify-center">
            <Activity className="h-3 w-3 text-violet-600 dark:text-violet-400" />
          </div>
          {t('آخر نشاط في المكتب', 'Dernière activité du cabinet')}
        </CardTitle>
        <Button
          variant="ghost"
          size="sm"
          className="text-xs text-muted-foreground h-7 px-2 gap-1 hover:text-foreground"
          onClick={() => navigate('/dashboard/cases')}
        >
          {t('عرض الملفات', 'Voir les dossiers')} <ChevronRight className="h-3 w-3" />
        </Button>
      </CardHeader>
      <CardContent className="px-5 pb-4">
        {isLoading ? (
          <div className="space-y-2">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-12 w-full rounded-xl" />)}
          </div>
        ) : activities.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center gap-2">
            <Activity className="h-8 w-8 text-muted-foreground/30" />
            <p className="text-sm text-muted-foreground">{t('لا يوجد نشاط حديث', 'Aucune activité récente')}</p>
          </div>
        ) : (
          <div className="space-y-1.5">
            {activities.map((item) => (
              <div
                key={item.id}
                className="group flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 cursor-pointer transition-all"
                onClick={() => navigate(item.destination)}
              >
                <div className={cn('h-9 w-9 rounded-xl flex items-center justify-center shrink-0 border', item.bgCls)}>
                  <item.Icon className={cn('h-3.5 w-3.5', item.iconCls)} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-foreground truncate">{item.title}</p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    {item.actor} · {item.subtitle}
                  </p>
                </div>
                <p className="text-[10px] text-muted-foreground/60 shrink-0 whitespace-nowrap">
                  {formatDistanceToNow(new Date(item.time), { addSuffix: true, locale: lang === 'ar' ? ar : fr })}
                </p>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default TeamActivityWidget;
