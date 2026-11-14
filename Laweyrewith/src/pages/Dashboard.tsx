import { Suspense, useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import DashboardSidebar from '@/components/DashboardSidebar';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import GlobalSearch from '@/components/GlobalSearch';
import UpdateNotifier from '@/components/UpdateNotifier';
import NotificationBell from '@/components/NotificationBell';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import ThemeToggle from '@/components/ThemeToggle';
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
  const { t, lang, dir } = useLanguage();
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

      <div className="min-h-screen bg-[#F6F4EF] dark:bg-[#121416] flex" dir={dir}>
        <DashboardSidebar syncIndicator={<SyncIndicator state={syncState} compact />} />

        <main className="flex-1 overflow-x-hidden overflow-y-auto min-w-0 pt-14 lg:pt-0 flex flex-col bg-[#F6F4EF] dark:bg-[#121416]" dir={dir}>
          {/* Top Bar for Desktop */}
          <header className="hidden lg:flex h-14 shrink-0 items-center justify-between px-6 border-b border-[#bfc9c4] dark:border-border bg-[#FAF9F5] dark:bg-[#1A1D20] sticky top-0 z-30 select-none">
            {/* Start: Breadcrumb Navigation */}
            <div className="flex items-center gap-2 min-w-0">
              <AutoBreadcrumb overrideLastLabel={pageTitle} />
            </div>

            {/* Center: Global Omnibar Command Search Field */}
            <div className="flex-1 max-w-md mx-4 flex justify-center">
              <GlobalSearch />
            </div>

            {/* End: Mahakim Connection Badge + Action Cluster */}
            <div className="flex items-center gap-2.5 shrink-0">
              {/* Mahakim Real-time Status Badge */}
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#F0F6F2] dark:bg-emerald-950/30 border border-[#3D7A55]/30">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#3D7A55] opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-[#3D7A55]" />
                </span>
                <span className="text-[11px] font-medium text-[#29543A] dark:text-emerald-400">
                  {lang === 'ar' ? 'بوابة محاكم: متصل ومحدث' : 'Portail Mahakim : Connecté'}
                </span>
              </div>

              <div className="h-4 w-px bg-[#bfc9c4] dark:bg-border mx-1" />

              <ThemeToggle />
              <LanguageSwitcher />
              <NotificationBell />
            </div>
          </header>

          <UpdateNotifier />

          <div className="flex-1 px-4 py-5 sm:px-6 lg:px-6 lg:py-6 max-w-7xl mx-auto w-full">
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
