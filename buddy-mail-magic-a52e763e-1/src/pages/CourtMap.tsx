import { useState, useMemo, useCallback, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import SEOHead from '@/components/SEOHead';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import {
  Scale, Search, ChevronDown, ChevronUp, Building2, MapPin,
  ExternalLink, Filter, LayoutGrid, List, TreePine, X, Menu,
  Landmark, Briefcase, ShieldCheck, Hash, FolderOpen, CalendarDays,
  BarChart3, ArrowLeft, Gavel, Map as MapIcon, Navigation, Clock,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { COURT_HIERARCHY, type AppellateCourt, type CourtCategory, generateCourtSlug } from '@/lib/court-mapping';
import ThemeToggle from '@/components/ThemeToggle';
import DirectionsButton from '@/components/DirectionsButton';
import { getAuthToken } from '@/lib/authClient';

const InteractiveCourtMap = lazy(() => import('@/components/InteractiveCourtMap'));

type ViewMode = 'tree' | 'cards' | 'table' | 'map';
type CategoryFilter = 'all' | CourtCategory;

const categoryConfig: Record<CategoryFilter, { label: string; icon: typeof Scale; color: string }> = {
  all: { label: 'الكل', icon: Building2, color: 'bg-primary/10 text-primary' },
  civil: { label: 'مدني', icon: Landmark, color: 'bg-blue-500/10 text-blue-600 dark:text-blue-400' },
  commercial: { label: 'تجاري', icon: Briefcase, color: 'bg-amber-500/10 text-amber-600 dark:text-amber-400' },
  administrative: { label: 'إداري', icon: ShieldCheck, color: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
};

const categoryBadgeColor: Record<CourtCategory, string> = {
  civil: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  commercial: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  administrative: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
};

const categoryLabel: Record<CourtCategory, string> = {
  civil: 'مدني',
  commercial: 'تجاري',
  administrative: 'إداري',
};

const MAHAKIM_PORTAL = 'https://www.mahakim.ma';

function buildMahakimLink(portalLabel: string): string {
  return `${MAHAKIM_PORTAL}/fr/recherche?juridiction=${encodeURIComponent(portalLabel)}`;
}

const jurisdictionInfo: Record<CourtCategory, { jurisdiction: string; codeTypes: { range: string; label: string }[] }> = {
  civil: {
    jurisdiction: 'القضايا المدنية والجنائية والأسرية والعقارية والاجتماعية',
    codeTypes: [
      { range: '11xx-17xx', label: 'مدني (رئاسة، أكرية، عقار، اجتماعي، أحوال شخصية، قرب)' },
      { range: '21xx-29xx', label: 'زجري (جنحي، أحداث، تحقيق، سير، مستأنف)' },
      { range: '31xx-32xx', label: 'شكايات ومحاضر' },
      { range: '41xx', label: 'تنفيذ زجري' },
      { range: '61xx-68xx', label: 'تنفيذات وتبليغات مدنية' },
    ],
  },
  commercial: {
    jurisdiction: 'النزاعات التجارية وصعوبات المقاولة والقضايا الاستعجالية التجارية',
    codeTypes: [
      { range: '81xx', label: 'مؤسسة الرئيس (استعجالي)' },
      { range: '82xx', label: 'شعبة الموضوع' },
      { range: '83xx', label: 'صعوبات المقاولة' },
      { range: '84xx', label: 'تبليغات تجارية' },
      { range: '85xx', label: 'تنفيذات تجارية' },
    ],
  },
  administrative: {
    jurisdiction: 'الطعون ضد القرارات الإدارية ومنازعات الوظيفة العمومية والضرائب',
    codeTypes: [
      { range: '71xx', label: 'محاكم إدارية ابتدائية' },
      { range: '72xx', label: 'محاكم استئناف إدارية' },
      { range: '73xx-76xx', label: 'تبليغات وتنفيذات إدارية' },
    ],
  },
};

function extractCity(label: string): string {
  const match = label.match(/ب(.+)$/);
  return match ? match[1].trim() : '';
}

function getGeoDistribution(): { city: string; appellate: number; primary: number }[] {
  const cityMap: Record<string, { appellate: number; primary: number }> = {};
  COURT_HIERARCHY.forEach(ac => {
    const acCity = extractCity(ac.label) || ac.portalLabel;
    if (!cityMap[acCity]) cityMap[acCity] = { appellate: 0, primary: 0 };
    cityMap[acCity].appellate += 1;
    ac.primaryCourts.forEach(pc => {
      const pcCity = extractCity(pc.label) || pc.portalLabel;
      if (!cityMap[pcCity]) cityMap[pcCity] = { appellate: 0, primary: 0 };
      cityMap[pcCity].primary += 1;
    });
  });
  return Object.entries(cityMap)
    .map(([city, counts]) => ({ city, ...counts }))
    .sort((a, b) => (b.appellate + b.primary) - (a.appellate + a.primary));
}

function getAllCities(): string[] {
  const cities = new Set<string>();
  COURT_HIERARCHY.forEach(ac => {
    const city = extractCity(ac.label);
    if (city) cities.add(city);
    ac.primaryCourts.forEach(pc => {
      const c = extractCity(pc.label);
      if (c) cities.add(c);
    });
  });
  return Array.from(cities).sort();
}

interface CourtStats {
  [courtName: string]: { cases: number; sessions: number };
}

const CourtMap = () => {
  const [viewMode, setViewMode] = useState<ViewMode>('tree');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [cityFilter, setCityFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCourts, setExpandedCourts] = useState<Set<number>>(new Set());
  const [selectedCourt, setSelectedCourt] = useState<{ type: 'appellate' | 'primary'; acIdx: number; pcIdx?: number } | null>(null);
  const [mobileNav, setMobileNav] = useState(false);

  const cities = useMemo(() => getAllCities(), []);

  const { data: session } = useQuery({
    queryKey: ['auth-session-court-map'],
    queryFn: async () => {
      const data = { session: { access_token: getAuthToken() } };
      return data.session;
    },
    staleTime: 5 * 60 * 1000,
  });

  const isLoggedIn = !!session?.user;

  const { data: courtStats } = useQuery<CourtStats>({
    queryKey: ['court-stats'],
    queryFn: async () => {
      const res = await fetch('/api/court-stats', {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      if (!res.ok) return {};
      return res.json();
    },
    enabled: isLoggedIn,
    staleTime: 5 * 60 * 1000,
  });

  const filteredHierarchy = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return COURT_HIERARCHY.map((ac, idx) => ({ ...ac, _idx: idx })).filter(ac => {
      if (categoryFilter !== 'all' && ac.category !== categoryFilter) return false;
      if (cityFilter) {
        const acCity = extractCity(ac.label);
        const hasPcInCity = ac.primaryCourts.some(pc => extractCity(pc.label) === cityFilter);
        if (acCity !== cityFilter && !hasPcInCity) return false;
      }
      if (q) {
        const acMatch = ac.label.toLowerCase().includes(q) || ac.portalLabel.toLowerCase().includes(q);
        const pcMatch = ac.primaryCourts.some(pc => pc.label.toLowerCase().includes(q) || pc.portalLabel.toLowerCase().includes(q));
        if (!acMatch && !pcMatch) return false;
      }
      return true;
    });
  }, [categoryFilter, cityFilter, searchQuery]);

  const stats = useMemo(() => {
    const civil = COURT_HIERARCHY.filter(c => c.category === 'civil').length;
    const commercial = COURT_HIERARCHY.filter(c => c.category === 'commercial').length;
    const administrative = COURT_HIERARCHY.filter(c => c.category === 'administrative').length;
    const totalPrimary = COURT_HIERARCHY.reduce((s, ac) => s + ac.primaryCourts.length, 0);
    return { civil, commercial, administrative, total: civil + commercial + administrative, totalPrimary };
  }, []);

  const toggleExpand = useCallback((idx: number) => {
    setExpandedCourts(prev => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  }, []);

  const handleSelectCourt = useCallback((type: 'appellate' | 'primary', acIdx: number, pcIdx?: number) => {
    setSelectedCourt(prev => {
      if (prev && prev.type === type && prev.acIdx === acIdx && prev.pcIdx === pcIdx) return null;
      return { type, acIdx, pcIdx };
    });
  }, []);

  const getCourtStat = (name: string) => courtStats?.[name] || { cases: 0, sessions: 0 };

  const clearFilters = () => {
    setCategoryFilter('all');
    setCityFilter('');
    setSearchQuery('');
  };

  const hasFilters = categoryFilter !== 'all' || cityFilter || searchQuery;

  const geoDistribution = useMemo(() => getGeoDistribution(), []);

  const selectedCourtData = useMemo(() => {
    if (!selectedCourt) return null;
    const ac = COURT_HIERARCHY[selectedCourt.acIdx];
    if (!ac) return null;
    const info = jurisdictionInfo[ac.category];
    if (selectedCourt.type === 'appellate') {
      return {
        name: ac.label,
        city: extractCity(ac.label),
        category: ac.category,
        portalLabel: ac.portalLabel,
        type: 'استئناف' as const,
        primaryCount: ac.primaryCourts.length,
        jurisdiction: info.jurisdiction,
        codeTypes: info.codeTypes,
        mahakimLink: buildMahakimLink(ac.portalLabel),
        lat: ac.lat,
        lng: ac.lng,
      };
    }
    const pc = ac.primaryCourts[selectedCourt.pcIdx!];
    if (!pc) return null;
    return {
      name: pc.label,
      city: extractCity(pc.label),
      category: ac.category,
      portalLabel: pc.portalLabel,
      type: 'ابتدائية' as const,
      parentCourt: ac.label,
      jurisdiction: info.jurisdiction,
      codeTypes: info.codeTypes,
      mahakimLink: buildMahakimLink(pc.portalLabel),
      lat: pc.lat,
      lng: pc.lng,
    };
  }, [selectedCourt]);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const courtMapUrl = `${origin}/court-map`;

  const totalCourts = stats.totalPrimary + stats.total;

  const webPageSchema = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'خريطة المحاكم المغربية - التسلسل الهرمي الكامل للقضاء المغربي',
    description: 'خريطة تفاعلية شاملة للنظام القضائي المغربي: محكمة النقض، محاكم الاستئناف (22 محكمة)، والمحاكم الابتدائية والتجارية والإدارية مع إحداثيات GPS الدقيقة.',
    url: courtMapUrl,
    inLanguage: 'ar',
    dateModified: new Date().toISOString().split('T')[0],
    publisher: {
      '@type': 'Organization',
      name: 'محاماة ذكية',
      url: origin,
      logo: { '@type': 'ImageObject', url: `${origin}/logo.png` },
    },
    breadcrumb: {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin },
        { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم المغربية', item: courtMapUrl },
      ],
    },
    about: {
      '@type': 'Thing',
      name: 'القضاء المغربي',
      description: 'المنظومة القضائية في المملكة المغربية تشمل محكمة النقض ومحاكم الاستئناف والمحاكم الابتدائية',
    },
  };

  const itemListSchema = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'قائمة محاكم الاستئناف في المغرب',
    description: 'دليل شامل لجميع محاكم الاستئناف في المملكة المغربية مع العناوين وإحداثيات GPS',
    numberOfItems: COURT_HIERARCHY.length,
    itemListElement: COURT_HIERARCHY.map((ac, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: ac.label,
      item: {
        '@type': 'GovernmentBuilding',
        name: ac.label,
        address: {
          '@type': 'PostalAddress',
          streetAddress: ac.address,
          addressLocality: ac.city,
          postalCode: ac.postalCode || '',
          addressCountry: 'MA',
          addressRegion: ac.city,
        },
        geo: {
          '@type': 'GeoCoordinates',
          latitude: ac.lat,
          longitude: ac.lng,
        },
        url: `${courtMapUrl}/${encodeURIComponent(ac.label.replace(/\s+/g, '-'))}`,
      },
    })),
  };

  const faqSchema = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'كم عدد محاكم الاستئناف في المغرب؟',
        acceptedAnswer: {
          '@type': 'Answer',
          text: `يوجد في المغرب ${COURT_HIERARCHY.length} محكمة استئناف موزعة على: ${stats.civil} مدنية، ${stats.commercial} تجارية، و${stats.administrative} إدارية، تشرف على ${stats.totalPrimary} محكمة ابتدائية.`,
        },
      },
      {
        '@type': 'Question',
        name: 'ما هو التسلسل الهرمي للقضاء المغربي؟',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'يتكون النظام القضائي المغربي من ثلاثة مستويات: محكمة النقض (أعلى هيئة قضائية) ← محاكم الاستئناف (22 محكمة) ← المحاكم الابتدائية والمتخصصة. المحاكم التجارية والإدارية لها تسلسل خاص بها.',
        },
      },
      {
        '@type': 'Question',
        name: 'أين تقع محكمة الاستئناف بالرباط؟',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'تقع محكمة الاستئناف بالرباط في شارع النخيل، حسان، الرباط، الرمز البريدي 10000. الإحداثيات: 34.0209 شمالاً، -6.8369 غرباً.',
        },
      },
      {
        '@type': 'Question',
        name: 'ما الفرق بين المحكمة التجارية والمحكمة المدنية في المغرب؟',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'المحكمة التجارية تختص بالنزاعات التجارية وصعوبات المقاولة والقضايا الاستعجالية التجارية (رموز 81xx-85xx). المحكمة المدنية تختص بالقضايا المدنية والجنائية والأسرية والعقارية والاجتماعية (رموز 11xx-68xx).',
        },
      },
      {
        '@type': 'Question',
        name: 'كيف أبحث عن قضية في موقع محاكم.ما؟',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'يمكنك البحث عن قضيتك عبر موقع mahakim.ma باستخدام رقم الملف المكوّن من ثلاثة أجزاء: الرقم/الرمز/السنة. الرمز المكوّن من 4 أرقام يحدد نوع القضية والمحكمة المختصة.',
        },
      },
      {
        '@type': 'Question',
        name: 'ما هي المحاكم الإدارية في المغرب؟',
        acceptedAnswer: {
          '@type': 'Answer',
          text: `يوجد في المغرب ${stats.administrative} محاكم استئناف إدارية تشرف على المحاكم الإدارية الابتدائية. تختص بالطعون ضد القرارات الإدارية ومنازعات الوظيفة العمومية والقضايا الضريبية (رموز 71xx-76xx).`,
        },
      },
    ],
  };

  const seoDescription = `خريطة تفاعلية شاملة للقضاء المغربي: محكمة النقض + ${stats.total} محكمة استئناف (${stats.civil} مدنية، ${stats.commercial} تجارية، ${stats.administrative} إدارية) + ${stats.totalPrimary} محكمة ابتدائية في الرباط، الدار البيضاء، فاس، مراكش، طنجة، أكادير، مكناس، وجدة وجميع مدن المغرب. مع إحداثيات GPS وروابط بوابة محاكم.ما.`;

  const seoKeywords = 'خريطة المحاكم المغربية, محاكم المغرب, محكمة النقض المغرب, محاكم الاستئناف, المحاكم الابتدائية, القضاء المغربي, النظام القضائي المغرب, محكمة الرباط, محكمة الدار البيضاء, محكمة فاس, محكمة مراكش, محكمة طنجة, محكمة أكادير, المحكمة التجارية, المحكمة الإدارية, محاكم.ما, Tribunaux Maroc, Cour d\'appel Maroc, Tribunal de première instance, Justice marocaine';

  return (
    <>
      <SEOHead
        title="خريطة المحاكم المغربية - التسلسل الهرمي الكامل للقضاء"
        description={seoDescription}
        path="/court-map"
        jsonLd={[webPageSchema, itemListSchema, faqSchema]}
      />
      <Helmet>
        <meta name="keywords" content={seoKeywords} />
        <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
        <meta name="geo.region" content="MA" />
        <meta name="geo.country" content="Morocco" />
        <meta name="geo.placename" content="المملكة المغربية" />
        <meta name="DC.subject" content="القضاء المغربي، المحاكم، النظام القضائي" />
        <meta name="DC.language" content="ar" />
        <meta name="DC.coverage" content="المغرب" />
        <meta property="og:locale:alternate" content="fr_MA" />
        <meta name="twitter:label1" content="عدد المحاكم" />
        <meta name="twitter:data1" content={`${totalCourts + 1} محكمة`} />
        <meta name="twitter:label2" content="آخر تحديث" />
        <meta name="twitter:data2" content={new Date().getFullYear().toString()} />
      </Helmet>

      <div className="min-h-screen bg-background" dir="rtl">
        {/* NAV */}
        <nav className="sticky top-0 z-50 bg-background/80 backdrop-blur-2xl border-b border-border/30">
          <div className="container mx-auto px-4 flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center">
                <Scale className="h-4 w-4 text-primary-foreground" />
              </div>
              <span className="text-sm font-bold text-foreground">محاماة ذكية</span>
            </Link>
            <div className="hidden md:flex items-center gap-1">
              <Link to="/blog" className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-accent">المقالات</Link>
              <Link to="/court-map" className="px-3 py-1.5 text-xs text-primary font-medium transition-colors rounded-lg bg-primary/5">خريطة المحاكم</Link>
              <Link to="/ai-consultation" className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-accent">المستشار الذكي</Link>
              <ThemeToggle />
              <div className="w-px h-5 bg-border mx-1" />
              <Link to="/auth"><Button size="sm" className="rounded-full px-5 text-xs">دخول</Button></Link>
            </div>
            <button className="md:hidden p-2 rounded-lg hover:bg-accent" onClick={() => setMobileNav(!mobileNav)}>
              {mobileNav ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
          {mobileNav && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }}
              className="md:hidden bg-background/95 backdrop-blur-xl border-b border-border p-4 space-y-2">
              <Link to="/blog" className="block px-4 py-3 rounded-xl text-sm hover:bg-accent" onClick={() => setMobileNav(false)}>المقالات</Link>
              <Link to="/court-map" className="block px-4 py-3 rounded-xl text-sm text-primary font-medium bg-primary/5" onClick={() => setMobileNav(false)}>خريطة المحاكم</Link>
              <Link to="/ai-consultation" className="block px-4 py-3 rounded-xl text-sm hover:bg-accent" onClick={() => setMobileNav(false)}>المستشار الذكي</Link>
              <Link to="/auth" onClick={() => setMobileNav(false)}><Button size="sm" className="w-full mt-2 rounded-full">تسجيل الدخول</Button></Link>
            </motion.div>
          )}
        </nav>

        <div className="container mx-auto px-4 pt-4">
          <AutoBreadcrumb />
        </div>

        {/* HERO */}
        <section className="relative overflow-hidden bg-gradient-to-b from-legal-navy/[0.06] via-background to-background">
          {/* خلفيات زخرفية */}
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute top-0 right-0 w-[600px] h-[600px] rounded-full bg-primary/[0.04] blur-[120px]" />
            <div className="absolute bottom-0 left-0 w-[400px] h-[400px] rounded-full bg-legal-gold/[0.04] blur-[100px]" />
            <div className="absolute inset-0 bg-[url('data:image/svg+xml,%3Csvg width=\'60\' height=\'60\' viewBox=\'0 0 60 60\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'none\' fill-rule=\'evenodd\'%3E%3Cg fill=\'%23000\' fill-opacity=\'0.015\'%3E%3Cpath d=\'M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z\'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E')] opacity-30" />
          </div>

          <div className="container mx-auto px-4 relative z-10 pt-10 pb-6 md:pt-14 md:pb-8">
            <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.55, ease: 'easeOut' }}
              className="max-w-4xl mx-auto text-center space-y-6">

              {/* شارة القانون */}
              <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 0.1, duration: 0.4 }}
                className="inline-flex items-center gap-2 bg-legal-gold/10 text-legal-gold border border-legal-gold/25 px-4 py-1.5 text-xs rounded-full font-medium">
                <Gavel className="h-3 w-3 shrink-0" />
                القانون التنظيمي رقم 38.15 — الظهير الشريف 1.21.95
              </motion.div>

              {/* العنوان الرئيسي */}
              <h1 className="text-4xl sm:text-5xl md:text-6xl font-extrabold text-foreground leading-[1.1] tracking-tight">
                خريطة{' '}
                <span className="relative">
                  <span className="bg-gradient-to-l from-primary via-legal-gold to-legal-emerald bg-clip-text text-transparent">
                    المحاكم المغربية
                  </span>
                  <motion.span
                    initial={{ scaleX: 0 }} animate={{ scaleX: 1 }}
                    transition={{ delay: 0.6, duration: 0.5, ease: 'easeOut' }}
                    className="absolute -bottom-1 right-0 left-0 h-0.5 bg-gradient-to-l from-primary via-legal-gold to-legal-emerald origin-right block rounded-full"
                  />
                </span>
              </h1>

              <p className="text-muted-foreground max-w-2xl mx-auto text-sm sm:text-base leading-relaxed">
                التسلسل الهرمي الكامل للقضاء المغربي — من محكمة النقض إلى المحاكم الابتدائية — مع الاختصاص القانوني والموقع الجغرافي لكل محكمة
              </p>

              {/* هرم القضاء التصويري */}
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3, duration: 0.5 }}
                className="flex items-center justify-center gap-2 sm:gap-4 flex-wrap pt-2">

                {/* النقض */}
                <Link to="/court-map/محكمة-النقض" className="group flex flex-col items-center gap-1.5 cursor-pointer">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-red-500 to-rose-700 flex items-center justify-center shadow-lg shadow-red-500/30 group-hover:scale-105 transition-transform">
                    <Scale className="h-5 w-5 text-white" />
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] font-bold text-foreground leading-tight">محكمة النقض</p>
                    <p className="text-[9px] text-muted-foreground">درجة 3</p>
                  </div>
                </Link>

                {/* سهم */}
                <ArrowLeft className="h-5 w-5 text-muted-foreground/40 shrink-0 hidden sm:block" />

                {/* الاستئناف */}
                <div className="flex flex-col items-center gap-1.5">
                  <div className="flex gap-1.5">
                    {[
                      { color: 'from-blue-500 to-blue-700 shadow-blue-500/30', icon: Landmark, label: stats.civil },
                      { color: 'from-amber-500 to-orange-700 shadow-amber-500/30', icon: Briefcase, label: stats.commercial },
                      { color: 'from-emerald-500 to-teal-700 shadow-emerald-500/30', icon: ShieldCheck, label: stats.administrative },
                    ].map((item, i) => (
                      <div key={i} className={cn('w-9 h-9 rounded-xl bg-gradient-to-br flex items-center justify-center shadow-md', item.color)}>
                        <item.icon className="h-4 w-4 text-white" />
                      </div>
                    ))}
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] font-bold text-foreground leading-tight">محاكم الاستئناف</p>
                    <p className="text-[9px] text-muted-foreground">{stats.total} محكمة — درجة 2</p>
                  </div>
                </div>

                {/* سهم */}
                <ArrowLeft className="h-5 w-5 text-muted-foreground/40 shrink-0 hidden sm:block" />

                {/* الابتدائية */}
                <div className="flex flex-col items-center gap-1.5">
                  <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-violet-500 to-purple-700 flex items-center justify-center shadow-lg shadow-violet-500/30">
                    <Building2 className="h-5 w-5 text-white" />
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] font-bold text-foreground leading-tight">المحاكم الابتدائية</p>
                    <p className="text-[9px] text-muted-foreground">{stats.totalPrimary} محكمة — درجة 1</p>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          </div>
        </section>

        {/* STATS — بطاقات رقمية */}
        <div className="container mx-auto px-4 py-5">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {[
              { label: 'محكمة النقض', value: 1, icon: Scale, from: 'from-red-500', to: 'to-rose-700', shadow: 'shadow-red-500/20' },
              { label: 'استئناف مدني', value: stats.civil, icon: Landmark, from: 'from-blue-500', to: 'to-blue-700', shadow: 'shadow-blue-500/20' },
              { label: 'استئناف تجاري', value: stats.commercial, icon: Briefcase, from: 'from-amber-500', to: 'to-orange-700', shadow: 'shadow-amber-500/20' },
              { label: 'استئناف إداري', value: stats.administrative, icon: ShieldCheck, from: 'from-emerald-500', to: 'to-teal-700', shadow: 'shadow-emerald-500/20' },
              { label: 'محكمة ابتدائية', value: stats.totalPrimary, icon: Building2, from: 'from-violet-500', to: 'to-purple-700', shadow: 'shadow-violet-500/20' },
            ].map((s, i) => (
              <motion.div key={i} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06 }}
                className={cn(
                  'relative overflow-hidden flex items-center gap-3 bg-card border border-border/30 rounded-2xl px-3 py-3 shadow-md',
                  s.shadow
                )}>
                <div className={cn('p-2 rounded-xl bg-gradient-to-br shrink-0', s.from, s.to, 'shadow-sm')}>
                  <s.icon className="h-4 w-4 text-white" />
                </div>
                <div className="min-w-0">
                  <p className="text-xl font-extrabold text-foreground leading-none tabular-nums">{s.value}</p>
                  <p className="text-[10px] text-muted-foreground mt-0.5 truncate">{s.label}</p>
                </div>
                {/* زخرفة خلفية */}
                <div className={cn('absolute -left-4 -bottom-4 w-16 h-16 rounded-full bg-gradient-to-br opacity-[0.06]', s.from, s.to)} />
              </motion.div>
            ))}
          </div>
        </div>

        {/* FILTERS */}
        <div className="sticky top-16 z-40 bg-background/80 backdrop-blur-xl border-b border-border/30">
          <div className="container mx-auto px-4 py-3">
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="flex items-center gap-2 flex-1">
                <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
                <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
                  {(Object.keys(categoryConfig) as CategoryFilter[]).map(cat => {
                    const cfg = categoryConfig[cat];
                    return (
                      <button key={cat} onClick={() => setCategoryFilter(cat)}
                        className={cn(
                          'shrink-0 px-3 py-1.5 rounded-full text-xs font-medium transition-all flex items-center gap-1.5',
                          categoryFilter === cat
                            ? 'bg-primary text-primary-foreground shadow-md shadow-primary/20'
                            : 'bg-muted/40 text-muted-foreground hover:bg-muted hover:text-foreground'
                        )}>
                        <cfg.icon className="h-3 w-3" />
                        {cfg.label}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-48">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="ابحث عن محكمة..."
                    value={searchQuery}
                    onChange={e => setSearchQuery(e.target.value)}
                    className="pr-9 h-9 text-sm rounded-lg"
                  />
                  {searchQuery && (
                    <button onClick={() => setSearchQuery('')}
                      className="absolute left-2 top-1/2 -translate-y-1/2 h-5 w-5 rounded-full bg-muted flex items-center justify-center hover:bg-muted-foreground/20">
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <select
                  value={cityFilter}
                  onChange={e => setCityFilter(e.target.value)}
                  className="h-9 px-3 text-xs bg-card border border-border rounded-lg focus:ring-1 focus:ring-primary text-foreground"
                >
                  <option value="">كل المدن</option>
                  {cities.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
                <div className="flex border border-border rounded-lg overflow-hidden">
                  {([
                    { mode: 'tree' as ViewMode, icon: TreePine, label: 'شجرة' },
                    { mode: 'cards' as ViewMode, icon: LayoutGrid, label: 'بطاقات' },
                    { mode: 'table' as ViewMode, icon: List, label: 'جدول' },
                    { mode: 'map' as ViewMode, icon: MapIcon, label: 'خريطة' },
                  ]).map(v => (
                    <Tooltip key={v.mode}>
                      <TooltipTrigger asChild>
                        <button
                          onClick={() => setViewMode(v.mode)}
                          className={cn(
                            'p-2 transition-colors',
                            viewMode === v.mode ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-accent'
                          )}>
                          <v.icon className="h-4 w-4" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="bottom">{v.label}</TooltipContent>
                    </Tooltip>
                  ))}
                </div>
              </div>
            </div>
            {hasFilters && (
              <div className="mt-2 flex items-center justify-between">
                <p className="text-xs text-muted-foreground">{filteredHierarchy.length} محكمة استئناف</p>
                <button onClick={clearFilters} className="text-xs text-primary hover:underline">مسح التصفية</button>
              </div>
            )}
          </div>
        </div>

        {/* CONTENT */}
        <main className="container mx-auto px-4 py-8">
          <div className="flex flex-col lg:flex-row gap-6">
            <div className="flex-1 min-w-0">
              {/* محكمة النقض */}
              {(categoryFilter === 'all' || categoryFilter === 'civil') && !searchQuery && !cityFilter && (
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                  className="mb-6">
                  <div className="bg-gradient-to-l from-legal-navy/5 via-primary/5 to-legal-gold/5 border border-primary/20 rounded-2xl p-5 text-center">
                    <div className="flex items-center justify-center gap-3 mb-2">
                      <div className="p-2.5 rounded-xl bg-primary/10">
                        <Scale className="h-6 w-6 text-primary" />
                      </div>
                    </div>
                    <h2 className="text-lg font-bold text-foreground">محكمة النقض</h2>
                    <p className="text-xs text-muted-foreground mt-1">أعلى هيئة قضائية في المملكة المغربية — الرباط</p>
                    <a href={`${MAHAKIM_PORTAL}/fr/recherche?juridiction=${encodeURIComponent('Cour de Cassation')}`} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-primary mt-3 hover:underline">
                      <ExternalLink className="h-3 w-3" /> بوابة محاكم
                    </a>
                  </div>
                </motion.div>
              )}

              {viewMode === 'map' ? (
                <Suspense fallback={<div className="flex items-center justify-center h-[600px] bg-muted/20 rounded-xl"><div className="h-8 w-8 rounded-full border-2 border-primary border-t-transparent animate-spin" /></div>}>
                  <InteractiveCourtMap
                    categoryFilter={categoryFilter}
                    cityFilter={cityFilter}
                    searchQuery={searchQuery}
                    height="calc(100vh - 280px)"
                  />
                </Suspense>
              ) : filteredHierarchy.length === 0 ? (
                <div className="text-center py-16 space-y-4">
                  <Search className="h-12 w-12 text-muted-foreground/30 mx-auto" />
                  <p className="text-lg font-semibold">لا توجد نتائج</p>
                  <p className="text-sm text-muted-foreground">جرّب تغيير معايير البحث</p>
                  <Button variant="outline" size="sm" className="rounded-full" onClick={clearFilters}>مسح التصفية</Button>
                </div>
              ) : viewMode === 'tree' ? (
                <TreeView
                  courts={filteredHierarchy}
                  expandedCourts={expandedCourts}
                  toggleExpand={toggleExpand}
                  onSelectCourt={handleSelectCourt}
                  selectedCourt={selectedCourt}
                  courtStats={courtStats}
                  isLoggedIn={isLoggedIn}
                  searchQuery={searchQuery}
                  cityFilter={cityFilter}
                />
              ) : viewMode === 'cards' ? (
                <CardsView
                  courts={filteredHierarchy}
                  onSelectCourt={handleSelectCourt}
                  selectedCourt={selectedCourt}
                  courtStats={courtStats}
                  isLoggedIn={isLoggedIn}
                />
              ) : (
                <TableView
                  courts={filteredHierarchy}
                  courtStats={courtStats}
                  isLoggedIn={isLoggedIn}
                />
              )}
            </div>

            {/* DETAIL PANEL */}
            <AnimatePresence mode="wait">
              {selectedCourtData && (
                <motion.div
                  key={`${selectedCourt?.acIdx}-${selectedCourt?.pcIdx}`}
                  initial={{ opacity: 0, x: -20 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: -20 }}
                  transition={{ duration: 0.2 }}
                  className="lg:w-80 shrink-0"
                >
                  <div className="sticky top-36">
                    <CourtDetailCard
                      data={selectedCourtData}
                      stats={isLoggedIn ? getCourtStat(selectedCourtData.name) : undefined}
                      isLoggedIn={isLoggedIn}
                      onClose={() => setSelectedCourt(null)}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </main>

        {/* JUDICIAL HIERARCHY INTERACTIVE */}
        <section className="border-t border-border/15 bg-gradient-to-b from-background to-card/30">
          <div className="container mx-auto px-4 py-12">
            <div className="max-w-4xl mx-auto">
              <div className="text-center mb-8">
                <Badge className="bg-primary/10 text-primary border-primary/20 px-4 py-1.5 text-xs rounded-full mb-4">
                  <Scale className="h-3 w-3 ml-1.5" />
                  التنظيم القضائي المغربي
                </Badge>
                <h2 className="text-2xl sm:text-3xl font-bold text-foreground mb-3">الهرم القضائي المغربي</h2>
                <p className="text-sm text-muted-foreground max-w-lg mx-auto">
                  يتكون النظام القضائي المغربي من ثلاث درجات رئيسية تضمن العدالة والتقاضي على مستويات متعددة
                </p>
              </div>

              <div className="space-y-4">
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                  className="bg-gradient-to-l from-red-500/5 via-primary/5 to-legal-gold/5 border-2 border-red-500/20 rounded-2xl p-6 text-center">
                  <div className="flex items-center justify-center gap-3 mb-3">
                    <div className="p-3 rounded-xl bg-red-500/10">
                      <Scale className="h-7 w-7 text-red-500" />
                    </div>
                  </div>
                  <h3 className="text-xl font-bold text-foreground mb-1">محكمة النقض</h3>
                  <p className="text-xs text-muted-foreground mb-3">أعلى هيئة قضائية — تراقب تطبيق القانون وتوحّد الاجتهاد القضائي</p>
                  <Link to="/court-map/محكمة-النقض" className="text-xs text-primary hover:underline">
                    عرض التفاصيل ←
                  </Link>
                </motion.div>

                <div className="flex items-center justify-center">
                  <div className="w-px h-8 bg-border" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {[
                    { cat: 'civil' as CourtCategory, count: stats.civil, icon: Landmark, label: 'محاكم الاستئناف العادية', desc: 'القضايا المدنية والجنائية والأسرية', cardClass: 'border-blue-500/20 bg-blue-500/[0.03] hover:border-blue-500/40', iconBgClass: 'bg-blue-500/10', iconClass: 'text-blue-500' },
                    { cat: 'commercial' as CourtCategory, count: stats.commercial, icon: Briefcase, label: 'محاكم الاستئناف التجارية', desc: 'النزاعات التجارية وصعوبات المقاولة', cardClass: 'border-amber-500/20 bg-amber-500/[0.03] hover:border-amber-500/40', iconBgClass: 'bg-amber-500/10', iconClass: 'text-amber-500' },
                    { cat: 'administrative' as CourtCategory, count: stats.administrative, icon: ShieldCheck, label: 'محاكم الاستئناف الإدارية', desc: 'الطعون الإدارية والوظيفة العمومية', cardClass: 'border-emerald-500/20 bg-emerald-500/[0.03] hover:border-emerald-500/40', iconBgClass: 'bg-emerald-500/10', iconClass: 'text-emerald-500' },
                  ].map((item, i) => (
                    <motion.div key={item.cat} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: 0.1 + i * 0.1 }}
                      className={cn('border rounded-xl p-5 text-center cursor-pointer transition-all hover:shadow-md', item.cardClass)}
                      onClick={() => setCategoryFilter(item.cat)}
                    >
                      <div className={cn('p-2.5 rounded-xl mx-auto w-fit mb-3', item.iconBgClass)}>
                        <item.icon className={cn('h-6 w-6', item.iconClass)} />
                      </div>
                      <h4 className="text-sm font-bold text-foreground mb-1">{item.label}</h4>
                      <p className="text-[11px] text-muted-foreground mb-2">{item.desc}</p>
                      <Badge variant="outline" className="text-xs">{item.count} محكمة</Badge>
                    </motion.div>
                  ))}
                </div>

                <div className="flex items-center justify-center">
                  <div className="w-px h-8 bg-border" />
                </div>

                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }}
                  className="bg-violet-500/[0.03] border border-violet-500/20 rounded-xl p-5 text-center">
                  <div className="p-2.5 rounded-xl bg-violet-500/10 mx-auto w-fit mb-3">
                    <Building2 className="h-6 w-6 text-violet-500" />
                  </div>
                  <h4 className="text-sm font-bold text-foreground mb-1">المحاكم الابتدائية</h4>
                  <p className="text-[11px] text-muted-foreground mb-2">محاكم الدرجة الأولى المنتشرة عبر المملكة</p>
                  <Badge variant="outline" className="text-xs">{stats.totalPrimary} محكمة</Badge>
                </motion.div>
              </div>
            </div>
          </div>
        </section>

        {/* GEOGRAPHIC DISTRIBUTION */}
        <section className="border-t border-border/15 bg-card/50">
          <div className="container mx-auto px-4 py-10">
            <div className="max-w-4xl mx-auto">
              <div className="flex items-center gap-2 mb-6">
                <MapPin className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-bold text-foreground">التوزيع الجغرافي للمحاكم</h2>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
                {geoDistribution.slice(0, 20).map((g, i) => (
                  <motion.div key={g.city} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03 }}
                    className="bg-background border border-border/30 rounded-xl p-3 text-center hover:border-primary/30 transition-colors">
                    <p className="text-sm font-semibold text-foreground mb-1 truncate">{g.city}</p>
                    <div className="flex items-center justify-center gap-2 text-[10px] text-muted-foreground">
                      {g.appellate > 0 && (
                        <span className="bg-primary/10 text-primary px-1.5 py-0.5 rounded-full">
                          {g.appellate} استئناف
                        </span>
                      )}
                      {g.primary > 0 && (
                        <span className="bg-violet-500/10 text-violet-600 dark:text-violet-400 px-1.5 py-0.5 rounded-full">
                          {g.primary} ابتدائية
                        </span>
                      )}
                    </div>
                  </motion.div>
                ))}
              </div>
              {geoDistribution.length > 20 && (
                <p className="text-xs text-muted-foreground text-center mt-4">
                  و {geoDistribution.length - 20} مدينة أخرى
                </p>
              )}
            </div>
          </div>
        </section>

        {/* ═══════ القانون التنظيمي للقضاء — SEO LEGAL AUTHORITY SECTION ═══════ */}
        <section className="border-t border-border/15 bg-gradient-to-b from-card/40 to-background" dir="rtl">
          <div className="container mx-auto px-4 py-14">
            <div className="max-w-5xl mx-auto space-y-12">

              {/* عنوان القسم */}
              <div className="text-center space-y-3">
                <Badge className="bg-primary/10 text-primary border-primary/20 px-4 py-1.5 text-xs rounded-full">
                  <Gavel className="h-3 w-3 ml-1.5" />
                  المرجعية القانونية
                </Badge>
                <h2 className="text-2xl sm:text-3xl font-bold text-foreground">
                  التنظيم القضائي المغربي — الإطار القانوني الكامل
                </h2>
                <p className="text-sm text-muted-foreground max-w-2xl mx-auto leading-relaxed">
                  يرتكز التنظيم القضائي المغربي على الدستور والظهير الشريف 1.21.95 بتنفيذ القانون التنظيمي رقم 38.15،
                  ضماناً للاستقلالية والنزاهة والوصول المتساوي للعدالة
                </p>
              </div>

              {/* النصوص القانونية المرجعية */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    ref: 'الفصل 107',
                    law: 'الدستور المغربي 2011',
                    title: 'استقلالية القضاء',
                    text: 'السلطة القضائية مستقلة عن السلطة التشريعية وعن السلطة التنفيذية. الملك هو الضامن لاستقلال القضاء.',
                    color: 'border-red-500/30 bg-red-500/[0.03]',
                    badge: 'bg-red-500/10 text-red-600 dark:text-red-400',
                    icon: Scale,
                  },
                  {
                    ref: 'المادة 1',
                    law: 'ق.ت. 38.15',
                    title: 'التنظيم الهرمي',
                    text: 'تتشكل المحاكم من محكمة النقض ومحاكم الاستئناف والمحاكم الابتدائية، وفق درجات التقاضي المقررة قانوناً.',
                    color: 'border-primary/30 bg-primary/[0.03]',
                    badge: 'bg-primary/10 text-primary',
                    icon: Building2,
                  },
                  {
                    ref: 'المادة 3',
                    law: 'ق.ت. 38.15',
                    title: 'مجانية القضاء',
                    text: 'التقاضي مجاني أمام المحاكم المغربية وفق الشروط المقررة في القانون، ولكل شخص الحق في الدفاع عن نفسه.',
                    color: 'border-legal-gold/30 bg-legal-gold/[0.03]',
                    badge: 'bg-legal-gold/10 text-legal-gold',
                    icon: Gavel,
                  },
                ].map((item, i) => (
                  <motion.div key={i} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}
                    className={cn('rounded-2xl border p-5 space-y-3', item.color)}>
                    <div className="flex items-start justify-between gap-2">
                      <div className={cn('text-[10px] font-bold px-2 py-0.5 rounded-md tracking-wide', item.badge)}>
                        {item.ref} — {item.law}
                      </div>
                      <div className={cn('p-1.5 rounded-lg', item.badge)}>
                        <item.icon className="h-3.5 w-3.5" />
                      </div>
                    </div>
                    <h3 className="text-sm font-bold text-foreground">{item.title}</h3>
                    <p className="text-xs text-muted-foreground leading-relaxed border-r-2 border-border pr-3 italic">
                      "{item.text}"
                    </p>
                  </motion.div>
                ))}
              </div>

              {/* تصنيف المحاكم بالتفصيل */}
              <div>
                <h2 className="text-xl font-bold text-foreground mb-6 flex items-center gap-2">
                  <Hash className="h-5 w-5 text-primary" />
                  أصناف المحاكم المغربية — الاختصاص والرموز
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  {[
                    {
                      icon: Landmark, title: 'المحاكم العادية (المدنية)', count: stats.civil,
                      color: 'from-blue-500 to-blue-700', shadow: 'shadow-blue-500/20', badge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
                      items: [
                        'القضايا المدنية والعقارية والأسرية',
                        'القضايا الجنحية والجنائية',
                        'قضاء الأسرة والأحوال الشخصية',
                        'قضاء القرب (أقل من 5000 درهم)',
                        'التنفيذ والتبليغ المدني',
                      ],
                      codes: '11xx–68xx',
                    },
                    {
                      icon: Briefcase, title: 'المحاكم التجارية', count: stats.commercial,
                      color: 'from-amber-500 to-orange-700', shadow: 'shadow-amber-500/20', badge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
                      items: [
                        'النزاعات بين التجار والشركات',
                        'صعوبات المقاولة والإفلاس',
                        'الاستعجالي التجاري',
                        'تنفيذ العقود التجارية',
                        'النزاعات البنكية والمالية',
                      ],
                      codes: '81xx–85xx',
                    },
                    {
                      icon: ShieldCheck, title: 'المحاكم الإدارية', count: stats.administrative,
                      color: 'from-emerald-500 to-teal-700', shadow: 'shadow-emerald-500/20', badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
                      items: [
                        'الطعون في القرارات الإدارية',
                        'منازعات الوظيفة العمومية',
                        'القضايا الضريبية والجمركية',
                        'نزع الملكية للمنفعة العامة',
                        'عقود الصفقات العمومية',
                      ],
                      codes: '71xx–76xx',
                    },
                  ].map((cat, i) => (
                    <motion.div key={i} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }}
                      className={cn('rounded-2xl border border-border/30 bg-card overflow-hidden shadow-lg', cat.shadow)}>
                      {/* رأس الكارت */}
                      <div className={cn('p-4 bg-gradient-to-l flex items-center gap-3', cat.color)}>
                        <div className="p-2 rounded-xl bg-white/20">
                          <cat.icon className="h-5 w-5 text-white" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-white">{cat.title}</p>
                          <p className="text-[10px] text-white/80">{cat.count} محكمة استئناف</p>
                        </div>
                      </div>
                      {/* المحتوى */}
                      <div className="p-4 space-y-3">
                        <div className={cn('inline-flex items-center gap-1.5 text-[10px] font-bold px-2 py-1 rounded-md', cat.badge)}>
                          <Hash className="h-2.5 w-2.5" /> رموز الملفات: {cat.codes}
                        </div>
                        <ul className="space-y-1.5">
                          {cat.items.map(item => (
                            <li key={item} className="flex items-start gap-2 text-xs text-muted-foreground">
                              <span className={cn('mt-1 w-1.5 h-1.5 rounded-full shrink-0', cat.badge.replace('bg-', 'bg-').replace('text-', ''))} />
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </motion.div>
                  ))}
                </div>
              </div>

              {/* مبادئ التقاضي */}
              <div className="bg-gradient-to-l from-primary/[0.03] via-legal-gold/[0.03] to-legal-emerald/[0.03] border border-border/30 rounded-2xl p-6">
                <h2 className="text-base font-bold text-foreground mb-5 flex items-center gap-2">
                  <Scale className="h-4 w-4 text-primary" />
                  المبادئ الأساسية للتقاضي في المغرب
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                  {[
                    { icon: '⚖️', title: 'الاستقلالية', desc: 'القضاء مستقل عن السلطتين التشريعية والتنفيذية' },
                    { icon: '🆓', title: 'المجانية', desc: 'التقاضي مجاني مع المساعدة القضائية للعاجزين' },
                    { icon: '👁️', title: 'العلنية', desc: 'الجلسات علنية إلا ما استثناه القانون صراحةً' },
                    { icon: '🔄', title: 'التقاضي على درجتين', desc: 'حق الطعن والاستئناف أمام درجة أعلى مضمون' },
                  ].map(p => (
                    <div key={p.title} className="text-center space-y-2">
                      <div className="text-2xl">{p.icon}</div>
                      <p className="text-xs font-bold text-foreground">{p.title}</p>
                      <p className="text-[10px] text-muted-foreground leading-relaxed">{p.desc}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* كيف تجد المحكمة المختصة */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                    <Navigation className="h-4 w-4 text-primary" />
                    كيف تحدد المحكمة المختصة بقضيتك؟
                  </h2>
                  <ol className="space-y-2.5">
                    {[
                      { num: '1', text: 'حدّد طبيعة قضيتك: مدنية / تجارية / إدارية / جنائية' },
                      { num: '2', text: 'ابحث عن المحكمة في مدينتك حسب النوع باستخدام الخريطة أعلاه' },
                      { num: '3', text: 'تحقق من الاختصاص المكاني: موطن المدعى عليه أو مكان وقوع الفعل' },
                      { num: '4', text: 'تواصل مع محامٍ أو استشر مستشارنا الذكي لتأكيد الاختصاص' },
                    ].map(step => (
                      <li key={step.num} className="flex items-start gap-3 text-sm text-muted-foreground">
                        <span className="w-5 h-5 rounded-full bg-primary/10 text-primary text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {step.num}
                        </span>
                        {step.text}
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                    <Clock className="h-4 w-4 text-primary" />
                    ساعات عمل المحاكم المغربية
                  </h2>
                  <div className="space-y-2">
                    {[
                      { label: 'أيام العمل', value: 'الاثنين — الجمعة' },
                      { label: 'الصباح', value: '08:30 — 12:00' },
                      { label: 'المساء', value: '14:00 — 16:30' },
                      { label: 'رمضان', value: 'ساعات مخفضة رسمياً' },
                    ].map(row => (
                      <div key={row.label} className="flex items-center justify-between py-2 border-b border-border/30 last:border-0">
                        <span className="text-xs text-muted-foreground">{row.label}</span>
                        <span className="text-xs font-semibold text-foreground" dir="ltr">{row.value}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

            </div>
          </div>
        </section>

        {/* CTA — POWERFUL */}
        <section className="relative overflow-hidden border-t border-border/15">
          {/* خلفية درامية */}
          <div className="absolute inset-0 bg-gradient-to-br from-legal-navy via-primary/90 to-legal-emerald/80" />
          <div className="absolute inset-0 bg-[url('data:image/svg+xml,%3Csvg width=\'40\' height=\'40\' viewBox=\'0 0 40 40\' xmlns=\'http://www.w3.org/2000/svg\'%3E%3Cg fill=\'%23fff\' fill-opacity=\'0.04\' fill-rule=\'evenodd\'%3E%3Cpath d=\'M0 40L40 0H20L0 20M40 40V20L20 40\'/%3E%3C/g%3E%3C/svg%3E')] pointer-events-none" />
          <div className="absolute top-0 right-1/3 w-64 h-64 rounded-full bg-white/[0.04] blur-[80px] pointer-events-none" />

          <div className="relative z-10 container mx-auto px-4 py-16" dir="rtl">
            <div className="max-w-3xl mx-auto text-center space-y-6">

              {/* أيقونة */}
              <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.4 }}
                className="w-16 h-16 rounded-2xl bg-white/10 border border-white/20 flex items-center justify-center mx-auto backdrop-blur-sm">
                <Scale className="h-7 w-7 text-white" />
              </motion.div>

              {/* العنوان */}
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}
                className="space-y-3">
                <h2 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white leading-tight">
                  أنت تعرف المحاكم — الآن تحتاج من يُدير ملفاتك فيها
                </h2>
                <p className="text-white/75 text-sm sm:text-base max-w-xl mx-auto leading-relaxed">
                  منصة <strong className="text-white">محاماة ذكية</strong> تُتيح لك تتبع قضاياك وجلساتك وآجالك الإجرائية
                  أمام أي محكمة من محاكم المملكة — مع تنبيهات ذكية وتقارير فورية
                </p>
              </motion.div>

              {/* نقاط القيمة */}
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}
                className="flex flex-wrap items-center justify-center gap-3">
                {[
                  '✓ تتبع الجلسات والآجال',
                  '✓ ربط بمنصة محاكم.ما',
                  '✓ تنبيهات فورية',
                  '✓ تقارير المحامي',
                ].map(feat => (
                  <span key={feat} className="text-xs text-white/80 bg-white/10 border border-white/15 px-3 py-1.5 rounded-full backdrop-blur-sm">
                    {feat}
                  </span>
                ))}
              </motion.div>

              {/* الأزرار */}
              <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}
                className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <Link to="/auth">
                  <Button size="lg"
                    className="rounded-full px-8 gap-2 bg-white text-legal-navy hover:bg-white/90 shadow-2xl font-bold text-sm">
                    ابدأ الآن مجاناً
                    <ArrowLeft className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/ai-consultation">
                  <Button size="lg" variant="outline"
                    className="rounded-full px-8 gap-2 border-white/30 text-white hover:bg-white/10 backdrop-blur-sm text-sm">
                    <Gavel className="h-4 w-4" />
                    استشر مستشارنا الذكي
                  </Button>
                </Link>
              </motion.div>
            </div>
          </div>
        </section>

        {/* FOOTER */}
        <footer className="border-t border-border/20 py-8">
          <div className="container mx-auto px-4 text-center space-y-3">
            <div className="flex items-center justify-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center">
                <Scale className="h-3.5 w-3.5 text-primary-foreground" />
              </div>
              <span className="font-bold text-foreground text-sm">محاماة ذكية</span>
            </div>
            <div className="flex items-center justify-center gap-4 text-xs text-muted-foreground">
              <Link to="/" className="hover:text-foreground transition-colors">الرئيسية</Link>
              <Link to="/blog" className="hover:text-foreground transition-colors">المقالات</Link>
              <Link to="/ai-consultation" className="hover:text-foreground transition-colors">المستشار الذكي</Link>
            </div>
            <p className="text-[11px] text-muted-foreground/50">© {new Date().getFullYear()} محاماة ذكية. جميع الحقوق محفوظة.</p>
          </div>
        </footer>
      </div>
    </>
  );
};

/* ═══════════════════════════════════════════ */
/* TREE VIEW                                   */
/* ═══════════════════════════════════════════ */
interface TreeViewProps {
  courts: (AppellateCourt & { _idx: number })[];
  expandedCourts: Set<number>;
  toggleExpand: (idx: number) => void;
  onSelectCourt: (type: 'appellate' | 'primary', acIdx: number, pcIdx?: number) => void;
  selectedCourt: { type: string; acIdx: number; pcIdx?: number } | null;
  courtStats?: CourtStats;
  isLoggedIn: boolean;
  searchQuery: string;
  cityFilter: string;
}

const TreeView = ({ courts, expandedCourts, toggleExpand, onSelectCourt, selectedCourt, courtStats, isLoggedIn, searchQuery, cityFilter }: TreeViewProps) => (
  <div className="space-y-2">
    {courts.map((ac, i) => {
      const expanded = expandedCourts.has(ac._idx) || !!searchQuery || !!cityFilter;
      const stat = courtStats?.[ac.label];
      const isSelected = selectedCourt?.type === 'appellate' && selectedCourt.acIdx === ac._idx;

      return (
        <motion.div key={ac._idx} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
          <div
            className={cn(
              'border rounded-xl overflow-hidden transition-all',
              isSelected ? 'border-primary/40 bg-primary/[0.03]' : 'border-border/30 bg-card'
            )}>
            <div className="w-full flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors">
              {/* الأيقونة — تُوسِّع عند النقر */}
              <button
                onClick={() => toggleExpand(ac._idx)}
                className={cn('p-1.5 rounded-lg shrink-0', categoryBadgeColor[ac.category])}
              >
                {ac.category === 'civil' ? <Landmark className="h-4 w-4" /> :
                 ac.category === 'commercial' ? <Briefcase className="h-4 w-4" /> :
                 <ShieldCheck className="h-4 w-4" />}
              </button>

              {/* اسم المحكمة — رابط للصفحة التفصيلية */}
              <Link
                to={`/court-map/${generateCourtSlug(ac.label)}`}
                className="flex-1 text-right min-w-0 group"
              >
                <p className="text-sm font-semibold text-foreground truncate group-hover:text-primary group-hover:underline transition-colors">
                  {ac.label}
                </p>
                <p className="text-[10px] text-muted-foreground">{ac.primaryCourts.length} محكمة ابتدائية</p>
              </Link>

              {/* إحصائيات المستخدم */}
              {isLoggedIn && stat && (stat.cases > 0 || stat.sessions > 0) && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {stat.cases > 0 && (
                    <Badge variant="secondary" className="text-[10px] px-1.5 py-0 gap-1">
                      <FolderOpen className="h-2.5 w-2.5" />{stat.cases}
                    </Badge>
                  )}
                  {stat.sessions > 0 && (
                    <Badge className="bg-legal-gold/20 text-legal-gold border-0 text-[10px] px-1.5 py-0 gap-1">
                      <CalendarDays className="h-2.5 w-2.5" />{stat.sessions}
                    </Badge>
                  )}
                </div>
              )}

              {/* زر الإحصاء الجانبي */}
              <button
                onClick={(e) => { e.stopPropagation(); onSelectCourt('appellate', ac._idx); }}
                className="p-1 rounded hover:bg-primary/10 transition-colors shrink-0 cursor-pointer"
                title="تفاصيل"
              >
                <BarChart3 className="h-3.5 w-3.5 text-muted-foreground" />
              </button>

              {/* زر التوسيع/الطي */}
              <button
                onClick={() => toggleExpand(ac._idx)}
                className="p-1 rounded hover:bg-accent transition-colors shrink-0"
              >
                {expanded
                  ? <ChevronUp className="h-4 w-4 text-muted-foreground" />
                  : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
              </button>
            </div>

            <AnimatePresence>
              {expanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="overflow-hidden"
                >
                  <div className="border-t border-border/20 px-4 py-2 space-y-0.5">
                    {ac.primaryCourts.map((pc, pcIdx) => {
                      const pcStat = courtStats?.[pc.label];
                      const pcSelected = selectedCourt?.type === 'primary' && selectedCourt.acIdx === ac._idx && selectedCourt.pcIdx === pcIdx;
                      const matchesCity = !cityFilter || extractCity(pc.label) === cityFilter;
                      const matchesSearch = !searchQuery || pc.label.toLowerCase().includes(searchQuery.toLowerCase());
                      if (cityFilter && !matchesCity) return null;
                      if (searchQuery && !matchesSearch && !ac.label.toLowerCase().includes(searchQuery.toLowerCase())) return null;

                      return (
                        <div
                          key={pcIdx}
                          className={cn(
                            'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all',
                            pcSelected
                              ? 'bg-primary/10 text-primary font-medium'
                              : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                          )}>
                          <span className="w-1 h-1 rounded-full bg-current shrink-0 mt-0.5" />
                          <Link
                            to={`/court-map/${generateCourtSlug(pc.label)}`}
                            className="flex-1 truncate text-right text-sm hover:text-primary hover:underline transition-colors leading-snug"
                          >
                            {pc.label}
                          </Link>
                          {isLoggedIn && pcStat && (pcStat.cases > 0 || pcStat.sessions > 0) && (
                            <div className="flex items-center gap-1 shrink-0">
                              {pcStat.cases > 0 && (
                                <span className="text-[9px] bg-muted px-1.5 py-0.5 rounded-full">{pcStat.cases}</span>
                              )}
                              {pcStat.sessions > 0 && (
                                <span className="text-[9px] bg-legal-gold/20 text-legal-gold px-1.5 py-0.5 rounded-full">{pcStat.sessions}</span>
                              )}
                            </div>
                          )}
                          <button
                            onClick={() => onSelectCourt('primary', ac._idx, pcIdx)}
                            className="shrink-0 p-0.5 rounded hover:bg-primary/10 transition-colors"
                            title="عرض في الشريط الجانبي"
                          >
                            <MapPin className="h-3 w-3 opacity-40 hover:opacity-80 transition-opacity" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </motion.div>
      );
    })}
  </div>
);

/* ═══════════════════════════════════════════ */
/* CARDS VIEW                                  */
/* ═══════════════════════════════════════════ */
interface CardsViewProps {
  courts: (AppellateCourt & { _idx: number })[];
  onSelectCourt: (type: 'appellate' | 'primary', acIdx: number, pcIdx?: number) => void;
  selectedCourt: { type: string; acIdx: number; pcIdx?: number } | null;
  courtStats?: CourtStats;
  isLoggedIn: boolean;
}

const CardsView = ({ courts, onSelectCourt, selectedCourt, courtStats, isLoggedIn }: CardsViewProps) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
    {courts.map((ac, i) => {
      const stat = courtStats?.[ac.label];
      const isSelected = selectedCourt?.type === 'appellate' && selectedCourt.acIdx === ac._idx;

      return (
        <motion.div key={ac._idx} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.03 }}>
          <Card className={cn(
            'cursor-pointer transition-all hover:shadow-lg hover:-translate-y-0.5',
            isSelected ? 'border-primary/40 shadow-primary/10' : 'border-border/30'
          )} onClick={() => onSelectCourt('appellate', ac._idx)}>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-start justify-between">
                <div className={cn('p-2 rounded-xl', categoryBadgeColor[ac.category])}>
                  {ac.category === 'civil' ? <Landmark className="h-5 w-5" /> :
                   ac.category === 'commercial' ? <Briefcase className="h-5 w-5" /> :
                   <ShieldCheck className="h-5 w-5" />}
                </div>
                <Badge variant="outline" className="text-[10px]">{categoryLabel[ac.category]}</Badge>
              </div>
              <div>
                <Link to={`/court-map/${generateCourtSlug(ac.label)}`} className="hover:text-primary transition-colors">
                  <h3 className="text-sm font-bold text-foreground leading-relaxed">{ac.label}</h3>
                </Link>
                <p className="text-[11px] text-muted-foreground mt-1 flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> {extractCity(ac.label) || ac.portalLabel}
                </p>
              </div>
              <div className="flex items-center justify-between pt-1 border-t border-border/20">
                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                  <Building2 className="h-3 w-3" /> {ac.primaryCourts.length} محكمة ابتدائية
                </span>
                {isLoggedIn && stat && (stat.cases > 0 || stat.sessions > 0) && (
                  <div className="flex items-center gap-1">
                    {stat.cases > 0 && (
                      <Badge variant="secondary" className="text-[9px] px-1 py-0">{stat.cases} ملف</Badge>
                    )}
                    {stat.sessions > 0 && (
                      <Badge className="bg-legal-gold/20 text-legal-gold border-0 text-[9px] px-1 py-0">{stat.sessions} جلسة</Badge>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      );
    })}
  </div>
);

/* ═══════════════════════════════════════════ */
/* TABLE VIEW                                  */
/* ═══════════════════════════════════════════ */
interface TableViewProps {
  courts: (AppellateCourt & { _idx: number })[];
  courtStats?: CourtStats;
  isLoggedIn: boolean;
}

const TableView = ({ courts, courtStats, isLoggedIn }: TableViewProps) => (
  <div className="border border-border/30 rounded-xl overflow-hidden bg-card">
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/30">
            <TableHead className="text-right text-xs font-bold">محكمة الاستئناف</TableHead>
            <TableHead className="text-right text-xs font-bold">التخصص</TableHead>
            <TableHead className="text-right text-xs font-bold">المدينة</TableHead>
            <TableHead className="text-center text-xs font-bold">المحاكم الابتدائية</TableHead>
            {isLoggedIn && <TableHead className="text-center text-xs font-bold">الملفات</TableHead>}
            {isLoggedIn && <TableHead className="text-center text-xs font-bold">الجلسات</TableHead>}
            <TableHead className="text-center text-xs font-bold">بوابة محاكم</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {courts.map(ac => {
            const stat = courtStats?.[ac.label];
            return (
              <TableRow key={ac._idx} className="hover:bg-accent/30">
                <TableCell className="text-sm font-medium">
                  <Link to={`/court-map/${generateCourtSlug(ac.label)}`} className="hover:text-primary transition-colors">
                    {ac.label}
                  </Link>
                </TableCell>
                <TableCell>
                  <Badge className={cn('text-[10px]', categoryBadgeColor[ac.category])}>
                    {categoryLabel[ac.category]}
                  </Badge>
                </TableCell>
                <TableCell className="text-xs text-muted-foreground">{extractCity(ac.label) || ac.portalLabel}</TableCell>
                <TableCell className="text-center text-xs">{ac.primaryCourts.length}</TableCell>
                {isLoggedIn && <TableCell className="text-center text-xs">{stat?.cases || 0}</TableCell>}
                {isLoggedIn && <TableCell className="text-center text-xs">{stat?.sessions || 0}</TableCell>}
                <TableCell className="text-center">
                  <a href={buildMahakimLink(ac.portalLabel)} target="_blank" rel="noopener noreferrer"
                    className="text-primary hover:text-primary/80 transition-colors">
                    <ExternalLink className="h-3.5 w-3.5 mx-auto" />
                  </a>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  </div>
);

/* ═══════════════════════════════════════════ */
/* COURT DETAIL CARD                           */
/* ═══════════════════════════════════════════ */
interface CourtDetailCardProps {
  data: {
    name: string;
    city: string;
    category: CourtCategory;
    portalLabel: string;
    type: 'استئناف' | 'ابتدائية';
    primaryCount?: number;
    parentCourt?: string;
    jurisdiction: string;
    codeTypes: { range: string; label: string }[];
    mahakimLink: string;
    lat: number;
    lng: number;
  };
  stats?: { cases: number; sessions: number };
  isLoggedIn: boolean;
  onClose: () => void;
}

const CourtDetailCard = ({ data, stats, isLoggedIn, onClose }: CourtDetailCardProps) => (
  <Card className="border-primary/20 shadow-lg">
    <CardContent className="p-5 space-y-4">
      <div className="flex items-start justify-between">
        <div className={cn('p-2 rounded-xl', categoryBadgeColor[data.category])}>
          {data.category === 'civil' ? <Landmark className="h-5 w-5" /> :
           data.category === 'commercial' ? <Briefcase className="h-5 w-5" /> :
           <ShieldCheck className="h-5 w-5" />}
        </div>
        <button onClick={onClose} className="p-1 rounded-lg hover:bg-accent">
          <X className="h-4 w-4 text-muted-foreground" />
        </button>
      </div>

      <div>
        <h3 className="text-sm font-bold text-foreground leading-relaxed">{data.name}</h3>
        <div className="flex items-center gap-2 mt-2 flex-wrap">
          <Badge variant="outline" className="text-[10px]">{data.type}</Badge>
          <Badge className={cn('text-[10px]', categoryBadgeColor[data.category])}>{categoryLabel[data.category]}</Badge>
        </div>
      </div>

      <div className="space-y-2 text-xs">
        {data.city && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>المدينة: {data.city}، المملكة المغربية</span>
          </div>
        )}
        {data.parentCourt && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Building2 className="h-3.5 w-3.5 shrink-0" />
            <span>تابعة لـ: {data.parentCourt}</span>
          </div>
        )}
        {data.primaryCount !== undefined && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Hash className="h-3.5 w-3.5 shrink-0" />
            <span>{data.primaryCount} محكمة ابتدائية تابعة</span>
          </div>
        )}
      </div>

      <div className="pt-2 border-t border-border/20 space-y-2">
        <div className="flex items-start gap-2">
          <Gavel className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
          <div>
            <p className="text-[11px] font-semibold text-foreground">الاختصاص</p>
            <p className="text-[10px] text-muted-foreground leading-relaxed">{data.jurisdiction}</p>
          </div>
        </div>
      </div>

      <div className="pt-2 border-t border-border/20 space-y-2">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-3.5 w-3.5 text-primary shrink-0" />
          <p className="text-[11px] font-semibold text-foreground">أنواع الملفات (أرقام الأكواد)</p>
        </div>
        <div className="space-y-1">
          {data.codeTypes.map((ct, i) => (
            <div key={i} className="flex items-start gap-2 text-[10px]">
              <Badge variant="outline" className="text-[9px] px-1.5 py-0 shrink-0 font-mono">{ct.range}</Badge>
              <span className="text-muted-foreground">{ct.label}</span>
            </div>
          ))}
        </div>
      </div>

      {isLoggedIn && stats && (
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-border/20">
          <div className="bg-muted/30 rounded-lg p-2.5 text-center">
            <p className="text-lg font-bold text-foreground">{stats.cases}</p>
            <p className="text-[10px] text-muted-foreground">ملف نشط</p>
          </div>
          <div className="bg-legal-gold/5 rounded-lg p-2.5 text-center">
            <p className="text-lg font-bold text-legal-gold">{stats.sessions}</p>
            <p className="text-[10px] text-muted-foreground">جلسة قادمة</p>
          </div>
        </div>
      )}

      <DirectionsButton
        lat={data.lat} lng={data.lng}
        label={data.name}
        address={`${data.name}، ${data.city}، المملكة المغربية`}
        size="sm"
        className="justify-center"
      />

      <div className="flex gap-2">
        <Link
          to={`/court-map/${generateCourtSlug(data.name)}`}
          className="flex-1 flex items-center justify-center gap-2 py-2 px-4 bg-primary text-primary-foreground text-xs font-medium rounded-lg transition-colors hover:bg-primary/90"
        >
          <ExternalLink className="h-3.5 w-3.5" />
          صفحة المحكمة
        </Link>
        <a href={data.mahakimLink} target="_blank" rel="noopener noreferrer"
          className="flex-1 flex items-center justify-center gap-2 py-2 px-4 bg-primary/5 hover:bg-primary/10 text-primary text-xs font-medium rounded-lg transition-colors">
          <ExternalLink className="h-3.5 w-3.5" />
          بوابة محاكم
        </a>
      </div>
    </CardContent>
  </Card>
);

export default CourtMap;
