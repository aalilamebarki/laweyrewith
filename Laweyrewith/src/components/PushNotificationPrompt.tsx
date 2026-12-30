import { useState, useEffect } from 'react';
import { Bell, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { toast } from 'sonner';
import { useLanguage } from '@/context/LanguageContext';

const PROMPT_DISMISSED_KEY = 'push_prompt_dismissed';

const PushNotificationPrompt = () => {
  const { supported, permission, isSubscribed, loading, subscribe } = usePushNotifications();
  const { t } = useLanguage();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!supported || isSubscribed || permission === 'denied') return;
    const dismissed = localStorage.getItem(PROMPT_DISMISSED_KEY);
    if (dismissed) {
      const dismissedAt = parseInt(dismissed, 10);
      if (Date.now() - dismissedAt < 7 * 24 * 60 * 60 * 1000) return;
    }
    const timer = setTimeout(() => setVisible(true), 3000);
    return () => clearTimeout(timer);
  }, [supported, isSubscribed, permission]);

  const handleEnable = async () => {
    const ok = await subscribe();
    if (ok) {
      toast.success(t('تم تفعيل إشعارات الدفع بنجاح', 'Notifications push activées avec succès'));
      setVisible(false);
    } else if (Notification.permission === 'denied') {
      toast.error(t('تم رفض الإذن. يمكنك تفعيل الإشعارات من إعدادات المتصفح', 'Permission refusée. Vous pouvez activer les notifications dans les paramètres du navigateur'));
      setVisible(false);
    }
  };

  const handleDismiss = () => {
    localStorage.setItem(PROMPT_DISMISSED_KEY, String(Date.now()));
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div className="above-bottom-nav fixed bottom-4 start-4 end-4 sm:end-auto sm:start-4 sm:w-96 z-50 animate-in slide-in-from-bottom-4 fade-in duration-300">
      <div className="bg-card border border-border shadow-lg rounded-xl p-4 flex items-start gap-3">
        <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center flex-shrink-0">
          <Bell className="h-5 w-5 text-white" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold text-foreground">{t('تفعيل إشعارات الدفع', 'Activer les notifications push')}</p>
          <p className="text-xs text-muted-foreground mt-1">
            {t(
              'تلق تنبيهات بمواعيد الجلسات وتحديثات الملفات حتى عند إغلاق المتصفح',
              'Recevez des alertes pour les dates d\'audiences et les mises à jour des dossiers même lorsque le navigateur est fermé'
            )}
          </p>
          <div className="flex gap-2 mt-3">
            <Button size="sm" onClick={handleEnable} disabled={loading} className="text-xs h-8">
              {loading ? t('جاري التفعيل...', 'Activation...') : t('تفعيل', 'Activer')}
            </Button>
            <Button size="sm" variant="ghost" onClick={handleDismiss} className="text-xs h-8 text-muted-foreground">
              {t('لاحقا', 'Plus tard')}
            </Button>
          </div>
        </div>
        <button onClick={handleDismiss} className="text-muted-foreground hover:text-foreground">
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export default PushNotificationPrompt;
