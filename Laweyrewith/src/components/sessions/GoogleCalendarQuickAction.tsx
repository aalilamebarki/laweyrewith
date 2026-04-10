import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from '@/components/ui/tooltip';
import { apiGet, apiDelete } from '@/lib/api';
import { getAuthToken } from '@/lib/authClient';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { RefreshCw, CheckCircle2, Unlink } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const GoogleCalendarIcon = ({ className = "h-6 w-6" }: { className?: string }) => (
  <svg viewBox="0 0 48 48" className={className} xmlns="http://www.w3.org/2000/svg">
    <path d="M36 8H12a4 4 0 0 0-4 4v24a4 4 0 0 0 4 4h24a4 4 0 0 0 4-4V12a4 4 0 0 0-4-4Z" fill="#fff"/>
    <path d="M36 8H12a4 4 0 0 0-4 4v4h32v-4a4 4 0 0 0-4-4Z" fill="#4285F4"/>
    <rect x="16" y="5" width="3" height="8" rx="1.5" fill="#1A73E8"/>
    <rect x="29" y="5" width="3" height="8" rx="1.5" fill="#1A73E8"/>
    <rect x="13" y="22" width="6" height="5" rx="1" fill="#EA4335"/>
    <rect x="21" y="22" width="6" height="5" rx="1" fill="#FBBC04"/>
    <rect x="29" y="22" width="6" height="5" rx="1" fill="#34A853"/>
    <rect x="13" y="30" width="6" height="5" rx="1" fill="#4285F4"/>
    <rect x="21" y="30" width="6" height="5" rx="1" fill="#EA4335"/>
    <rect x="29" y="30" width="6" height="5" rx="1" fill="#FBBC04"/>
  </svg>
);

const CALLBACK_STATUS_PARAM = 'googleCalendar';

