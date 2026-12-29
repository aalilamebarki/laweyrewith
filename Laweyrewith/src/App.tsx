import { lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation, Navigate } from "react-router-dom";
import { HelmetProvider } from "react-helmet-async";
import { AnimatePresence } from "framer-motion";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "@/hooks/useTheme";
import { LanguageProvider } from "@/context/LanguageContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import RoleGuard from "@/components/RoleGuard";
import { useAuth, type AppRole } from "@/hooks/useAuth";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import PageTransition from "@/components/PageTransition";

// Public pages (eager)
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import Setup from "./pages/Setup";
import PublicLayout from "./layouts/PublicLayout";

// Dashboard shell (eager — tiny, needed on first auth redirect)
import Dashboard from "./pages/Dashboard";

// Dashboard core pages (lazy — loaded on demand, ErrorBoundary handles ChunkLoadError)
const DashboardHome = lazy(() => import("./pages/dashboard/DashboardHome"));
const Cases = lazy(() => import("./pages/dashboard/Cases"));
const CaseDetail = lazy(() => import("./pages/dashboard/CaseDetail"));
const CourtSessions = lazy(() => import("./pages/dashboard/CourtSessions"));
const Clients = lazy(() => import("./pages/dashboard/Clients"));

// Public pages (lazy — rarely accessed)
const NotFound = lazy(() => import("./pages/NotFound"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const Blog = lazy(() => import("./pages/Blog"));
const BlogArticle = lazy(() => import("./pages/BlogArticle"));
const LegalFeeCalculator = lazy(() => import("./pages/LegalFeeCalculator"));
const CaseTracker = lazy(() => import("./pages/CaseTracker"));
const CourtMap = lazy(() => import("./pages/CourtMap"));
const CourtDetail = lazy(() => import("./pages/CourtDetail"));
const CourtNaqd = lazy(() => import("./pages/court-subpages/CourtNaqd"));
const CourtDegrees = lazy(() => import("./pages/court-subpages/CourtDegrees"));
const CourtJurisdiction = lazy(() => import("./pages/court-subpages/CourtJurisdiction"));
const CourtCommercial = lazy(() => import("./pages/court-subpages/CourtCommercial"));
const CourtAdministrative = lazy(() => import("./pages/court-subpages/CourtAdministrative"));
const CourtFileCodes = lazy(() => import("./pages/court-subpages/CourtFileCodes"));
const CourtDifficulties = lazy(() => import("./pages/court-subpages/CourtDifficulties"));
const AIConsultation = lazy(() => import("./pages/AIConsultation"));
const About = lazy(() => import("./pages/About"));
const DocumentCenter = lazy(() => import("./pages/DocumentCenter"));
const DocumentDetail = lazy(() => import("./pages/DocumentDetail"));
const CassationSearch = lazy(() => import("./pages/CassationSearch"));
const CassationDecision = lazy(() => import("./pages/CassationDecision"));
const VerifyInvoice = lazy(() => import("./pages/VerifyInvoice"));
const VerifyFeeStatement = lazy(() => import("./pages/VerifyFeeStatement"));
const VerifyLiquidation = lazy(() => import("./pages/VerifyLiquidation"));
const VerifyRequest = lazy(() => import("./pages/VerifyRequest"));
const InvoicePreview = lazy(() => import("./pages/InvoicePreview"));

// Dashboard secondary pages (lazy — accessed less frequently)
const Articles = lazy(() => import("./pages/dashboard/Articles"));

const Analytics = lazy(() => import("./pages/dashboard/Analytics"));
const SettingsPage = lazy(() => import("./pages/dashboard/Settings"));
const Profile = lazy(() => import("./pages/dashboard/Profile"));
const UserManagement = lazy(() => import("./pages/dashboard/UserManagement"));
const Newsletter = lazy(() => import("./pages/dashboard/Newsletter"));
const Reports = lazy(() => import("./pages/dashboard/Reports"));
const SeoSettings = lazy(() => import("./pages/dashboard/SeoSettings"));
const LicenseManager = lazy(() => import("./pages/LicenseManager"));
const AuditLog = lazy(() => import("./pages/dashboard/AuditLog"));
const ClientDashboard = lazy(() => import("./pages/dashboard/ClientDashboard"));
const KnowledgeBase = lazy(() => import("./pages/dashboard/KnowledgeBase"));
const Documents = lazy(() => import("./pages/dashboard/Documents"));
const Letterheads = lazy(() => import("./pages/dashboard/Letterheads"));

const Billing = lazy(() => import("./pages/dashboard/Billing"));
const CassationManager = lazy(() => import("./pages/dashboard/CassationManager"));
const RulingSearch = lazy(() => import("./pages/dashboard/RulingSearch"));
const Tasks = lazy(() => import("./pages/dashboard/Tasks"));
const LegalDeadlines = lazy(() => import("./pages/dashboard/LegalDeadlines"));
const AISettings = lazy(() => import("./pages/dashboard/AISettings"));
const LegalRequests = lazy(() => import("./pages/dashboard/LegalRequests"));
const ArchivePrimary = lazy(() => import("./pages/dashboard/ArchivePrimary"));
const ArchiveAppeal = lazy(() => import("./pages/dashboard/ArchiveAppeal"));
const ArchiveCassation = lazy(() => import("./pages/dashboard/ArchiveCassation"));
const CentralArchive = lazy(() => import("./pages/dashboard/CentralArchive"));
const NotificationsCenter = lazy(() => import("./pages/dashboard/NotificationsCenter"));
const DevPanel = lazy(() => import("./pages/DevPanel"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: 1,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 10000),
    },
    mutations: {
      retry: 0,
    },
  },
});

