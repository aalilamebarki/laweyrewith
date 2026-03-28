import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { CalendarDays, ClipboardList, ChevronLeft, Clock, ListChecks, Plus, Pencil } from 'lucide-react';
import { format, isToday, isTomorrow, differenceInDays } from 'date-fns';
import { cn } from '@/lib/utils';

interface ProcedureRow {
  id: string;
  action_type: string;
  action_date: string | null;
  decision: string | null;
  next_session_date: string | null;
  case_id: string;
  office_id: string | null;
  cases: { title: string; case_number: string | null; court: string | null } | null;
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

interface CaseOption {
  id: string;
  title: string;
  case_number: string | null;
}

interface ProcedureForm {
  case_id: string;
  action_type: string;
  action_date: string;
  decision: string;
  next_session_date: string;
}

const emptyForm: ProcedureForm = {
  case_id: '',
  action_type: '',
  action_date: '',
  decision: '',
  next_session_date: '',
};

const ProceduresClerkDashboard = () => {
  const { user, officeId } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const today = format(new Date(), 'yyyy-MM-dd');

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ProcedureForm>(emptyForm);

  const { data: recentProcedures = [], isLoading: proceduresLoading } = useQuery({
    queryKey: ['procedures_clerk_procedures', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('case_procedures')
        .select('id, action_type, action_date, decision, next_session_date, case_id, office_id, cases(title, case_number, court)')
        .order('created_at', { ascending: false })
        .limit(20);
      return (data || []) as ProcedureRow[];
    },
    enabled: !!user?.id,
  });

  const { data: cases = [] } = useQuery({
    queryKey: ['procedures_clerk_cases', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('cases')
        .select('id, title, case_number')
        .order('created_at', { ascending: false });
      return (data || []) as CaseOption[];
    },
    enabled: !!user?.id,
  });

  const { data: upcomingSessions = [], isLoading: sessionsLoading } = useQuery({
    queryKey: ['procedures_clerk_sessions', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('court_sessions')
        .select('*, cases(title, case_number, court, clients(full_name))')
        .gte('session_date', today)
        .order('session_date', { ascending: true })
        .limit(8);
      return (data || []) as SessionRow[];
    },
    enabled: !!user?.id,
  });

  const { data: stats } = useQuery({
    queryKey: ['procedures_clerk_stats', user?.id],
    queryFn: async () => {
      if (!user?.id) return { totalProcedures: 0, todaySessions: 0 };
      const [procRes, sessRes] = await Promise.all([
        supabase.from('case_procedures').select('id', { count: 'exact', head: true }),
        supabase.from('court_sessions').select('id', { count: 'exact', head: true }).eq('session_date', today),
      ]);
      return {
        totalProcedures: procRes.count ?? 0,
        todaySessions: sessRes.count ?? 0,
      };
    },
    enabled: !!user?.id,
  });

  const saveMutation = useMutation({
    mutationFn: async (data: ProcedureForm & { id?: string }) => {
      const payload = {
        case_id: data.case_id,
        action_type: data.action_type,
        action_date: data.action_date || null,
        decision: data.decision || null,
        next_session_date: data.next_session_date || null,
        office_id: officeId,
        source: 'manual' as const,
        is_manual: true,
      };

      if (data.id) {
        const { error } = await supabase
          .from('case_procedures')
          .update(payload)
          .eq('id', data.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from('case_procedures')
          .insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['procedures_clerk_procedures'] });
      queryClient.invalidateQueries({ queryKey: ['procedures_clerk_stats'] });
      setDialogOpen(false);
      setEditingId(null);
      setForm(emptyForm);
      toast({ title: editingId ? 'تم تحديث الإجراء' : 'تم إضافة الإجراء بنجاح' });
    },
    onError: (error: Error) => {
      toast({ title: 'خطأ', description: error.message, variant: 'destructive' });
    },
  });

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setDialogOpen(true);
  };

  const openEdit = (p: ProcedureRow) => {
    setEditingId(p.id);
    setForm({
      case_id: p.case_id,
      action_type: p.action_type,
      action_date: p.action_date || '',
      decision: p.decision || '',
      next_session_date: p.next_session_date || '',
    });
    setDialogOpen(true);
  };

