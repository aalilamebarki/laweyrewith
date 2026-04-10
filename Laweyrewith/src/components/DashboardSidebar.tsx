import { useState } from 'react';
import NotificationBell from './NotificationBell';
import LanguageSwitcher from './LanguageSwitcher';
import ThemeToggle from './ThemeToggle';
import PushNotificationPrompt from './PushNotificationPrompt';
import { Link, useLocation, Location } from 'react-router-dom';
import { useAuth, AppRole } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { clearLastRoute } from '@/hooks/useLastRoute';
import { cn } from '@/lib/utils';
import {
  Scale, LayoutDashboard, Gavel, CalendarDays, Users,
  FileText, DollarSign, BarChart3, Settings, User,
  UserCog, Mail, FileBarChart, Globe, ScrollText,
  BookOpen, LogOut, Menu, Stamp, FileSignature, Home,
  ChevronDown, Brain, ListTodo, Shield, Search, Inbox,
  Archive, Bell, CheckCircle2,
} from 'lucide-react';
import GlobalSearch from './GlobalSearch';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { useLicense } from '@/hooks/useLicense';

interface MenuItem {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  path: string;
  roles: AppRole[];
  feature?: string;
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
      { icon: LayoutDashboard, label: 'nav.home', path: '/dashboard', roles: ['director', 'partner', 'clerk', 'content_writer', 'trainee', 'procedures_clerk', 'accountant'] },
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
      { icon: Shield, label: 'nav.deadlines', path: '/dashboard/legal-deadlines', roles: ['director', 'partner', 'clerk', 'procedures_clerk'] },
      { icon: Inbox, label: 'nav.legalRequests', path: '/dashboard/legal-requests', roles: ['director', 'partner', 'clerk', 'procedures_clerk'] },
    ],
  },
  {
    label: 'group.archive',
    defaultOpen: false,
    items: [
      { icon: Gavel, label: 'nav.archivePrimary', path: '/dashboard/archive-primary', roles: ['director', 'partner', 'clerk'] },
      { icon: Bell, label: 'nav.archiveNotification', path: '/dashboard/archive-notification', roles: ['director', 'partner', 'clerk', 'procedures_clerk'] },
      { icon: CheckCircle2, label: 'nav.archiveExecution', path: '/dashboard/archive-execution', roles: ['director', 'partner', 'clerk', 'procedures_clerk'] },
      { icon: Archive, label: 'nav.centralArchive', path: '/dashboard/central-archive', roles: ['director', 'partner', 'clerk'] },
    ],
  },
  {
    label: 'group.financeAndDocs',
    defaultOpen: true,
    items: [
      { icon: DollarSign, label: 'nav.billing', path: '/dashboard/billing', roles: ['director', 'partner', 'accountant'] },
      { icon: FileSignature, label: 'nav.docGenerator', path: '/dashboard/document-generator', roles: ['director', 'partner', 'clerk', 'trainee'] },
      { icon: BookOpen, label: 'nav.docTemplates', path: '/dashboard/document-templates', roles: ['director', 'partner', 'clerk'] },
      { icon: Stamp, label: 'nav.letterheads', path: '/dashboard/letterheads', roles: ['director', 'partner'] },
    ],
  },
  {
    label: 'group.content',
    defaultOpen: false,
    items: [
      { icon: FileText, label: 'nav.articles', path: '/dashboard/articles', roles: ['director', 'partner', 'content_writer'], feature: 'articles' },
      { icon: BookOpen, label: 'nav.knowledge', path: '/dashboard/knowledge-base', roles: ['director', 'partner'] },
      { icon: Scale, label: 'nav.cassation', path: '/dashboard/cassation', roles: ['director', 'partner'], feature: 'cassation' },
      { icon: Brain, label: 'nav.semanticSearch', path: '/dashboard/ruling-search', roles: ['director', 'partner', 'clerk'], feature: 'cassation' },
      { icon: Mail, label: 'nav.newsletter', path: '/dashboard/newsletter', roles: ['director', 'content_writer'], feature: 'newsletter' },
    ],
  },
  {
    label: 'group.adminAndAnalysis',
    defaultOpen: false,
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
  const { t } = useLanguage();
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
        'flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-all duration-150 relative',
        isActive
          ? 'bg-primary/10 text-primary font-semibold'
          : 'text-muted-foreground hover:text-foreground hover:bg-muted/50'
      )}
    >
      {isActive && <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-0.5 bg-primary rounded-full" />}
      <item.icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-primary' : 'text-muted-foreground/70')} />
      <span className="flex-1 truncate">{t(item.label)}</span>
    </Link>
  );
};

