import type { SyncJob } from '@/hooks/useMahakimSync';

interface SyncStatusCardProps {
  job: SyncJob;
}

/**
 * @deprecated — La logique a été déplacée vers MahakimSyncStatus
 */
export const SyncStatusCard = ({ job }: SyncStatusCardProps) => {
  return null;
};