  const handleSubmit = () => {
    if (!form.case_id || !form.action_type) {
      toast({ title: 'يرجى ملء الحقول المطلوبة', variant: 'destructive' });
      return;
    }
    saveMutation.mutate(editingId ? { ...form, id: editingId } : form);
  };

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
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
            <ClipboardList className="h-5 w-5 text-orange-500" />
            لوحة كاتب الإجراءات
          </h2>
          <p className="text-sm text-muted-foreground">متابعة الإجراءات والجلسات</p>
        </div>
        <Button size="sm" onClick={openCreate} className="gap-1.5">
          <Plus className="h-3.5 w-3.5" />
          إجراء جديد
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="p-4 rounded-xl border bg-orange-50 dark:bg-orange-950/50 border-orange-100 dark:border-orange-900/50">
          <p className="text-3xl font-black text-foreground">{stats?.totalProcedures ?? 0}</p>
          <p className="text-xs text-muted-foreground">إجراء مسجّل</p>
        </div>
        <div className="p-4 rounded-xl border bg-blue-50 dark:bg-blue-950/50 border-blue-100 dark:border-blue-900/50">
          <p className="text-3xl font-black text-foreground">{stats?.todaySessions ?? 0}</p>
          <p className="text-xs text-muted-foreground">جلسة اليوم</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <ListChecks className="h-4 w-4 text-orange-500" />
              آخر الإجراءات
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs h-7 px-2 gap-1" onClick={openCreate}>
              <Plus className="h-3 w-3" /> إضافة
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {proceduresLoading ? (
              <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
            ) : recentProcedures.length === 0 ? (
              <div className="text-center py-8">
                <p className="text-muted-foreground text-sm mb-3">لا توجد إجراءات مسجّلة</p>
                <Button size="sm" variant="outline" onClick={openCreate} className="gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  أضف أول إجراء
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                {recentProcedures.map((p: ProcedureRow) => (
                  <div key={p.id} className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 transition-all group">
                    <div className="h-9 w-9 rounded-xl bg-orange-50 dark:bg-orange-950/40 flex items-center justify-center shrink-0 border border-orange-100 dark:border-orange-900/40">
                      <ClipboardList className="h-3.5 w-3.5 text-orange-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{p.action_type}</p>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {p.cases?.title || p.cases?.case_number || '—'} {p.action_date && `· ${p.action_date}`}
                      </p>
                    </div>
                    {p.decision && (
                      <Badge variant="outline" className="text-[10px] shrink-0">{p.decision}</Badge>
                    )}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 w-7 p-0 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                      onClick={() => openEdit(p)}
                    >
                      <Pencil className="h-3 w-3" />
                    </Button>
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
              <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
            ) : upcomingSessions.length === 0 ? (
              <p className="text-center text-muted-foreground py-8 text-sm">لا توجد جلسات قادمة</p>
            ) : (
              <div className="space-y-2">
                {upcomingSessions.map((s: SessionRow) => {
                  const label = getSessionLabel(s.session_date);
                  const day = new Date(s.session_date + 'T00:00:00');
                  return (
                    <div key={s.id} className="flex items-center gap-3 p-2.5 rounded-xl border border-border/60 hover:bg-accent/40 transition-all">
                      <div className="shrink-0 h-10 w-10 rounded-xl bg-muted/60 flex flex-col items-center justify-center border border-border/60">
                        <span className="text-sm font-black text-foreground leading-none">{day.getDate()}</span>
                        <span className="text-[9px] text-muted-foreground">{day.toLocaleDateString('ar-MA', { month: 'short' })}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{s.cases?.clients?.full_name || s.cases?.title}</p>
                        <p className="text-[10px] text-muted-foreground truncate">{s.cases?.court} {s.session_time && `· ${s.session_time}`}</p>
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

      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate('/dashboard/court-sessions')}>
        <CalendarDays className="h-3.5 w-3.5" />
        يومية الجلسات
      </Button>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>{editingId ? 'تعديل الإجراء' : 'إضافة إجراء جديد'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="proc-case">الملف *</Label>
              <select
                id="proc-case"
                className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                value={form.case_id}
                onChange={(e) => setForm(prev => ({ ...prev, case_id: e.target.value }))}
              >
                <option value="">اختر الملف…</option>
                {cases.map((c: CaseOption) => (
                  <option key={c.id} value={c.id}>
                    {c.title} {c.case_number ? `(${c.case_number})` : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="proc-type">نوع الإجراء *</Label>
              <Input
                id="proc-type"
                placeholder="مثال: تقديم مذكرة، طلب تأجيل…"
                value={form.action_type}
                onChange={(e) => setForm(prev => ({ ...prev, action_type: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="proc-date">تاريخ الإجراء</Label>
                <Input
                  id="proc-date"
                  type="date"
                  value={form.action_date}
                  onChange={(e) => setForm(prev => ({ ...prev, action_date: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="proc-next">الجلسة القادمة</Label>
                <Input
                  id="proc-next"
                  type="date"
                  value={form.next_session_date}
                  onChange={(e) => setForm(prev => ({ ...prev, next_session_date: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="proc-decision">القرار / الملاحظات</Label>
              <Input
                id="proc-decision"
                placeholder="القرار أو ملاحظات…"
                value={form.decision}
                onChange={(e) => setForm(prev => ({ ...prev, decision: e.target.value }))}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <DialogClose asChild>
              <Button variant="outline" size="sm">إلغاء</Button>
            </DialogClose>
            <Button size="sm" onClick={handleSubmit} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'جاري الحفظ…' : editingId ? 'تحديث' : 'إضافة'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ProceduresClerkDashboard;
