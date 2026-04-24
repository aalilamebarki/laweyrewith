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
import { useLanguage } from '@/context/LanguageContext';
import { useSyncQueue } from '@/hooks/useSyncQueue';
import SetupWizard, { isWizardDone } from '@/components/SetupWizard';
import { SetupWizardProvider, useSetupWizard } from '@/context/SetupWizardContext';
import { useLastRoute } from '@/hooks/useLastRoute';
import { PageTitleProvider, usePageTitle } from '@/context/PageTitleContext';

const PageLoader = () => {
  const { t } = useLanguage();
  return (
    <div className="flex items-center justify-center min-h-[40vh]">
      <div className="flex flex-col items-center gap-3">
        <div className="h-6 w-6 rounded-full border-2 border-primary border-t-transparent animate-spin" />
        <p className="text-xs text-muted-foreground">{t('dashboard.loading')}</p>
      </div>
    </div>
  );
};

const DashboardInner = () => {
  const { role, user, loading } = useAuth();
  const { t, dir } = useLanguage();
  const syncState = useSyncQueue();
  const { open, openWizard, closeWizard } = useSetupWizard();
  const { pageTitle } = usePageTitle();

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
        <title>{role === 'client' ? t('dashboard.clientSpace') : t('dashboard.boardTitle')} — {t('app.name')}</title>
      </Helmet>

      <div className="min-h-screen bg-background flex" dir={dir}>
        <DashboardSidebar syncIndicator={<SyncIndicator state={syncState} compact />} />

        <main className="flex-1 overflow-x-hidden overflow-y-auto min-w-0 pt-14 lg:pt-0 flex flex-col bg-muted/30" dir={dir}>

          <div className="hidden lg:flex h-14 shrink-0 items-center px-6 border-b border-border/40 bg-background sticky top-0 z-30">
            <GlobalSearch />
          </div>

          <UpdateNotifier />

          <div className="flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-6 max-w-screen-xl mx-auto w-full">
            <AutoBreadcrumb overrideLastLabel={pageTitle} />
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
    <PageTitleProvider>
      <DashboardInner />
    </PageTitleProvider>
  </SetupWizardProvider>
);

export default Dashboard;
