import { useState } from 'react';
import NotificationBell from './NotificationBell';
import LanguageSwitcher from './LanguageSwitcher';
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
  iconColor?: string;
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
      { icon: LayoutDashboard, label: 'nav.home', path: '/dashboard', roles: ['director', 'partner', 'clerk', 'content_writer', 'trainee', 'procedures_clerk', 'accountant'], iconColor: 'text-blue-500' },
    ],
  },
  {
    label: 'group.caseManagement',
    defaultOpen: true,
    items: [
      { icon: Gavel, label: 'nav.cases', path: '/dashboard/cases', roles: ['director', 'partner', 'clerk', 'trainee'], iconColor: 'text-indigo-500' },
      { icon: CalendarDays, label: 'nav.sessions', path: '/dashboard/court-sessions', roles: ['director', 'partner', 'clerk', 'trainee', 'procedures_clerk'], iconColor: 'text-cyan-500' },
      { icon: Users, label: 'nav.clients', path: '/dashboard/clients', roles: ['director', 'partner', 'clerk'], iconColor: 'text-emerald-500' },
      { icon: ListTodo, label: 'nav.tasks', path: '/dashboard/tasks', roles: ['director', 'partner', 'clerk', 'trainee'], iconColor: 'text-violet-500' },
      { icon: Shield, label: 'nav.deadlines', path: '/dashboard/legal-deadlines', roles: ['director', 'partner', 'clerk', 'procedures_clerk'], iconColor: 'text-red-500' },
      { icon: Inbox, label: 'nav.legalRequests', path: '/dashboard/legal-requests', roles: ['director', 'partner', 'clerk', 'procedures_clerk'], iconColor: 'text-fuchsia-500' },
    ],
  },
  {
    label: 'group.financeAndDocs',
    defaultOpen: true,
    items: [
      { icon: DollarSign, label: 'nav.billing', path: '/dashboard/billing', roles: ['director', 'partner', 'accountant'], iconColor: 'text-green-500' },
      { icon: FileSignature, label: 'nav.docGenerator', path: '/dashboard/document-generator', roles: ['director', 'partner', 'clerk', 'trainee'], iconColor: 'text-purple-500' },
      { icon: BookOpen, label: 'nav.docTemplates', path: '/dashboard/document-templates', roles: ['director', 'partner', 'clerk'], iconColor: 'text-orange-500' },
      { icon: Stamp, label: 'nav.letterheads', path: '/dashboard/letterheads', roles: ['director', 'partner'], iconColor: 'text-rose-500' },
    ],
  },
  {
    label: 'group.content',
    defaultOpen: false,
    items: [
      { icon: FileText, label: 'nav.articles', path: '/dashboard/articles', roles: ['director', 'partner', 'content_writer'], iconColor: 'text-amber-500', feature: 'articles' },
      { icon: BookOpen, label: 'nav.knowledge', path: '/dashboard/knowledge-base', roles: ['director', 'partner'], iconColor: 'text-teal-500' },
      { icon: Scale, label: 'nav.cassation', path: '/dashboard/cassation', roles: ['director', 'partner'], iconColor: 'text-amber-600', feature: 'cassation' },
      { icon: Brain, label: 'nav.semanticSearch', path: '/dashboard/ruling-search', roles: ['director', 'partner', 'clerk'], iconColor: 'text-indigo-600', feature: 'cassation' },
      { icon: Mail, label: 'nav.newsletter', path: '/dashboard/newsletter', roles: ['director', 'content_writer'], iconColor: 'text-sky-500', feature: 'newsletter' },
    ],
  },
  {
    label: 'group.adminAndAnalysis',
    defaultOpen: false,
    items: [
      { icon: BarChart3, label: 'nav.analytics', path: '/dashboard/analytics', roles: ['director', 'partner'], iconColor: 'text-violet-500', feature: 'analytics' },
      { icon: FileBarChart, label: 'nav.reports', path: '/dashboard/reports', roles: ['director'], iconColor: 'text-orange-500', feature: 'reports' },
      { icon: UserCog, label: 'nav.users', path: '/dashboard/users', roles: ['director'], iconColor: 'text-slate-500' },
      { icon: Globe, label: 'nav.seo', path: '/dashboard/seo', roles: ['director', 'content_writer'], iconColor: 'text-lime-600', feature: 'seo' },
      { icon: ScrollText, label: 'nav.auditLog', path: '/dashboard/audit-log', roles: ['director'], iconColor: 'text-neutral-500', feature: 'audit' },
    ],
  },
];

