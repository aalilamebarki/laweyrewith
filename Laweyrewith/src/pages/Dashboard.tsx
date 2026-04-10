import { Suspense, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import DashboardSidebar from '@/components/DashboardSidebar';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import GlobalSearch from '@/components/GlobalSearch';
import UpdateNotifier from '@/components/UpdateNotifier';
import { SyncIndicator } from '@/components/SyncIndicator';
import { SyncFailureNotifier } from '@/components/SyncFailureNotifier';
import { useAuth } from '@/hooks/useAuth';
import { useSyncQueue } from '@/hooks/useSyncQueue';
import SetupWizard, { isWizardDone } from '@/components/SetupWizard';
import { SetupWizardProvider, useSetupWizard } from '@/context/SetupWizardContext';
import { useLastRoute } from '@/hooks/useLastRoute';

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-[40vh]">
    <div className="flex flex-col items-center gap-3">
      <div className="h-6 w-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      <p className="text-xs text-muted-foreground">Chargement...</p>
    </div>
  </div>
);

const DashboardInner = () => {
  const { role, user, loading } = useAuth();
  const syncState = useSyncQueue();
  const { open, openWizard, closeWizard } = useSetupWizard();

  useLastRoute();

  useEffect(() => {
    if (loading || role !== 'director' || !user?.id) return;
    if (!isWizardDone(user.id)) {
      openWizard();
    }
  }, [loading, role, user?.id, openWizard]);

  const handleWizardDismiss = () => {
    closeWizard();
  };

  return (
    <>
      <Helmet>
        <title>{role === 'client' ? 'Espace Client' : 'Tableau de bord'} — NIBRAS - Elite Juris</title>
      </Helmet>

      <div className="min-h-screen bg-background flex" dir="ltr">
        <DashboardSidebar syncIndicator={<SyncIndicator state={syncState} compact />} />

        <main className="flex-1 overflow-x-hidden overflow-y-auto min-w-0 pt-14 lg:pt-0 flex flex-col bg-muted/30">

          <div className="hidden lg:flex h-14 shrink-0 items-center px-6 border-b border-border/40 bg-background sticky top-0 z-30" dir="ltr">
            <GlobalSearch />
          </div>

          <UpdateNotifier />

          <div className="flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6 max-w-screen-xl mx-auto w-full">
            <AutoBreadcrumb />
            <SyncFailureNotifier state={syncState} />
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      <SetupWizard
        open={open}
        onClose={closeWizard}
        onDismiss={handleWizardDismiss}
      />
    </>
  );
};

const Dashboard = () => (
  <SetupWizardProvider>
    <DashboardInner />
  </SetupWizardProvider>
);

export default Dashboard;
