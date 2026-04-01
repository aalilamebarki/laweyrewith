import type { SyncJob } from '@/hooks/useMahakimSync';

export interface MahakimSyncStatusProps {
  caseNumber: string;
  courtName?: string | null;
  courtLevel?: string | null;
  latestJob: SyncJob | null;
  syncing: boolean;
  outsideHours?: boolean;
  scheduledAfter?: string | null;
  onSync: (appealCourt: string, firstInstanceCourt?: string) => void;
  onForceRetry?: (caseNumber: string, appealCourt?: string, firstInstanceCourt?: string) => void;
  onOpenPortal: () => void;
}

export interface StatusConfig {
  label: string;
  icon: React.ReactNode;
  color: string;
}
