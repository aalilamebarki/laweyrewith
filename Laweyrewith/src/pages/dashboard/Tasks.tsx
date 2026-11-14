import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { displayCaseNumber } from '@/lib/formatters';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
  Zap, Settings2, MessageSquare, Pencil,
} from 'lucide-react';
import { format, differenceInDays } from 'date-fns';
import { fr } from 'date-fns/locale/fr';
import { getAuthToken } from '@/lib/authClient';

const API_BASE = '/api/tasks';

function getAuthHeaders() {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${getAuthToken() || ''}`,
  };
}

async function fetchTasks(filters: Record<string, string> = {}) {
  const headers = getAuthHeaders();
  const params = new URLSearchParams(filters);
  const res = await fetch(`${API_BASE}?${params}`, { headers });
  const data = await res.json();
  return data.tasks || [];
}

async function fetchStats() {
  const headers = getAuthHeaders();
  const res = await fetch(`${API_BASE}/stats`, { headers });
  return res.json();
}

async function fetchTeamMembers() {
  const headers = getAuthHeaders();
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

function getPriorityConfig(t: (k: string, f?: string) => string): Record<string, { label: string; color: string; icon: typeof Flag }> {
  return {
    urgent: { label: t('عاجل', 'Urgent'), color: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400', icon: Flag },
    high: { label: t('مرتفعة', 'Haute'), color: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400', icon: Flag },
    medium: { label: t('متوسطة', 'Moyenne'), color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400', icon: Flag },
    low: { label: t('منخفضة', 'Basse'), color: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400', icon: Flag },
  };
}

function getStatusConfig(t: (k: string, f?: string) => string): Record<string, { label: string; color: string; icon: typeof Circle }> {
  return {
    new: { label: t('جديدة', 'Nouvelle'), color: 'bg-blue-500', icon: Circle },
    in_progress: { label: t('قيد التنفيذ', 'En cours'), color: 'bg-amber-500', icon: Clock },
    completed: { label: t('مكتملة', 'Terminée'), color: 'bg-emerald-500', icon: CheckCircle2 },
    overdue: { label: t('متأخرة', 'En retard'), color: 'bg-red-500', icon: AlertTriangle },
    cancelled: { label: t('ملغاة', 'Annulée'), color: 'bg-slate-400', icon: Circle },
  };
}

function getKanbanColumns(t: (k: string, f?: string) => string) {
  return [
    { key: 'new', label: t('جديدة', 'Nouvelle'), color: 'border-blue-500' },
    { key: 'in_progress', label: t('قيد التنفيذ', 'En cours'), color: 'border-amber-500' },
    { key: 'completed', label: t('مكتملة', 'Terminée'), color: 'border-emerald-500' },
    { key: 'overdue', label: t('متأخرة', 'En retard'), color: 'border-red-500' },
  ];
}

function getRoleLabels(t: (k: string, f?: string) => string): Record<string, string> {
  return {
    director: t('مدير', 'Directeur'),
    partner: t('شريك', 'Associé'),
    clerk: t('كاتب ضبط', 'Greffier'),
    content_writer: t('محرر', 'Rédacteur'),
  };
}

async function fetchAutomationRules() {
  const headers = getAuthHeaders();
  const res = await fetch(`${API_BASE}/automation-rules`, { headers });
  const data = await res.json();
  return data.rules || [];
}

function getTriggerEvents(t: (k: string, f?: string) => string): { value: string; label: string }[] {
  return [
    { value: 'session_added',        label: t('إضافة جلسة', 'Ajout d\'une audience') },
    { value: 'case_created',         label: t('إنشاء ملف', 'Création d\'un dossier') },
    { value: 'deadline_approaching', label: t('اقتراب الأجل', 'Échéance approchante') },
    { value: 'judgment_received',    label: t('صدور حكم', 'Jugement rendu') },
    { value: 'document_uploaded',    label: t('رفع مستند', 'Document téléversé') },
    { value: 'payment_received',     label: t('استلام دفعة', 'Paiement reçu') },
  ];
}

const Tasks = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t, lang } = useLanguage();
  const priorityConfig = getPriorityConfig(t);
  const statusConfig = getStatusConfig(t);
  const kanbanColumns = getKanbanColumns(t);
  const roleLabels = getRoleLabels(t);
  const TRIGGER_EVENTS = getTriggerEvents(t);
  const queryClient = useQueryClient();
  const [mainTab, setMainTab] = useState<'tasks' | 'automation'>('tasks');
  const [view, setView] = useState<'kanban' | 'list'>('kanban');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterPriority, setFilterPriority] = useState('all');
  const [filterAssignee, setFilterAssignee] = useState('all');
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [editingTask, setEditingTask] = useState<any>(null);

  const [showRuleDialog, setShowRuleDialog] = useState(false);
  const [editingRule, setEditingRule] = useState<any>(null);
  const [ruleName, setRuleName] = useState('');
  const [ruleTrigger, setRuleTrigger] = useState('session_added');
  const [ruleTitleTpl, setRuleTitleTpl] = useState('');
  const [ruleDescTpl, setRuleDescTpl] = useState('');
  const [ruleRole, setRuleRole] = useState('clerk');
  const [rulePriority, setRulePriority] = useState('medium');
  const [ruleDueDays, setRuleDueDays] = useState('3');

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
      const headers = getAuthHeaders();
      const res = await fetch(API_BASE, { method: 'POST', headers, body: JSON.stringify(data) });
      if (!res.ok) throw new Error('Failed to create task');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['task-stats'] });
      setShowCreateDialog(false);
      resetForm();
      toast({ title: t('تم إنشاء المهمة بنجاح', 'Tâche créée avec succès') });
    },
    onError: () => toast({ title: t('خطأ في إنشاء المهمة', 'Erreur lors de la création de la tâche'), variant: 'destructive' }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...data }: any) => {
      const headers = getAuthHeaders();
      const res = await fetch(`${API_BASE}/${id}`, { method: 'PUT', headers, body: JSON.stringify(data) });
      if (!res.ok) throw new Error('Failed to update task');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['task-stats'] });
      setEditingTask(null);
      resetForm();
      toast({ title: t('تم تحديث المهمة', 'Tâche mise à jour') });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const headers = getAuthHeaders();
      await fetch(`${API_BASE}/${id}`, { method: 'DELETE', headers });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['task-stats'] });
      toast({ title: t('تم حذف المهمة', 'Tâche supprimée') });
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

  const { data: automationRules = [], isLoading: rulesLoading } = useQuery({
    queryKey: ['automation-rules'],
    queryFn: fetchAutomationRules,
    staleTime: 2 * 60_000,
  });

  function resetRuleForm() {
    setRuleName(''); setRuleTrigger('session_added'); setRuleTitleTpl('');
    setRuleDescTpl(''); setRuleRole('clerk'); setRulePriority('medium'); setRuleDueDays('3');
    setEditingRule(null);
  }

  function openRuleEdit(rule: any) {
    setEditingRule(rule);
    setRuleName(rule.name);
    setRuleTrigger(rule.trigger_event);
    setRuleTitleTpl(rule.task_title_template);
    setRuleDescTpl(rule.task_description_template || '');
    setRuleRole(rule.assign_to_role || 'clerk');
    setRulePriority(rule.priority || 'medium');
    setRuleDueDays(String(rule.due_days || 3));
    setShowRuleDialog(true);
  }

  const createRuleMutation = useMutation({
    mutationFn: async (data: any) => {
      const headers = getAuthHeaders();
      const res = await fetch(`${API_BASE}/automation-rules`, { method: 'POST', headers, body: JSON.stringify(data) });
      if (!res.ok) throw new Error('Échec de la création de la règle');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
      setShowRuleDialog(false);
      resetRuleForm();
      toast({ title: t('تم إنشاء قاعدة الأتمتة', 'Règle d\'automatisation créée') });
    },
    onError: (e: any) => toast({ title: t('خطأ', 'Erreur'), description: e.message, variant: 'destructive' }),
  });

  const updateRuleMutation = useMutation({
    mutationFn: async ({ id, ...data }: any) => {
      const headers = getAuthHeaders();
      const res = await fetch(`${API_BASE}/automation-rules/${id}`, { method: 'PUT', headers, body: JSON.stringify(data) });
      if (!res.ok) throw new Error('Échec de la mise à jour');
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
      setShowRuleDialog(false);
      resetRuleForm();
      toast({ title: t('تم تحديث القاعدة', 'Règle mise à jour') });
    },
    onError: (e: any) => toast({ title: t('خطأ', 'Erreur'), description: e.message, variant: 'destructive' }),
  });

  const deleteRuleMutation = useMutation({
    mutationFn: async (id: string) => {
      const headers = getAuthHeaders();
      await fetch(`${API_BASE}/automation-rules/${id}`, { method: 'DELETE', headers });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['automation-rules'] });
      toast({ title: t('تم حذف القاعدة', 'Règle supprimée') });
    },
  });

  function handleRuleSubmit() {
    if (!ruleName.trim() || !ruleTitleTpl.trim()) {
      toast({ title: t('يرجى ملء الحقول الإلزامية', 'Veuillez remplir les champs obligatoires'), variant: 'destructive' });
      return;
    }
    const payload = {
      name: ruleName.trim(),
      trigger_event: ruleTrigger,
      task_title_template: ruleTitleTpl.trim(),
      task_description_template: ruleDescTpl.trim() || null,
      assign_to_role: ruleRole,
      priority: rulePriority,
      due_days: parseInt(ruleDueDays) || 3,
    };
    if (editingRule) {
      updateRuleMutation.mutate({ id: editingRule.id, ...payload });
    } else {
      createRuleMutation.mutate(payload);
    }
  }

  function getMemberName(userId: string | null) {
    if (!userId) return t('غير مسند', 'Non attribué');
    const member = teamMembers.find((m: any) => m.user_id === userId);
    return member?.full_name || t('مستخدم', 'Utilisateur');
  }

  function getDueDateInfo(dueDate: string | null) {
    if (!dueDate) return null;
    const days = differenceInDays(new Date(dueDate), new Date());
    if (days < 0) return { text: lang === 'ar' ? `متأخر بـ ${Math.abs(days)} يوم` : `En retard de ${Math.abs(days)} jour(s)`, cls: 'text-red-600 dark:text-red-400' };
    if (days === 0) return { text: t('اليوم', 'Aujourd\'hui'), cls: 'text-amber-600 dark:text-amber-400' };
    if (days === 1) return { text: t('غدا', 'Demain'), cls: 'text-amber-500' };
    if (days <= 3) return { text: lang === 'ar' ? `${days} أيام` : `${days} jours`, cls: 'text-orange-500' };
    return { text: lang === 'ar' ? `${days} يوم` : `${days} jours`, cls: 'text-muted-foreground' };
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
              <Zap className="h-2.5 w-2.5" /> {t('آلية', 'Automatique')}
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
                {t('بدء', 'Démarrer')}
              </Button>
            )}
            {(task.status === 'in_progress' || task.status === 'overdue') && (
              <Button size="sm" variant="outline" className="h-6 text-[10px] px-2 text-emerald-600"
                onClick={() => handleStatusChange(task.id, 'completed')}>
                <CheckCircle2 className="h-3 w-3 me-1" /> {t('إنهاء', 'Terminer')}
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
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editingTask ? t('تعديل المهمة', 'Modifier la tâche') : t('إنشاء مهمة جديدة', 'Créer une nouvelle tâche')}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4 py-2">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('عنوان المهمة *', 'Titre de la tâche *')}</label>
            <Input value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder={t('مثال: تحضير المذكرة الجوابية', 'Ex : Préparer le mémoire en réponse')} />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('الوصف', 'Description')}</label>
            <Textarea value={formDescription} onChange={(e) => setFormDescription(e.target.value)} placeholder={t('تفاصيل المهمة...', 'Détails de la tâche...')} rows={3} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('مسندة إلى', 'Attribuée à')}</label>
              <Select value={formAssignedTo} onValueChange={setFormAssignedTo}>
                <SelectTrigger><SelectValue placeholder={t('اختيار عضو', 'Choisir un membre')} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('غير مسندة', 'Non attribuée')}</SelectItem>
                  {teamMembers.map((m: any) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {m.full_name || t('مستخدم', 'Utilisateur')} {m.role ? `(${roleLabels[m.role] || m.role})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('الأولوية', 'Priorité')}</label>
              <Select value={formPriority} onValueChange={setFormPriority}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">{t('منخفضة', 'Basse')}</SelectItem>
                  <SelectItem value="medium">{t('متوسطة', 'Moyenne')}</SelectItem>
                  <SelectItem value="high">{t('مرتفعة', 'Haute')}</SelectItem>
                  <SelectItem value="urgent">{t('عاجل', 'Urgent')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('الملف القضائي', 'Dossier judiciaire')}</label>
              <Select value={formCaseId} onValueChange={setFormCaseId}>
                <SelectTrigger><SelectValue placeholder={t('ربط بملف', 'Lier à un dossier')} /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">{t('بدون ملف', 'Sans dossier')}</SelectItem>
                  {casesList.map((c: any) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title} {c.case_number ? <span className="case-number-ltr">({displayCaseNumber(c.case_number, lang)})</span> : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('الأجل', 'Échéance')}</label>
              <Input type="date" value={formDueDate} onChange={(e) => setFormDueDate(e.target.value)} />
            </div>
          </div>

          {editingTask && (
            <div>
              <label className="text-xs font-medium text-muted-foreground mb-1 block">{t('الحالة', 'Statut')}</label>
              <Select value={editingTask?.status} onValueChange={(val) => setEditingTask({ ...editingTask, status: val })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">{t('جديدة', 'Nouvelle')}</SelectItem>
                  <SelectItem value="in_progress">{t('قيد التنفيذ', 'En cours')}</SelectItem>
                  <SelectItem value="completed">{t('مكتملة', 'Terminée')}</SelectItem>
                  <SelectItem value="overdue">{t('متأخرة', 'En retard')}</SelectItem>
                  <SelectItem value="cancelled">{t('ملغاة', 'Annulée')}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter className="gap-2">
          <DialogClose asChild>
            <Button variant="outline">{t('إلغاء', 'Annuler')}</Button>
          </DialogClose>
          <Button onClick={() => {
            if (editingTask) {
              handleSubmit();
              if (editingTask.status !== allTasks.find((tk: any) => tk.id === editingTask.id)?.status) {
                handleStatusChange(editingTask.id, editingTask.status);
              }
            } else {
              handleSubmit();
            }
          }} disabled={!formTitle.trim()}>
            {editingTask ? t('حفظ', 'Enregistrer') : t('إنشاء المهمة', 'Créer la tâche')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return (
    <div className="space-y-5 page-enter">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <ListTodo className="h-5 w-5 text-primary" />
            {t('إدارة المهام', 'Gestion des tâches')}
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">{t('توزيع ومتابعة مهام الفريق وتكوين قواعد الأتمتة', 'Distribution et suivi des tâches d\'équipe et configuration des règles d\'automatisation')}</p>
        </div>
        {mainTab === 'tasks' ? (
          <div className="flex items-center gap-2">
            <div className="flex bg-muted rounded-lg p-0.5">
              <button
                onClick={() => setView('kanban')}
                className={cn('px-2.5 py-1 rounded-md text-xs font-medium transition-colors', view === 'kanban' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground')}
              >
                <Kanban className="h-3.5 w-3.5 inline-block me-1" /> {t('كانبان', 'Kanban')}
              </button>
              <button
                onClick={() => setView('list')}
                className={cn('px-2.5 py-1 rounded-md text-xs font-medium transition-colors', view === 'list' ? 'bg-background shadow-sm text-foreground' : 'text-muted-foreground')}
              >
                <ListTodo className="h-3.5 w-3.5 inline-block me-1" /> {t('قائمة', 'Liste')}
              </button>
            </div>
            <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={() => { resetForm(); setShowCreateDialog(true); }}>
              <Plus className="h-3.5 w-3.5" /> {t('مهمة جديدة', 'Nouvelle tâche')}
            </Button>
          </div>
        ) : (
          <Button size="sm" className="gap-1.5 h-8 text-xs" onClick={() => { resetRuleForm(); setShowRuleDialog(true); }}>
            <Plus className="h-3.5 w-3.5" /> {t('قاعدة جديدة', 'Nouvelle règle')}
          </Button>
        )}
      </div>

      {/* Main Tabs */}
      <Tabs value={mainTab} onValueChange={(v) => setMainTab(v as 'tasks' | 'automation')}>
        <TabsList className="h-9">
          <TabsTrigger value="tasks" className="gap-1.5 text-xs">
            <ListTodo className="h-3.5 w-3.5" /> {t('المهام', 'Tâches')}
          </TabsTrigger>
          <TabsTrigger value="automation" className="gap-1.5 text-xs">
            <Zap className="h-3.5 w-3.5" /> {t('قواعد الأتمتة', 'Règles d\'automatisation')}
            {automationRules.length > 0 && (
              <Badge variant="secondary" className="h-4 px-1 text-[9px]">{automationRules.length}</Badge>
            )}
          </TabsTrigger>
        </TabsList>

        {/* ── Tasks Tab ── */}
        <TabsContent value="tasks" className="mt-4 space-y-4">
      

      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {[
            { label: t('الكل', 'Tout'), count: stats.total, color: 'text-foreground' },
            { label: t('جديدة', 'Nouvelles'), count: stats.new, color: 'text-blue-600' },
            { label: t('قيد التنفيذ', 'En cours'), count: stats.in_progress, color: 'text-amber-600' },
            { label: t('مكتملة', 'Terminées'), count: stats.completed, color: 'text-emerald-600' },
            { label: t('متأخرة', 'En retard'), count: stats.overdue, color: 'text-red-600' },
          ].map((s, i) => (
            <div key={i} className="p-2.5 rounded-xl border border-border/60 bg-card">
              <p className="text-[11px] text-muted-foreground">{s.label}</p>
              <p className={cn('text-lg font-black tabular-nums', s.color)}>{s.count}</p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Select value={filterStatus} onValueChange={setFilterStatus}>
          <SelectTrigger className="w-auto h-8 text-xs gap-1">
            <Filter className="h-3 w-3" />
            <SelectValue placeholder={t('الحالة', 'Statut')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('كل الحالات', 'Tous les statuts')}</SelectItem>
            <SelectItem value="new">{t('جديدة', 'Nouvelle')}</SelectItem>
            <SelectItem value="in_progress">{t('قيد التنفيذ', 'En cours')}</SelectItem>
            <SelectItem value="completed">{t('مكتملة', 'Terminée')}</SelectItem>
            <SelectItem value="overdue">{t('متأخرة', 'En retard')}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterPriority} onValueChange={setFilterPriority}>
          <SelectTrigger className="w-auto h-8 text-xs">
            <SelectValue placeholder={t('الأولوية', 'Priorité')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('كل الأولويات', 'Toutes les priorités')}</SelectItem>
            <SelectItem value="urgent">{t('عاجل', 'Urgent')}</SelectItem>
            <SelectItem value="high">{t('مرتفعة', 'Haute')}</SelectItem>
            <SelectItem value="medium">{t('متوسطة', 'Moyenne')}</SelectItem>
            <SelectItem value="low">{t('منخفضة', 'Basse')}</SelectItem>
          </SelectContent>
        </Select>
        <Select value={filterAssignee} onValueChange={setFilterAssignee}>
          <SelectTrigger className="w-auto h-8 text-xs">
            <SelectValue placeholder={t('معينة إلى', 'Attribuée à')} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t('كل الفريق', 'Toute l\'équipe')}</SelectItem>
            {teamMembers.map((m: any) => (
              <SelectItem key={m.user_id} value={m.user_id}>
                {m.full_name || t('مستخدم', 'Utilisateur')}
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
                <div className={cn('flex items-center justify-between px-2 py-1.5 rounded-lg border-s-2', col.color)}>
                  <span className="text-xs font-bold text-foreground">{col.label}</span>
                  <Badge variant="secondary" className="h-5 text-[10px]">{colTasks.length}</Badge>
                </div>
                <div className="space-y-2 min-h-[100px]">
                  {colTasks.map((task: any) => (
                    <TaskCard key={task.id} task={task} />
                  ))}
                  {colTasks.length === 0 && (
                    <div className="flex items-center justify-center h-20 text-[11px] text-muted-foreground/50 border border-dashed border-border/40 rounded-xl">
                      {t('لا توجد مهام', 'Aucune tâche')}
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
                  <p className="text-sm text-muted-foreground">{t('لا توجد مهام', 'Aucune tâche')}</p>
                  <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => { resetForm(); setShowCreateDialog(true); }}>
                    <Plus className="h-3.5 w-3.5" /> {t('إنشاء مهمة', 'Créer une tâche')}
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
                            <span className="flex items-center gap-0.5 text-purple-500"><Zap className="h-3 w-3" />{t('آلية', 'Automatique')}</span>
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
        </TabsContent>

        {/* ── Automation Rules Tab ── */}
        <TabsContent value="automation" className="mt-4">
          <Card className="border-border/60">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    <Zap className="h-4 w-4 text-purple-600" />
                    {t('قواعد الأتمتة', 'Règles d\'automatisation')}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t('إنشاء مهام تلقائيا عند وقوع أحداث معينة في النظام', 'Créent automatiquement des tâches lors d\'événements spécifiques dans le système')}
                  </p>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {rulesLoading ? (
                <div className="p-4 space-y-3">
                  {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-16 w-full rounded-lg" />)}
                </div>
              ) : automationRules.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-14 gap-3 text-center px-4">
                  <div className="h-12 w-12 rounded-2xl bg-purple-50 dark:bg-purple-950/30 flex items-center justify-center">
                    <Zap className="h-6 w-6 text-purple-400" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{t('لا توجد قواعد أتمتة', 'Aucune règle d\'automatisation')}</p>
                    <p className="text-xs text-muted-foreground mt-1 max-w-xs mx-auto">
                      {t('أنشئ قاعدة لإسناد المهام تلقائيا عند إضافة جلسة أو حكم أو أي حدث آخر', 'Créez une règle pour attribuer automatiquement des tâches lors de l\'ajout d\'une audience, d\'un jugement ou de tout autre événement')}
                    </p>
                  </div>
                  <Button size="sm" className="gap-1.5 mt-1" onClick={() => { resetRuleForm(); setShowRuleDialog(true); }}>
                    <Plus className="h-3.5 w-3.5" /> {t('إنشاء أول قاعدة', 'Créer une première règle')}
                  </Button>
                </div>
              ) : (
                <div className="divide-y divide-border/60">
                  {automationRules.map((rule: any) => {
                    const trigger = TRIGGER_EVENTS.find(e => e.value === rule.trigger_event);
                    const pri = priorityConfig[rule.priority] || priorityConfig.medium;
                    return (
                      <div key={rule.id} className="group flex items-start gap-3 px-4 py-3.5 hover:bg-muted/20 transition-colors">
                        <div className="h-8 w-8 rounded-lg bg-purple-50 dark:bg-purple-950/30 flex items-center justify-center shrink-0 mt-0.5">
                          <Zap className="h-4 w-4 text-purple-600" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-foreground">{rule.name}</p>
                            <span className={cn('text-[10px] font-semibold px-1.5 py-0.5 rounded-md', pri.color)}>{pri.label}</span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {t('عند', 'Quand')} : <span className="font-medium text-foreground">{trigger?.label || rule.trigger_event}</span>
                            {' '}→ <span className="font-medium text-foreground">{rule.task_title_template}</span>
                          </p>
                          <div className="flex items-center gap-3 mt-1 text-[11px] text-muted-foreground">
                            <span>{t('مسندة إلى', 'Attribuée à')} : {roleLabels[rule.assign_to_role] || rule.assign_to_role}</span>
                            <span>{t('الأجل', 'Échéance')} : {rule.due_days} {t('أيام', 'jours')}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => openRuleEdit(rule)}>
                            <Pencil className="h-3.5 w-3.5 text-muted-foreground" />
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => deleteRuleMutation.mutate(rule.id)}>
                            <Trash2 className="h-3.5 w-3.5 text-red-500" />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Rule Form Dialog */}
          <Dialog open={showRuleDialog} onOpenChange={(o) => { if (!o) { resetRuleForm(); } setShowRuleDialog(o); }}>
            <DialogContent className="max-w-lg">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Zap className="h-4 w-4 text-purple-600" />
                  {editingRule ? t('تعديل قاعدة الأتمتة', 'Modifier la règle d\'automatisation') : t('قاعدة أتمتة جديدة', 'Nouvelle règle d\'automatisation')}
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 py-2">
                <div>
                  <Label className="text-xs font-medium">{t('اسم القاعدة *', 'Nom de la règle *')}</Label>
                  <Input
                    value={ruleName} onChange={(e) => setRuleName(e.target.value)}
                    placeholder={t('مثال: مهمة تقرير بعد كل جلسة', 'Ex : Tâche de rapport après chaque audience')}
                    className="mt-1"
                  />
                </div>
                <div>
                  <Label className="text-xs font-medium">{t('الحدث المفعل *', 'Événement déclencheur *')}</Label>
                  <Select value={ruleTrigger} onValueChange={setRuleTrigger}>
                    <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {TRIGGER_EVENTS.map(e => (
                        <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <Label className="text-xs font-medium">{t('عنوان المهمة (نموذج) *', 'Titre de la tâche (modèle) *')}</Label>
                  <Input
                    value={ruleTitleTpl} onChange={(e) => setRuleTitleTpl(e.target.value)}
                    placeholder={t('مثال: تحضير تقرير الجلسة {{case_number}}', 'Ex : Préparer le rapport d\'audience {{case_number}}')}
                    className="mt-1 font-mono text-sm"
                  />
                  <p className="text-[10px] text-muted-foreground mt-1">{t('يمكنك استخدام', 'Vous pouvez utiliser')} {'{{case_number}}'} {t('و', 'et')} {'{{court}}'}</p>
                </div>
                <div>
                  <Label className="text-xs font-medium">{t('وصف المهمة (اختياري)', 'Description de la tâche (optionnel)')}</Label>
                  <Textarea
                    value={ruleDescTpl} onChange={(e) => setRuleDescTpl(e.target.value)}
                    placeholder={t('وصف تفصيلي للمهمة...', 'Description détaillée de la tâche...')}
                    className="mt-1 h-20 resize-none text-sm"
                  />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <Label className="text-xs font-medium">{t('الدور المسند', 'Rôle attribué')}</Label>
                    <Select value={ruleRole} onValueChange={setRuleRole}>
                      <SelectTrigger className="mt-1 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="director">{t('مدير', 'Directeur')}</SelectItem>
                        <SelectItem value="partner">{t('شريك', 'Associé')}</SelectItem>
                        <SelectItem value="clerk">{t('كاتب ضبط', 'Greffier')}</SelectItem>
                        <SelectItem value="procedures_clerk">{t('كاتب إجراءات', 'Greffier de procédures')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-medium">{t('الأولوية', 'Priorité')}</Label>
                    <Select value={rulePriority} onValueChange={setRulePriority}>
                      <SelectTrigger className="mt-1 text-xs"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="urgent">{t('عاجل', 'Urgent')}</SelectItem>
                        <SelectItem value="high">{t('مرتفعة', 'Haute')}</SelectItem>
                        <SelectItem value="medium">{t('متوسطة', 'Moyenne')}</SelectItem>
                        <SelectItem value="low">{t('منخفضة', 'Basse')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs font-medium">{t('الأجل (بالأيام)', 'Échéance (en jours)')}</Label>
                    <Input
                      type="number" min="1" max="30"
                      value={ruleDueDays} onChange={(e) => setRuleDueDays(e.target.value)}
                      className="mt-1 text-sm"
                    />
                  </div>
                </div>
              </div>
              <DialogFooter className="gap-2">
                <DialogClose asChild>
                  <Button variant="outline" onClick={resetRuleForm}>{t('إلغاء', 'Annuler')}</Button>
                </DialogClose>
                <Button
                  onClick={handleRuleSubmit}
                  disabled={!ruleName.trim() || !ruleTitleTpl.trim() || createRuleMutation.isPending || updateRuleMutation.isPending}
                  className="gap-1.5"
                >
                  {(createRuleMutation.isPending || updateRuleMutation.isPending) && (
                    <div className="h-3 w-3 rounded-full border-2 border-primary-foreground border-t-transparent animate-spin" />
                  )}
                  {editingRule ? t('حفظ', 'Enregistrer') : t('إنشاء القاعدة', 'Créer la règle')}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default Tasks;
