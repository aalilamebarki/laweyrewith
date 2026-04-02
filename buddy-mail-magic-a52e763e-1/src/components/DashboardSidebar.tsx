import { useState } from 'react';
import NotificationBell from './NotificationBell';
import LanguageSwitcher from './LanguageSwitcher';
import PushNotificationPrompt from './PushNotificationPrompt';
import { Link, useLocation, Location } from 'react-router-dom';
import { useAuth, AppRole } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';
import {
  Scale, LayoutDashboard, Gavel, CalendarDays, Users,
  FileText, DollarSign, BarChart3, Settings, User,
  UserCog, Mail, FileBarChart, Globe, ScrollText,
  BookOpen, LogOut, Menu, Stamp, FileSignature, Home,
  ChevronDown, ChevronUp, MapPin, Building2, Brain,
  ListTodo, Shield, Zap, Search, ShieldCheck, Send,
} from 'lucide-react';
import GlobalSearch from './GlobalSearch';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Badge } from '@/components/ui/badge';

interface MenuItem {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  path: string;
  roles: AppRole[];
  iconColor?: string;
  badge?: string;
}

interface MenuGroup {
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  items: MenuItem[];
  collapsible?: boolean;
}

interface QuickAction {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  path: string;
}

const menuGroups: MenuGroup[] = [
  {
    label: '',
    items: [
      {
        icon: LayoutDashboard,
        label: 'nav.home',
        path: '/dashboard',
        roles: ['director', 'partner', 'clerk', 'content_writer', 'trainee', 'procedures_clerk', 'accountant'],
        iconColor: 'text-blue-500',
      },
    ],
  },
  {
    label: 'group.caseManagement',
    collapsible: false,
    items: [
      {
        icon: Gavel,
        label: 'nav.cases',
        path: '/dashboard/cases',
        roles: ['director', 'partner', 'clerk', 'trainee'],
        iconColor: 'text-indigo-500',
      },
      {
        icon: CalendarDays,
        label: 'nav.sessions',
        path: '/dashboard/court-sessions',
        roles: ['director', 'partner', 'clerk', 'trainee', 'procedures_clerk'],
        iconColor: 'text-cyan-500',
      },
      {
        icon: Users,
        label: 'nav.clients',
        path: '/dashboard/clients',
        roles: ['director', 'partner', 'clerk'],
        iconColor: 'text-emerald-500',
      },
      {
        icon: ListTodo,
        label: 'nav.tasks',
        path: '/dashboard/tasks',
        roles: ['director', 'partner', 'clerk', 'trainee'],
        iconColor: 'text-violet-500',
      },
      {
        icon: Send,
        label: 'nav.legalRequests',
        path: '/dashboard/legal-requests',
        roles: ['director', 'partner', 'clerk', 'trainee', 'procedures_clerk'],
        iconColor: 'text-amber-500',
      },
      {
        icon: Shield,
        label: 'nav.deadlines',
        path: '/dashboard/legal-deadlines',
        roles: ['director', 'partner', 'clerk', 'procedures_clerk'],
        iconColor: 'text-red-500',
      },
      {
        icon: MapPin,
        label: 'nav.courtMap',
        path: '/court-map',
        roles: ['director', 'partner', 'clerk', 'trainee', 'procedures_clerk'],
        iconColor: 'text-rose-500',
      },
    ],
  },
  {
    label: 'group.financeAndDocs',
    collapsible: false,
    items: [
      {
        icon: DollarSign,
        label: 'nav.billing',
        path: '/dashboard/billing',
        roles: ['director', 'partner', 'accountant'],
        iconColor: 'text-green-500',
      },
      {
        icon: FileSignature,
        label: 'nav.docGenerator',
        path: '/dashboard/document-generator',
        roles: ['director', 'partner', 'clerk', 'trainee'],
        iconColor: 'text-purple-500',
      },
      {
        icon: BookOpen,
        label: 'nav.docTemplates',
        path: '/dashboard/document-templates',
        roles: ['director', 'partner', 'clerk'],
        iconColor: 'text-orange-500',
      },
      {
        icon: Stamp,
        label: 'nav.letterheads',
        path: '/dashboard/letterheads',
        roles: ['director', 'partner'],
        iconColor: 'text-rose-500',
      },
    ],
  },
  {
    label: 'group.content',
    collapsible: true,
    items: [
      {
        icon: FileText,
        label: 'nav.articles',
        path: '/dashboard/articles',
        roles: ['director', 'partner', 'content_writer'],
        iconColor: 'text-amber-500',
      },
      {
        icon: BookOpen,
        label: 'nav.knowledge',
        path: '/dashboard/knowledge-base',
        roles: ['director', 'partner'],
        iconColor: 'text-teal-500',
      },
      {
        icon: Scale,
        label: 'nav.cassation',
        path: '/dashboard/cassation',
        roles: ['director', 'partner'],
        iconColor: 'text-amber-600',
      },
      {
        icon: Brain,
        label: 'nav.semanticSearch',
        path: '/dashboard/ruling-search',
        roles: ['director', 'partner', 'clerk'],
        iconColor: 'text-indigo-600',
      },
      {
        icon: Mail,
        label: 'nav.newsletter',
        path: '/dashboard/newsletter',
        roles: ['director', 'content_writer'],
        iconColor: 'text-sky-500',
      },
    ],
  },
  {
    label: 'group.adminAndAnalysis',
    collapsible: true,
    items: [
      {
        icon: BarChart3,
        label: 'nav.analytics',
        path: '/dashboard/analytics',
        roles: ['director', 'partner'],
        iconColor: 'text-violet-500',
      },
      {
        icon: FileBarChart,
        label: 'nav.reports',
        path: '/dashboard/reports',
        roles: ['director'],
        iconColor: 'text-orange-500',
      },
      {
        icon: UserCog,
        label: 'nav.users',
        path: '/dashboard/users',
        roles: ['director'],
        iconColor: 'text-slate-500',
      },
      {
        icon: Globe,
        label: 'nav.seo',
        path: '/dashboard/seo',
        roles: ['director', 'content_writer'],
        iconColor: 'text-lime-500',
      },
      {
        icon: ScrollText,
        label: 'nav.auditLog',
        path: '/dashboard/audit-log',
        roles: ['director'],
        iconColor: 'text-neutral-500',
      },
      {
        icon: ShieldCheck,
        label: 'nav.licenses',
        path: '/dashboard/licenses',
        roles: ['director'],
        iconColor: 'text-emerald-500',
      },
    ],
  },
];

