import { useEffect, useState } from 'react';
import { apiGet } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';
import { cn } from '@/lib/utils';

type Health = { lastPing: { at: string; alive: boolean } | null; syncHours: boolean };

/**
 * Real state of the mahakim.ma portal, as last seen by the server's sync scheduler
 * (no extra request to the portal is made for this badge).
 */
const MahakimHealthBadge = () => {
  const { t } = useLanguage();
  const [health, setHealth] = useState<Health | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => apiGet<Health>('/api/mahakim/health').then(h => { if (alive) setHealth(h); }).catch(() => {});
    load();
    const id = window.setInterval(load, 5 * 60 * 1000);
    return () => { alive = false; window.clearInterval(id); };
  }, []);

  if (!health) return null;

  const recent = health.lastPing && Date.now() - new Date(health.lastPing.at).getTime() < 30 * 60 * 1000;
  let tone: 'ok' | 'down' | 'idle';
  let label: string;
  if (recent && health.lastPing!.alive) { tone = 'ok'; label = t('بوابة محاكم: متصلة', 'Portail Mahakim : connecté'); }
  else if (recent && !health.lastPing!.alive) { tone = 'down'; label = t('بوابة محاكم: غير متاحة حالياً', 'Portail Mahakim : indisponible'); }
  else if (!health.syncHours) { tone = 'idle'; label = t('المزامنة متوقفة خارج أوقات العمل', 'Synchronisation hors horaires'); }
  else { tone = 'idle'; label = t('بوابة محاكم: في انتظار الفحص', 'Portail Mahakim : vérification en attente'); }

  const time = health.lastPing
    ? new Date(health.lastPing.at).toLocaleString(t('ar-MA', 'fr-FR'), { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
    : '';

  return (
    <div
      className={cn(
        'flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-medium',
        tone === 'ok' && 'bg-[#F0F6F2] dark:bg-emerald-950/30 border-[#3D7A55]/30 text-[#29543A] dark:text-emerald-400',
        tone === 'down' && 'bg-amber-50 dark:bg-amber-950/30 border-amber-300/60 text-amber-800 dark:text-amber-400',
        tone === 'idle' && 'bg-muted/60 border-border text-muted-foreground',
      )}
      title={time ? t(`آخر فحص: ${time}`, `Dernière vérification : ${time}`) : undefined}
    >
      <span className={cn('inline-flex rounded-full h-2 w-2',
        tone === 'ok' && 'bg-[#3D7A55]', tone === 'down' && 'bg-amber-500', tone === 'idle' && 'bg-muted-foreground/50')} />
      <span>{label}</span>
    </div>
  );
};

export default MahakimHealthBadge;
