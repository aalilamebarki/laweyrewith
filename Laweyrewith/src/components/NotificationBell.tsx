import { useState, useEffect, useCallback, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  CheckCheck,
  ArrowRight,
  Inbox,
  Sparkles,
  Clock,
  X,
  Check,
  Trash2,
  Eye,
  EyeOff,
  ExternalLink,
  SlidersHorizontal,
  UserCheck,
  Wand2,
  ShieldAlert,
  ChevronRight,
} from 'lucide-react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { apiGet, apiPut, apiPost, apiDelete } from '@/lib/api';
import { useAuth, type AppRole } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { useDirection } from '@/hooks/useDirection';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow, isToday, isYesterday, isThisWeek } from 'date-fns';
import { fr } from 'date-fns/locale';
import { ar } from 'date-fns/locale/ar';
import { cn } from '@/lib/utils';
import { displayCaseNumber, formatCaseNumbersInText } from '@/lib/formatters';
import {
  classifyNotification,
  CATEGORY_META,
  PRIORITY_META,
  ROLE_INTELLIGENCE_MAP,
  type EnrichedNotification,
  type NotificationCategory,
} from '@/lib/notificationRoleEngine';
import { toast } from 'sonner';

interface RawNotification {
  id: string;
  case_id: string | null;
  session_id: string | null;
  message: string;
  is_read: boolean;
  created_at: string;
  case_number?: string | null;
  case_title?: string | null;
  court?: string | null;
}

type FilterTab = 'all' | 'unread' | 'urgent' | 'my_role';
type Group = { labelKey: string; items: EnrichedNotification[] };

const ALL_ROLES: AppRole[] = [
  'director',
  'partner',
  'procedures_clerk',
  'clerk',
  'trainee',
  'accountant',
  'content_writer',
  'client',
];

