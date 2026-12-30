import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';
import { toast } from 'sonner';
import { differenceInDays, formatDistanceToNow } from 'date-fns';
import { ar } from 'date-fns/locale/ar';
import { fr } from 'date-fns/locale';
import {
  Gavel,
  CalendarDays,
  RefreshCw,
  Plus,
  TrendingUp,
  FolderKanban,
  Timer,
  CreditCard,
  Calendar,
  Download,
  ArrowLeft,
  ArrowRight,
  Radio,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { displayCaseNumber, formatSessionDate } from '@/lib/formatters';

interface SessionItem {
  id: string;
  case_id: string;
  session_date: string;
  session_time: string | null;
  court_room: string | null;
  required_action: string | null;
  status: string;
  notes: string | null;
  case_title: string | null;
  case_number: string | null;
  court: string | null;
  mahakim_judge: string | null;
  mahakim_subject: string | null;
  mahakim_department: string | null;
  client_name: string | null;
}

interface DeadlineItem {
  id: string;
  case_id: string | null;
  deadline_type: string;
  notification_date: string;
  deadline_date: string;
  days_total: number;
  status: string;
  notes: string | null;
  case_title: string | null;
  case_number: string | null;
  court: string | null;
}

interface ProcedureItem {
  id: string;
  case_id: string;
  action_type: string;
  action_date: string | null;
  decision: string | null;
  next_session_date: string | null;
  source: string | null;
  created_at: string;
  case_number: string | null;
  case_title: string | null;
  court: string | null;
  last_synced_at: string | null;
}

interface TaskItem {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  due_date: string | null;
  case_id: string | null;
  case_number: string | null;
  case_title: string | null;
  assignee_name: string | null;
}

interface MonthlyBillingItem {
  month: number;
  paid: number;
  invoiced: number;
}

interface DashboardStatsResponse {
  activeCases: number;
  newCasesThisMonth: number;
  totalCases: number;
  closedCases: number;
  clientsCount: number;
  todaySessions: number;
  weekSessions: number;
  upcomingSessionsCount: number;
  completedSessionsCount: number;
  totalProcedures: number;
  activeDeadlines: number;
  urgentDeadlinesCount: number;
  invoiceCount: number;
  invoiceTotal: number;
  draftInvoices: number;
  paidTotal: number;
  unpaidInvoicesTotal: number;
  feeStatementsCount: number;
  feeStatementsTotal: number;
  totalBilled: number;
  totalOutstanding: number;
  collectionRate: number;
  needsAttention: number;
  monthlyBilling: MonthlyBillingItem[];
  sessions: SessionItem[];
  deadlines: DeadlineItem[];
  recentProcedures: ProcedureItem[];
  tasks: TaskItem[];
  lastSyncedAt: string | null;
}

interface DirectorDashboardProps {
  isPartner?: boolean;
}

const DEADLINE_TYPE_LABELS: Record<string, { ar: string; fr: string }> = {
  appeal: { ar: 'أجل استئناف حكم', fr: 'Délai d\'appel' },
  cassation: { ar: 'أجل طعن بالنقض', fr: 'Pourvoi en cassation' },
  opposition: { ar: 'أجل تعرض', fr: 'Délai d\'opposition' },
  retrial: { ar: 'طلب إعادة النظر', fr: 'Demande en révision' },
  third_party_opposition: { ar: 'تعرض الغير الخارج عن الخصومة', fr: 'Tierce opposition' },
  notice: { ar: 'أجل إنذار وتبليغ', fr: 'Mise en demeure / Notification' },
  conciliation: { ar: 'أجل مسطرة الصلح', fr: 'Procédure de conciliation' },
  procedural: { ar: 'مهلة إجرائية قضائية', fr: 'Délai procédural judiciaire' },
};

const MONTH_NAMES_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'ماي', 'يونيو',
  'يوليوز', 'غشت', 'شتنبر', 'أكتوبر', 'نونبر', 'دجنبر',
];

const MONTH_NAMES_FR = [
  'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin',
  'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc',
];

