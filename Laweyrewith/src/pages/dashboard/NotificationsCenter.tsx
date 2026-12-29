import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Bell,
  CheckCheck,
  Trash2,
  Search,
  Sparkles,
  Clock,
  Check,
  EyeOff,
  Wand2,
  ShieldAlert,
  UserCheck,
  Users,
  Settings2,
  ArrowRight,
  Inbox,
  Layers,
  Workflow,
  CheckCircle2,
  BellRing,
  Calendar,
  RefreshCw,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { apiGet, apiPut, apiPost, apiDelete } from '@/lib/api';
import { useAuth, type AppRole } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { useDirection } from '@/hooks/useDirection';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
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
import { useNotificationPreferences } from '@/hooks/useNotificationPreferences';
import { usePushNotifications } from '@/hooks/usePushNotifications';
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

const NotificationsCenter = () => {
  const { user, role } = useAuth();
  const { lang } = useLanguage();
  const { isRTL } = useDirection();
  const navigate = useNavigate();

  const l = lang === 'fr' ? 'fr' : 'ar';

  const [rawNotifs, setRawNotifs] = useState<RawNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [mainTab, setMainTab] = useState<'inbox' | 'roles' | 'preferences'>('inbox');

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'unread' | 'urgent' | 'my_role'>('all');
  const [categoryFilter, setCategoryFilter] = useState<NotificationCategory | 'all'>('all');
  const [previewRole, setPreviewRole] = useState<AppRole>((role as AppRole) || 'director');

  // Preferences hooks
  const { prefs, saving: prefsSaving, update: updatePrefs } = useNotificationPreferences();
  const { supported: pushSupported, isSubscribed, loading: pushLoading, subscribe, unsubscribe } = usePushNotifications();

  useEffect(() => {
    if (role) setPreviewRole(role);
  }, [role]);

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
  }, [loadNotifs]);

  const relTime = (s: string) =>
    formatDistanceToNow(new Date(s), { locale: lang === 'ar' ? ar : fr, addSuffix: true });

  const enrichedNotifs = useMemo(
    () => rawNotifs.map((n) => classifyNotification(n, previewRole)),
    [rawNotifs, previewRole]
  );

  const unreadCount = useMemo(() => enrichedNotifs.filter((n) => !n.is_read).length, [enrichedNotifs]);
  const urgentCount = useMemo(
    () => enrichedNotifs.filter((n) => n.priority === 'critical' || n.priority === 'high').length,
    [enrichedNotifs]
  );
  const roleRelevantCount = useMemo(
    () => enrichedNotifs.filter((n) => n.roleGuidance.targetRoles.includes(previewRole)).length,
    [enrichedNotifs, previewRole]
  );

  const filteredNotifs = useMemo(() => {
    return enrichedNotifs.filter((n) => {
      if (statusFilter === 'unread' && n.is_read) return false;
      if (statusFilter === 'urgent' && n.priority !== 'critical' && n.priority !== 'high') return false;
      if (statusFilter === 'my_role' && !n.roleGuidance.targetRoles.includes(previewRole)) return false;
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const inMsg = n.message.toLowerCase().includes(q);
        const inCase = (n.case_number || '').toLowerCase().includes(q) || (n.case_title || '').toLowerCase().includes(q);
        const inStep = n.roleGuidance.nextStep[l].toLowerCase().includes(q);
        if (!inMsg && !inCase && !inStep) return false;
      }
      return true;
    });
  }, [enrichedNotifs, statusFilter, categoryFilter, previewRole, searchQuery, l]);

  const currentRoleProfile = ROLE_INTELLIGENCE_MAP[previewRole] || ROLE_INTELLIGENCE_MAP.director;
  const ActiveRoleIcon = currentRoleProfile.Icon;

  const toggleRead = async (n: EnrichedNotification) => {
    const nextRead = !n.is_read;
    setRawNotifs((prev) => prev.map((item) => (item.id === n.id ? { ...item, is_read: nextRead } : item)));
    try {
      if (nextRead) {
        await apiPut(`/api/crud/notifications/${n.id}/read`, {});
      } else {
        await apiPut(`/api/crud/notifications/${n.id}/unread`, {});
      }
    } catch {
      loadNotifs();
    }
  };

  const deleteOne = async (id: string) => {
    setRawNotifs((prev) => prev.filter((item) => item.id !== id));
    try {
      await apiDelete(`/api/crud/notifications/${id}`);
      toast.success(l === 'ar' ? 'تم حذف الإشعار' : 'Notification supprimée', { id: 'notif-deleted' });
    } catch {
      loadNotifs();
    }
  };

  const markAllRead = async () => {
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

  const clearReadNotifications = async () => {
    const hasRead = rawNotifs.some((n) => n.is_read);
    if (!hasRead) return;
    setRawNotifs((prev) => prev.filter((n) => !n.is_read));
    try {
      await apiDelete('/api/crud/notifications/clear-read');
      toast.success(l === 'ar' ? 'تم تنظيف الإشعارات المقروءة' : 'Notifications lues supprimées');
    } catch {
      loadNotifs();
    }
  };

  const seedDemoNotifications = async () => {
    if (seeding) return;
    setSeeding(true);
    try {
      await apiPost('/api/crud/notifications/sync-real', {});
      await loadNotifs();
      toast.success(
        l === 'ar'
          ? 'تم فحص ومزامنة الإشعارات الحقيقية من ملفات المكتب بنجاح'
          : 'Notifications synchronisées depuis les dossiers réels'
      );
    } catch {
      toast.error(l === 'ar' ? 'تعذر مزامنة الإشعارات' : 'Erreur lors de la synchronisation');
    } finally {
      setSeeding(false);
    }
  };

  const handlePreviewRoleFromMatrix = (targetRole: AppRole) => {
    setPreviewRole(targetRole);
    setMainTab('inbox');
    toast.info(
      l === 'ar'
        ? `تم تفعيل منظور دور: ${ROLE_INTELLIGENCE_MAP[targetRole].title.ar}`
        : `Vue activée pour le rôle : ${ROLE_INTELLIGENCE_MAP[targetRole].title.fr}`
    );
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Page Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-border pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-10 w-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary">
              <Bell className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-foreground leading-snug">
                {l === 'ar'
                  ? 'مركز الإشعارات الذكي ودليل الأدوار المهنية'
                  : 'Centre de Notifications Intelligent & Matrice des Rôles'}
              </h1>
              <p className="hidden sm:block text-xs sm:text-sm text-muted-foreground mt-0.5">
                {l === 'ar'
                  ? 'نظام تنبيهات مؤسسي يربط كل إشعار بالمسؤوليات الدقيقة لكل دور داخل مكتب المحاماة'
                  : 'Système d\'alertes SaaS reliant chaque notification aux responsabilités de chaque membre du cabinet'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={seedDemoNotifications}
            disabled={seeding}
            className="gap-1.5 font-semibold border-primary/30 text-primary hover:bg-primary/10"
          >
            <RefreshCw className={cn('h-4 w-4', seeding && 'animate-spin')} />
            {seeding
              ? l === 'ar'
                ? 'جاري المزامنة...'
                : 'Synchronisation...'
              : l === 'ar'
              ? 'فحص ومزامنة الإشعارات الفورية'
              : 'Synchroniser les alertes'}
          </Button>

          {unreadCount > 0 && (
            <Button variant="outline" size="sm" onClick={markAllRead} className="gap-1.5">
              <CheckCheck className="h-4 w-4 text-emerald-600" />
              {l === 'ar' ? 'تحديد الكل كمقروء' : 'Tout marquer lu'}
            </Button>
          )}

          {rawNotifs.some((n) => n.is_read) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearReadNotifications}
              className="gap-1.5 text-muted-foreground hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
              {l === 'ar' ? 'حذف المقروءة' : 'Purger les lues'}
            </Button>
          )}
        </div>
      </div>

      {/* Role Lens Banner & KPI Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Role Perspective Selector Card */}
        <Card className="order-2 lg:order-1 lg:col-span-6 border-primary/25 bg-gradient-to-br from-primary/[0.04] via-background to-background">
          <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className={cn('h-11 w-11 rounded-xl flex items-center justify-center flex-shrink-0 shadow-sm', currentRoleProfile.iconBg)}>
                <ActiveRoleIcon className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center flex-wrap gap-2">
                  <span className="text-xs font-semibold text-muted-foreground">
                    {l === 'ar' ? 'عدسة الدور النشط:' : 'Perspective de rôle active :'}
                  </span>
                  <span className={cn('text-xs font-bold px-2 py-0.5 rounded-md border', currentRoleProfile.badgeColor)}>
                    {currentRoleProfile.title[l]}
                  </span>
                  {role === previewRole && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                      {l === 'ar' ? 'دورك الفعلي' : 'Votre rôle'}
                    </span>
                  )}
                </div>
                <p className="hidden sm:block text-xs text-muted-foreground mt-1 leading-relaxed">
                  {currentRoleProfile.summary[l]}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-1 flex-shrink-0 sm:min-w-[185px]">
              <label className="text-[11px] font-semibold text-muted-foreground">
                {l === 'ar' ? 'معاينة التوجيهات حسب الدور:' : 'Simuler un autre rôle :'}
              </label>
              <select
                value={previewRole}
                onChange={(e) => setPreviewRole(e.target.value as AppRole)}
                className="text-xs font-semibold bg-background border border-border rounded-lg px-2.5 py-2 text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_INTELLIGENCE_MAP[r].title[l]}
                  </option>
                ))}
              </select>
            </div>
          </CardContent>
        </Card>

        {/* 3 KPI Summary Cards */}
        <div className="order-1 lg:order-2 lg:col-span-6 grid grid-cols-3 gap-2 sm:gap-3">
          <Card className="border-border/70">
            <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
              <span className="text-[11px] sm:text-xs font-medium text-muted-foreground leading-tight">
                {l === 'ar' ? 'غير مقروءة' : 'Non lues'}
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-2xl font-bold text-foreground">{unreadCount}</span>
                <span className="text-[11px] text-primary font-medium">
                  {l === 'ar' ? `من أصل ${enrichedNotifs.length}` : `sur ${enrichedNotifs.length}`}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card className="border-rose-500/25 bg-rose-500/[0.02]">
            <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
              <span className="text-[11px] sm:text-xs font-medium text-rose-600 dark:text-rose-400 leading-tight">
                {l === 'ar' ? 'تنبيهات حرجة وعاجلة' : 'Alertes critiques'}
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-2xl font-bold text-rose-600 dark:text-rose-400">{urgentCount}</span>
                <ShieldAlert className="h-4 w-4 text-rose-500" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-emerald-500/25 bg-emerald-500/[0.02]">
            <CardContent className="p-3 sm:p-4 flex flex-col justify-between h-full">
              <span className="text-[11px] sm:text-xs font-medium text-emerald-700 dark:text-emerald-400 leading-tight">
                {l === 'ar' ? 'مرتبطة بدورك مباشرة' : 'Liées à ce rôle'}
              </span>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-2xl font-bold text-emerald-700 dark:text-emerald-400">{roleRelevantCount}</span>
                <UserCheck className="h-4 w-4 text-emerald-600" />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <Tabs value={mainTab} onValueChange={(v) => setMainTab(v as any)} className="space-y-4">
        <TabsList className="flex w-full justify-start overflow-x-auto no-scrollbar lg:w-auto lg:inline-flex h-auto p-1 bg-muted/70 rounded-xl">
          <TabsTrigger value="inbox" className="gap-2 py-2 px-4 rounded-lg text-xs sm:text-sm font-semibold">
            <Inbox className="h-4 w-4" />
            <span>{l === 'ar' ? 'الإشعارات' : 'Boîte de réception'}</span>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.2 text-[10px] rounded-full bg-rose-600 text-white font-bold">
                {unreadCount}
              </span>
            )}
          </TabsTrigger>

          <TabsTrigger value="roles" className="gap-2 py-2 px-4 rounded-lg text-xs sm:text-sm font-semibold">
            <Users className="h-4 w-4" />
            <span>{l === 'ar' ? 'دليل الأدوار' : 'Guide des rôles'}</span>
          </TabsTrigger>

          <TabsTrigger value="preferences" className="gap-2 py-2 px-4 rounded-lg text-xs sm:text-sm font-semibold">
            <Settings2 className="h-4 w-4" />
            <span>{l === 'ar' ? 'التفضيلات' : 'Préférences'}</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: SMART INBOX */}
        <TabsContent value="inbox" className="space-y-4">
          {/* Filter Bar */}
          <Card className="border-border/70">
            <CardContent className="p-3.5 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                {/* Status Tabs */}
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {[
                    { id: 'all', label: l === 'ar' ? 'جميع الإشعارات' : 'Toutes', count: enrichedNotifs.length },
                    { id: 'unread', label: l === 'ar' ? 'غير مقروءة' : 'Non lues', count: unreadCount },
                    { id: 'urgent', label: l === 'ar' ? 'عاجل وحرج' : 'Critiques', count: urgentCount },
                    {
                      id: 'my_role',
                      label: l === 'ar' ? `مهام دور (${currentRoleProfile.title.ar})` : `Mon rôle (${currentRoleProfile.title.fr})`,
                      count: roleRelevantCount,
                    },
                  ].map((tab) => {
                    const active = statusFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        onClick={() => setStatusFilter(tab.id as any)}
                        className={cn(
                          'flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg font-semibold transition-all whitespace-nowrap border',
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

                {/* Search Input */}
                <div className="relative w-full md:w-72">
                  <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={l === 'ar' ? 'بحث برقم الملف أو نص الإشعار...' : 'Rechercher par dossier ou texte...'}
                    className="ps-9 h-9 text-xs"
                  />
                </div>
              </div>

              {/* Category Filter Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1 border-t border-border/50">
                <span className="text-[11px] font-semibold text-muted-foreground me-1 flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" />
                  {l === 'ar' ? 'التصنيف:' : 'Catégorie :'}
                </span>
                <button
                  onClick={() => setCategoryFilter('all')}
                  className={cn(
                    'text-xs px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors',
                    categoryFilter === 'all'
                      ? 'bg-foreground text-background'
                      : 'bg-muted/60 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {l === 'ar' ? 'الكل' : 'Tout'}
                </button>
                {(Object.keys(CATEGORY_META) as NotificationCategory[]).map((cat) => {
                  const meta = CATEGORY_META[cat];
                  const active = categoryFilter === cat;
                  return (
                    <button
                      key={cat}
                      onClick={() => setCategoryFilter(active ? 'all' : cat)}
                      className={cn(
                        'flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-md font-medium whitespace-nowrap transition-colors border',
                        active ? meta.badgeClass : 'bg-muted/40 text-muted-foreground border-transparent hover:bg-muted'
                      )}
                    >
                      <span className={cn('h-2 w-2 rounded-full', meta.dotClass)} />
                      {meta.label[l]}
                    </button>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* Notification Cards List */}
          {loading && rawNotifs.length === 0 ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Card key={i} className="animate-pulse">
                  <CardContent className="p-5 flex gap-4">
                    <div className="h-12 w-12 rounded-xl bg-muted flex-shrink-0" />
                    <div className="flex-1 space-y-2.5">
                      <div className="h-4 bg-muted rounded w-1/4" />
                      <div className="h-4 bg-muted rounded w-3/4" />
                      <div className="h-14 bg-muted/60 rounded-xl w-full" />
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : filteredNotifs.length === 0 ? (
            <Card className="border-dashed">
              <CardContent className="py-16 flex flex-col items-center justify-center text-center gap-4">
                <div className="h-16 w-16 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center">
                  <Sparkles className="h-8 w-8 text-primary" />
                </div>
                <div className="max-w-md space-y-1">
                  <h3 className="font-bold text-base text-foreground">
                    {rawNotifs.length === 0
                      ? l === 'ar'
                        ? 'لا توجد إشعارات مسجلة حاليا'
                        : 'Aucune notification enregistrée'
                      : l === 'ar'
                      ? 'لا توجد إشعارات تطابق معايير البحث'
                      : 'Aucun résultat pour ces filtres'}
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {l === 'ar'
                      ? 'اضغط على زر "توليد إشعارات تجريبية للأدوار" لاختبار النظام ومشاهدة كيف يتم توجيه كل عضو في المكتب حسب دوره الوظيفي.'
                      : 'Cliquez sur "Simuler alertes par rôle" pour tester le moteur de responsabilités par rôle.'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button onClick={seedDemoNotifications} disabled={seeding} className="gap-2">
                    <Wand2 className="h-4 w-4" />
                    {l === 'ar' ? 'توليد إشعارات تجريبية للأدوار' : 'Simuler alertes par rôle'}
                  </Button>
                  {rawNotifs.length > 0 && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setStatusFilter('all');
                        setCategoryFilter('all');
                        setSearchQuery('');
                      }}
                    >
                      {l === 'ar' ? 'إلغاء الفلاتر' : 'Réinitialiser'}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {filteredNotifs.map((n) => {
                const catMeta = CATEGORY_META[n.category];
                const prioMeta = PRIORITY_META[n.priority];
                const CatIcon = catMeta.Icon;

                return (
                  <Card
                    key={n.id}
                    className={cn(
                      'transition-all hover:shadow-md overflow-hidden',
                      prioMeta.borderAccent,
                      !n.is_read ? 'border-primary/30 bg-primary/[0.015]' : 'border-border/70'
                    )}
                  >
                    <CardContent className="p-4 sm:p-5">
                      <div className="flex items-start gap-3 sm:gap-4">
                        {/* Icon */}
                        <div
                          className={cn(
                            'relative h-10 w-10 sm:h-12 sm:w-12 rounded-xl sm:rounded-2xl border flex items-center justify-center flex-shrink-0',
                            catMeta.iconBoxClass
                          )}
                        >
                          <CatIcon className="h-5 w-5 sm:h-6 sm:w-6" />
                          {!n.is_read && (
                            <span className="absolute -top-1 -start-1 h-3 w-3 rounded-full bg-rose-500 ring-2 ring-background" />
                          )}
                        </div>

                        {/* Main Content */}
                        <div className="flex-1 min-w-0 space-y-2.5">
                          <div className="flex items-center flex-wrap gap-2">
                            <span className={cn('text-xs font-bold px-2.5 py-0.5 rounded-md border', catMeta.badgeClass)}>
                              {n.categoryLabel[l]}
                            </span>

                            <span className={cn('text-xs font-bold px-2 py-0.5 rounded-md border', prioMeta.badgeClass)}>
                              {n.priorityLabel[l]}
                            </span>

                            {n.case_number && (
                              <span
                                dir="ltr"
                                className="text-xs font-mono font-bold px-2 py-0.5 rounded-md bg-muted text-foreground border border-border"
                              >
                                #{displayCaseNumber(n.case_number, l)}
                              </span>
                            )}

                            {n.court && (
                              <span className="text-xs text-muted-foreground bg-muted/60 px-2 py-0.5 rounded-md">
                                {n.court}
                              </span>
                            )}

                            <span className="ms-auto text-xs text-muted-foreground flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5" />
                              {relTime(n.created_at)}
                            </span>
                          </div>

                          <p
                            className={cn(
                              'text-sm sm:text-base leading-relaxed',
                              !n.is_read ? 'font-bold text-foreground' : 'text-foreground/85'
                            )}
                          >
                            {formatCaseNumbersInText(n.message, l)}
                          </p>

                          {/* Enterprise Role Responsibility Callout */}
                          <div className="rounded-xl bg-muted/50 border border-border/80 p-3.5 space-y-2">
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                              <div className="flex items-center flex-wrap gap-x-2 gap-y-1">
                                <span
                                  className={cn(
                                    'text-xs font-bold px-2 py-0.5 rounded border flex items-center gap-1.5',
                                    currentRoleProfile.badgeColor
                                  )}
                                >
                                  <UserCheck className="h-3.5 w-3.5" />
                                  {l === 'ar'
                                    ? `المطلوب منك كـ ${n.roleGuidance.roleName.ar}`
                                    : `Action pour ${n.roleGuidance.roleName.fr}`}
                                </span>
                                <span className="text-xs font-medium text-muted-foreground">
                                  — {n.roleGuidance.whyYou[l]}
                                </span>
                              </div>

                              {/* Target Roles Pills */}
                              <div className="hidden sm:flex items-center flex-wrap gap-1">
                                <span className="text-[10px] text-muted-foreground me-1">
                                  {l === 'ar' ? 'الأدوار المعنية:' : 'Rôles concernés :'}
                                </span>
                                {n.roleGuidance.targetRoles.map((tr) => (
                                  <button
                                    key={tr}
                                    type="button"
                                    onClick={() => setPreviewRole(tr)}
                                    className={cn(
                                      'text-[10px] px-1.5 py-0.5 rounded border transition-all',
                                      tr === previewRole
                                        ? ROLE_INTELLIGENCE_MAP[tr].badgeColor + ' font-bold'
                                        : 'bg-background text-muted-foreground border-border/60 hover:text-foreground'
                                    )}
                                  >
                                    {ROLE_INTELLIGENCE_MAP[tr].title[l]}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <p className="text-xs sm:text-sm text-foreground/90 leading-relaxed">
                              {n.roleGuidance.nextStep[l]}
                            </p>
                          </div>

                          {/* Card Footer Actions */}
                          <div className="flex items-center justify-between pt-1">
                            <Button
                              size="sm"
                              onClick={() => {
                                if (!n.is_read) toggleRead(n);
                                navigate(n.actionUrl);
                              }}
                              className="h-8 text-xs gap-1.5 font-semibold"
                            >
                              <span>{n.actionLabel[l]}</span>
                              <ArrowRight className={cn('h-3.5 w-3.5', isRTL && 'rotate-180')} />
                            </Button>

                            <div className="flex items-center gap-1.5">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => toggleRead(n)}
                                className="h-8 text-xs gap-1 text-muted-foreground hover:text-foreground"
                              >
                                {n.is_read ? (
                                  <>
                                    <EyeOff className="h-3.5 w-3.5" />
                                    <span>{l === 'ar' ? 'تحديد كغير مقروء' : 'Marquer non lu'}</span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                                    <span>{l === 'ar' ? 'تحديد كمقروء' : 'Marquer lu'}</span>
                                  </>
                                )}
                              </Button>

                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => deleteOne(n.id)}
                                className="h-8 text-xs gap-1 text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span className="hidden sm:inline">{l === 'ar' ? 'حذف' : 'Supprimer'}</span>
                              </Button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: ROLE & NOTIFICATION MATRIX */}
        <TabsContent value="roles" className="space-y-6">
          {/* Workflow Interdependence Banner */}
          <Card className="border-primary/25 bg-muted/30">
            <CardHeader className="pb-3">
              <div className="flex items-center gap-2 text-primary font-bold text-sm">
                <Workflow className="h-5 w-5" />
                <span>
                  {l === 'ar'
                    ? 'كيف تتكامل الإشعارات بين الأدوار الثمانية في المكتب؟ (سلسلة العمل القانوني)'
                    : 'Comment les notifications connectent les 8 rôles du cabinet ?'}
                </span>
              </div>
              <CardDescription className="text-xs leading-relaxed">
                {l === 'ar'
                  ? 'في مكاتب المحاماة الحديثة، الإشعار ليس مجرد رسالة تذكير، بل هو حلقة في سلسلة إجراءات مترابطة ينتقل فيها الملف من دور إلى آخر:'
                  : 'Dans un cabinet structuré, chaque notification déclenche l\'intervention d\'un rôle précis dans la chaîne procédurale :'}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-0">
              {[
                {
                  step: '01',
                  role: ROLE_INTELLIGENCE_MAP.procedures_clerk.title[l],
                  desc:
                    l === 'ar'
                      ? 'يرصد تحديث بوابة محاكم أو يسجل تاريخ تبليغ الحكم، فيطلق النظام تلقائيا عداد الأجل القانوني.'
                      : 'Enregistre la date de notification ou synchronise Mahakim, déclenchant le compte à rebours du délai.',
                },
                {
                  step: '02',
                  role: `${ROLE_INTELLIGENCE_MAP.director.title[l]} / ${ROLE_INTELLIGENCE_MAP.partner.title[l]}`,
                  desc:
                    l === 'ar'
                      ? 'يستقبل تنبيه الأجل الحرج، فيقرر استراتيجية الطعن ويسند مهمة صياغة المذكرة للمحامي المتمرن.'
                      : 'Reçoit l\'alerte de délai critique, décide de la stratégie et assigne la rédaction au stagiaire.',
                },
                {
                  step: '03',
                  role: `${ROLE_INTELLIGENCE_MAP.trainee.title[l]} / ${ROLE_INTELLIGENCE_MAP.clerk.title[l]}`,
                  desc:
                    l === 'ar'
                      ? 'يتلقى المحامي المتمرن إشعار التكليف لإعداد المسودة، ويجهز الكاتب العام الملف الورقي للجلسة.'
                      : 'Le stagiaire rédige le projet assigné tandis que le secrétariat prépare le dossier d\'audience.',
                },
                {
                  step: '04',
                  role: `${ROLE_INTELLIGENCE_MAP.accountant.title[l]} / ${ROLE_INTELLIGENCE_MAP.client.title[l]}`,
                  desc:
                    l === 'ar'
                      ? 'عند صدور الحكم، يتلقى المحاسب إشعار إعداد بيان التصفية والأتعاب، ويصل الموكل إشعار بمستجدات ملفه.'
                      : 'Après jugement, le comptable prépare la liquidation et le client est informé de l\'avancement.',
                },
              ].map((item) => (
                <div key={item.step} className="rounded-xl border border-border bg-background p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-primary">{item.role}</span>
                    <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-primary/10 text-primary">
                      {item.step}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* 8 Role Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {ALL_ROLES.map((r) => {
              const profile = ROLE_INTELLIGENCE_MAP[r];
              const RIcon = profile.Icon;
              const isCurrentPreview = previewRole === r;

              return (
                <Card
                  key={r}
                  className={cn(
                    'flex flex-col justify-between transition-all',
                    isCurrentPreview ? 'ring-2 ring-primary border-primary' : 'border-border/80'
                  )}
                >
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className={cn('h-11 w-11 rounded-xl flex items-center justify-center shadow-sm', profile.iconBg)}>
                          <RIcon className="h-5 w-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <CardTitle className="text-base">{profile.title[l]}</CardTitle>
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-muted text-muted-foreground">
                              {r}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                            {profile.summary[l]}
                          </p>
                        </div>
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-3">
                      {/* Primary Notification Categories */}
                      <div>
                        <p className="text-[11px] font-bold text-muted-foreground mb-1.5">
                          {l === 'ar' ? 'أنواع الإشعارات الأساسية التي يستقبلها:' : 'Catégories de notifications reçues :'}
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {profile.primaryCategories.map((cat) => {
                            const cm = CATEGORY_META[cat];
                            return (
                              <span
                                key={cat}
                                className={cn('text-[11px] font-semibold px-2 py-0.5 rounded-md border flex items-center gap-1', cm.badgeClass)}
                              >
                                <span className={cn('h-1.5 w-1.5 rounded-full', cm.dotClass)} />
                                {cm.label[l]}
                              </span>
                            );
                          })}
                        </div>
                      </div>

                      {/* Core Responsibilities */}
                      <div>
                        <p className="text-[11px] font-bold text-muted-foreground mb-1.5">
                          {l === 'ar' ? 'المسؤوليات والإجراءات عند تلقي التنبيه:' : 'Responsabilités clés :'}
                        </p>
                        <ul className="space-y-1.5">
                          {profile.coreResponsibilities[l].map((resp, idx) => (
                            <li key={idx} className="text-xs text-foreground/90 flex items-start gap-2">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 flex-shrink-0 mt-0.5" />
                              <span>{resp}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Sample Alert Example */}
                      {profile.sampleAlerts[0] && (
                        <div className="rounded-xl bg-muted/50 border border-border/70 p-3 space-y-1">
                          <span className="text-[10px] font-bold text-primary uppercase">
                            {l === 'ar' ? 'مثال تطبيقي لإشعار هذا الدور:' : 'Exemple d\'alerte :'}
                          </span>
                          <p className="text-xs font-semibold text-foreground">
                            "{profile.sampleAlerts[0].message[l]}"
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {profile.sampleAlerts[0].actionHint[l]}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="pt-3 border-t border-border/60 flex items-center justify-between gap-2">
                      <span className="text-[11px] text-muted-foreground truncate">
                        {profile.workflowConnection[l]}
                      </span>
                      <Button
                        variant={isCurrentPreview ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => handlePreviewRoleFromMatrix(r)}
                        className="h-8 text-xs flex-shrink-0"
                      >
                        {isCurrentPreview
                          ? l === 'ar'
                            ? 'العدسة النشطة حاليا'
                            : 'Perspective active'
                          : l === 'ar'
                          ? 'معاينة الإشعارات بهذا الدور'
                          : 'Simuler ce rôle'}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        {/* TAB 3: NOTIFICATION PREFERENCES */}
        <TabsContent value="preferences" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
                    <BellRing className="h-5 w-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base">
                      {l === 'ar' ? 'إشعارات المتصفح الفورية (Web Push)' : 'Notifications Push du Navigateur'}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {l === 'ar'
                        ? 'استلام تنبيهات فورية على سطح المكتب أو الهاتف حتى عندما تكون المنصة مغلقة'
                        : 'Recevoir des alertes même lorsque l\'application est fermée'}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between p-3.5 rounded-xl border border-border bg-muted/30">
                  <div>
                    <p className="text-sm font-semibold">
                      {l === 'ar' ? 'تفعيل الإشعارات الفورية على هذا الجهاز' : 'Activer Web Push sur cet appareil'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {!pushSupported
                        ? l === 'ar'
                          ? 'المتصفح الحالي لا يدعم إشعارات Web Push'
                          : 'Votre navigateur ne supporte pas Web Push'
                        : isSubscribed
                        ? l === 'ar'
                          ? 'الجهاز متصل ومفعل لاستقبال التنبيهات الحرجة'
                          : 'Appareil connecté aux alertes critiques'
                        : l === 'ar'
                        ? 'اضغط للتفعيل ومنح صلاحية التنبيه للمتصفح'
                        : 'Cliquez pour autoriser les notifications'}
                    </p>
                  </div>
                  <Switch
                    disabled={!pushSupported || pushLoading}
                    checked={isSubscribed}
                    onCheckedChange={async (checked) => {
                      if (checked) {
                        await subscribe();
                      } else {
                        await unsubscribe();
                      }
                    }}
                  />
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-xl border border-border">
                  <div>
                    <p className="text-sm font-semibold">
                      {l === 'ar' ? 'تمكين إشعارات النظام العامة' : 'Activer les notifications système'}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {l === 'ar'
                        ? 'التحكم الشامل في إرسال التنبيهات لحسابك'
                        : 'Contrôle global des alertes pour votre compte'}
                    </p>
                  </div>
                  <Switch
                    disabled={prefsSaving}
                    checked={prefs.push_enabled}
                    onCheckedChange={(v) => updatePrefs({ push_enabled: v })}
                  />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-600">
                    <Calendar className="h-5 w-5" />
                  </div>
                  <div>
                    <CardTitle className="text-base">
                      {l === 'ar' ? 'قواعد التذكير الآلي والمزامنة' : 'Règles de Rappel Automatique'}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {l === 'ar'
                        ? 'تخصيص الأوقات والأحداث التي يرسل فيها النظام تنبيهات تلقائية'
                        : 'Personnaliser les déclencheurs automatiques de notifications'}
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  {
                    key: 'session_reminder_24h' as const,
                    title: l === 'ar' ? 'تذكير قبل الجلسة بـ 24 ساعة' : 'Rappel 24h avant l\'audience',
                    desc:
                      l === 'ar'
                        ? 'إرسال تنبيه مسائي بجدول جلسات الغد لتجهيز الملفات'
                        : 'Alerte la veille pour préparer les dossiers d\'audience',
                  },
                  {
                    key: 'session_reminder_1h' as const,
                    title: l === 'ar' ? 'تذكير عاجل قبل الجلسة بساعة واحدة' : 'Rappel urgent 1h avant l\'audience',
                    desc:
                      l === 'ar'
                        ? 'تنبيه عالي الأولوية للمحامي المكلف بالحضور في القاعة'
                        : 'Alerte haute priorité avant le début de la séance',
                  },
                  {
                    key: 'new_procedures' as const,
                    title: l === 'ar' ? 'إشعارات مزامنة بوابة محاكم (Mahakim)' : 'Alertes de synchronisation Mahakim',
                    desc:
                      l === 'ar'
                        ? 'إشعار فوري عند رصد إجراء جديد أو ملف تبليغي/تنفيذي'
                        : 'Notification dès qu\'une nouvelle procédure est détectée',
                  },
                  {
                    key: 'case_status_updates' as const,
                    title: l === 'ar' ? 'تغييرات حالة الملفات والأحكام' : 'Changements de statut des dossiers',
                    desc:
                      l === 'ar'
                        ? 'تنبيه عند صدور حكم أو تغيير مرحلة الملف القضائي'
                        : 'Alerte lors d\'un jugement ou changement d\'étape',
                  },
                  {
                    key: 'gcal_auto_sync' as const,
                    title: l === 'ar' ? 'المزامنة التلقائية مع تقويم Google' : 'Synchronisation auto Google Calendar',
                    desc:
                      l === 'ar'
                        ? 'إضافة مواعيد الجلسات والآجال تلقائيا إلى تقويمك المهني'
                        : 'Ajouter automatiquement les audiences à Google Calendar',
                  },
                ].map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between p-3 rounded-xl border border-border/70 hover:bg-muted/30 transition-colors"
                  >
                    <div className="pe-3">
                      <p className="text-xs sm:text-sm font-semibold text-foreground">{item.title}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{item.desc}</p>
                    </div>
                    <Switch
                      disabled={prefsSaving}
                      checked={prefs[item.key]}
                      onCheckedChange={(v) => updatePrefs({ [item.key]: v })}
                    />
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default NotificationsCenter;