const settingsItems: MenuItem[] = [
  {
    icon: Settings,
    label: 'nav.settings',
    path: '/dashboard/settings',
    roles: ['director', 'partner'],
    iconColor: 'text-muted-foreground',
  },
  {
    icon: User,
    label: 'nav.profile',
    path: '/dashboard/profile',
    roles: ['director', 'partner', 'clerk', 'content_writer', 'client', 'trainee', 'procedures_clerk', 'accountant'],
    iconColor: 'text-muted-foreground',
  },
];

const quickActionsMap: Partial<Record<AppRole, QuickAction[]>> = {
  director: [
    { icon: Gavel, label: 'quick.cases', path: '/dashboard/cases' },
    { icon: CalendarDays, label: 'quick.sessions', path: '/dashboard/court-sessions' },
    { icon: ListTodo, label: 'quick.tasks', path: '/dashboard/tasks' },
    { icon: DollarSign, label: 'quick.billing', path: '/dashboard/billing' },
  ],
  partner: [
    { icon: Gavel, label: 'quick.cases', path: '/dashboard/cases' },
    { icon: CalendarDays, label: 'quick.sessions', path: '/dashboard/court-sessions' },
    { icon: ListTodo, label: 'quick.tasks', path: '/dashboard/tasks' },
    { icon: DollarSign, label: 'quick.billing', path: '/dashboard/billing' },
  ],
  clerk: [
    { icon: Gavel, label: 'quick.cases', path: '/dashboard/cases' },
    { icon: CalendarDays, label: 'quick.sessions', path: '/dashboard/court-sessions' },
    { icon: Shield, label: 'nav.deadlines', path: '/dashboard/legal-deadlines' },
    { icon: ListTodo, label: 'quick.tasks', path: '/dashboard/tasks' },
  ],
  procedures_clerk: [
    { icon: CalendarDays, label: 'quick.sessions', path: '/dashboard/court-sessions' },
    { icon: Shield, label: 'nav.deadlines', path: '/dashboard/legal-deadlines' },
    { icon: MapPin, label: 'nav.courtMap', path: '/court-map' },
  ],
  trainee: [
    { icon: Gavel, label: 'quick.myCases', path: '/dashboard/cases' },
    { icon: CalendarDays, label: 'quick.sessions', path: '/dashboard/court-sessions' },
    { icon: ListTodo, label: 'quick.myTasks', path: '/dashboard/tasks' },
    { icon: MapPin, label: 'nav.courtMap', path: '/court-map' },
  ],
  accountant: [
    { icon: LayoutDashboard, label: 'nav.dashboard', path: '/dashboard' },
    { icon: DollarSign, label: 'nav.billing', path: '/dashboard/billing' },
  ],
  content_writer: [
    { icon: FileText, label: 'nav.articles', path: '/dashboard/articles' },
    { icon: Mail, label: 'nav.newsletter', path: '/dashboard/newsletter' },
    { icon: Globe, label: 'nav.seo', path: '/dashboard/seo' },
  ],
};