const CollapsibleGroup = ({ group, location, role, features, onNavigate }: { group: MenuGroup; location: Location; role: AppRole | null; features: string[]; onNavigate?: () => void }) => {
  const { t } = useLanguage();
  const visibleItems = role
    ? group.items.filter(item =>
        item.roles.includes(role) &&
        (!item.feature || features.includes(item.feature))
      )
    : [];
  const isAnyActive = visibleItems.some(i => location.pathname === i.path);
  const [open, setOpen] = useState(group.defaultOpen || isAnyActive);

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
    <div className="mt-4 first:mt-0">
      <button
        className="w-full flex items-center justify-between px-3 py-1.5 cursor-pointer hover:opacity-80 transition-opacity rounded-md"
        onClick={() => setOpen(!open)}
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/50">
          {t(group.label)}
        </span>
        <ChevronDown className={cn('h-3 w-3 text-muted-foreground/40 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="mt-1 space-y-0.5">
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
  const { signOut, user, role } = useAuth();
  const { t, lang } = useLanguage();
  const { features } = useLicense();

  const initials = (user?.user_metadata?.full_name || user?.email || 'U')
    .split(' ').map((w: string) => w[0]).join('').toUpperCase().slice(0, 2);

  const roleLabel: Partial<Record<AppRole, { ar: string; fr: string }>> = {
    director: { ar: 'مدير', fr: 'Directeur' },
    partner: { ar: 'شريك', fr: 'Associé' },
    clerk: { ar: 'كاتب', fr: 'Greffier' },
    content_writer: { ar: 'محرر', fr: 'Rédacteur' },
    client: { ar: 'موكل', fr: 'Client' },
    trainee: { ar: 'متدرب', fr: 'Stagiaire' },
    procedures_clerk: { ar: 'كاتب إجراءات', fr: 'Clerc de procédures' },
    accountant: { ar: 'محاسب', fr: 'Comptable' },
  };

  const visibleSettingsItems = role ? settingsItems.filter(item => item.roles.includes(role)) : [];

  return (
    <div className="flex flex-col h-full bg-background">
      <div className="h-14 px-4 flex items-center justify-between border-b border-border/30 shrink-0">
        <Link to="/dashboard" className="flex items-center gap-2.5 min-w-0" onClick={() => { clearLastRoute(); onNavigate?.(); }}>
          <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center shrink-0">
            <Scale className="h-4 w-4 text-primary-foreground" />
          </div>
          <span className="text-sm font-bold text-foreground truncate whitespace-nowrap">{t('app.name')}</span>
        </Link>
        <div className="flex items-center gap-0.5">
          <ThemeToggle />
          <LanguageSwitcher />
          <NotificationBell />
        </div>
      </div>

      <div className="px-3 py-3 border-b border-border/30 shrink-0">
        <Link
          to="/dashboard/profile"
          onClick={onNavigate}
          className="flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-muted/50 transition-colors"
        >
          <Avatar className="h-8 w-8 shrink-0">
            <AvatarFallback className="bg-primary/10 text-primary text-xs font-bold">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground truncate">
              {user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Utilisateur'}
            </p>
            <p className="text-[11px] text-muted-foreground">
              {(role && roleLabel[role]?.[lang]) || role}
            </p>
          </div>
        </Link>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <nav className="px-2 py-3">
          {menuGroups.map((group, gi) => (
            <CollapsibleGroup key={gi} group={group} location={location} role={role} features={features} onNavigate={onNavigate} />
          ))}

          {visibleSettingsItems.length > 0 && (
            <div className="mt-4 pt-3 border-t border-border/30 space-y-0.5">
              <span className="block px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/50">
                {t('nav.settings')}
              </span>
              {visibleSettingsItems.map(item => (
                <NavItem key={item.path} item={item} isActive={location.pathname === item.path} onClick={onNavigate} />
              ))}
            </div>
          )}
        </nav>
      </ScrollArea>

      {syncIndicator && (
        <div className="px-3 py-2 border-t border-border/30 shrink-0">
          {syncIndicator}
        </div>
      )}

      <div className="px-3 py-3 border-t border-border/30 shrink-0 space-y-0.5">
        <Link to="/" onClick={onNavigate} className="block">
          <Button variant="ghost" size="sm" className="w-full justify-start gap-2.5 text-muted-foreground hover:text-foreground text-[13px] h-9 rounded-lg">
            <Home className="h-4 w-4" />
            {t('sidebar.mainSite')}
          </Button>
        </Link>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-2.5 text-red-500/80 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/20 text-[13px] h-9 rounded-lg"
          onClick={signOut}
          data-testid="btn-signout"
        >
          <LogOut className="h-4 w-4" />
          {t('nav.logout')}
        </Button>
      </div>
    </div>
  );
};

const DashboardSidebar = ({ syncIndicator }: { syncIndicator?: React.ReactNode }) => {
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const { t, lang } = useLanguage();
  const isRTL = lang === 'ar';

  return (
    <>
      <div className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 bg-background border-b border-border/40 flex items-center px-4 gap-3">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" data-testid="mobile-menu-btn">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side={isRTL ? 'right' : 'left'}
            className={cn('p-0 w-[272px] bg-background', isRTL ? 'border-l border-border/40' : 'border-r border-border/40')}
          >
            <SidebarContent onNavigate={() => setOpen(false)} syncIndicator={syncIndicator} />
          </SheetContent>
        </Sheet>

        <Link to="/dashboard" className="flex items-center gap-2 shrink-0" onClick={() => clearLastRoute()}>
          <div className="h-7 w-7 rounded-md bg-primary flex items-center justify-center">
            <Scale className="h-3.5 w-3.5 text-primary-foreground" />
          </div>
          <span className="font-bold text-sm text-foreground truncate whitespace-nowrap">{t('app.name')}</span>
        </Link>

        <div className="flex-1" />

        <Sheet open={searchOpen} onOpenChange={setSearchOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="Rechercher">
              <Search className="h-4 w-4" />
            </Button>
          </SheetTrigger>
          <SheetContent side="top" className="p-4 bg-background border-b border-border h-auto">
            <div className="pt-2">
              <GlobalSearch />
            </div>
          </SheetContent>
        </Sheet>

        <div className="flex items-center gap-0.5">
          <ThemeToggle />
          {syncIndicator}
          <NotificationBell />
        </div>
      </div>

      <aside className={cn('hidden lg:flex w-60 bg-background flex-col h-screen sticky top-0 shrink-0', isRTL ? 'border-l border-border/30' : 'border-r border-border/30')}>
        <SidebarContent syncIndicator={syncIndicator} />
      </aside>

      <PushNotificationPrompt />
    </>
  );
};

export default DashboardSidebar;
