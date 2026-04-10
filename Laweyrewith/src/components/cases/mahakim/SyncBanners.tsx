import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { SyncJob } from '@/hooks/useMahakimSync';

interface SyncBannersProps {
  job: SyncJob | null;
}

export const SyncBanners = ({ job }: SyncBannersProps) => {
  const lastNotifiedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!job) return;

    const key = `${job.id}-${job.status}`;
    if (lastNotifiedRef.current === key) return;

    if (job.status === 'completed' && job.completed_at) {
      const age = Date.now() - new Date(job.completed_at).getTime();
      if (age < 30_000) {
        lastNotifiedRef.current = key;
        const nextDate = job.next_session_date
          ? ` — Prochaine audience : ${new Date(job.next_session_date + 'T00:00:00').toLocaleDateString('fr-MA', { month: 'long', day: 'numeric' })}`
          : '';
        toast.success(`Données du dossier récupérées avec succès ✅${nextDate}`, {
          duration: 6000,
        });
      }
    }

    if (job.status === 'failed' && job.completed_at) {
      const age = Date.now() - new Date(job.completed_at).getTime();
      if (age < 30_000) {
        lastNotifiedRef.current = key;
        toast.error('Impossible de récupérer les données automatiquement — essayez la synchronisation manuelle', {
          duration: 8000,
        });
      }
    }
  }, [job?.id, job?.status, job?.completed_at]);

  return null;
};