function formatNumber(n: number): string {
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export default function DirectorDashboard({ isPartner = false }: DirectorDashboardProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { lang } = useLanguage();
  const l = lang === 'fr' ? 'fr' : 'ar';
  const isAr = l === 'ar';

  const [syncing, setSyncing] = useState(false);
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);

  const { data: statsData, isLoading, refetch } = useQuery<DashboardStatsResponse>({
    queryKey: ['director_stats_overview', user?.id],
    queryFn: async () => {
      return await apiGet<DashboardStatsResponse>('/api/crud/dashboard-stats');
    },
    staleTime: 30_000,
  });

  const handleSyncMahakim = async () => {
    setSyncing(true);
    try {
      await apiPost('/api/crud/notifications/sync-real', {});
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['legal-deadlines'] });
      toast.success(
        isAr
          ? 'تمت مزامنة البيانات الحقيقية من قاعدة البيانات وبوابة محاكم بنجاح'
          : 'Synchronisation des données réelles Mahakim réussie'
      );
    } catch {
      toast.error(isAr ? 'تعذر تحديث البيانات حاليا' : 'Échec de la synchronisation');
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleTask = async (task: TaskItem) => {
    if (updatingTaskId) return;
    setUpdatingTaskId(task.id);
    const nextStatus = task.status === 'completed' ? 'in_progress' : 'completed';
    try {
      await apiPut(`/api/tasks/${task.id}`, { status: nextStatus });
      await refetch();
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      toast.success(
        isAr
          ? nextStatus === 'completed'
            ? 'تم تحديد المهمة كمنجزة'
            : 'تمت إعادة فتح المهمة'
          : 'Statut de la tâche mis à jour'
      );
    } catch {
      toast.error(isAr ? 'تعذر تحديث حالة المهمة' : 'Erreur lors de la mise à jour');
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const handleExportDailyRoll = () => {
    window.print();
  };

  const sessions = statsData?.sessions || [];
  const deadlines = statsData?.deadlines || [];
  const recentProcedures = statsData?.recentProcedures || [];
  const tasks = statsData?.tasks || [];
  const monthlyBilling = statsData?.monthlyBilling || [];

  const currentMonthIdx = new Date().getMonth() + 1;
  const maxMonthAmount = Math.max(
    ...monthlyBilling.map((m) => Math.max(m.paid, m.invoiced)),
    1000
  );

  const lastSyncLabel = statsData?.lastSyncedAt
    ? formatDistanceToNow(new Date(statsData.lastSyncedAt), {
        locale: isAr ? ar : fr,
        addSuffix: true,
      })
    : isAr
    ? 'محدث تلقائيا'
    : 'Synchronisé';

  const userName = user?.user_metadata?.full_name || (isAr ? 'مدير النظام' : 'Administrateur');

  return (
    <div className="space-y-6 pb-12 select-none" data-testid="dashboard-home">
      {/* 1. GREETING & CONTEXT HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2 border-b border-[#bfc9c4] dark:border-border">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#004237] dark:text-[#98d2c3] tracking-tight">
              {isAr ? `مرحبا بك، ${userName}` : `Bonjour, ${userName}`}
            </h1>
            <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FAF3E0] dark:bg-amber-950/40 text-[#7A5911] dark:text-amber-300 border border-[#7A5911]/30">
              {isPartner
                ? isAr ? 'لوحة الشريك' : 'Espace Associé'
                : isAr ? 'بيانات المكتب الحية' : 'Données en direct'}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1 flex items-center gap-2 flex-wrap">
            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
            <span>
              {new Date().toLocaleDateString(isAr ? 'ar-MA' : 'fr-FR', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </span>
            <span className="text-[#bfc9c4]">•</span>
            <span className="text-[#1f5a4e] dark:text-[#98d2c3] font-medium">
              {isAr
                ? `إجمالي الملفات النشطة: ${statsData?.activeCases ?? 0} • الموكلون المسجلون: ${statsData?.clientsCount ?? 0}`
                : `Dossiers actifs : ${statsData?.activeCases ?? 0} • Clients enregistrés : ${statsData?.clientsCount ?? 0}`}
            </span>
          </p>
        </div>

        {/* Action Buttons Header */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleSyncMahakim}
            disabled={syncing}
            className="h-9 px-3.5 bg-white dark:bg-card border border-[#bfc9c4] dark:border-border rounded-md text-xs font-semibold text-foreground hover:border-[#004237] dark:hover:border-[#98d2c3] flex items-center gap-1.5 transition-all shadow-xs disabled:opacity-50"
          >
            <RefreshCw className={cn('h-4 w-4 text-[#1f5a4e] dark:text-[#98d2c3]', syncing && 'animate-spin')} />
            <span>
              {syncing
                ? isAr ? 'جاري المزامنة...' : 'Synchronisation...'
                : isAr ? 'مزامنة فورية (محاكم)' : 'Actualiser Mahakim'}
            </span>
          </button>

          <button
            onClick={() => navigate('/dashboard/cases?new=1')}
            className="h-9 px-4 bg-[#1f5a4e] hover:bg-[#004237] text-white rounded-md text-xs font-semibold flex items-center gap-1.5 transition-all shadow-xs"
          >
            <Plus className="h-4 w-4" />
            <span>{isAr ? 'تسجيل ملف جديد' : 'Nouveau Dossier'}</span>
          </button>
        </div>
      </div>

      {/* 2. FOUR METRIC STAT CARDS (100% REAL DATABASE METRICS) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Card 1: Active Cases */}
        <div
          onClick={() => navigate('/dashboard/cases')}
          className="bg-white dark:bg-card border border-[#bfc9c4] dark:border-border rounded-lg p-3 sm:p-4 flex flex-col justify-between min-w-0 shadow-xs hover:border-[#1f5a4e] transition-all cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2 text-muted-foreground text-xs">
            <span className="font-bold leading-snug ltr:uppercase ltr:tracking-wider">{isAr ? 'الملفات الجارية بالديوان' : 'Dossiers en cours'}</span>
            <FolderKanban className="h-4 w-4 shrink-0 text-[#004237] dark:text-[#98d2c3]" />
          </div>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold font-serif text-[#004237] dark:text-[#98d2c3] tabular-nums">
              {isLoading ? '...' : statsData?.activeCases ?? 0}
            </span>
            <span className="text-xs text-muted-foreground">{isAr ? 'ملف نشط' : 'actifs'}</span>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#29543A] dark:text-emerald-400 font-medium">
            <TrendingUp className="h-3.5 w-3.5" />
            <span className="font-mono tabular-nums font-bold">+{statsData?.newCasesThisMonth ?? 0}</span>
            <span>
              {isAr
                ? `هذا الشهر • ${statsData?.clientsCount ?? 0} موكل بالقاعدة`
                : `ce mois • ${statsData?.clientsCount ?? 0} clients`}
            </span>
          </div>
        </div>

        {/* Card 2: Court Sessions */}
        <div
          onClick={() => navigate('/dashboard/court-sessions')}
          className="bg-white dark:bg-card border border-[#bfc9c4] dark:border-border rounded-lg p-3 sm:p-4 flex flex-col justify-between min-w-0 shadow-xs hover:border-[#7a5911] transition-all cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2 text-muted-foreground text-xs">
            <span className="font-bold leading-snug ltr:uppercase ltr:tracking-wider">{isAr ? 'الجلسات القضائية المقبلة' : 'Audiences programmées'}</span>
            <Gavel className="h-4 w-4 shrink-0 text-[#7A5911]" />
          </div>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold font-serif text-foreground tabular-nums">
              {isLoading ? '...' : statsData?.upcomingSessionsCount ?? 0}
            </span>
            <span className="text-xs text-muted-foreground">{isAr ? 'جلسة مبرمجة' : 'à venir'}</span>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#7A5911] dark:text-amber-400 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#7A5911]" />
            <span>
              {isAr
                ? `${statsData?.completedSessionsCount ?? 0} جلسة سابقة • ${statsData?.totalProcedures ?? 0} إجراء محاكم`
                : `${statsData?.completedSessionsCount ?? 0} tenues • ${statsData?.totalProcedures ?? 0} actes`}
            </span>
          </div>
        </div>

        {/* Card 3: Active Legal Deadlines */}
        <div
          onClick={() => navigate('/dashboard/legal-deadlines')}
          className="bg-white dark:bg-card border border-[#7A5911]/40 rounded-lg p-3 sm:p-4 flex flex-col justify-between min-w-0 shadow-xs relative overflow-hidden cursor-pointer hover:border-[#7A5911] transition-all"
        >
          <div className="absolute top-0 inset-x-0 h-0.5 bg-[#A47E35]" />
          <div className="flex items-start justify-between gap-2 text-muted-foreground text-xs">
            <span className="font-bold leading-snug ltr:uppercase ltr:tracking-wider text-[#7A5911] dark:text-amber-300">
              {isAr ? 'الآجال القانونية النشطة' : 'Délais légaux actifs'}
            </span>
            <Timer className="h-4 w-4 shrink-0 text-[#A47E35]" />
          </div>
          <div className="my-2 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-bold font-serif text-rose-600 dark:text-rose-400 tabular-nums">
              {isLoading ? '...' : statsData?.activeDeadlines ?? 0}
            </span>
            <span className="text-xs text-muted-foreground">{isAr ? 'أجل مفتوح' : 'en cours'}</span>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-[#7A5911] dark:text-amber-300 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-[#A47E35]" />
            <span>
              {isAr
                ? `إجمالي الآجال المسجلة: ${deadlines.length}`
                : `Total des délais enregistrés : ${deadlines.length}`}
            </span>
          </div>
        </div>

        {/* Card 4: Outstanding Fees & Revenue */}
        <div
          onClick={() => navigate('/dashboard/billing')}
          className="bg-white dark:bg-card border border-[#bfc9c4] dark:border-border rounded-lg p-3 sm:p-4 flex flex-col justify-between min-w-0 shadow-xs hover:border-[#1f5a4e] transition-all cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2 text-muted-foreground text-xs">
            <span className="font-bold leading-snug ltr:uppercase ltr:tracking-wider">{isAr ? 'مستحقات وأتعاب جارية' : 'Honoraires à recouvrer'}</span>
            <CreditCard className="h-4 w-4 shrink-0 text-[#004237] dark:text-[#98d2c3]" />
          </div>
          <div className="my-2 flex items-baseline gap-1.5">
            <span dir="ltr" className="text-2xl font-bold font-serif text-foreground tabular-nums">
              {isLoading ? '...' : formatNumber(statsData?.totalOutstanding ?? 0)}
            </span>
            <span className="text-xs text-muted-foreground">{isAr ? 'درهم' : 'MAD'}</span>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>{isAr ? 'محصل فعليا:' : 'Encaissé :'}</span>
            <span dir="ltr" className="font-mono font-semibold text-[#1f5a4e] dark:text-[#98d2c3] tabular-nums">
              {formatNumber(statsData?.paidTotal ?? 0)}
            </span>
            <span>{isAr ? 'درهم' : 'MAD'}</span>
            <span>({statsData?.invoiceCount ?? 0} {isAr ? 'فواتير' : 'factures'})</span>
          </div>
        </div>
      </div>

      {/* 3. MAIN WORKSPACE 2-COLUMN GRID (8 COLS + 4 COLS) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* RIGHT COLUMN (8 COLS): AUDIENCES TABLE + MONTHLY BILLING CHART */}
        <div className="lg:col-span-8 space-y-5">
          {/* Section 1: Real Judicial Hearings Table */}
          <div className="bg-white dark:bg-card border border-[#bfc9c4] dark:border-border rounded-lg overflow-hidden shadow-xs">
            {/* Table Strip Header */}
            <div className="px-5 py-3.5 border-b border-[#bfc9c4] dark:border-border bg-[#FAF9F5] dark:bg-[#1A1D20] flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-[#004237] dark:text-[#98d2c3]" />
                <h2 className="font-serif text-base font-bold text-foreground">
                  {isAr ? 'جدول الجلسات القضائية المسجلة' : 'Rôle des audiences enregistrées'}
                </h2>
                <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                  {isAr ? `(${sessions.length} جلسات)` : `(${sessions.length} audiences)`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => navigate('/dashboard/court-sessions')}
                  className="text-xs font-bold text-[#1f5a4e] dark:text-[#98d2c3] hover:underline flex items-center gap-1 ms-2"
                >
                  <span>{isAr ? 'الجدول الكامل' : 'Calendrier complet'}</span>
                  {isAr ? <ArrowLeft className="h-3 w-3" /> : <ArrowRight className="h-3 w-3" />}
                </button>
              </div>
            </div>

            {/* Hearing Rows */}
            {sessions.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                {isAr ? 'لا توجد جلسات قضائية مسجلة حاليا في قاعدة البيانات.' : 'Aucune audience enregistrée.'}
              </div>
            ) : (
              <div className="divide-y divide-[#bfc9c4]/60 dark:divide-border text-xs">
                {sessions.map((s) => {
                  const isScheduled = s.status === 'scheduled';
                  const timeStr = s.session_time ? String(s.session_time).slice(0, 5) : '—';
                  const dateStr = formatSessionDate(s.session_date, lang, 'numeric');
                  const statusLabel = isScheduled
                    ? isAr ? 'جلسة مقبلة مبرمجة' : 'Programmée'
                    : isAr ? 'جلسة منجزة' : 'Audience tenue';
                  const statusCls = isScheduled
                    ? 'bg-[#F0F6F2] dark:bg-emerald-950/30 text-[#29543A] dark:text-emerald-400 border border-[#3D7A55]/30'
                    : 'bg-[#FAF3E0] dark:bg-amber-950/30 text-[#7A5911] dark:text-amber-400 border border-[#7A5911]/30';

                  return (
                    <div
                      key={s.id}
                      onClick={() => navigate(`/dashboard/cases/${s.case_id}`)}
                      className="p-3.5 sm:p-4 hover:bg-[#FAF9F5] dark:hover:bg-muted/30 transition-colors flex items-start justify-between gap-4 cursor-pointer"
                    >
                      <div className="flex items-start gap-3.5 min-w-0 flex-1">
                        {/* Date & Time Box */}
                        <div className="px-2 sm:px-2.5 py-1.5 bg-[#FAF9F5] dark:bg-muted border border-[#bfc9c4] dark:border-border rounded text-center shrink-0 min-w-[72px] sm:min-w-[78px]">
                          <span className="block font-mono font-bold text-xs text-[#004237] dark:text-[#98d2c3] tabular-nums">
                            {dateStr}
                          </span>
                          <span className="block text-[10px] text-muted-foreground font-mono mt-0.5">
                            {timeStr}
                          </span>
                        </div>

                        {/* Details */}
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-[13px] text-foreground">
                              {s.court || (isAr ? 'المحكمة المختصة' : 'Tribunal')}
                            </span>
                            {s.court_room && (
                              <span className="px-1.5 py-0.2 rounded text-[10px] bg-[#ffdea8] dark:bg-amber-950/40 text-[#7a5911] dark:text-amber-300 font-mono font-semibold">
                                {s.court_room}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-muted-foreground text-[12px] flex-wrap">
                            <span className="font-mono text-foreground font-semibold" dir="ltr">
                              #{displayCaseNumber(s.case_number, lang) || '—'}
                            </span>
                            <span>•</span>
                            <span>
                              {isAr ? 'الموكل:' : 'Client :'}{' '}
                              <strong className="text-foreground">{s.client_name || s.case_title || '—'}</strong>
                            </span>
                            {s.mahakim_judge && (
                              <>
                                <span>•</span>
                                <span>
                                  {isAr ? `القاضي المقرر: ${s.mahakim_judge}` : `Juge : ${s.mahakim_judge}`}
                                </span>
                              </>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {s.notes || s.required_action || s.mahakim_subject || '—'}
                          </p>
                        </div>
                      </div>

                      {/* Status Pill & Action (the whole row already opens the case on phones) */}
                      <div className="hidden sm:flex flex-col items-end gap-2 shrink-0">
                        <span className={cn('px-2.5 py-0.5 rounded text-[11px] font-semibold', statusCls)}>
                          {statusLabel}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/dashboard/cases/${s.case_id}`);
                          }}
                          className="text-[11px] text-[#1f5a4e] dark:text-[#98d2c3] hover:underline font-bold flex items-center gap-1"
                        >
                          <span>{isAr ? 'فتح الملف' : 'Ouvrir'}</span>
                          {isAr ? <ArrowLeft className="h-3 w-3" /> : <ArrowRight className="h-3 w-3" />}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Table Footer Strip with Export Button */}
            <div className="px-4 py-2.5 bg-[#FAF9F5] dark:bg-[#1A1D20] border-t border-[#bfc9c4] dark:border-border flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {isAr
                  ? 'بيانات الجلسات مستخرجة مباشرة من قاعدة البيانات وإجراءات بوابة محاكم'
                  : 'Audiences synchronisées depuis la base de données et Mahakim'}
              </span>
              <button
                onClick={handleExportDailyRoll}
                className="font-bold text-[#1f5a4e] dark:text-[#98d2c3] hover:underline flex items-center gap-1.5"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{isAr ? 'طباعة جدول الجلسات (PDF)' : 'Imprimer le rôle (PDF)'}</span>
              </button>
            </div>
          </div>

          {/* Section 2: Real Monthly Billings and Revenue Chart */}
          <div className="bg-white dark:bg-card border border-[#bfc9c4] dark:border-border rounded-lg p-5 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#bfc9c4]/60 dark:border-border gap-2">
              <div>
                <h3 className="font-serif text-base font-bold text-foreground">
                  {isAr ? 'تطور التحصيل والأتعاب الفعلية (درهم مغربي)' : 'Évolution Réelle des Honoraires (MAD)'}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {isAr
                    ? `إحصائيات الفواتير (${statsData?.invoiceCount ?? 0}) وبيانات الأتعاب (${statsData?.feeStatementsCount ?? 0}) المسجلة في النظام`
                    : `Factures (${statsData?.invoiceCount ?? 0}) et états d'honoraires (${statsData?.feeStatementsCount ?? 0}) enregistrés`}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs">
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-[#1f5a4e]" />
                  <span className="text-muted-foreground font-medium">{isAr ? 'الأتعاب المحصلة' : 'Encaissé'}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm bg-[#ffd07e]" />
                  <span className="text-muted-foreground font-medium">{isAr ? 'المفوتر وبيانات الأتعاب' : 'Facturé'}</span>
                </div>
              </div>
            </div>

            {/* Real Double Bar Chart */}
            <div className="pt-6 pb-2">
              <div className="h-44 flex items-end justify-between gap-1.5 px-2 border-b border-[#bfc9c4] dark:border-border">
                {monthlyBilling.map((item) => {
                  const paidPct = item.paid > 0 ? Math.max(12, Math.round((item.paid / maxMonthAmount) * 100)) : 4;
                  const invPct = item.invoiced > 0 ? Math.max(12, Math.round((item.invoiced / maxMonthAmount) * 100)) : 4;
                  const isCurrent = item.month === currentMonthIdx;
                  const hasData = item.paid > 0 || item.invoiced > 0;
                  const mName = isAr ? MONTH_NAMES_AR[item.month - 1] : MONTH_NAMES_FR[item.month - 1];

                  return (
                    <div key={item.month} className="flex-1 flex flex-col items-center gap-1 group">
                      <span
                        dir="ltr"
                        className={cn(
                          'text-[10px] font-mono tabular-nums transition-opacity',
                          hasData
                            ? 'text-foreground font-semibold opacity-100'
                            : 'text-muted-foreground opacity-0 group-hover:opacity-100'
                        )}
                      >
                        {item.invoiced > 0 ? `${formatNumber(item.invoiced)}` : '0'}
                      </span>
                      <div className="w-full max-w-[26px] flex items-end gap-1 h-32 relative">
                        <div
                          className={cn(
                            'flex-1 rounded-t-sm transition-all',
                            item.paid > 0
                              ? isCurrent
                                ? 'bg-[#004237] dark:bg-[#98d2c3]'
                                : 'bg-[#1f5a4e]'
                              : 'bg-muted'
                          )}
                          style={{ height: `${paidPct}%` }}
                          title={`${isAr ? 'محصل' : 'Encaissé'}: ${formatNumber(item.paid)} MAD`}
                        />
                        <div
                          className={cn(
                            'flex-1 rounded-t-sm transition-all',
                            item.invoiced > 0 ? 'bg-[#ffd07e]' : 'bg-muted/60'
                          )}
                          style={{ height: `${invPct}%` }}
                          title={`${isAr ? 'مفوتر' : 'Facturé'}: ${formatNumber(item.invoiced)} MAD`}
                        />
                      </div>
                      <span
                        className={cn(
                          'text-[10px] font-medium mt-1 whitespace-nowrap',
                          isCurrent ? 'text-[#004237] dark:text-[#98d2c3] font-bold' : 'text-muted-foreground'
                        )}
                      >
                        {mName}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 3-Column Summary Strip (Real Totals) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 text-xs border-t border-[#bfc9c4]/60 dark:border-border mt-2">
              <div className="border-e border-[#bfc9c4]/60 dark:border-border pe-3">
                <span className="text-muted-foreground block text-[11px]">
                  {isAr ? 'مجموع المفوتر وبيانات الأتعاب:' : 'Total facturé & états :'}
                </span>
                <span className="font-bold text-foreground font-serif text-sm tabular-nums">
                  <span dir="ltr">{formatNumber(statsData?.totalBilled ?? 0)}</span> {isAr ? 'درهم' : 'MAD'}
                </span>
              </div>
              <div className="border-e border-[#bfc9c4]/60 dark:border-border pe-3">
                <span className="text-muted-foreground block text-[11px]">
                  {isAr ? 'المبلغ المحصل الفعلي (نسبة التحصيل):' : 'Total encaissé (Taux) :'}
                </span>
                <span className="font-bold text-[#29543A] dark:text-emerald-400 font-serif text-sm tabular-nums">
                  <span dir="ltr">{formatNumber(statsData?.paidTotal ?? 0)}</span> {isAr ? 'درهم' : 'MAD'} ({statsData?.collectionRate ?? 0}%)
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">
                  {isAr ? 'الباقي قيد التحصيل (مسودات وبيانات):' : 'Reste à recouvrer :'}
                </span>
                <span className="font-bold text-[#7A5911] dark:text-amber-400 font-serif text-sm tabular-nums">
                  <span dir="ltr">{formatNumber(statsData?.totalOutstanding ?? 0)}</span> {isAr ? 'درهم' : 'MAD'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* LEFT COLUMN (4 COLS): REAL DEADLINES + REAL MAHAKIM FEED + REAL TASKS */}
        <div className="lg:col-span-4 space-y-5">
          {/* Card 1: Real Legal Deadlines */}
          <div className="bg-white dark:bg-card border border-[#bfc9c4] dark:border-border rounded-lg p-4 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#bfc9c4] dark:border-border">
              <div className="flex items-center gap-2">
                <Timer className="h-4 w-4 text-[#A47E35]" />
                <h3 className="font-serif text-sm font-bold text-foreground">
                  {isAr ? 'الآجال القانونية والإجرائية' : 'Délais légaux et procéduraux'}
                </h3>
              </div>
              <span className="px-2 py-0.5 rounded text-[10px] bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20 font-bold font-mono">
                {isAr
                  ? `${statsData?.activeDeadlines ?? 0} نشط`
                  : `${statsData?.activeDeadlines ?? 0} actif(s)`}
              </span>
            </div>

            <div className="pt-3 space-y-3 text-xs">
              {deadlines.length === 0 ? (
                <p className="text-muted-foreground text-center py-4">
                  {isAr ? 'لا توجد آجال قانونية مسجلة حاليا.' : 'Aucun délai légal enregistré.'}
                </p>
              ) : (
                deadlines.map((dl) => {
                  const dDate = String(dl.deadline_date).slice(0, 10);
                  const daysLeft = differenceInDays(new Date(dDate), new Date());
                  const isCompleted = dl.status === 'completed';
                  const typeLabel =
                    DEADLINE_TYPE_LABELS[dl.deadline_type]?.[l] || dl.deadline_type;

                  const borderCls = isCompleted
                    ? 'border-s-[#3D7A55]'
                    : daysLeft <= 7
                    ? 'border-s-rose-500'
                    : 'border-s-[#A47E35]';

                  const badgeText = isCompleted
                    ? isAr ? 'منجز ومكتمل' : 'Accompli'
                    : daysLeft < 0
                    ? isAr ? 'منتهي الأجل' : 'Expiré'
                    : isAr
                    ? `باقي ${daysLeft} يوم`
                    : `J-${daysLeft}`;

                  const badgeColor = isCompleted
                    ? 'text-[#29543A] dark:text-emerald-400'
                    : daysLeft <= 7
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-[#7A5911] dark:text-amber-300';

                  return (
                    <div
                      key={dl.id}
                      onClick={() =>
                        dl.case_id
                          ? navigate(`/dashboard/cases/${dl.case_id}`)
                          : navigate('/dashboard/legal-deadlines')
                      }
                      className={cn(
                        'p-2.5 rounded bg-[#FAF9F5] dark:bg-muted/40 border-s-2 space-y-1 cursor-pointer hover:bg-muted/60 transition-colors',
                        borderCls
                      )}
                    >
                      <div className="flex items-center justify-between">
                        <span className={cn('font-bold text-[11px]', badgeColor)}>{badgeText}</span>
                        <span className="text-[10px] text-muted-foreground font-mono">{dDate}</span>
                      </div>
                      <p className="font-semibold text-foreground text-[12px] leading-snug">
                        {typeLabel}
                      </p>
                      {dl.notes && (
                        <p className="text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                          {dl.notes}
                        </p>
                      )}
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-0.5">
                        <span className="font-mono" dir="ltr">
                          {dl.case_number ? `#${displayCaseNumber(dl.case_number, lang)}` : dl.court || '—'}
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate('/dashboard/legal-deadlines');
                          }}
                          className="text-[#1f5a4e] dark:text-[#98d2c3] hover:underline font-bold"
                        >
                          {isAr ? 'معاينة الأجل' : 'Détails'}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-2 mt-2 border-t border-[#bfc9c4]/60 dark:border-border">
              <button
                onClick={() => navigate('/dashboard/legal-deadlines')}
                className="w-full py-1 text-xs font-bold text-[#1f5a4e] dark:text-[#98d2c3] hover:underline flex items-center justify-center gap-1"
              >
                <span>{isAr ? 'إدارة كافة الآجال القانونية' : 'Gérer tous les délais'}</span>
                {isAr ? <ArrowLeft className="h-3 w-3" /> : <ArrowRight className="h-3 w-3" />}
              </button>
            </div>
          </div>

          {/* Card 2: Real Mahakim Sync Feed */}
          <div className="bg-white dark:bg-card border border-[#bfc9c4] dark:border-border rounded-lg p-4 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#bfc9c4] dark:border-border">
              <div className="flex items-center gap-2">
                <Radio className="h-4 w-4 text-[#3D7A55]" />
                <h3 className="font-serif text-sm font-bold text-foreground">
                  {isAr ? 'آخر إجراءات بوابة محاكم' : 'Derniers actes Mahakim'}
                </h3>
              </div>
              <span className="text-[10px] text-muted-foreground font-mono">{lastSyncLabel}</span>
            </div>

            <div className="pt-3 space-y-3.5 text-xs">
              {recentProcedures.length === 0 ? (
                <p className="text-muted-foreground text-center py-4">
                  {isAr ? 'لا توجد إجراءات مسجلة بعد.' : 'Aucune procédure synchronisée.'}
                </p>
              ) : (
                recentProcedures.map((proc, idx) => {
                  const actDate = proc.action_date ? formatSessionDate(proc.action_date, lang, 'numeric') : '';
                  const nextDate = proc.next_session_date ? formatSessionDate(proc.next_session_date, lang, 'numeric') : '';
                  return (
                    <div
                      key={proc.id}
                      onClick={() => navigate(`/dashboard/cases/${proc.case_id}`)}
                      className="flex items-start gap-2.5 cursor-pointer hover:bg-[#FAF9F5] dark:hover:bg-muted/30 p-1.5 rounded transition-colors"
                    >
                      <span
                        className={cn(
                          'w-2 h-2 rounded-full mt-1.5 shrink-0',
                          idx === 0 ? 'bg-[#3D7A55]' : idx === 1 ? 'bg-[#A47E35]' : 'bg-[#707976]'
                        )}
                      />
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-foreground text-[12px] truncate">
                            {proc.action_type}
                          </span>
                          {actDate && (
                            <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                              {actDate}
                            </span>
                          )}
                        </div>
                        {proc.decision && (
                          <p className="text-foreground/90 text-[11px] leading-relaxed">
                            {isAr ? 'القرار: ' : 'Décision : '}
                            {proc.decision}
                          </p>
                        )}
                        <span className="text-[10px] text-muted-foreground block">
                          {proc.case_number ? `#${displayCaseNumber(proc.case_number, lang)}` : proc.case_title}
                          {proc.court ? ` • ${proc.court}` : ''}
                          {nextDate ? (isAr ? ` • جلسة: ${nextDate}` : ` • Audience : ${nextDate}`) : ''}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-3 pt-2.5 border-t border-[#bfc9c4]/60 dark:border-border flex justify-center">
              <button
                onClick={() => navigate('/dashboard/cases')}
                className="text-xs text-[#1f5a4e] dark:text-[#98d2c3] hover:underline font-bold flex items-center gap-1"
              >
                <span>{isAr ? 'عرض جميع الملفات والإجراءات' : 'Voir tous les dossiers'}</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            </div>
          </div>

          {/* Card 3: Real Office Tasks */}
          <div className="bg-white dark:bg-card border border-[#bfc9c4] dark:border-border rounded-lg p-4 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#bfc9c4] dark:border-border">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[#004237] dark:text-[#98d2c3]" />
                <h3 className="font-serif text-sm font-bold text-foreground">
                  {isAr ? 'المهام القضائية والإجرائية' : 'Tâches du cabinet'}
                </h3>
              </div>
              <button
                onClick={() => navigate('/dashboard/tasks')}
                className="text-[#1f5a4e] dark:text-[#98d2c3] text-xs hover:underline font-bold"
              >
                {isAr ? '+ إدارة المهام' : '+ Gérer'}
              </button>
            </div>

            <div className="pt-2.5 space-y-2 text-xs">
              {tasks.length === 0 ? (
                <p className="text-muted-foreground text-center py-4">
                  {isAr ? 'لا توجد مهام مسجلة حاليا.' : 'Aucune tâche enregistrée.'}
                </p>
              ) : (
                tasks.map((t) => {
                  const isDone = t.status === 'completed';
                  const dueStr = t.due_date ? String(t.due_date).slice(0, 10) : null;
                  return (
                    <label
                      key={t.id}
                      className="flex items-start gap-2.5 p-2 rounded hover:bg-[#FAF9F5] dark:hover:bg-muted/40 transition-colors cursor-pointer group"
                    >
                      <input
                        type="checkbox"
                        checked={isDone}
                        disabled={updatingTaskId === t.id}
                        onChange={() => handleToggleTask(t)}
                        className="mt-1 h-3.5 w-3.5 rounded border-[#707976] text-[#1f5a4e] focus:ring-0 cursor-pointer"
                      />
                      <div className="flex-1 min-w-0">
                        <span
                          className={cn(
                            'block text-[12px] font-medium leading-snug',
                            isDone ? 'line-through text-muted-foreground' : 'text-foreground group-hover:text-[#1f5a4e]'
                          )}
                        >
                          {t.title}
                        </span>
                        <span className="text-[10px] text-muted-foreground block mt-0.5">
                          {t.case_number ? `#${displayCaseNumber(t.case_number, lang)}` : ''}
                          {t.assignee_name ? ` • ${t.assignee_name}` : ''}
                          {dueStr ? ` • ${isAr ? 'الأجل:' : 'Échéance :'} ${dueStr}` : ''}
                        </span>
                      </div>
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 4. BOTTOM UTILITY FOOTER */}
      <footer className="pt-6 border-t border-[#bfc9c4] dark:border-border flex flex-col md:flex-row justify-between items-center text-xs text-muted-foreground gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <a href="https://www.sgg.gov.ma" target="_blank" rel="noreferrer" className="hover:text-foreground transition-colors">
            {isAr ? 'الأمانة العامة للحكومة (الجريدة الرسمية)' : 'Bulletin Officiel (SGG)'}
          </a>
          <a href="https://www.mahakim.ma" target="_blank" rel="noreferrer" className="hover:text-foreground transition-colors">
            {isAr ? 'بوابة محاكم (وزارة العدل)' : 'Portail Mahakim'}
          </a>
          <a href="https://www.cspj.ma" target="_blank" rel="noreferrer" className="hover:text-foreground transition-colors">
            {isAr ? 'المجلس الأعلى للسلطة القضائية' : 'CSPJ'}
          </a>
        </div>
        <p className="text-muted-foreground text-[11px]">
          {isAr
            ? `© ${new Date().getFullYear()} نبراس لتسيير مكاتب المحاماة بالمغرب. جميع البيانات متزامنة مع قاعدة البيانات.`
            : `© ${new Date().getFullYear()} NIBRAS — Gestion de Cabinet d'Avocats.`}
        </p>
      </footer>
    </div>
  );
}