const LazyFallback = () => (
  <div className="flex items-center justify-center min-h-[60vh]">
    <div className="flex flex-col items-center gap-3">
      <div className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent animate-spin" />
    </div>
  </div>
);

const AnimatedRoutes = () => {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <PageTransition key={location.pathname}>
        <Routes location={location}>
          {/* Public routes with shared Navbar + Footer */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<Index />} />
            <Route path="/blog" element={<Blog />} />
            <Route path="/blog/:slug" element={<BlogArticle />} />
            <Route path="/legal-fee-calculator" element={<LegalFeeCalculator />} />
            <Route path="/case-tracker" element={<CaseTracker />} />
            <Route path="/court-map" element={<CourtMap />} />
            <Route path="/court-map/cour-de-cassation" element={<CourtNaqd />} />
            <Route path="/court-map/degres-de-juridiction" element={<CourtDegrees />} />
            <Route path="/court-map/competence-juridictionnelle" element={<CourtJurisdiction />} />
            <Route path="/court-map/tribunaux-de-commerce" element={<CourtCommercial />} />
            <Route path="/court-map/tribunaux-administratifs" element={<CourtAdministrative />} />
            <Route path="/court-map/codes-dossiers-judiciaires" element={<CourtFileCodes />} />
            <Route path="/court-map/difficultes-entreprise" element={<CourtDifficulties />} />
            <Route path="/court-map/:courtSlug" element={<CourtDetail />} />
            <Route path="/ai-consultation" element={<AIConsultation />} />
            <Route path="/about" element={<About />} />
            <Route path="/documents" element={<DocumentCenter />} />
            <Route path="/documents/:id" element={<DocumentDetail />} />
            <Route path="/cassation" element={<CassationSearch />} />
            <Route path="/cassation/:slug" element={<CassationDecision />} />
          </Route>

          {/* Standalone public routes (no shared nav) */}
          <Route path="/auth" element={<Auth />} />
          <Route path="/setup" element={<Setup />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify/:uuid" element={<VerifyInvoice />} />
          <Route path="/verify-fee/:uuid" element={<VerifyFeeStatement />} />
          <Route path="/verify-liquidation/:uuid" element={<VerifyLiquidation />} />
          <Route path="/verify-request/:sealCode" element={<VerifyRequest />} />
          <Route path="/invoice-preview/:id" element={<InvoicePreview />} />

          {/* Dashboard routes */}
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          >
            <Route index element={<HomeByRole />} />
            <Route path="notifications" element={<NotificationsCenter />} />
            <Route path="cases" element={<Cases />} />
            <Route path="cases/:id" element={<CaseDetail />} />
            <Route path="court-sessions" element={<CourtSessions />} />
            
            <Route path="clients" element={<Clients />} />
            <Route path="articles" element={<Articles />} />
            
            <Route path="analytics" element={<Analytics />} />
            <Route path="settings" element={<Only roles={["director", "partner"]}><SettingsPage /></Only>} />
            <Route path="profile" element={<Profile />} />
            <Route path="users" element={<Only roles={MANAGERS}><UserManagement /></Only>} />
            <Route path="newsletter" element={<Only roles={["director", "content_writer"]}><Newsletter /></Only>} />
            <Route path="reports" element={<Reports />} />
            <Route path="seo" element={<Only roles={["director", "content_writer"]}><SeoSettings /></Only>} />
            <Route path="licenses" element={<Only roles={MANAGERS}><LicenseManager /></Only>} />
            <Route path="audit-log" element={<Only roles={MANAGERS}><AuditLog /></Only>} />
            <Route path="client-dashboard" element={<ClientDashboard />} />
            <Route path="knowledge-base" element={<KnowledgeBase />} />
            <Route path="documents" element={<Documents />} />
            <Route path="document-generator" element={<Documents />} />
            <Route path="document-templates" element={<Documents />} />
            <Route path="letterheads" element={<Letterheads />} />
            
            <Route path="billing" element={<Billing />} />
            <Route path="liquidation-statements" element={<Billing />} />
            <Route path="cassation" element={<CassationManager />} />
            <Route path="ruling-search" element={<RulingSearch />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="legal-deadlines" element={<LegalDeadlines />} />
            <Route path="legal-requests" element={<LegalRequests />} />
            <Route path="archive-primary" element={<ArchivePrimary />} />
            <Route path="archive-appeal" element={<ArchiveAppeal />} />
            <Route path="archive-cassation" element={<ArchiveCassation />} />
            <Route path="central-archive" element={<CentralArchive />} />
            <Route path="ai-settings" element={<AISettings />} />
          </Route>

          {/* Developer-only console — secret URL, protected by DEV_KEY auth */}
          <Route path="/dev-console" element={<DevPanel />} />

          <Route path="*" element={<NotFound />} />
        </Routes>
      </PageTransition>
    </AnimatePresence>
  );
};

// Pages limited by role. The server enforces the same rules; this only avoids showing pages that would fail.
const MANAGERS: AppRole[] = ["director"];
const Only = ({ roles, children }: { roles: AppRole[]; children: ReactNode }) => {
  const { loading } = useAuth();
  if (loading) return null;
  return <RoleGuard allowedRoles={roles} fallback={<Navigate to="/dashboard" replace />}>{children}</RoleGuard>;
};
/** A client account lands on its own space, not on the staff dashboard. */
const HomeByRole = () => {
  const { role, loading } = useAuth();
  if (loading) return null;
  return role === "client" ? <Navigate to="/dashboard/client-dashboard" replace /> : <DashboardHome />;
};

const App = () => {
  useEffect(() => {
    try { sessionStorage.removeItem('eb_reload_count'); } catch { /* restricted context */ }
  }, []);

  return (
  <div className="min-h-screen">
  <HelmetProvider>
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
      <ThemeProvider>
        <AuthProvider>
          <TooltipProvider>
            <Toaster />
            <Sonner />
            <BrowserRouter>
              <ErrorBoundary>
                <Suspense fallback={<LazyFallback />}>
                  <AnimatedRoutes />
                </Suspense>
              </ErrorBoundary>
            </BrowserRouter>
          </TooltipProvider>
        </AuthProvider>
      </ThemeProvider>
      </LanguageProvider>
    </QueryClientProvider>
  </HelmetProvider>
  </div>
  );
};

export default App;