const NavItem = ({
  item,
  isActive,
  onClick,
}: {
  item: MenuItem;
  isActive: boolean;
  onClick?: () => void;
}) => {
  const { t } = useLanguage();
  return (
    <Link
      to={item.path}
      onClick={onClick}
      data-testid={`nav-${item.path.replace('/dashboard/', '').replace('/', '-')}`}
      className={cn(
        'group flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm transition-all duration-150 relative',
        isActive
          ? 'bg-primary/10 text-primary font-semibold'
          : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
      )}
    >
      {isActive && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-0.5 bg-primary rounded-full" />
      )}
      <item.icon
        className={cn(
          'h-4 w-4 shrink-0 transition-colors',
          isActive ? 'text-primary' : (item.iconColor || 'text-muted-foreground')
        )}
      />
      <span className="flex-1 truncate">{t(item.label)}</span>
      {item.badge && (
        <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-semibold shrink-0">
          {item.badge}
        </Badge>
      )}
    </Link>
  );
};

const NavGroup = ({
  group,
  location,
  role,
  onNavigate,
}: {
  group: MenuGroup;
  location: Location;
  role: AppRole | null;
  onNavigate?: () => void;
}) => {
  const { t } = useLanguage();
  const visibleItems = role
    ? group.items.filter(item => item.roles.includes(role))
    : [];

  const [collapsed, setCollapsed] = useState(false);

  if (visibleItems.length === 0) return null;

  const isAnyActive = visibleItems.some(i => location.pathname === i.path);

  return (
    <div>
      {group.label && (
        <button
          className={cn(
            'w-full flex items-center justify-between px-3 py-1.5 mt-3',
            group.collapsible && 'cursor-pointer hover:opacity-80 transition-opacity'
          )}
          onClick={() => group.collapsible && setCollapsed(c => !c)}
          disabled={!group.collapsible}
        >
          <span className={cn(
            'text-[10px] font-bold uppercase tracking-widest',
            isAnyActive ? 'text-primary/60' : 'text-muted-foreground/50'
          )}>
            {t(group.label)}
          </span>
          {group.collapsible && (
            collapsed
              ? <ChevronDown className="h-3 w-3 text-muted-foreground/50" />
              : <ChevronUp className="h-3 w-3 text-muted-foreground/50" />
          )}
        </button>
      )}
      {!collapsed && (
        <div className="space-y-0.5 mt-0.5">
          {visibleItems.map((item) => (
            <NavItem
              key={item.path}
              item={item}
              isActive={location.pathname === item.path}
              onClick={onNavigate}
            />
          ))}
        </div>
      )}
    </div>
  );
};

