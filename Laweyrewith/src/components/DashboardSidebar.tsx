import { useEffect, useState } from 'react';
import NotificationBell from './NotificationBell';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeToggle from './ThemeToggle';
import PushNotificationPrompt from './PushNotificationPrompt';
import { Link, useLocation, Location, useNavigate } from 'react-router-dom';
import { useAuth, AppRole } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { useDirection } from '@/hooks/useDirection';
import { clearLastRoute } from '@/hooks/useLastRoute';
import { cn } from '@/lib/utils';
import {
  Scale, LayoutDashboard, Gavel, CalendarDays, Users,
  FileText, DollarSign, BarChart3, Settings, User,
  UserCog, Mail, FileBarChart, Globe, ScrollText,
  LogOut, Menu, Stamp, FileSignature, Home,
  ChevronDown, ListTodo, Shield, Search, Inbox,
  Archive, BookOpen, Bell, Plus, Lock, MoreHorizontal,
} from 'lucide-react';
import GlobalSearch from './GlobalSearch';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { useLicense } from '@/hooks/useLicense';

interface MenuItem {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  path: string;
  roles: AppRole[];
  feature?: string;
  badge?: { ar: string; fr: string; cls?: string };
}

interface MenuGroup {
  label: string;
  items: MenuItem[];
  defaultOpen?: boolean;
}

const menuGroups: MenuGroup[] = [
  {
    label: '',
    defaultOpen: true,
    items: [
      {
        icon: LayoutDashboard,
        label: 'nav.home',
        path: '/dashboard',
        roles: ['director', 'partner', 'clerk', 'content_writer', 'trainee', 'procedures_clerk', 'accountant'],
      },
      {
        icon: Bell,
        label: 'nav.notifications',
        path: '/dashboard/notifications',
        roles: ['director', 'partner', 'clerk', 'content_writer', 'trainee', 'procedures_clerk', 'accountant', 'client'],
      },
    ],
  },
  {
    label: 'group.caseManagement',
    defaultOpen: true,
    items: [
      { icon: Gavel, label: 'nav.cases', path: '/dashboard/cases', roles: ['director', 'partner', 'clerk', 'trainee'] },
      { icon: CalendarDays, label: 'nav.sessions', path: '/dashboard/court-sessions', roles: ['director', 'partner', 'clerk', 'trainee', 'procedures_clerk'] },
      { icon: Users, label: 'nav.clients', path: '/dashboard/clients', roles: ['director', 'partner', 'clerk'] },
      { icon: ListTodo, label: 'nav.tasks', path: '/dashboard/tasks', roles: ['director', 'partner', 'clerk', 'trainee'] },
      {
        icon: Shield,
        label: 'nav.deadlines',
        path: '/dashboard/legal-deadlines',
        roles: ['director', 'partner', 'clerk', 'procedures_clerk'],
      },
      { icon: Inbox, label: 'nav.legalRequests', path: '/dashboard/legal-requests', roles: ['director', 'partner', 'clerk', 'procedures_clerk'] },
    ],
  },
  {
    label: 'group.archive',
    defaultOpen: true,
    items: [
      { icon: Gavel, label: 'nav.archivePrimary', path: '/dashboard/archive-primary', roles: ['director', 'partner', 'clerk'] },
      { icon: Scale, label: 'nav.archiveAppeal', path: '/dashboard/archive-appeal', roles: ['director', 'partner', 'clerk', 'procedures_clerk'] },
      { icon: BookOpen, label: 'nav.archiveCassation', path: '/dashboard/archive-cassation', roles: ['director', 'partner', 'clerk', 'procedures_clerk'] },
      { icon: Archive, label: 'nav.centralArchive', path: '/dashboard/central-archive', roles: ['director', 'partner', 'clerk'] },
    ],
  },
  {
    label: 'group.financeAndDocs',
    defaultOpen: true,
    items: [
      { icon: DollarSign, label: 'nav.billing', path: '/dashboard/billing', roles: ['director', 'partner', 'accountant'] },
      { icon: Scale, label: 'nav.liquidationStatements', path: '/dashboard/liquidation-statements', roles: ['director', 'partner', 'accountant'] },
      { icon: FileSignature, label: 'nav.documents', path: '/dashboard/documents', roles: ['director', 'partner', 'clerk', 'trainee'] },
      { icon: Stamp, label: 'nav.letterheads', path: '/dashboard/letterheads', roles: ['director', 'partner'] },
    ],
  },
  {
    label: 'group.content',
    defaultOpen: true,
    items: [
      { icon: FileText, label: 'nav.articles', path: '/dashboard/articles', roles: ['director', 'partner', 'content_writer'], feature: 'articles' },
      { icon: BookOpen, label: 'nav.knowledge', path: '/dashboard/knowledge-base', roles: ['director', 'partner'] },
      { icon: Scale, label: 'nav.cassation', path: '/dashboard/cassation', roles: ['director', 'partner'], feature: 'cassation' },
      { icon: Mail, label: 'nav.newsletter', path: '/dashboard/newsletter', roles: ['director', 'content_writer'], feature: 'newsletter' },
    ],
  },
  {
    label: 'group.adminAndAnalysis',
    defaultOpen: true,
    items: [
      { icon: BarChart3, label: 'nav.analytics', path: '/dashboard/analytics', roles: ['director', 'partner'], feature: 'analytics' },
      { icon: FileBarChart, label: 'nav.reports', path: '/dashboard/reports', roles: ['director'], feature: 'reports' },
      { icon: UserCog, label: 'nav.users', path: '/dashboard/users', roles: ['director'] },
      { icon: Globe, label: 'nav.seo', path: '/dashboard/seo', roles: ['director', 'content_writer'], feature: 'seo' },
      { icon: ScrollText, label: 'nav.auditLog', path: '/dashboard/audit-log', roles: ['director'], feature: 'audit' },
    ],
  },
];