const settingsItems: MenuItem[] = [
  { icon: Settings, label: 'nav.settings', path: '/dashboard/settings', roles: ['director', 'partner'], iconColor: 'text-gray-500' },
  { icon: User, label: 'nav.profile', path: '/dashboard/profile', roles: ['director', 'partner', 'clerk', 'content_writer', 'client', 'trainee', 'procedures_clerk', 'accountant'], iconColor: 'text-gray-500' },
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
        'group flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-150 relative',
        isActive
          ? 'bg-primary/10 text-primary font-semibold'
          : 'text-foreground/70 hover:bg-accent hover:text-foreground'
      )}
    >
      {isActive && <span className="absolute right-0 top-1/2 -translate-y-1/2 h-6 w-[3px] bg-primary rounded-full" />}
      <item.icon className={cn('h-[18px] w-[18px] shrink-0 transition-colors', isActive ? 'text-primary' : (item.iconColor || 'text-muted-foreground'))} />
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
    <div className="mt-3 first:mt-0">
      <button
        className="w-full flex items-center justify-between px-3 py-2 cursor-pointer hover:opacity-80 transition-opacity rounded-md"
        onClick={() => setOpen(o => !o)}
      >
        <span className={cn(
          'text-xs font-bold uppercase tracking-wider',
          isAnyActive ? 'text-primary/70' : 'text-muted-foreground/60'
        )}>
          {t(group.label)}
        </span>
        <ChevronDown className={cn('h-4 w-4 text-muted-foreground/50 transition-transform duration-200', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="space-y-0.5 mt-1">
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

  const roleColor: Partial<Record<AppRole, string>> = {
    director: 'bg-primary/15 text-primary',
    partner: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400',
    clerk: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-400',
    content_writer: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400',
    client: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400',
    trainee: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-400',
    procedures_clerk: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400',
    accountant: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400',
  };

  const visibleSettingsItems = role ? settingsItems.filter(item => item.roles.includes(role)) : [];

  return (
    <div className="flex flex-col h-full">
      <div className="h-16 px-4 flex items-center justify-between border-b border-border/50 shrink-0">
        <Link to="/dashboard" className="flex items-center gap-3 min-w-0" onClick={() => { clearLastRoute(); onNavigate?.(); }}>
          <div className="h-9 w-9 rounded-xl bg-primary flex items-center justify-center shrink-0 shadow-md shadow-primary/25">
            <Scale className="h-5 w-5 text-primary-foreground" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-foreground leading-tight">محاماة ذكية</p>
            <p className="text-[11px] text-muted-foreground leading-tight">{t('sidebar.systemTitle')}</p>
          </div>
        </Link>
        <div className="flex items-center gap-1">
          <LanguageSwitcher />
          <NotificationBell />
        </div>
      </div>

      <div className="px-3 py-3 border-b border-border/50 shrink-0">
        <Link
          to="/dashboard/profile"
          onClick={onNavigate}
          className="flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-accent transition-colors"
        >
          <Avatar className="h-9 w-9 shrink-0 ring-2 ring-primary/20">
            <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-foreground truncate">
              {user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'المستخدم'}
            </p>
            <span className={cn('inline-block text-[11px] font-medium px-2 py-0.5 rounded-md mt-0.5', (role && roleColor[role]) || 'bg-muted text-muted-foreground')}>
              {(role && roleLabel[role]?.[lang]) || role}
            </span>
          </div>
        </Link>
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <nav className="px-3 py-3">
          {menuGroups.map((group, gi) => (
            <CollapsibleGroup key={gi} group={group} location={location} role={role} features={features} onNavigate={onNavigate} />
          ))}

          {visibleSettingsItems.length > 0 && (
            <div className="mt-4 pt-3 border-t border-border/50 space-y-0.5">
              <span className="block px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground/60">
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
        <div className="px-3 py-2 border-t border-border/50 shrink-0">
          {syncIndicator}
        </div>
      )}

      <div className="px-3 py-3 border-t border-border/50 shrink-0 space-y-1">
        <Link to="/" onClick={onNavigate} className="block">
          <Button variant="ghost" size="sm" className="w-full justify-start gap-3 text-muted-foreground hover:text-foreground text-sm h-10 rounded-lg">
            <Home className="h-[18px] w-[18px]" />
            {t('sidebar.mainSite')}
          </Button>
        </Link>
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-3 text-destructive hover:text-destructive hover:bg-destructive/10 text-sm h-10 rounded-lg"
          onClick={signOut}
          data-testid="btn-signout"
        >
          <LogOut className="h-[18px] w-[18px]" />
          {t('nav.logout')}
        </Button>
      </div>
    </div>
  );
};

const DashboardSidebar = ({ syncIndicator }: { syncIndicator?: React.ReactNode }) => {
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <>
      <div className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 bg-background/95 backdrop-blur-sm border-b border-border/50 flex items-center px-4 gap-3" dir="rtl">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" data-testid="mobile-menu-btn">
              <Menu className="h-6 w-6" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="p-0 w-[280px] bg-background border-l border-border">
            <SidebarContent onNavigate={() => setOpen(false)} syncIndicator={syncIndicator} />
          </SheetContent>
        </Sheet>

        <Link to="/dashboard" className="flex items-center gap-2.5 shrink-0" onClick={() => clearLastRoute()}>
          <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center shadow-sm">
            <Scale className="h-4 w-4 text-primary-foreground" />
          </div>
          <span className="font-bold text-base text-foreground">محاماة ذكية</span>
        </Link>

        <div className="flex-1" />

        <Sheet open={searchOpen} onOpenChange={setSearchOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" aria-label="بحث">
              <Search className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="top" className="p-4 bg-background border-b border-border h-auto">
            <div className="pt-2">
              <GlobalSearch />
            </div>
          </SheetContent>
        </Sheet>

        <div className="flex items-center gap-1">
          {syncIndicator}
          <NotificationBell />
        </div>
      </div>

      <aside className="hidden lg:flex w-64 bg-background border-l border-border/50 flex-col h-screen sticky top-0 shrink-0">
        <SidebarContent syncIndicator={syncIndicator} />
      </aside>

      <PushNotificationPrompt />
    </>
  );
};

export default DashboardSidebar;