const QuickActions = ({
  role,
  location,
  onNavigate,
}: {
  role: AppRole | null;
  location: Location;
  onNavigate?: () => void;
}) => {
  const { t } = useLanguage();
  if (!role) return null;
  const actions = quickActionsMap[role];
  if (!actions || actions.length === 0) return null;

  return (
    <div className="px-3 py-2 border-b border-border/60 shrink-0">
      <div className="flex items-center gap-1.5 mb-2 px-0.5">
        <Zap className="h-3 w-3 text-amber-500" />
        <span className="text-[10px] font-bold text-muted-foreground/60 uppercase tracking-widest">
          {t('dashboard.quickActions')}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {actions.map(action => {
          const isActive = location.pathname === action.path;
          return (
            <Link
              key={action.path}
              to={action.path}
              onClick={onNavigate}
              className={cn(
                'flex flex-col items-center gap-1 py-2 px-1 rounded-lg text-center transition-all duration-150',
                isActive
                  ? 'bg-primary/10 text-primary'
                  : 'bg-muted/60 text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
            >
              <action.icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-primary' : '')} />
              <span className="text-[10px] font-medium leading-none truncate w-full text-center">
                {t(action.label)}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
};

const SidebarContent = ({
  onNavigate,
  syncIndicator,
}: {
  onNavigate?: () => void;
  syncIndicator?: React.ReactNode;
}) => {
  const location = useLocation();
  const { signOut, user, role } = useAuth();
  const { t, lang } = useLanguage();

  const initials = (user?.user_metadata?.full_name || user?.email || 'U')
    .split(' ')
    .map((w: string) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const roleLabel: Partial<Record<AppRole, { ar: string; fr: string }>> = {
    director:          { ar: 'مدير',             fr: 'Directeur' },
    partner:           { ar: 'شريك',             fr: 'Associé' },
    clerk:             { ar: 'كاتب',             fr: 'Greffier' },
    content_writer:    { ar: 'محرر',             fr: 'Rédacteur' },
    client:            { ar: 'موكل',             fr: 'Client' },
    trainee:           { ar: 'متدرب',            fr: 'Stagiaire' },
    procedures_clerk:  { ar: 'كاتب إجراءات',    fr: 'Clerc de procédures' },
    accountant:        { ar: 'محاسب',            fr: 'Comptable' },
  };

  const roleColor: Partial<Record<AppRole, string>> = {
    director: 'bg-primary/10 text-primary',
    partner: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-400',
    clerk: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/40 dark:text-cyan-400',
    content_writer: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400',
    client: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400',
    trainee: 'bg-violet-100 text-violet-700 dark:bg-violet-900/40 dark:text-violet-400',
    procedures_clerk: 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-400',
    accountant: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400',
  };

  const visibleSettingsItems = role
    ? settingsItems.filter(item => item.roles.includes(role))
    : [];

  return (
    <div className="flex flex-col h-full">

      {/* ── Logo ── */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-border/60 shrink-0">
        <Link to="/dashboard" className="flex items-center gap-2.5 min-w-0" onClick={onNavigate}>
          <div className="h-8 w-8 rounded-xl bg-primary flex items-center justify-center shrink-0 shadow-sm shadow-primary/30">
            <Scale className="h-4 w-4 text-primary-foreground" />
          </div>
          <div className="min-w-0">
            <p className="text-[13px] font-bold text-foreground leading-none">محاماة ذكية</p>
            <p className="text-[10px] text-muted-foreground mt-0.5 leading-none">{t('sidebar.systemTitle')}</p>
          </div>
        </Link>
        <div className="flex items-center gap-1">
          <LanguageSwitcher />
          <NotificationBell />
        </div>
      </div>

      {/* ── User Card ── */}
      <div className="px-3 py-2.5 border-b border-border/60 shrink-0">
        <Link
          to="/dashboard/profile"
          onClick={onNavigate}
          className="flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-accent transition-colors group"
        >
          <Avatar className="h-8 w-8 shrink-0 ring-2 ring-primary/20">
            <AvatarFallback className="bg-primary text-primary-foreground text-xs font-bold">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex-1 min-w-0">
            <p className="text-[12px] font-semibold text-foreground truncate leading-none">
              {user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'المستخدم'}
            </p>
            <p className="text-[10px] text-muted-foreground mt-1 leading-none">
              {user?.email?.split('@')[0]}
            </p>
          </div>
          <span className={cn(
            'text-[9px] font-bold px-1.5 py-0.5 rounded-md shrink-0',
            (role && roleColor[role]) || 'bg-muted text-muted-foreground'
          )}>
            {(role && roleLabel[role]?.[lang]) || role}
          </span>
        </Link>
      </div>

      {/* ── Quick Actions ── */}
      <QuickActions role={role} location={location} onNavigate={onNavigate} />

      {/* ── Navigation ── */}
      <ScrollArea className="flex-1">
        <nav className="px-2 py-2">
          {menuGroups.map((group, gi) => (
            <NavGroup
              key={gi}
              group={group}
              location={location}
              role={role}
              onNavigate={onNavigate}
            />
          ))}

          {/* Settings & Profile */}
          {visibleSettingsItems.length > 0 && (
            <div className="mt-3 pt-3 border-t border-border/50 space-y-0.5">
              {visibleSettingsItems.map(item => (
                <NavItem
                  key={item.path}
                  item={item}
                  isActive={location.pathname === item.path}
                  onClick={onNavigate}
                />
              ))}
            </div>
          )}
        </nav>
      </ScrollArea>

      {/* ── Sync Indicator ── */}
      {syncIndicator && (
        <div className="px-3 py-2 border-t border-border/60 shrink-0">
          {syncIndicator}
        </div>
      )}

      {/* ── Footer ── */}
      <div className="p-2.5 border-t border-border/60 shrink-0 space-y-0.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Link to="/court-map" onClick={onNavigate} className="block">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-2.5 text-muted-foreground hover:text-foreground text-xs h-8 rounded-lg"
              >
                <Building2 className="h-3.5 w-3.5" />
                خريطة المحاكم
              </Button>
            </Link>
          </TooltipTrigger>
          <TooltipContent side="left">خريطة المحاكم المغربية</TooltipContent>
        </Tooltip>

        <Tooltip>
          <TooltipTrigger asChild>
            <Link to="/" onClick={onNavigate} className="block">
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start gap-2.5 text-muted-foreground hover:text-foreground text-xs h-8 rounded-lg"
              >
                <Home className="h-3.5 w-3.5" />
                {t('sidebar.mainSite')}
              </Button>
            </Link>
          </TooltipTrigger>
          <TooltipContent side="left">{t('sidebar.backToSite')}</TooltipContent>
        </Tooltip>

        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start gap-2.5 text-destructive hover:text-destructive hover:bg-destructive/10 text-xs h-8 rounded-lg"
          onClick={signOut}
          data-testid="btn-signout"
        >
          <LogOut className="h-3.5 w-3.5" />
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
      {/* ── Mobile top bar ── */}
      <div
        className="lg:hidden fixed top-0 inset-x-0 z-40 h-14 bg-background/95 backdrop-blur-sm border-b border-border/60 flex items-center px-4 gap-2"
        dir="rtl"
      >
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" data-testid="mobile-menu-btn">
              <Menu className="h-5 w-5" />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="p-0 w-72 bg-background border-l border-border">
            <SidebarContent onNavigate={() => setOpen(false)} syncIndicator={syncIndicator} />
          </SheetContent>
        </Sheet>

        <Link to="/dashboard" className="flex items-center gap-2 shrink-0">
          <div className="h-7 w-7 rounded-lg bg-primary flex items-center justify-center shadow-sm">
            <Scale className="h-3.5 w-3.5 text-primary-foreground" />
          </div>
          <span className="font-bold text-sm text-foreground">محاماة ذكية</span>
        </Link>

        <div className="flex-1" />

        {/* ── Mobile Search Sheet ── */}
        <Sheet open={searchOpen} onOpenChange={setSearchOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label="بحث">
              <Search className="h-4.5 w-4.5" />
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

      {/* ── Desktop sidebar ── */}
      <aside className="hidden lg:flex w-60 bg-background border-l border-border/60 flex-col h-screen sticky top-0 shrink-0">
        <SidebarContent syncIndicator={syncIndicator} />
      </aside>

      <PushNotificationPrompt />
    </>
  );
};

export default DashboardSidebar;
