import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/hooks/useAuth';
import { apiGet, apiDelete } from '@/lib/api';
import { getAuthToken } from '@/lib/authClient';
import { toast } from 'sonner';
import { CalendarDays, Link2, Unlink, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const GoogleCalendarSection = () => {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [connected, setConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  useEffect(() => {
    checkConnection();
  }, [user]);

  const checkConnection = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const { data } = await apiGet('/api/crud/google-calendar-tokens');
      setConnected(!!data);
    } catch {
      setConnected(false);
    }
    setLoading(false);
  };

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const token = getAuthToken();
      if (!token) { toast.error(t('يرجى تسجيل الدخول أولاً', 'Veuillez vous connecter d\'abord')); setConnecting(false); return; }

      const res = await fetch('/api/gcal/auth', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const body = await res.json();

      if (!res.ok || !body.url) {
        toast.error(body.error || t(
          'ربط تقويم Google غير متاح حالياً — يلزم إعداد إضافي.',
          'La connexion Google Calendar n\'est pas disponible actuellement — une configuration supplémentaire est nécessaire.'
        ));
        setConnecting(false);
        return;
      }

      const popup = window.open(body.url, 'google-calendar-auth', 'width=600,height=700');

      const pollInterval = setInterval(async () => {
        if (popup?.closed) {
          clearInterval(pollInterval);
          await checkConnection();
          setConnecting(false);
          try {
            const { data } = await apiGet('/api/crud/google-calendar-tokens');
            if (data) {
              setConnected(true);
              toast.success(t('تم ربط تقويم Google بنجاح!', 'Google Calendar connecté avec succès !'));
            }
          } catch { /* ignored */ }
        }
      }, 1000);
    } catch {
      toast.error(t('حدث خطأ غير متوقع', 'Une erreur inattendue est survenue'));
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!user) return;
    setDisconnecting(true);
    try {
      await apiDelete('/api/crud/google-calendar-tokens');
      setConnected(false);
      toast.success(t('تم قطع ربط تقويم Google', 'Google Calendar déconnecté'));
    } catch {
      toast.error(t('فشل قطع الاتصال', 'Échec de la déconnexion'));
    }
    setDisconnecting(false);
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const token = getAuthToken();
      if (!token) { toast.error(t('يرجى تسجيل الدخول', 'Veuillez vous connecter')); setSyncing(false); return; }

      const res = await fetch('/api/gcal/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const body = await res.json();

      if (!res.ok) {
        toast.error(body.error || t('فشلت المزامنة', 'Échec de la synchronisation'));
      } else {
        const synced = body.synced ?? 0;
        const errors = body.errors ?? 0;
        toast.success(t(
          `تمت مزامنة ${synced} جلسة(جلسات)${errors > 0 ? ` (${errors} خطأ)` : ''}`,
          `${synced} audience(s) synchronisée(s)${errors > 0 ? ` (${errors} erreur(s))` : ''}`
        ));
      }
    } catch {
      toast.error(t('خطأ أثناء المزامنة', 'Erreur lors de la synchronisation'));
    }
    setSyncing(false);
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground text-sm">
          {t('جارٍ التحقق من حالة الاتصال...', "Vérification de l'état de connexion...")}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <CalendarDays className="h-5 w-5 text-muted-foreground" />
          {t('تقويم Google', 'Google Calendar')}
        </CardTitle>
        <CardDescription>
          {t('ربط تقويم Google لمزامنة الجلسات تلقائياً', 'Connectez Google Calendar pour synchroniser automatiquement les audiences')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">{t('حالة الاتصال :', 'État de la connexion :')}</span>
            {connected ? (
              <Badge className="bg-green-100 text-green-800 gap-1">
                <CheckCircle2 className="h-3 w-3" /> {t('متصل', 'Connecté')}
              </Badge>
            ) : (
              <Badge variant="secondary">{t('غير متصل', 'Non connecté')}</Badge>
            )}
          </div>
        </div>

        {connected ? (
          <div className="flex flex-col sm:flex-row gap-3">
            <Button onClick={handleSync} disabled={syncing} className="gap-2">
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? t('جارٍ المزامنة...', 'Synchronisation...') : t('مزامنة الجلسات الآن', 'Synchroniser les audiences maintenant')}
            </Button>
            <Button variant="outline" onClick={handleDisconnect} disabled={disconnecting} className="gap-2 text-destructive hover:text-destructive">
              <Unlink className="h-4 w-4" />
              {disconnecting ? t('جارٍ قطع الاتصال...', 'Déconnexion...') : t('قطع الاتصال', 'Déconnecter')}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {t(
                'اربط حسابك Google لمزامنة جميع الجلسات القادمة مع تقويمك الشخصي. كل محامٍ يربط تقويمه بشكل مستقل.',
                'Connectez votre compte Google pour synchroniser toutes les audiences à venir avec votre calendrier personnel. Chaque avocat connecte son calendrier indépendamment.'
              )}
            </p>
            <Button onClick={handleConnect} disabled={connecting} className="gap-2">
              <Link2 className="h-4 w-4" />
              {connecting ? t('جارٍ الربط...', 'Connexion...') : t('ربط تقويم Google', 'Connecter Google Calendar')}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default GoogleCalendarSection;
