import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { SyncJob } from '@/hooks/useMahakimSync';
import { useLanguage } from '@/context/LanguageContext';
import { toLocalDate } from '@/lib/formatters';

interface SyncBannersProps {
  job: SyncJob | null;
}

export const SyncBanners = ({ job }: SyncBannersProps) => {
  const lastNotifiedRef = useRef<string | null>(null);
  const { lang } = useLanguage();

  useEffect(() => {
    if (!job) return;

    const key = `${job.id}-${job.status}`;
    if (lastNotifiedRef.current === key) return;

    if (job.status === 'completed' && job.completed_at) {
      const age = Date.now() - new Date(job.completed_at).getTime();
      if (age < 30_000) {
        lastNotifiedRef.current = key;
        const locale = lang === 'ar' ? 'ar-MA' : 'fr-MA';
        const nextDate = job.next_session_date
          ? lang === 'ar'
            ? ` — الجلسة القادمة: ${toLocalDate(job.next_session_date).toLocaleDateString(locale, { month: 'long', day: 'numeric' })}`
            : ` — Prochaine audience : ${toLocalDate(job.next_session_date).toLocaleDateString(locale, { month: 'long', day: 'numeric' })}`
          : '';
        const msg = lang === 'ar'
          ? `تم استرداد بيانات الملف بنجاح ✅${nextDate}`
          : `Données du dossier récupérées avec succès ✅${nextDate}`;
        toast.success(msg, { duration: 6000 });
      }
    }

    if (job.status === 'failed' && job.completed_at) {
      const age = Date.now() - new Date(job.completed_at).getTime();
      if (age < 30_000) {
        lastNotifiedRef.current = key;
        const msg = lang === 'ar'
          ? 'تعذر جلب البيانات تلقائيا — حاول المزامنة اليدوية'
          : 'Impossible de récupérer les données automatiquement — essayez la synchronisation manuelle';
        toast.error(msg, { duration: 8000 });
      }
    }
  }, [job?.id, job?.status, job?.completed_at, lang]);

  return null;
};
