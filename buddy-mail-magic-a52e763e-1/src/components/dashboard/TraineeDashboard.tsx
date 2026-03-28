import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Gavel, CalendarDays, FileSignature, ChevronLeft, Clock, FolderOpen, Plus, Scale } from 'lucide-react';
import { format, isToday, isTomorrow, differenceInDays } from 'date-fns';
import { ar } from 'date-fns/locale';
import { cn } from '@/lib/utils';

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

interface DocumentRow {
  id: string;
  title: string;
  doc_type: string;
  status: string;
  created_at: string;
}

const TraineeDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();
  const today = format(new Date(), 'yyyy-MM-dd');

  const { data: assignedCases = [], isLoading: casesLoading } = useQuery({
    queryKey: ['trainee_assigned_cases', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('cases')
        .select('id, title, case_number, status, court, case_type, clients(full_name)')
        .eq('assigned_to', user.id)
        .eq('status', 'active')
        .order('updated_at', { ascending: false })
        .limit(10);
      return data || [];
    },
    enabled: !!user?.id,
  });

  const { data: upcomingSessions = [], isLoading: sessionsLoading } = useQuery({
    queryKey: ['trainee_sessions', user?.id],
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
    enabled: !!user?.id,
  });

  const { data: myDocuments = [] } = useQuery({
    queryKey: ['trainee_documents', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('generated_documents')
        .select('id, title, doc_type, status, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(5);
      return data || [];
    },
    enabled: !!user?.id,
  });

  const getSessionLabel = (dateStr: string) => {
    const d = new Date(dateStr + 'T00:00:00');
    if (isToday(d)) return { text: 'اليوم', cls: 'bg-blue-600 text-white border-transparent' };
    if (isTomorrow(d)) return { text: 'غداً', cls: 'bg-amber-100 text-amber-700 border-amber-300' };
    const diff = differenceInDays(d, new Date());
    if (diff <= 7) return { text: `${diff}ي`, cls: 'bg-muted text-muted-foreground border-border' };
    return null;
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
          <Gavel className="h-5 w-5 text-violet-500" />
          ملفاتي المسندة
          <Badge variant="secondary" className="text-xs">{assignedCases.length}</Badge>
        </h2>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <div className="p-4 rounded-xl border bg-indigo-50 dark:bg-indigo-950/50 border-indigo-100 dark:border-indigo-900/50">
          <p className="text-3xl font-black text-foreground">{assignedCases.length}</p>
          <p className="text-xs text-muted-foreground">ملف مسند</p>
        </div>
        <div className="p-4 rounded-xl border bg-blue-50 dark:bg-blue-950/50 border-blue-100 dark:border-blue-900/50">
          <p className="text-3xl font-black text-foreground">{upcomingSessions.length}</p>
          <p className="text-xs text-muted-foreground">جلسة قادمة</p>
        </div>
        <div className="p-4 rounded-xl border bg-purple-50 dark:bg-purple-950/50 border-purple-100 dark:border-purple-900/50">
          <p className="text-3xl font-black text-foreground">{myDocuments.length}</p>
          <p className="text-xs text-muted-foreground">مستند</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <FolderOpen className="h-4 w-4 text-indigo-500" />
              ملفاتي
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs h-7 px-2 gap-1" onClick={() => navigate('/dashboard/cases')}>
              عرض الكل <ChevronLeft className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {casesLoading ? (
              <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
            ) : assignedCases.length === 0 ? (
              <p className="text-center text-muted-foreground py-8 text-sm">لا توجد ملفات مسندة إليك حالياً</p>
            ) : (
              <div className="space-y-1.5">
                {assignedCases.map((c: CaseRow) => (
                  <div
                    key={c.id}
                    className="group flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 cursor-pointer transition-all"
                    onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                  >
                    <div className="h-9 w-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 flex items-center justify-center shrink-0 border border-indigo-100 dark:border-indigo-900/40">
                      <Scale className="h-3.5 w-3.5 text-indigo-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{c.clients?.full_name || c.title}</p>
                      <p className="text-[10px] text-muted-foreground truncate">{c.case_number || c.court || '—'}</p>
                    </div>
                    <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground/30 group-hover:text-muted-foreground" />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Clock className="h-4 w-4 text-blue-500" />
              الجلسات القادمة
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs h-7 px-2 gap-1" onClick={() => navigate('/dashboard/court-sessions')}>
              عرض الكل <ChevronLeft className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {sessionsLoading ? (
              <div className="space-y-2">{[...Array(3)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
            ) : upcomingSessions.length === 0 ? (
              <p className="text-center text-muted-foreground py-8 text-sm">لا توجد جلسات قادمة</p>
            ) : (
              <div className="space-y-2">
                {upcomingSessions.map((s: SessionRow) => {
                  const label = getSessionLabel(s.session_date);
                  const day = new Date(s.session_date + 'T00:00:00');
                  return (
                    <div
                      key={s.id}
                      className="group flex items-center gap-3 p-3 rounded-xl border border-border/60 hover:bg-accent/40 cursor-pointer transition-all"
                      onClick={() => navigate(`/dashboard/cases/${s.case_id}`)}
                    >
                      <div className="shrink-0 h-10 w-10 rounded-xl bg-muted/60 flex flex-col items-center justify-center border border-border/60">
                        <span className="text-sm font-black text-foreground leading-none">{day.getDate()}</span>
                        <span className="text-[9px] text-muted-foreground">{day.toLocaleDateString('ar-MA', { month: 'short' })}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{s.cases?.clients?.full_name || s.cases?.title}</p>
                        <p className="text-[10px] text-muted-foreground truncate">{s.cases?.court}</p>
                      </div>
                      {label && (
                        <Badge variant="outline" className={cn('text-[10px] px-1.5 py-0 font-semibold', label.cls)}>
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

      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate('/dashboard/document-generator')}>
          <FileSignature className="h-3.5 w-3.5" />
          إنشاء مذكرة
        </Button>
        <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate('/dashboard/court-sessions')}>
          <CalendarDays className="h-3.5 w-3.5" />
          يومية الجلسات
        </Button>
      </div>
    </div>
  );
};

export default TraineeDashboard;