const GoogleCalendarQuickAction = () => {
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [open, setOpen] = useState(false);

  const checkConnection = async () => {
    if (!user) {
      setConnected(false);
      setLoading(false);
      return false;
    }

    setLoading(true);
    try {
      const res = await apiGet<{ data: { id: string } | null }>('/api/crud/google-calendar-tokens');
      const isConnected = !!res?.data;
      setConnected(isConnected);
      setLoading(false);
      return isConnected;
    } catch {
      setConnected(false);
      setLoading(false);
      return false;
    }
  };

  useEffect(() => {
    if (user) {
      void checkConnection();
    }

    const url = new URL(window.location.href);
    const callbackStatus = url.searchParams.get(CALLBACK_STATUS_PARAM);

    if (callbackStatus === 'connected') {
      void checkConnection().then(() => {
        setConnected(true);
        setConnecting(false);
        setOpen(false);
        toast.success(t('تم ربط Google Calendar بنجاح!', 'Google Calendar connecté avec succès !'));
      });

      url.searchParams.delete(CALLBACK_STATUS_PARAM);
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }

    if (callbackStatus === 'error') {
      setConnecting(false);
      toast.error(t('تعذّر ربط Google Calendar', 'Impossible de connecter Google Calendar'));
      url.searchParams.delete(CALLBACK_STATUS_PARAM);
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }

    const handleMessage = async (event: MessageEvent) => {
      if (event.data?.type === 'google-calendar-connected') {
        await checkConnection();
        setConnected(true);
        setConnecting(false);
        setOpen(false);
        toast.success(t('تم ربط Google Calendar بنجاح!', 'Google Calendar connecté avec succès !'));
      }

      if (event.data?.type === 'google-calendar-error') {
        setConnecting(false);
        toast.error(t('تعذّر ربط Google Calendar', 'Impossible de connecter Google Calendar'));
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [user]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const token = getAuthToken();
      if (!token) {
        toast.error(t('يرجى تسجيل الدخول أولاً', 'Veuillez vous connecter d\'abord'));
        setConnecting(false);
        return;
      }

      const redirectTo = `${window.location.origin}/dashboard/court-sessions`;
      const gcalRes = await fetch('/api/gcal/auth', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ redirectTo }),
      });
      const res = { data: gcalRes.ok ? await gcalRes.json() : null, error: gcalRes.ok ? null : new Error(await gcalRes.text()) };

      if (res.error || !res.data?.url) {
        toast.error(t('فشل بدء الاتصال', 'Échec du lancement de la connexion'));
        setConnecting(false);
        return;
      }

      const authWindow = window.open(res.data.url, '_blank');

      if (!authWindow) {
        setConnecting(false);
        toast.error(t('تعذّر فتح صفحة Google. فعّل النوافذ المنبثقة ثم أعد المحاولة', 'Impossible d\'ouvrir la page Google. Autorisez les pop-ups puis réessayez'));
        return;
      }

      const pollInterval = window.setInterval(async () => {
        if (authWindow.closed) {
          window.clearInterval(pollInterval);
          setConnecting(false);
          await checkConnection();
        }
      }, 1200);
    } catch {
      toast.error(t('حدث خطأ غير متوقع', 'Une erreur inattendue est survenue'));
      setConnecting(false);
    }
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const token = getAuthToken();
      if (!token) {
        toast.error(t('يرجى تسجيل الدخول', 'Veuillez vous connecter'));
        setSyncing(false);
        return;
      }

      const syncFetch = await fetch('/api/gcal/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const res = { data: syncFetch.ok ? await syncFetch.json() : null, error: syncFetch.ok ? null : new Error(await syncFetch.text()) };

      if (res.error) {
        toast.error(res.error.message || t('فشل المزامنة', 'Échec de la synchronisation'));
      } else {
        const d = res.data;
        toast.success(lang === 'ar'
          ? `${d.synced} جلسة تمت مزامنتها${d.errors > 0 ? ` (${d.errors} خطأ)` : ''}`
          : `${d.synced} audience(s) synchronisée(s)${d.errors > 0 ? ` (${d.errors} erreur(s))` : ''}`);
      }
    } catch {
      toast.error(t('خطأ أثناء المزامنة', 'Erreur lors de la synchronisation'));
    }
    setSyncing(false);
  };

  const handleDisconnect = async () => {
    if (!user) return;

    try {
      await apiDelete('/api/crud/google-calendar-tokens');
      setConnected(false);
      toast.success(t('تم فصل Google Calendar', 'Google Calendar déconnecté'));
    } catch {
      toast.error(t('فشل قطع الاتصال', 'Échec de la déconnexion'));
    }
  };

  if (loading) return null;

  return (
    <TooltipProvider>
      <Popover open={open} onOpenChange={setOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className={cn(
                  'relative gap-2 px-2.5 sm:px-3 h-9',
                  connected
                    ? 'border-green-500/40 bg-green-50/50 dark:bg-green-950/20 hover:bg-green-50 dark:hover:bg-green-950/30'
                    : 'hover:border-primary/30'
                )}
              >
                <GoogleCalendarIcon className="h-5 w-5 shrink-0" />
                <span className="text-[11px] sm:text-xs font-semibold leading-tight">
                  {connecting ? t('جاري الربط...', 'Connexion...') : connected ? t('✓ متصل', '✓ Connecté') : t('غير متصل', 'Non connecté')}
                </span>
                {connected && (
                  <span className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-green-500 border-2 border-background animate-pulse" />
                )}
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            {connected ? t('Google Calendar متصل ✓', 'Google Calendar connecté ✓') : t('ربط Google Calendar', 'Connecter Google Calendar')}
          </TooltipContent>
        </Tooltip>

        <PopoverContent className="w-72 p-0" align="end">
          <div className="p-3 border-b border-border flex items-center gap-2">
            <GoogleCalendarIcon className="h-5 w-5" />
            <span className="text-sm font-semibold flex-1">Google Calendar</span>
            {connected ? (
              <Badge className="bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400 text-[10px] gap-1 px-1.5">
                <CheckCircle2 className="h-3 w-3" /> {t('متصل', 'Connecté')}
              </Badge>
            ) : (
              <Badge variant="secondary" className="text-[10px] px-1.5">{t('غير متصل', 'Non connecté')}</Badge>
            )}
          </div>

          <div className="p-3 space-y-2">
            {connected ? (
              <>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t('مزامنة تلقائية للجلسات مع تقويمك', 'Synchronisation automatique des audiences avec votre calendrier')}
                </p>
                <Button
                  size="sm"
                  className="w-full gap-1.5 h-8"
                  onClick={handleSync}
                  disabled={syncing}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? t('جاري المزامنة...', 'Synchronisation...') : t('مزامنة الآن', 'Synchroniser maintenant')}
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="w-full gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10 text-xs h-7"
                  onClick={handleDisconnect}
                >
                  <Unlink className="h-3 w-3" />
                  {t('قطع الاتصال', 'Déconnecter')}
                </Button>
              </>
            ) : (
              <>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {t('ستُفتح صفحة Google في تبويب جديد ثم ستعود تلقائياً بعد الربط', 'Google s\'ouvrira dans un nouvel onglet puis reviendra automatiquement après la connexion')}
                </p>
                <Button
                  size="sm"
                  className="w-full gap-2 h-9 bg-[#4285F4] hover:bg-[#3367D6] text-white"
                  onClick={handleConnect}
                  disabled={connecting}
                >
                  <GoogleCalendarIcon className="h-4 w-4" />
                  {connecting ? t('جاري فتح Google...', 'Ouverture de Google...') : t('ربط Google Calendar', 'Connecter Google Calendar')}
                </Button>
              </>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </TooltipProvider>
  );
};

function cn(...classes: (string | boolean | undefined)[]) {
  return classes.filter(Boolean).join(' ');
}

export default GoogleCalendarQuickAction;