const settingsItems: MenuItem[] = [
  { icon: Settings, label: 'nav.settings', path: '/dashboard/settings', roles: ['director', 'partner'] },
  { icon: User, label: 'nav.profile', path: '/dashboard/profile', roles: ['director', 'partner', 'clerk', 'content_writer', 'client', 'trainee', 'procedures_clerk', 'accountant'] },
];

const NavItem = ({ item, isActive, onClick }: { item: MenuItem; isActive: boolean; onClick?: () => void }) => {
  const { t, lang } = useLanguage();
  const handleClick = () => {
    if (item.path === '/dashboard') clearLastRoute();
    onClick?.();
  };
  return (
    <Link
      to={item.path}
      onClick={handleClick}
      data-testid={`nav-${item.path.replace('/dashboard/', '').replace('/', '-')}`}
      className={cn(
        'group flex items-center justify-between h-9 px-3 rounded-md text-[13px] transition-colors duration-150',
        isActive
          ? 'bg-white dark:bg-card text-primary font-semibold border-s-2 border-primary shadow-xs'
          : 'text-foreground/85 font-medium hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-foreground'
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        <item.icon className={cn('h-4 w-4 shrink-0 transition-colors', isActive ? 'text-primary' : 'text-muted-foreground group-hover:text-foreground')} />
        <span className="truncate">{t(item.label)}</span>
      </div>
      {item.badge && (
        <span className={cn('text-[10px] px-1.5 py-0.2 rounded font-mono tabular-nums leading-none', item.badge.cls || 'bg-muted text-muted-foreground')}>
          {lang === 'ar' ? item.badge.ar : item.badge.fr}
        </span>
      )}
    </Link>
  );
};

const CollapsibleGroup = ({ group, location, role, features, onNavigate }: { group: MenuGroup; location: Location; role: AppRole | null; features: string[]; onNavigate?: () => void }) => {
  const { t, dir } = useLanguage();
  const visibleItems = role
    ? group.items.filter(item =>
        item.roles.includes(role) &&
        (!item.feature || features.includes(item.feature))
      )
    : [];
  const isAnyActive = visibleItems.some(i => location.pathname === i.path);
  const storeKey = `nav_group_closed:${group.label}`;
  const [open, setOpenState] = useState(() => isAnyActive || localStorage.getItem(storeKey) !== '1');
  const setOpen = (v: boolean) => {
    setOpenState(v);
    try { v ? localStorage.removeItem(storeKey) : localStorage.setItem(storeKey, '1'); } catch { /* private mode */ }
  };

  if (visibleItems.length === 0) return null;

  if (!group.label) {
    return (
      <div className="space-y-0.5">
        {visibleItems.map(item => (
          <NavItem key={item.path} item={item} isActive={location.pathname === item.path} onClick={onNavigate} />
        ))}
      </div>
    );
  }

  return (
    <div className="pt-3 first:pt-0">
      <button
        type="button"
        aria-expanded={open}
        className="w-full flex items-center justify-between h-7 px-3 text-[11px] font-semibold tracking-wide text-muted-foreground hover:text-foreground transition-colors"
        onClick={() => setOpen(!open)}
      >
        <span>{t(group.label)}</span>
        <ChevronDown className={cn('h-3.5 w-3.5 text-muted-foreground/60 transition-transform duration-150', !open && (dir === 'rtl' ? 'rotate-90' : '-rotate-90'))} />
      </button>
      {open && (
        <div className="mt-0.5 space-y-0.5">
          {visibleItems.map(item => (
            <NavItem key={item.path} item={item} isActive={location.pathname === item.path} onClick={onNavigate} />
          ))}
        </div>
      )}
    </div>
  );
};

const SidebarContent = ({ onNavigate, syncIndicator }: { onNavigate?: () => void; syncIndicator?: React.ReactNode }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { signOut, user, role } = useAuth();
  const { t, lang } = useLanguage();
  const { features } = useLicense();

  const initials = (user?.user_metadata?.full_name || user?.email || 'U')
    .split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);

  const roleLabel: Partial<Record<AppRole, { ar: string; fr: string }>> = {
    director: { ar: 'مدير المكتب • هيئة البيضاء', fr: 'Avocat Directeur • Barreau de Casablanca' },
    partner: { ar: 'محامي شريك', fr: 'Avocat Associé' },
    clerk: { ar: 'كاتب عام', fr: 'Secrétaire Général' },
    content_writer: { ar: 'محرر محتوى', fr: 'Rédacteur Juridique' },
    client: { ar: 'موكل', fr: 'Espace Client' },
    trainee: { ar: 'محامي متمرن', fr: 'Avocat Stagiaire' },
    procedures_clerk: { ar: 'كاتب إجراءات وتبليغ', fr: 'Clerc de Procédures' },
    accountant: { ar: 'محاسب المكتب', fr: 'Comptable' },
  };

  const visibleSettingsItems = role ? settingsItems.filter(item => item.roles.includes(role)) : [];
  const canCreateCase = role === 'director' || role === 'partner' || role === 'clerk';

  return (
    <div className="flex flex-col h-full bg-[#FAF9F5] dark:bg-[#1A1D20] text-foreground select-none">
      {/* Firm Identity Brand Header */}
      <div className="px-4 py-4 border-b border-[#bfc9c4] dark:border-border flex items-center justify-between shrink-0">
        <Link to="/dashboard" className="flex items-center gap-2.5 min-w-0" onClick={() => { clearLastRoute(); onNavigate?.(); }}>
          <div className="w-9 h-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center shrink-0 shadow-sm border border-[#004237]">
            <Scale className="h-5 w-5" />
          </div>
          <div className="flex flex-col min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-base text-primary dark:text-[#98d2c3] tracking-tight">نبراس</span>
              <span className="text-xs text-muted-foreground/60 font-medium">|</span>
              <span className="text-xs font-semibold font-mono tracking-wider text-muted-foreground">NIBRAS</span>
            </div>
            <span className="text-[11px] text-muted-foreground truncate mt-0.5">
              {lang === 'ar' ? 'نظام تسيير ديوان المحاماة' : 'Système de gestion de cabinet'}
            </span>
          </div>
        </Link>
      </div>

      {/* Action CTA: Nouveau Dossier */}
      {canCreateCase && (
        <div className="p-3 pb-1 shrink-0">
          <Button
            onClick={() => {
              navigate('/dashboard/cases?new=1');
              onNavigate?.();
            }}
            className="w-full h-9 flex items-center justify-center gap-2 bg-primary hover:bg-[#004237] text-primary-foreground font-semibold text-xs rounded-md shadow-xs transition-all"
          >
            <Plus className="h-4 w-4" />
            <span>{lang === 'ar' ? 'تسجيل ملف جديد' : 'Nouveau Dossier'}</span>
          </Button>
        </div>
      )}

      {/* Scrollable Navigation Groups */}
      <ScrollArea className="flex-1 min-h-0">
        <nav className="p-2.5 space-y-1">
          {menuGroups.map((group, gi) => (
            <CollapsibleGroup key={gi} group={group} location={location} role={role} features={features} onNavigate={onNavigate} />
          ))}

          {visibleSettingsItems.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#bfc9c4]/60 dark:border-border space-y-0.5">
              <span className="flex items-center h-7 px-3 text-[11px] font-semibold tracking-wide text-muted-foreground">
                {t('nav.settings')}
              </span>
              {visibleSettingsItems.map(item => (
                <NavItem key={item.path} item={item} isActive={location.pathname === item.path} onClick={onNavigate} />
              ))}
            </div>
          )}
        </nav>
      </ScrollArea>

      {/* Sync Queue status if present */}
      {syncIndicator && (
        <div className="px-3 py-1.5 border-t border-[#bfc9c4]/60 dark:border-border shrink-0">
          {syncIndicator}
        </div>
      )}

      {/* Bottom User Profile Block */}
      <div className="p-3 border-t border-[#bfc9c4] dark:border-border bg-white dark:bg-card shrink-0">
        <div className="flex items-center justify-between gap-2">
          <Link
            to="/dashboard/profile"
            onClick={onNavigate}
            className="flex items-center gap-2.5 min-w-0 flex-1 hover:opacity-80 transition-opacity"
          >
            <div className="w-8 h-8 rounded-md bg-[#FAF9F5] dark:bg-muted border border-[#bfc9c4] dark:border-border flex items-center justify-center font-bold text-xs text-primary font-mono shrink-0">
              {initials}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-foreground truncate leading-tight">
                {user?.user_metadata?.full_name || user?.email?.split('@')[0] || t('dashboard.user')}
              </span>
              <span className="text-[10px] text-muted-foreground truncate mt-0.5">
                {(role && roleLabel[role]?.[lang]) || role}
              </span>
            </div>
          </Link>

          <Button
            variant="ghost"
            size="icon"
            onClick={signOut}
            title={t('nav.logout')}
            className="h-8 w-8 text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 rounded-md shrink-0"
            data-testid="btn-signout"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
};

// ── Mobile bottom navigation ────────────────────────────────────────────────
// The 4 most-used destinations of the current role, always one tap away on a phone,
// plus "More" which opens the full menu. Order = priority; only items the role can see are used.
const BOTTOM_PRIORITY: { path: string; short: { ar: string; fr: string } }[] = [
  { path: '/dashboard', short: { ar: 'الرئيسية', fr: 'Accueil' } },
  { path: '/dashboard/cases', short: { ar: 'الملفات', fr: 'Dossiers' } },
  { path: '/dashboard/court-sessions', short: { ar: 'الجلسات', fr: 'Audiences' } },
  { path: '/dashboard/billing', short: { ar: 'المالية', fr: 'Finance' } },
  { path: '/dashboard/legal-deadlines', short: { ar: 'الآجال', fr: 'Délais' } },
  { path: '/dashboard/tasks', short: { ar: 'المهام', fr: 'Tâches' } },
  { path: '/dashboard/articles', short: { ar: 'المقالات', fr: 'Articles' } },
  { path: '/dashboard/legal-requests', short: { ar: 'الطلبات', fr: 'Requêtes' } },
  { path: '/dashboard/liquidation-statements', short: { ar: 'التصفية', fr: 'Liquidation' } },
  { path: '/dashboard/newsletter', short: { ar: 'النشرة', fr: 'Newsletter' } },
  { path: '/dashboard/notifications', short: { ar: 'الإشعارات', fr: 'Alertes' } },
  { path: '/dashboard/profile', short: { ar: 'حسابي', fr: 'Profil' } },
];

const MobileBottomNav = ({ onMore }: { onMore: () => void }) => {
  const location = useLocation();
  const { role } = useAuth();
  const { lang } = useLanguage();
  const { features } = useLicense();

  useEffect(() => {
    document.documentElement.classList.add('has-bottom-nav');
    return () => document.documentElement.classList.remove('has-bottom-nav');
  }, []);

  if (!role) return null;
  const allItems = [...menuGroups.flatMap(g => g.items), ...settingsItems];
  const visible = BOTTOM_PRIORITY
    .map(p => ({ p, item: allItems.find(i => i.path === p.path) }))
    .filter(({ item }) => item && item.roles.includes(role) && (!item.feature || features.includes(item.feature)))
    .slice(0, 4);

  const isActive = (path: string) =>
    path === '/dashboard' ? location.pathname === '/dashboard' : location.pathname === path || location.pathname.startsWith(path + '/');

  return (
    <nav
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#FAF9F5]/95 dark:bg-[#1A1D20]/95 backdrop-blur border-t border-[#bfc9c4] dark:border-border pb-[env(safe-area-inset-bottom)]"
      aria-label={lang === 'ar' ? 'التنقل السريع' : 'Navigation rapide'}
      data-testid="bottom-nav"
    >
      <div className="grid h-16" style={{ gridTemplateColumns: `repeat(${visible.length + 1}, minmax(0, 1fr))` }}>
        {visible.map(({ p, item }) => {
          const active = isActive(p.path);
          const Icon = item!.icon;
          return (
            <Link
              key={p.path}
              to={p.path}
              onClick={() => { if (p.path === '/dashboard') clearLastRoute(); }}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
                active ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {active && <span className="absolute top-0 inset-x-5 h-0.5 rounded-full bg-primary" />}
              <Icon className="h-5 w-5" />
              <span className="truncate max-w-full px-1">{p.short[lang]}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={onMore}
          className="flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors"
          data-testid="bottom-nav-more"
        >
          <MoreHorizontal className="h-5 w-5" />
          <span>{lang === 'ar' ? 'المزيد' : 'Plus'}</span>
        </button>
      </div>
    </nav>
  );
};

const DashboardSidebar = ({ syncIndicator }: { syncIndicator?: React.ReactNode }) => {
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const { t } = useLanguage();
  const { sheetSide } = useDirection();

  return (
    <>
      {/* Mobile Top Navbar */}
      <div className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 bg-[#FAF9F5] dark:bg-[#1A1D20] border-b border-[#bfc9c4] dark:border-border flex items-center px-2 sm:px-4 gap-1.5 sm:gap-3">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" data-testid="mobile-menu-btn">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side={sheetSide}
            className="p-0 w-[248px] bg-[#FAF9F5] dark:bg-[#1A1D20] border-none [&>button]:hidden"
          >
            <SidebarContent onNavigate={() => setOpen(false)} syncIndicator={syncIndicator} />
          </SheetContent>
        </Sheet>

        <Link to="/dashboard" className="flex items-center gap-2 min-w-0" onClick={() => clearLastRoute()}>
          <div className="h-7 w-7 shrink-0 rounded-md bg-primary flex items-center justify-center">
            <Scale className="h-3.5 w-3.5 text-primary-foreground" />
          </div>
          <span className="hidden min-[360px]:inline font-bold text-sm text-foreground truncate whitespace-nowrap">نبراس<span className="hidden sm:inline"> | NIBRAS</span></span>
        </Link>

        <div className="flex-1" />

        <Sheet open={searchOpen} onOpenChange={setSearchOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={t('dashboard.search')}>
              <Search className="h-4 w-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="top" className="p-4 bg-background border-b border-border h-auto">
            <div className="pt-2">
              <GlobalSearch />
            </div>
          </SheetContent>
        </Sheet>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <ThemeToggle />
          <LanguageSwitcher />
          <NotificationBell />
        </div>
      </div>

      <MobileBottomNav onMore={() => setOpen(true)} />

      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-[248px] bg-[#FAF9F5] dark:bg-[#1A1D20] flex-col h-screen sticky top-0 shrink-0 border-e border-[#bfc9c4] dark:border-border z-30 select-none">
        <SidebarContent syncIndicator={syncIndicator} />
      </aside>

      <PushNotificationPrompt />
    </>
  );
};

export default DashboardSidebar;
