import { Suspense, useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import DashboardSidebar from '@/components/DashboardSidebar';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import GlobalSearch from '@/components/GlobalSearch';
import { SyncIndicator } from '@/components/SyncIndicator';
import { SyncFailureNotifier } from '@/components/SyncFailureNotifier';
import { useAuth } from '@/hooks/useAuth';
import { useSyncQueue } from '@/hooks/useSyncQueue';
import SetupWizard, { isWizardDone } from '@/components/SetupWizard';
import { SetupWizardProvider, useSetupWizard } from '@/context/SetupWizardContext';

const PageLoader = () => (
  <div className="flex items-center justify-center min-h-[50vh]">
    <div className="flex flex-col items-center gap-3">
      <div className="h-7 w-7 rounded-full border-2 border-primary border-t-transparent animate-spin" />
      <p className="text-xs text-muted-foreground">جاري التحميل...</p>
    </div>
  </div>
);

const DashboardInner = () => {
  const { role, user, loading } = useAuth();
  const syncState = useSyncQueue();
  const { open, openWizard, closeWizard } = useSetupWizard();
  const [wizardDismissed, setWizardDismissed] = useState(false);

  useEffect(() => {
    if (loading || role !== 'director' || !user?.id) return;
    if (!isWizardDone(user.id)) {
      openWizard();
    }
  }, [loading, role, user?.id, openWizard]);

  const handleWizardDismiss = () => {
    setWizardDismissed(true);
    closeWizard();
  };

  return (
    <>
      <Helmet>
        <title>{role === 'client' ? 'لوحة الموكل' : 'لوحة التحكم'} — محاماة ذكية</title>
      </Helmet>

      <div className="min-h-screen bg-muted/10 flex" dir="rtl">
        <DashboardSidebar syncIndicator={<SyncIndicator state={syncState} compact />} />

        <main className="flex-1 overflow-auto min-w-0 pt-14 lg:pt-0 flex flex-col">

          {/* ── Desktop header bar with global search (hidden on mobile) ── */}
          <div className="hidden lg:flex h-12 shrink-0 items-center px-4 md:px-6 border-b border-border/60 bg-background/80 backdrop-blur-sm sticky top-0 z-30" dir="rtl">
            <GlobalSearch />
          </div>

          <div className="flex-1 p-4 md:p-6 max-w-screen-xl mx-auto w-full">
            <AutoBreadcrumb />
            <SyncFailureNotifier state={syncState} />
            <Suspense fallback={<PageLoader />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>

      {!wizardDismissed && (
        <SetupWizard
          open={open}
          onClose={closeWizard}
          onDismiss={handleWizardDismiss}
        />
      )}
    </>
  );
};

const Dashboard = () => (
  <SetupWizardProvider>
    <DashboardInner />
  </SetupWizardProvider>
);

export default Dashboard;
