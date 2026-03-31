import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { apiGet } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import {
  Plus, ListTodo, Kanban, Filter, CheckCircle2, Clock,
  AlertTriangle, Circle, ChevronLeft, MoreHorizontal,
  Calendar, User, FolderOpen, Flag, Trash2, Edit3,
  Zap, Settings2, MessageSquare,
} from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { ar } from 'date-fns/locale';

const API_BASE = '/api/tasks';

async function getAuthHeaders() {
  const { data: { session } } = await supabase.auth.getSession();
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${session?.access_token || ''}`,
  };
}

async function fetchTasks(filters: Record<string, string> = {}) {
  const headers = await getAuthHeaders();
  const params = new URLSearchParams(filters);
  const res = await fetch(`${API_BASE}?${params}`, { headers });
  const data = await res.json();
  return data.tasks || [];
}

async function fetchStats() {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/stats`, { headers });
  return res.json();
}

async function fetchTeamMembers() {
  const headers = await getAuthHeaders();
  const res = await fetch(`${API_BASE}/team-members`, { headers });
  const data = await res.json();
  return data.members || [];
}

async function fetchCases() {
  try {
    const res = await apiGet<{ data: { id: string; title: string; case_number: string }[] }>(
      '/api/crud/cases?status=active&limit=100'
    );
    return res?.data || [];
  } catch {
    return [];
  }
}

