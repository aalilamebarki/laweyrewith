import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/hooks/useAuth';
import { apiGet, apiDelete } from '@/lib/api';
import { getAuthToken } from '@/lib/authClient';
import { toast } from 'sonner';
import { CalendarDays, Link2, Unlink, RefreshCw, CheckCircle2 } from 'lucide-react';

const GoogleCalendarSection = () => {
  const { user } = useAuth();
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
      if (!token) { toast.error('يجب تسجيل الدخول أولاً'); setConnecting(false); return; }

      const res = await fetch('/api/gcal/auth', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const body = await res.json();

      if (!res.ok || !body.url) {
        toast.error(body.error || 'ميزة ربط Google Calendar غير متاحة حالياً — تحتاج إعداداً إضافياً من المطور.');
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
              toast.success('تم ربط Google Calendar بنجاح!');
            }
          } catch { /* ignored */ }
        }
      }, 1000);
    } catch {
      toast.error('حدث خطأ غير متوقع');
      setConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    if (!user) return;
    setDisconnecting(true);
    try {
      await apiDelete('/api/crud/google-calendar-tokens');
      setConnected(false);
      toast.success('تم فصل Google Calendar');
    } catch {
      toast.error('فشل في فصل الربط');
    }
    setDisconnecting(false);
  };

  const handleSync = async () => {
    setSyncing(true);
    try {
      const token = getAuthToken();
      if (!token) { toast.error('يجب تسجيل الدخول'); setSyncing(false); return; }

      const res = await fetch('/api/gcal/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const body = await res.json();

      if (!res.ok) {
        toast.error(body.error || 'فشل في المزامنة');
      } else {
        toast.success(`تمت مزامنة ${body.synced ?? 0} جلسة${(body.errors ?? 0) > 0 ? ` (${body.errors} أخطاء)` : ''}`);
      }
    } catch {
      toast.error('حدث خطأ في المزامنة');
    }
    setSyncing(false);
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground text-sm">
          جاري التحقق من حالة الربط...
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <CalendarDays className="h-5 w-5 text-muted-foreground" />
          Google Calendar
        </CardTitle>
        <CardDescription>
          ربط تقويم Google لمزامنة جلسات المحكمة تلقائياً
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium">حالة الربط:</span>
            {connected ? (
              <Badge className="bg-green-100 text-green-800 gap-1">
                <CheckCircle2 className="h-3 w-3" /> مربوط
              </Badge>
            ) : (
              <Badge variant="secondary">غير مربوط</Badge>
            )}
          </div>
        </div>

        {connected ? (
          <div className="flex flex-col sm:flex-row gap-3">
            <Button onClick={handleSync} disabled={syncing} className="gap-2">
              <RefreshCw className={`h-4 w-4 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? 'جاري المزامنة...' : 'مزامنة الجلسات الآن'}
            </Button>
            <Button variant="outline" onClick={handleDisconnect} disabled={disconnecting} className="gap-2 text-destructive hover:text-destructive">
              <Unlink className="h-4 w-4" />
              {disconnecting ? 'جاري الفصل...' : 'فصل الربط'}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              اربط حسابك في Google لمزامنة جميع جلسات المحكمة المقبلة مع تقويمك الشخصي. كل محامي يربط تقويمه بشكل مستقل.
            </p>
            <Button onClick={handleConnect} disabled={connecting} className="gap-2">
              <Link2 className="h-4 w-4" />
              {connecting ? 'جاري الربط...' : 'ربط Google Calendar'}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default GoogleCalendarSection;