const NotificationBell = () => {
  const { user, role } = useAuth();
  const { t, lang } = useLanguage();
  const { isRTL } = useDirection();
  const navigate = useNavigate();

  const [rawNotifs, setRawNotifs] = useState<RawNotification[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [selectedCategory, setSelectedCategory] = useState<NotificationCategory | 'all'>('all');
  const [previewRole, setPreviewRole] = useState<AppRole>((role as AppRole) || 'director');

  useEffect(() => {
    if (role) setPreviewRole(role);
  }, [role]);

  const l = lang === 'fr' ? 'fr' : 'ar';
  const currentRoleProfile = ROLE_INTELLIGENCE_MAP[previewRole] || ROLE_INTELLIGENCE_MAP.director;
  const RoleIcon = currentRoleProfile.Icon;

  const relTime = (s: string) =>
    formatDistanceToNow(new Date(s), { locale: lang === 'ar' ? ar : fr, addSuffix: true });

  const loadNotifs = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data } = await apiGet<{ data: RawNotification[] }>('/api/crud/notifications');
      if (data) setRawNotifs(data);
    } catch {
      /* ignore */
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadNotifs();
    const iv = setInterval(loadNotifs, 45_000);
    return () => clearInterval(iv);
  }, [loadNotifs]);

  const enrichedNotifs = useMemo(
    () => rawNotifs.map((n) => classifyNotification(n, previewRole)),
    [rawNotifs, previewRole]
  );

  const unreadCount = useMemo(
    () => enrichedNotifs.filter((n) => !n.is_read).length,
    [enrichedNotifs]
  );

  const urgentCount = useMemo(
    () => enrichedNotifs.filter((n) => n.priority === 'critical' || n.priority === 'high').length,
    [enrichedNotifs]
  );

  const filteredNotifs = useMemo(() => {
    return enrichedNotifs.filter((n) => {
      if (activeTab === 'unread' && n.is_read) return false;
      if (activeTab === 'urgent' && n.priority !== 'critical' && n.priority !== 'high') return false;
      if (activeTab === 'my_role' && !n.roleGuidance.targetRoles.includes(previewRole)) return false;
      if (selectedCategory !== 'all' && n.category !== selectedCategory) return false;
      return true;
    });
  }, [enrichedNotifs, activeTab, selectedCategory, previewRole]);

  const groups = useMemo<Group[]>(() => {
    const today: EnrichedNotification[] = [];
    const yesterday: EnrichedNotification[] = [];
    const week: EnrichedNotification[] = [];
    const older: EnrichedNotification[] = [];

    for (const n of filteredNotifs) {
      const d = new Date(n.created_at);
      if (isToday(d)) today.push(n);
      else if (isYesterday(d)) yesterday.push(n);
      else if (isThisWeek(d)) week.push(n);
      else older.push(n);
    }

    const out: Group[] = [];
    if (today.length) out.push({ labelKey: 'notif.today', items: today });
    if (yesterday.length) out.push({ labelKey: 'notif.yesterday', items: yesterday });
    if (week.length) out.push({ labelKey: 'notif.thisWeek', items: week });
    if (older.length) out.push({ labelKey: 'notif.older', items: older });
    return out;
  }, [filteredNotifs]);

  const toggleRead = async (n: EnrichedNotification, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const targetRead = !n.is_read;
    setRawNotifs((prev) => prev.map((item) => (item.id === n.id ? { ...item, is_read: targetRead } : item)));
    try {
      if (targetRead) {
        await apiPut(`/api/crud/notifications/${n.id}/read`, {});
      } else {
        await apiPut(`/api/crud/notifications/${n.id}/unread`, {});
      }
    } catch {
      loadNotifs();
    }
  };

  const deleteOne = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setRawNotifs((prev) => prev.filter((item) => item.id !== id));
    try {
      await apiDelete(`/api/crud/notifications/${id}`);
    } catch {
      loadNotifs();
    }
  };

  const markAll = async () => {
    if (!user) return;
    const ids = rawNotifs.filter((n) => !n.is_read).map((n) => n.id);
    if (!ids.length) return;
    setRawNotifs((prev) => prev.map((n) => ({ ...n, is_read: true })));
    try {
      await apiPut('/api/crud/notifications/mark-read', { ids });
      toast.success(l === 'ar' ? 'تم تحديد جميع الإشعارات كمقروءة' : 'Toutes les notifications marquées comme lues');
    } catch {
      loadNotifs();
    }
  };

  const seedDemoNotifications = async () => {
    if (!user || seeding) return;
    setSeeding(true);
    try {
      await apiPost('/api/crud/notifications/sync-real', {});
      await loadNotifs();
      toast.success(
        l === 'ar'
          ? 'تمت مزامنة الإشعارات الفورية من قاعدة البيانات بنجاح'
          : 'Notifications synchronisées depuis la base de données'
      );
    } catch {
      toast.error(l === 'ar' ? 'تعذر تحديث الإشعارات' : 'Erreur lors de la synchronisation');
    } finally {
      setSeeding(false);
    }
  };

  const handleActionClick = (n: EnrichedNotification) => {
    if (!n.is_read) {
      toggleRead(n);
    }
    setOpen(false);
    navigate(n.actionUrl);
  };

  const openFullCenter = () => {
    setOpen(false);
    navigate('/dashboard/notifications');
  };

  return (
    <>
      <motion.button
        whileTap={{ scale: 0.92 }}
        whileHover={{ scale: 1.05 }}
        onClick={() => setOpen(true)}
        aria-label={t('notif.title')}
        className="relative h-9 w-9 flex items-center justify-center rounded-xl border border-border/60 bg-background/80 hover:bg-muted/70 transition-colors focus:outline-none"
      >
        <motion.div
          animate={unreadCount > 0 ? { rotate: [0, -14, 14, -8, 8, 0] } : {}}
          transition={{ duration: 0.55, repeat: Infinity, repeatDelay: 5 }}
        >
          <Bell
            className={cn(
              'h-[19px] w-[19px] transition-colors',
              unreadCount > 0 ? 'text-primary fill-primary/15' : 'text-muted-foreground'
            )}
          />
        </motion.div>
        <AnimatePresence>
          {unreadCount > 0 && (
            <motion.span
              key="badge"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0 }}
              className="absolute -top-1 -end-1 h-[18px] min-w-[18px] px-[4px] rounded-full
                         bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center
                         shadow-sm ring-2 ring-background"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side={isRTL ? 'left' : 'right'}
          className="p-0 w-full sm:max-w-[440px] flex flex-col gap-0 overflow-hidden border-s border-border [&>button]:hidden"
        >
          <SheetTitle className="sr-only">{t('notif.title')}</SheetTitle>

          {/* SaaS Enterprise Header */}
          <div className="relative flex-shrink-0 border-b border-border bg-card px-4 pt-4 pb-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
                  <Bell className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-bold text-base text-foreground leading-none">
                      {l === 'ar' ? 'مركز الإشعارات الذكي' : 'Centre de Notifications'}
                    </h2>
                    {unreadCount > 0 && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                        {unreadCount} {l === 'ar' ? 'جديد' : 'nouveau(x)'}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {l === 'ar'
                      ? 'تنبيهات موجهة حسب الصلاحيات والمسؤوليات المهنية'
                      : 'Alertes intelligentes basées sur les rôles du cabinet'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                {unreadCount > 0 && (
                  <button
                    onClick={markAll}
                    title={t('notif.markAll')}
                    className="flex items-center gap-1 text-[11px] font-medium bg-muted hover:bg-muted/80 text-foreground rounded-lg px-2.5 py-1.5 transition-colors border border-border/60"
                  >
                    <CheckCheck className="h-3.5 w-3.5 text-primary" />
                    <span className="hidden xs:inline">{t('notif.markAll')}</span>
                  </button>
                )}
                <button
                  onClick={openFullCenter}
                  title={l === 'ar' ? 'فتح المركز الكامل ودليل الأدوار' : 'Ouvrir le centre complet'}
                  className="h-8 w-8 rounded-lg bg-muted hover:bg-muted/80 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors border border-border/60"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setOpen(false)}
                  className="h-8 w-8 rounded-lg bg-muted hover:bg-muted/80 flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors border border-border/60"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Active Role Intelligence Context Bar with Role Switcher */}
            <div className="mt-3 rounded-xl border border-border/80 bg-muted/40 p-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div className={cn('h-7 w-7 rounded-lg flex items-center justify-center flex-shrink-0', currentRoleProfile.iconBg)}>
                    <RoleIcon className="h-3.5 w-3.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-semibold text-muted-foreground">
                        {l === 'ar' ? 'منظور الدور الحالي:' : 'Vue par rôle :'}
                      </span>
                      <span className={cn('text-[10px] font-bold px-1.5 py-0.5 rounded border', currentRoleProfile.badgeColor)}>
                        {currentRoleProfile.title[l]}
                      </span>
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {currentRoleProfile.summary[l]}
                    </p>
                  </div>
                </div>

                {/* Role Preview Selector (SaaS Role Lens) */}
                <select
                  value={previewRole}
                  onChange={(e) => setPreviewRole(e.target.value as AppRole)}
                  aria-label={l === 'ar' ? 'معاينة حسب الدور' : 'Aperçu par rôle'}
                  className="text-[11px] font-medium bg-background border border-border rounded-lg px-2 py-1 text-foreground focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer flex-shrink-0"
                >
                  {ALL_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_INTELLIGENCE_MAP[r].title[l]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Primary Filter Tabs */}
            <div className="flex items-center gap-1.5 mt-3 overflow-x-auto no-scrollbar">
              {[
                { id: 'all' as FilterTab, label: l === 'ar' ? 'الكل' : 'Tout', count: enrichedNotifs.length },
                { id: 'unread' as FilterTab, label: l === 'ar' ? 'غير مقروءة' : 'Non lues', count: unreadCount },
                { id: 'urgent' as FilterTab, label: l === 'ar' ? 'عاجل وحرج' : 'Urgent', count: urgentCount },
                {
                  id: 'my_role' as FilterTab,
                  label: l === 'ar' ? 'مسؤوليات دوري' : 'Mon rôle',
                  count: enrichedNotifs.filter((n) => n.roleGuidance.targetRoles.includes(previewRole)).length,
                },
              ].map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      'flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg font-medium transition-all whitespace-nowrap border',
                      active
                        ? 'bg-primary text-primary-foreground border-primary shadow-sm'
                        : 'bg-background text-muted-foreground hover:text-foreground hover:bg-muted/60 border-border/60'
                    )}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={cn(
                        'text-[10px] px-1.5 py-0.2 rounded-full font-bold',
                        active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {tab.count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Category Filter Pills */}
            <div className="flex items-center gap-1 mt-2 overflow-x-auto no-scrollbar pb-0.5">
              <button
                onClick={() => setSelectedCategory('all')}
                className={cn(
                  'text-[10px] px-2 py-0.5 rounded-md font-medium whitespace-nowrap transition-colors',
                  selectedCategory === 'all'
                    ? 'bg-foreground text-background'
                    : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                )}
              >
                {l === 'ar' ? 'جميع التصنيفات' : 'Toutes catégories'}
              </button>
              {(['deadline', 'session', 'task', 'procedure', 'finance', 'case'] as NotificationCategory[]).map((cat) => {
                const meta = CATEGORY_META[cat];
                const isSelected = selectedCategory === cat;
                return (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(isSelected ? 'all' : cat)}
                    className={cn(
                      'flex items-center gap-1 text-[10px] px-2 py-0.5 rounded-md font-medium whitespace-nowrap transition-colors border',
                      isSelected ? meta.badgeClass : 'bg-muted/40 text-muted-foreground border-transparent hover:bg-muted'
                    )}
                  >
                    <span className={cn('h-1.5 w-1.5 rounded-full', meta.dotClass)} />
                    {meta.label[l]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Notification Stream */}
          <div className="flex-1 overflow-y-auto bg-background" style={{ WebkitOverflowScrolling: 'touch' }}>
            {loading && rawNotifs.length === 0 && (
              <div className="p-4 space-y-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="flex gap-3 p-3 rounded-xl border border-border/50 animate-pulse">
                    <div className="h-10 w-10 rounded-xl bg-muted flex-shrink-0" />
                    <div className="flex-1 space-y-2 pt-0.5">
                      <div className="h-3 bg-muted rounded-full w-1/3" />
                      <div className="h-3 bg-muted rounded-full w-4/5" />
                      <div className="h-8 bg-muted/60 rounded-lg w-full" />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!loading && filteredNotifs.length === 0 && (
              <div className="flex flex-col items-center justify-center py-14 gap-4 px-6 text-center">
                <div className="relative">
                  <div className="h-16 w-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                    <Inbox className="h-8 w-8 text-primary" />
                  </div>
                  <div className="absolute -top-1 -end-1 h-5 w-5 rounded-full bg-amber-500 flex items-center justify-center">
                    <Sparkles className="h-3 w-3 text-white" />
                  </div>
                </div>
                <div className="max-w-xs">
                  <p className="font-bold text-sm text-foreground">
                    {rawNotifs.length === 0
                      ? t('notif.empty')
                      : l === 'ar'
                      ? 'لا توجد إشعارات تطابق الفلتر المحدد'
                      : 'Aucune notification pour ce filtre'}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                    {l === 'ar'
                      ? 'يمكنك توليد إشعارات تجريبية ذكية لمعاينة كيف يوجه النظام كل دور داخل المكتب (المدير، الشريك، كاتب الإجراءات، المتمرن، المحاسب).'
                      : 'Générez des notifications de démonstration pour voir comment le système guide chaque rôle.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                  <button
                    onClick={seedDemoNotifications}
                    disabled={seeding}
                    className="flex items-center gap-1.5 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 px-3.5 py-2 rounded-xl shadow-sm transition-all disabled:opacity-50"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    {seeding
                      ? l === 'ar'
                        ? 'جاري الفحص...'
                        : 'Synchronisation...'
                      : l === 'ar'
                      ? 'فحص ومزامنة الإشعارات الفورية'
                      : 'Synchroniser les alertes'}
                  </button>

                  {rawNotifs.length > 0 && (
                    <button
                      onClick={() => {
                        setActiveTab('all');
                        setSelectedCategory('all');
                      }}
                      className="text-xs font-medium bg-muted hover:bg-muted/80 text-foreground px-3 py-2 rounded-xl transition-colors"
                    >
                      {l === 'ar' ? 'إعادة ضبط الفلاتر' : 'Réinitialiser les filtres'}
                    </button>
                  )}
                </div>
              </div>
            )}

            {filteredNotifs.length > 0 && (
              <div className="divide-y divide-border/50">
                {groups.map((g) => (
                  <div key={g.labelKey}>
                    <div className="sticky top-0 z-10 px-4 py-1.5 flex items-center justify-between bg-muted/60 backdrop-blur-sm border-y border-border/50">
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3 w-3 text-muted-foreground" />
                        <span className="text-[11px] font-bold text-muted-foreground">{t(g.labelKey)}</span>
                      </div>
                      <span className="text-[10px] text-muted-foreground font-medium">{g.items.length}</span>
                    </div>

                    <div className="divide-y divide-border/40">
                      {g.items.map((n) => {
                        const catMeta = CATEGORY_META[n.category];
                        const prioMeta = PRIORITY_META[n.priority];
                        const CatIcon = catMeta.Icon;

                        return (
                          <div
                            key={n.id}
                            onClick={() => handleActionClick(n)}
                            className={cn(
                              'group relative px-4 py-3.5 transition-colors cursor-pointer hover:bg-muted/40',
                              prioMeta.borderAccent,
                              !n.is_read ? 'bg-primary/[0.03]' : 'bg-background'
                            )}
                          >
                            <div className="flex items-start gap-3">
                              {/* Category Icon Box */}
                              <div
                                className={cn(
                                  'relative flex-shrink-0 h-10 w-10 rounded-xl border flex items-center justify-center mt-0.5',
                                  catMeta.iconBoxClass
                                )}
                              >
                                <CatIcon className="h-5 w-5" />
                                {!n.is_read && (
                                  <span className="absolute -top-1 -start-1 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-background" />
                                )}
                              </div>

                              {/* Content Body */}
                              <div className="flex-1 min-w-0">
                                {/* Top Badges Row */}
                                <div className="flex items-center flex-wrap gap-1.5 mb-1">
                                  <span
                                    className={cn(
                                      'text-[10px] font-bold px-2 py-0.5 rounded-md border',
                                      catMeta.badgeClass
                                    )}
                                  >
                                    {n.categoryLabel[l]}
                                  </span>

                                  {(n.priority === 'critical' || n.priority === 'high') && (
                                    <span
                                      className={cn(
                                        'text-[10px] font-bold px-1.5 py-0.5 rounded-md border flex items-center gap-1',
                                        prioMeta.badgeClass
                                      )}
                                    >
                                      <ShieldAlert className="h-2.5 w-2.5" />
                                      {n.priorityLabel[l]}
                                    </span>
                                  )}

                                  {n.case_number && (
                                    <span
                                      dir="ltr"
                                      className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-muted text-foreground border border-border/60"
                                    >
                                      #{displayCaseNumber(n.case_number, l)}
                                    </span>
                                  )}

                                  <span className="ms-auto text-[10px] text-muted-foreground flex items-center gap-1">
                                    {relTime(n.created_at)}
                                  </span>
                                </div>

                                {/* Main Notification Message */}
                                <p
                                  className={cn(
                                    'text-xs sm:text-[13px] leading-relaxed',
                                    !n.is_read ? 'font-semibold text-foreground' : 'text-foreground/80'
                                  )}
                                >
                                  {formatCaseNumbersInText(n.message, l)}
                                </p>

                                {/* Role Responsibility Guidance Box (The SaaS Role Helper) */}
                                <div className="mt-2 rounded-lg bg-muted/50 border border-border/70 p-2 text-[11px]">
                                  <div className="flex items-center justify-between gap-1 text-primary font-semibold mb-0.5">
                                    <span className="flex items-center gap-1">
                                      <UserCheck className="h-3 w-3 flex-shrink-0" />
                                      {l === 'ar'
                                        ? `دورك كـ (${n.roleGuidance.roleName.ar}):`
                                        : `Votre rôle (${n.roleGuidance.roleName.fr}) :`}
                                    </span>
                                    <span className="text-[10px] text-muted-foreground font-normal truncate">
                                      {n.roleGuidance.whyYou[l]}
                                    </span>
                                  </div>
                                  <p className="text-muted-foreground leading-snug">
                                    {n.roleGuidance.nextStep[l]}
                                  </p>
                                </div>

                                {/* Bottom Action Bar */}
                                <div className="mt-2.5 flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleActionClick(n);
                                    }}
                                    className="inline-flex items-center gap-1 text-[11px] font-bold text-primary hover:underline"
                                  >
                                    <span>{n.actionLabel[l]}</span>
                                    <ChevronRight className={cn('h-3.5 w-3.5', isRTL && 'rotate-180')} />
                                  </button>

                                  <div className="flex items-center gap-1 opacity-80 group-hover:opacity-100 transition-opacity">
                                    <button
                                      type="button"
                                      onClick={(e) => toggleRead(n, e)}
                                      title={
                                        n.is_read
                                          ? l === 'ar'
                                            ? 'تحديد كغير مقروء'
                                            : 'Marquer non lu'
                                          : l === 'ar'
                                          ? 'تحديد كمقروء'
                                          : 'Marquer lu'
                                      }
                                      className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                                    >
                                      {n.is_read ? <EyeOff className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => deleteOne(n.id, e)}
                                      title={l === 'ar' ? 'حذف الإشعار' : 'Supprimer'}
                                      className="p-1 rounded-md hover:bg-rose-500/10 text-muted-foreground hover:text-rose-600 transition-colors"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* SaaS Drawer Footer */}
          <div className="flex-shrink-0 border-t border-border bg-card px-4 py-2.5 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={seedDemoNotifications}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
            >
              <Wand2 className="h-3.5 w-3.5 text-primary" />
              <span>{l === 'ar' ? 'مزامنة الإشعارات الفورية' : 'Synchroniser'}</span>
            </button>

            <button
              type="button"
              onClick={openFullCenter}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>
                {l === 'ar' ? 'فتح مركز الإشعارات ودليل الأدوار' : 'Centre complet & Guide des rôles'}
              </span>
              <ArrowRight className={cn('h-3.5 w-3.5', isRTL && 'rotate-180')} />
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};

export default NotificationBell;