const priorityConfig: Record<string, { label: string; color: string; icon: typeof Flag }> = {
  urgent: { label: 'عاجل', color: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400', icon: Flag },
  high: { label: 'مرتفع', color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400', icon: Flag },
  medium: { label: 'متوسط', color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400', icon: Flag },
  low: { label: 'منخفض', color: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400', icon: Flag },
};

const statusConfig: Record<string, { label: string; color: string; icon: typeof Circle }> = {
  new: { label: 'جديدة', color: 'bg-blue-500', icon: Circle },
  in_progress: { label: 'قيد التنفيذ', color: 'bg-amber-500', icon: Clock },
  completed: { label: 'مكتملة', color: 'bg-emerald-500', icon: CheckCircle2 },
  overdue: { label: 'متأخرة', color: 'bg-red-500', icon: AlertTriangle },
  cancelled: { label: 'ملغاة', color: 'bg-slate-400', icon: Circle },
};

const kanbanColumns = [
  { key: 'new', label: 'جديدة', color: 'border-blue-500' },
  { key: 'in_progress', label: 'قيد التنفيذ', color: 'border-amber-500' },
  { key: 'completed', label: 'مكتملة', color: 'border-emerald-500' },
  { key: 'overdue', label: 'متأخرة', color: 'border-red-500' },
];

const roleLabels: Record<string, string> = {
  director: 'مدير',
  partner: 'شريك',
  clerk: 'كاتب إجراءات',
  content_writer: 'محرر',
};

const Tasks = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');
  const [filterAssignee, setFilterAssignee] = useState('all');
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [editingTask, setEditingTask] = useState<any>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formAssignedTo, setFormAssignedTo] = useState('');
  const [formCaseId, setFormCaseId] = useState('');
  const [formDueDate, setFormDueDate] = useState('');
  const [formPriority, setFormPriority] = useState('medium');

  const { data: allTasks = [], isLoading } = useQuery({
    queryKey: ['tasks', filterStatus, filterPriority, filterAssignee],
    queryFn: () => {
      const filters: Record<string, string> = {};
      if (filterStatus !== 'all') filters.status = filterStatus;
      if (filterPriority !== 'all') filters.priority = filterPriority;
      if (filterAssignee !== 'all') filters.assigned_to = filterAssignee;
      return fetchTasks(filters);
    },
    staleTime: 30_000,
  });

  const { data: stats } = useQuery({
    queryKey: ['task-stats'],
    queryFn: fetchStats,
    staleTime: 60_000,
  });

  const { data: teamMembers = [] } = useQuery({
    queryKey: ['team-members'],
    queryFn: fetchTeamMembers,
    staleTime: 5 * 60_000,
  });

  const { data: casesList = [] } = useQuery({
    queryKey: ['active-cases-list'],
    queryFn: fetchCases,
    staleTime: 5 * 60_000,
  });

  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      const headers = await getAuthHeaders();
      const res = await fetch(API_BASE, { method: 'POST', headers, body: JSON.stringify(data) });
      if (!res.ok) throw new Error('Failed to create task');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['task-stats'] });
      setShowCreateDialog(false);
      resetForm();
      toast({ title: 'تم إنشاء المهمة بنجاح' });
    },
    onError: () => toast({ title: 'خطأ في إنشاء المهمة', variant: 'destructive' }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...data }: any) => {
      const headers = await getAuthHeaders();
      const res = await fetch(`${API_BASE}/${id}`, { method: 'PUT', headers, body: JSON.stringify(data) });
      if (!res.ok) throw new Error('Failed to update task');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['task-stats'] });
      setEditingTask(null);
      resetForm();
      toast({ title: 'تم تحديث المهمة' });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const headers = await getAuthHeaders();
      await fetch(`${API_BASE}/${id}`, { method: 'DELETE', headers });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['task-stats'] });
      toast({ title: 'تم حذف المهمة' });
    },
  });

  function resetForm() {
    setFormTitle('');
    setFormDescription('');
    setFormAssignedTo('');
    setFormCaseId('');
    setFormDueDate('');
    setFormPriority('medium');
  }

  function openEditDialog(task: any) {
    setEditingTask(task);
    setFormTitle(task.title);
    setFormDescription(task.description || '');
    setFormAssignedTo(task.assigned_to || '');
    setFormCaseId(task.case_id || '');
    setFormDueDate(task.due_date || '');
    setFormPriority(task.priority || 'medium');
  }

  function handleSubmit() {
    if (!formTitle.trim()) return;
    const payload = {
      title: formTitle.trim(),
      description: formDescription.trim() || null,
      assigned_to: (formAssignedTo && formAssignedTo !== 'none') ? formAssignedTo : null,
      case_id: (formCaseId && formCaseId !== 'none') ? formCaseId : null,
      due_date: formDueDate || null,
      priority: formPriority,
    };

    if (editingTask) {
      updateMutation.mutate({ id: editingTask.id, ...payload });
    } else {
      createMutation.mutate(payload);
    }
  }

  function handleStatusChange(taskId: string, newStatus: string) {
    updateMutation.mutate({ id: taskId, status: newStatus });
  }

  function getMemberName(userId: string | null) {
    if (!userId) return 'غير مسند';
    const member = teamMembers.find((m: any) => m.user_id === userId);
    return member?.full_name || 'مستخدم';
  }

  function getDueDateInfo(dueDate: string | null) {
    if (!dueDate) return null;
    const days = differenceInDays(new Date(dueDate), new Date());
    if (days < 0) return { text: `متأخر ${Math.abs(days)} يوم`, cls: 'text-red-600 dark:text-red-400' };
    if (days === 0) return { text: 'اليوم', cls: 'text-amber-600 dark:text-amber-400' };
    if (days === 1) return { text: 'غداً', cls: 'text-amber-500' };
    if (days <= 3) return { text: `${days} أيام`, cls: 'text-orange-500' };
    return { text: `${days} يوم`, cls: 'text-muted-foreground' };
  }

  const TaskCard = ({ task }: { task: any }) => {
    const pri = priorityConfig[task.priority] || priorityConfig.medium;
    const st = statusConfig[task.status] || statusConfig.new;
    const dueDateInfo = getDueDateInfo(task.due_date);

    return (
      <div className="group p-3 rounded-xl border border-border/60 bg-card hover:border-border hover:shadow-sm transition-all">
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">{task.title}</p>
            {task.description && (
              <p className="text-[11px] text-muted-foreground mt-1 line-clamp-2">{task.description}</p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => openEditDialog(task)}
              className="h-6 w-6 flex items-center justify-center rounded-md hover:bg-accent opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <Edit3 className="h-3 w-3 text-muted-foreground" />
            </button>
            <button
              onClick={() => deleteMutation.mutate(task.id)}
              className="h-6 w-6 flex items-center justify-center rounded-md hover:bg-red-100 dark:hover:bg-red-900/30 opacity-0 group-hover:opacity-100 transition-opacity"
            >
              <Trash2 className="h-3 w-3 text-red-500" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
          <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-md', pri.color)}>
            {pri.label}
          </span>
          {task.is_automated && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400 flex items-center gap-0.5">
              <Zap className="h-2.5 w-2.5" /> تلقائي
            </span>
          )}
        </div>

        <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-border/40">
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <User className="h-3 w-3" />
              {getMemberName(task.assigned_to)}
            </span>
          </div>
          {dueDateInfo && (
            <span className={cn('text-[10px] font-medium flex items-center gap-1', dueDateInfo.cls)}>
              <Calendar className="h-3 w-3" />
              {dueDateInfo.text}
            </span>
          )}
        </div>

        {view === 'kanban' && task.status !== 'completed' && task.status !== 'cancelled' && (
          <div className="flex gap-1 mt-2">
            {task.status === 'new' && (
              <Button size="sm" variant="outline" className="h-6 text-[10px] px-2"
                onClick={() => handleStatusChange(task.id, 'in_progress')}>
                بدء التنفيذ
              </Button>
            )}
            {(task.status === 'in_progress' || task.status === 'overdue') && (
              <Button size="sm" variant="outline" className="h-6 text-[10px] px-2 text-emerald-600"
                onClick={() => handleStatusChange(task.id, 'completed')}>
                <CheckCircle2 className="h-3 w-3 mr-1" /> إكمال
              </Button>
            )}
          </div>
        )}
      </div>
    );
  };

  const TaskFormDialog = () => (
    <Dialog
      open={showCreateDialog || !!editingTask}
      onOpenChange={(open) => {
        if (!open) { setShowCreateDialog(false); setEditingTask(null); resetForm(); }
      }}
    >
      <DialogContent className="sm:max-w-lg" dir="rtl">
        <DialogHeader>
          <DialogTitle>{editingTask ? 'تعديل المهمة' : 'إنشاء مهمة جديدة'}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">عنوان المهمة *</label>
            <Input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="مثال: تحضير المذكرة الجوابية" />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">الوصف</label>
            <Textarea value={formDescription} onChange={(e) => setFormDescription(e.target.value)} placeholder="تفاصيل المهمة..." rows={3} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">المسند إليه</label>
              <Select value={formAssignedTo} onValueChange={setFormAssignedTo}>
                <SelectTrigger><SelectValue placeholder="اختر عضو الفريق" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">بدون إسناد</SelectItem>
                  {teamMembers.map((m: any) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {m.full_name || 'مستخدم'} {m.role ? `(${roleLabels[m.role] || m.role})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">الأولوية</label>
              <Select value={formPriority} onValueChange={setFormPriority}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">منخفض</SelectItem>
                  <SelectItem value="medium">متوسط</SelectItem>
                  <SelectItem value="high">مرتفع</SelectItem>
                  <SelectItem value="urgent">عاجل</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">الملف القضائي</label>
              <Select value={formCaseId} onValueChange={setFormCaseId}>
                <SelectTrigger><SelectValue placeholder="ربط بملف" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">بدون ملف</SelectItem>
                  {casesList.map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title} {c.case_number ? `(${c.case_number})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">الموعد النهائي</label>
              <Input type="date" value={formDueDate} onChange={(e) => setFormDueDate(e.target.value)} />
            </div>
          </div>

          {editingTask && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">الحالة</label>
              <Select value={editingTask?.status} onValueChange={(val) => setEditingTask({ ...editingTask, status: val })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">جديدة</SelectItem>
                  <SelectItem value="in_progress">قيد التنفيذ</SelectItem>
                  <SelectItem value="completed">مكتملة</SelectItem>
                  <SelectItem value="overdue">متأخرة</SelectItem>
                  <SelectItem value="cancelled">ملغاة</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2">
          <DialogClose asChild>
            <Button variant="outline">إلغاء</Button>
          </DialogClose>
          <Button onClick={() => {
            if (editingTask) {
              handleSubmit();
              if (editingTask.status !== allTasks.find((t: any) => t.id === editingTask.id)?.status) {
                handleStatusChange(editingTask.id, editingTask.status);
              }
            } else {
              handleSubmit();
            }
          }} disabled={!formTitle.trim()}>
            {editingTask ? 'حفظ التعديلات' : 'إنشاء المهمة'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return (
    <div className="space-y-5" dir="rtl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <ListTodo className="h-5 w-5 text-primary" />
            إدارة المهام
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">توزيع وتتبع مهام الفريق</p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex bg-muted rounded-lg p-0.5">
            <button
              onClick={() => setView('kanban')}
              className={cn('px-2.5 py-1 rounded-md text-xs font-medium transition-colors', view === 'kanban' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground')}
            >
              <Kanban className="h-3.5 w-3.5 inline-block ml-1" /> Kanban
            </button>
            <button
              onClick={() => setView('list')}
              className={cn('px-2.5 py-1 rounded-md text-xs font-medium transition-colors', view === 'list' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground')}
            >
              <ListTodo className="h-3.5 w-3.5 inline-block ml-1" /> قائمة
            </button>
          </div>
          <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={() => { resetForm(); setShowCreateDialog(true); }}>
            <Plus className="h-3.5 w-3.5" /> مهمة جديدة
          </Button>
        </div>
      </div>

      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {[
            { label: 'الكل', count: stats.total, color: 'text-foreground' },
            { label: 'جديدة', count: stats.new, color: 'text-blue-600' },
            { label: 'قيد التنفيذ', count: stats.in_progress, color: 'text-amber-600' },
            { label: 'مكتملة', count: stats.completed, color: 'text-emerald-600' },
            { label: 'متأخرة', count: stats.overdue, color: 'text-red-600' },
          ].map((s, i) => (
            <div key={i} className="flex items-center gap-2 p-2.5 rounded-xl border border-border/60 bg-card">
              <p className={cn('text-lg font-black tabular-nums', s.color)}>{s.count}</p>
              <p className="text-[11px] text-muted-foreground">{s.label}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-auto h-8 text-xs gap-1">
            <Filter className="h-3 w-3" />
            <SelectValue placeholder="الحالة" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الحالات</SelectItem>
            <SelectItem value="new">جديدة</SelectItem>
            <SelectItem value="in_progress">قيد التنفيذ</SelectItem>
            <SelectItem value="completed">مكتملة</SelectItem>
            <SelectItem value="overdue">متأخرة</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterPriority} onValueChange={setFilterPriority}>
          <SelectTrigger className="w-auto h-8 text-xs">
            <SelectValue placeholder="الأولوية" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الأولويات</SelectItem>
            <SelectItem value="urgent">عاجل</SelectItem>
            <SelectItem value="high">مرتفع</SelectItem>
            <SelectItem value="medium">متوسط</SelectItem>
            <SelectItem value="low">منخفض</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterAssignee} onValueChange={setFilterAssignee}>
          <SelectTrigger className="w-auto h-8 text-xs">
            <SelectValue placeholder="المسند إليه" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">كل الفريق</SelectItem>
            {teamMembers.map((m: any) => (
              <SelectItem key={m.user_id} value={m.user_id}>
                {m.full_name || 'مستخدم'}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[...Array(5)].map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
        </div>
      ) : view === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {kanbanColumns.map((col) => {
            const colTasks = allTasks.filter((t: any) => t.status === col.key);
            return (
              <div key={col.key} className="space-y-2">
                <div className={cn('flex items-center justify-between px-2 py-1.5 rounded-lg border-t-2', col.color)}>
                  <span className="text-xs font-bold text-foreground">{col.label}</span>
                  <Badge variant="secondary" className="h-5 text-[10px]">{colTasks.length}</Badge>
                </div>
                <div className="space-y-2 min-h-[100px]">
                  {colTasks.map((task: any) => (
                    <TaskCard key={task.id} task={task} />
                  ))}
                  {colTasks.length === 0 && (
                    <div className="flex items-center justify-center h-20 text-[11px] text-muted-foreground/50 border border-dashed border-border/40 rounded-xl">
                      لا توجد مهام
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Card className="border-border/60">
          <CardContent className="p-0">
            <div className="divide-y divide-border/60">
              {allTasks.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center gap-3">
                  <ListTodo className="h-8 w-8 text-muted-foreground/30" />
                  <p className="text-sm text-muted-foreground">لا توجد مهام</p>
                  <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => { resetForm(); setShowCreateDialog(true); }}>
                    <Plus className="h-3.5 w-3.5" /> إنشاء مهمة
                  </Button>
                </div>
              ) : (
                allTasks.map((task: any) => {
                  const pri = priorityConfig[task.priority] || priorityConfig.medium;
                  const st = statusConfig[task.status] || statusConfig.new;
                  const dueDateInfo = getDueDateInfo(task.due_date);

                  return (
                    <div key={task.id} className="group flex items-center gap-3 px-4 py-3 hover:bg-accent/30 transition-colors">
                      <div className={cn('h-2 w-2 rounded-full shrink-0', st.color)} />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground truncate">{task.title}</p>
                        <div className="flex items-center gap-2 mt-0.5 text-[11px] text-muted-foreground">
                          <span className="flex items-center gap-1"><User className="h-3 w-3" />{getMemberName(task.assigned_to)}</span>
                          {task.due_date && dueDateInfo && (
                            <span className={cn('flex items-center gap-1', dueDateInfo.cls)}>
                              <Calendar className="h-3 w-3" />{dueDateInfo.text}
                            </span>
                          )}
                          {task.is_automated && (
                            <span className="flex items-center gap-0.5 text-purple-500"><Zap className="h-3 w-3" />تلقائي</span>
                          )}
                        </div>
                      </div>
                      <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0', pri.color)}>
                        {pri.label}
                      </span>
                      <Badge variant="outline" className="text-[10px] shrink-0">{st.label}</Badge>
                      <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                        {task.status !== 'completed' && task.status !== 'cancelled' && (
                          <Button size="sm" variant="ghost" className="h-6 w-6 p-0"
                            onClick={() => handleStatusChange(task.id, task.status === 'new' ? 'in_progress' : 'completed')}>
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => openEditDialog(task)}>
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="ghost" className="h-6 w-6 p-0" onClick={() => deleteMutation.mutate(task.id)}>
                          <Trash2 className="h-3.5 w-3.5 text-red-500" />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      )}

      <TaskFormDialog />
    </div>
  );
};

export default Tasks;
