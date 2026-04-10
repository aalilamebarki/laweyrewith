import { lazy, Suspense } from 'react';
import Navbar from '@/components/landing/Navbar';
import HeroSection from '@/components/landing/HeroSection';
import SEOHead from '@/components/SEOHead';
import { useLanguage } from '@/context/LanguageContext';

const LiveTicker = lazy(() => import('@/components/landing/LiveTicker'));
const StatsStrip = lazy(() => import('@/components/landing/StatsStrip'));
const BentoGrid = lazy(() => import('@/components/landing/BentoGrid'));
const DomainsSection = lazy(() => import('@/components/landing/DomainsSection'));
const ToolsSection = lazy(() => import('@/components/landing/ToolsSection'));
const QuotesCarousel = lazy(() => import('@/components/landing/QuotesCarousel'));
const TrustSection = lazy(() => import('@/components/landing/TrustSection'));
const CTASection = lazy(() => import('@/components/landing/CTASection'));
const Footer = lazy(() => import('@/components/landing/Footer'));
const TeamSectionComponent = lazy(() => import('@/components/TeamSection'));

const organizationLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'NIBRAS - Elite Juris',
  url: typeof window !== 'undefined' ? window.location.origin : '',
  logo: typeof window !== 'undefined' ? `${window.location.origin}/og-image.png` : '',
  description: 'Articles juridiques approfondis, outils intelligents et consultations assistées par IA pour comprendre le droit marocain clairement.',
  sameAs: [],
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer service',
    availableLanguage: ['French', 'Arabic'],
  },
};

const Index = () => {
  const { lang } = useLanguage();
  return (
  <>
    <SEOHead
      title="NIBRAS - Elite Juris"
      description="Articles juridiques approfondis, outils intelligents et consultations assistées par IA pour comprendre le droit marocain clairement."
      path="/"
      jsonLd={organizationLd}
    />
    <div className="min-h-screen flex flex-col bg-background" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <Navbar />
      <main className="flex-1">
        <HeroSection />
        <Suspense fallback={null}>
          <LiveTicker />
          <StatsStrip />
          <BentoGrid />
          <DomainsSection />
          <ToolsSection />
          <TeamSectionComponent variant="compact" />
          <QuotesCarousel />
          <TrustSection />
          <CTASection />
        </Suspense>
      </main>
      <Suspense fallback={null}>
        <Footer />
      </Suspense>
    </div>
  </>
  );
};

export default Index;
