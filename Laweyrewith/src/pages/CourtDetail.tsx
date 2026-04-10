import { useParams, Link } from 'react-router-dom';
import { useMemo, useState, useCallback } from 'react';
import { Helmet } from 'react-helmet-async';
import SEOHead from '@/components/SEOHead';
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  findCourtBySlug, type CourtCategory, COURT_HIERARCHY,
} from '@/lib/court-mapping';
import {
  Scale, MapPin, Building2, ArrowLeft, ExternalLink, Landmark, Briefcase,
  ShieldCheck, Gavel, ChevronLeft, Share2, Check, Link as LinkIcon,
  Clock, Phone, Hash, ChevronDown, ChevronUp, Navigation2, Menu, X,
  BookOpen, Globe, MessageSquare, Sparkles, ChevronRight,
  Users, Star, ArrowRight, Network,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import ThemeToggle from '@/components/ThemeToggle';
import { motion, AnimatePresence } from 'framer-motion';

const categoryConfig: Record<CourtCategory, {
  label: string; icon: typeof Landmark;
  gradient: string; badge: string; mapColor: string;
  bg: string; text: string; border: string;
  lightGradient: string;
}> = {
  civil: {
    label: 'مدني', icon: Landmark,
    gradient: 'from-blue-600 via-blue-700 to-indigo-900',
    lightGradient: 'from-blue-500/10 via-indigo-500/5 to-background',
    badge: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
    border: 'border-blue-500/30',
    mapColor: '#3b82f6',
    bg: 'bg-blue-50 dark:bg-blue-950/20',
    text: 'text-blue-600 dark:text-blue-400',
  },
  commercial: {
    label: 'تجاري', icon: Briefcase,
    gradient: 'from-amber-500 via-amber-600 to-orange-800',
    lightGradient: 'from-amber-500/10 via-orange-500/5 to-background',
    badge: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
    border: 'border-amber-500/30',
    mapColor: '#f59e0b',
    bg: 'bg-amber-50 dark:bg-amber-950/20',
    text: 'text-amber-600 dark:text-amber-400',
  },
  administrative: {
    label: 'إداري', icon: ShieldCheck,
    gradient: 'from-emerald-600 via-emerald-700 to-teal-900',
    lightGradient: 'from-emerald-500/10 via-teal-500/5 to-background',
    badge: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
    border: 'border-emerald-500/30',
    mapColor: '#10b981',
    bg: 'bg-emerald-50 dark:bg-emerald-950/20',
    text: 'text-emerald-600 dark:text-emerald-400',
  },
};

const jurisdictionDescriptions: Record<CourtCategory, string> = {
  civil: 'تختص هذه المحكمة بالنظر في القضايا المدنية والجنائية والأسرية والعقارية والاجتماعية وقضاء القرب.',
  commercial: 'تختص هذه المحكمة بالنظر في النزاعات التجارية وصعوبات المقاولة والقضايا الاستعجالية التجارية.',
  administrative: 'تختص هذه المحكمة بالنظر في الطعون ضد القرارات الإدارية ومنازعات الوظيفة العمومية والضرائب.',
};

const codeRanges: Record<CourtCategory, { range: string; label: string }[]> = {
  civil: [
    { range: '11xx–17xx', label: 'مدني، أكرية، عقار، اجتماعي، أسرة، قرب' },
    { range: '21xx–29xx', label: 'زجري (جنحي، أحداث، سير، تحقيق)' },
    { range: '61xx–68xx', label: 'تنفيذات وتبليغات مدنية' },
  ],
  commercial: [
    { range: '81xx', label: 'استعجالي تجاري' },
    { range: '82xx–83xx', label: 'موضوع وصعوبات المقاولة' },
    { range: '84xx–85xx', label: 'تبليغات وتنفيذات تجارية' },
  ],
  administrative: [
    { range: '71xx', label: 'إدارية ابتدائية' },
    { range: '72xx', label: 'استئناف إداري' },
    { range: '73xx–76xx', label: 'تبليغات وتنفيذات إدارية' },
  ],
};

function createMarkerIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'custom-court-marker',
    html: `<div style="
      width:32px;height:32px;
      background:${color};
      border:3px solid white;
      border-radius:50%;
      box-shadow:0 4px 16px rgba(0,0,0,0.35);
      display:flex;align-items:center;justify-content:center;
    ">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="white">
        <path d="M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5"/>
      </svg>
    </div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

const MAHAKIM_PORTAL = 'https://www.mahakim.ma';

const ShareButtons = ({ url, title }: { url: string; title: string }) => {
  const [linkCopied, setLinkCopied] = useState(false);

  const handleWhatsApp = useCallback(() => {
    const text = encodeURIComponent(`${title}\n${url}`);
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  }, [url, title]);

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const t = document.createElement('textarea');
      t.value = url;
      document.body.appendChild(t);
      t.select();
      document.execCommand('copy');
      document.body.removeChild(t);
    }
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  }, [url]);

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <span className="text-xs text-muted-foreground flex items-center gap-1">
        <Share2 className="h-3.5 w-3.5" /> مشاركة:
      </span>
      <Button size="sm" variant="outline" className="gap-1.5 rounded-full text-xs h-8" onClick={handleWhatsApp}>
        <svg className="h-3.5 w-3.5 text-green-500" viewBox="0 0 24 24" fill="currentColor">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
        </svg>
        WhatsApp
      </Button>
      <Button size="sm" variant="outline" className="gap-1.5 rounded-full text-xs h-8" onClick={handleCopyLink}>
        {linkCopied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <LinkIcon className="h-3.5 w-3.5" />}
        {linkCopied ? 'تم النسخ' : 'نسخ الرابط'}
      </Button>
    </div>
  );
};

const FaqItem = ({ question, answer }: { question: string; answer: string }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-b border-border/20 last:border-0">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between py-4 text-right hover:text-primary transition-colors"
      >
        <span className="text-sm font-semibold pr-1">{question}</span>
        <div className={cn(
          'w-6 h-6 rounded-full flex items-center justify-center shrink-0 mr-2 transition-colors',
          open ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
        )}>
          {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </div>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <p className="text-sm text-muted-foreground leading-relaxed pb-4 pr-1 border-r-2 border-primary/30 mr-1">{answer}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

const CourtDetail = () => {
  const { courtSlug } = useParams<{ courtSlug: string }>();
  const [mobileNav, setMobileNav] = useState(false);
  const court = useMemo(() => findCourtBySlug(courtSlug || ''), [courtSlug]);

  if (!court) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center" dir="rtl">
        <div className="text-center space-y-4">
          <div className="w-20 h-20 rounded-full bg-muted flex items-center justify-center mx-auto">
            <Scale className="h-10 w-10 text-muted-foreground/40" />
          </div>
          <h1 className="text-2xl font-bold">المحكمة غير موجودة</h1>
          <p className="text-muted-foreground text-sm">لم يتم العثور على المحكمة المطلوبة في قاعدة البيانات</p>
          <Link to="/court-map">
            <Button variant="outline" className="gap-2 rounded-full mt-2">
              <ArrowLeft className="h-4 w-4" />
              العودة لخريطة المحاكم
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const cfg = categoryConfig[court.category];
  const Icon = cfg.icon;
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const courtUrl = `/court-map/${court.slug}`;
  const fullUrl = `${origin}${courtUrl}`;
  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${court.lat},${court.lng}&travelmode=driving`;
  const wazeUrl = `https://waze.com/ul?ll=${court.lat},${court.lng}&navigate=yes`;

  const seoTitle = `${court.label} — العنوان والموقع والاتجاهات | نِـبـراس - الخبير القانوني`;
  const seoDescription = `أين تقع ${court.label}؟ العنوان الكامل: ${court.address}، ${court.city}، المغرب${court.postalCode ? ` (${court.postalCode})` : ''}. ساعات العمل، الخريطة، الاتجاهات بالسيارة. ${court.jurisdiction}. للاستشارة القانونية المجانية، جرّب مستشارنا الذكي.`;
  const seoKeywords = [
    court.label,
    `عنوان ${court.label}`,
    `موقع ${court.label}`,
    `مكان ${court.label}`,
    `كيف أصل إلى ${court.label}`,
    `رقم هاتف ${court.label}`,
    `ساعات عمل ${court.label}`,
    court.city,
    `محاكم ${court.city}`,
    `محكمة ${court.city}`,
    'القضاء المغربي',
    'استشارة قانونية مجانية المغرب',
    cfg.label,
    'نِـبـراس - الخبير القانوني',
  ].join('، ');

  const faqItems = [
    {
      question: `أين تقع ${court.label}؟`,
      answer: `تقع ${court.label} في ${court.address}، مدينة ${court.city}، المملكة المغربية.${court.postalCode ? ` الرمز البريدي: ${court.postalCode}.` : ''} الإحداثيات الجغرافية: ${court.lat.toFixed(4)}°N, ${Math.abs(court.lng).toFixed(4)}°O.`,
    },
    {
      question: `ما هو اختصاص ${court.label}؟`,
      answer: jurisdictionDescriptions[court.category],
    },
    {
      question: `كيف أصل إلى ${court.label}؟`,
      answer: `يمكنك الوصول إلى ${court.label} عبر العنوان: ${court.address}، ${court.city}. استخدم تطبيق Google Maps أو Waze للحصول على اتجاهات لحظية دقيقة. الإحداثيات: ${court.lat}, ${court.lng}.`,
    },
    {
      question: `ما أوقات عمل ${court.label}؟`,
      answer: `تعمل المحاكم المغربية عادةً من الإثنين إلى الجمعة بين الساعة 8:30 صباحاً حتى 4:30 مساءً. قد تختلف بعض المواعيد خلال فترة رمضان أو العطل الرسمية.`,
    },
    ...(court.childCourts.length > 0 ? [{
      question: `ما هي المحاكم التابعة لـ${court.label}؟`,
      answer: `تشرف ${court.label} على ${court.childCourts.length} محكمة ابتدائية، أبرزها: ${court.childCourts.slice(0, 4).map(c => c.label).join('، ')}${court.childCourts.length > 4 ? '...' : '.'}`,
    }] : []),
    ...(court.parentCourt ? [{
      question: `ما هي المحكمة الأعلى درجة من ${court.label}؟`,
      answer: `${court.label} تتبع هرمياً لـ${court.parentCourt.label}. في حالة الطعن أو الاستئناف، تُرفع القضايا إلى ${court.parentCourt.label}.`,
    }] : []),
  ];

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'نِـبـراس - الخبير القانوني — المستشار القانوني الذكي',
      applicationCategory: 'LegalService',
      operatingSystem: 'Web',
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'MAD', description: 'استشارة أولى مجانية' },
      url: `${origin}/ai-consultation`,
      description: 'منصة استشارة قانونية ذكية مجانية مخصصة للقانون المغربي — تحلل وضعك القانوني وتقترح الخطوات المناسبة.',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'GovernmentOffice',
      name: court.label,
      description: jurisdictionDescriptions[court.category],
      address: {
        '@type': 'PostalAddress',
        streetAddress: court.address,
        addressLocality: court.city,
        postalCode: court.postalCode || '',
        addressCountry: 'MA',
        addressRegion: court.city,
      },
      geo: { '@type': 'GeoCoordinates', latitude: court.lat, longitude: court.lng },
      url: fullUrl,
      hasMap: googleMapsUrl,
      ...(court.phone ? { telephone: court.phone } : {}),
      openingHours: 'Mo-Fr 08:30-16:30',
      openingHoursSpecification: {
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
        opens: '08:30',
        closes: '16:30',
      },
      ...(court.parentCourt ? {
        parentOrganization: { '@type': 'GovernmentOrganization', name: court.parentCourt.label },
      } : {}),
      sameAs: [`${MAHAKIM_PORTAL}/fr/recherche?juridiction=${encodeURIComponent(court.portalLabel)}`],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin },
        { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم', item: `${origin}/court-map` },
        { '@type': 'ListItem', position: 3, name: cfg.label, item: `${origin}/court-map?category=${court.category}` },
        { '@type': 'ListItem', position: 4, name: court.label, item: fullUrl },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqItems.map(faq => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: { '@type': 'Answer', text: faq.answer },
      })),
    },
  ];

  const siblingCourtsInSameAC = useMemo(() => {
    if (court.level !== 'ابتدائية' || !court.parentCourt) return [];
    const ac = COURT_HIERARCHY.find(a => a.label === court.parentCourt?.label);
    if (!ac) return [];
    return ac.primaryCourts.filter(pc => pc.label !== court.label).slice(0, 6);
  }, [court]);

  return (
    <>
      <SEOHead title={seoTitle} description={seoDescription} path={courtUrl} jsonLd={jsonLd} />
      <Helmet>
        <meta name="keywords" content={seoKeywords} />
        <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
        <meta name="geo.region" content="MA" />
        <meta name="geo.placename" content={court.city} />
        <meta name="geo.position" content={`${court.lat};${court.lng}`} />
        <meta name="ICBM" content={`${court.lat}, ${court.lng}`} />
      </Helmet>

      <div className="min-h-screen bg-background" dir="rtl">

        {/* ═══ NAV ═══ */}
        <nav className="sticky top-0 z-50 bg-background/80 backdrop-blur-2xl border-b border-border/30">
          <div className="container mx-auto px-4 flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center">
                <Scale className="h-4 w-4 text-primary-foreground" />
              </div>
              <span className="text-sm font-bold text-foreground">نِـبـراس - الخبير القانوني</span>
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

        {/* ═══ BREADCRUMB ═══ */}
        <div className="container mx-auto px-4 pt-4 pb-2">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground flex-wrap">
            <Link to="/" className="hover:text-foreground transition-colors">الرئيسية</Link>
            <ChevronLeft className="h-3 w-3" />
            <Link to="/court-map" className="hover:text-foreground transition-colors">خريطة المحاكم</Link>
            <ChevronLeft className="h-3 w-3" />
            <Link to={`/court-map?category=${court.category}`} className="hover:text-foreground transition-colors">{cfg.label}</Link>
            <ChevronLeft className="h-3 w-3" />
            <span className="text-foreground font-medium truncate max-w-[200px]">{court.label}</span>
          </nav>
        </div>

        {/* ═══════════════════════════════════════════
            HERO — تصميم درامي جديد كلياً
        ══════════════════════════════════════════════ */}
        <section className="relative overflow-hidden">
          {/* خلفية متدرجة مزدوجة */}
          <div className={cn('absolute inset-0 bg-gradient-to-br', cfg.gradient)} />
          {/* نقش هندسي شفاف */}
          <div className="absolute inset-0 opacity-[0.07]"
            style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='1'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E\")" }} />
          {/* ضوء خلفي */}
          <div className="absolute top-0 left-1/4 w-96 h-96 rounded-full bg-white/[0.06] blur-[80px]" />

          <div className="relative z-10 container mx-auto px-4 py-10 md:py-14">
            <div className="flex flex-col lg:flex-row lg:items-start gap-8">

              {/* الجانب الأيسر — المعلومات الرئيسية */}
              <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }}
                className="flex-1">

                {/* الشارات العلوية */}
                <div className="flex items-center gap-2 mb-5 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 text-xs bg-white/20 backdrop-blur-sm rounded-full px-3 py-1.5 font-semibold border border-white/20">
                    <Icon className="h-3.5 w-3.5" /> {cfg.label}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs bg-white/15 backdrop-blur-sm rounded-full px-3 py-1.5 border border-white/15">
                    <Building2 className="h-3.5 w-3.5" /> {court.level}
                  </span>
                  {court.parentCourt && (
                    <Link
                      to={`/court-map/${court.parentCourt.slug}`}
                      className="inline-flex items-center gap-1.5 text-xs bg-white/10 backdrop-blur-sm rounded-full px-3 py-1.5 border border-white/15 hover:bg-white/20 transition-colors"
                    >
                      <ArrowRight className="h-3 w-3" />
                      تابعة لـ {court.parentCourt.label}
                    </Link>
                  )}
                </div>

                {/* الاسم الرئيسي */}
                <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-white leading-[1.1] mb-3 tracking-tight">
                  {court.label}
                </h1>

                {/* العنوان */}
                <div className="flex items-start gap-2 text-white/80 text-sm mb-8">
                  <MapPin className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{court.address}، {court.city}، المغرب{court.postalCode && ` — ${court.postalCode}`}</span>
                </div>

                {/* أزرار الإجراءات */}
                <div className="flex flex-wrap gap-3">
                  <a href={googleMapsUrl} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 bg-white text-gray-900 hover:bg-white/90 transition-all rounded-full px-5 py-2.5 text-sm font-bold shadow-xl shadow-black/20 hover:shadow-black/30">
                    <Navigation2 className="h-4 w-4" />
                    Google Maps
                  </a>
                  <a href={wazeUrl} target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 bg-white/15 hover:bg-white/25 transition-colors rounded-full px-5 py-2.5 text-sm font-medium border border-white/30 backdrop-blur-sm text-white">
                    <Navigation2 className="h-4 w-4" />
                    Waze
                  </a>
                  <a href={`${MAHAKIM_PORTAL}/fr/recherche?juridiction=${encodeURIComponent(court.portalLabel)}`}
                    target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 bg-white/15 hover:bg-white/25 transition-colors rounded-full px-5 py-2.5 text-sm font-medium border border-white/30 backdrop-blur-sm text-white">
                    <Globe className="h-4 w-4" />
                    محاكم.ما
                  </a>
                </div>
              </motion.div>

              {/* الجانب الأيمن — بطاقات الإحصاء */}
              <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15, duration: 0.45 }}
                className="flex lg:flex-col gap-3 flex-wrap lg:flex-nowrap lg:min-w-[160px]">
                {court.childCourts.length > 0 && (
                  <div className="bg-white/15 backdrop-blur-md rounded-2xl p-4 text-center border border-white/20 flex-1 lg:flex-none">
                    <div className="text-3xl font-extrabold text-white tabular-nums">{court.childCourts.length}</div>
                    <div className="text-xs text-white/75 mt-1 flex items-center gap-1 justify-center">
                      <Network className="h-3 w-3" /> محكمة تابعة
                    </div>
                  </div>
                )}
                <div className="bg-white/15 backdrop-blur-md rounded-2xl p-4 text-center border border-white/20 flex-1 lg:flex-none">
                  <div className="text-3xl font-extrabold text-white tabular-nums">{court.caseTypes.length}</div>
                  <div className="text-xs text-white/75 mt-1 flex items-center gap-1 justify-center">
                    <BookOpen className="h-3 w-3" /> نوع قضايا
                  </div>
                </div>
                <div className="bg-white/15 backdrop-blur-md rounded-2xl p-4 text-center border border-white/20 flex-1 lg:flex-none">
                  <div className="text-xl font-bold text-white" dir="ltr">08:30<br />16:30</div>
                  <div className="text-xs text-white/75 mt-1 flex items-center gap-1 justify-center">
                    <Clock className="h-3 w-3" /> ساعات العمل
                  </div>
                </div>
                {court.sameCityCourts.length > 0 && (
                  <div className="bg-white/15 backdrop-blur-md rounded-2xl p-4 text-center border border-white/20 flex-1 lg:flex-none">
                    <div className="text-3xl font-extrabold text-white tabular-nums">{court.sameCityCourts.length}</div>
                    <div className="text-xs text-white/75 mt-1 flex items-center gap-1 justify-center">
                      <Users className="h-3 w-3" /> في نفس المدينة
                    </div>
                  </div>
                )}
              </motion.div>
            </div>
          </div>

          {/* موجة سفلية */}
          <div className="absolute bottom-0 left-0 right-0 h-8 overflow-hidden">
            <svg viewBox="0 0 1440 32" preserveAspectRatio="none" className="w-full h-full fill-background">
              <path d="M0,32 L1440,32 L1440,0 Q720,32 0,0 Z" />
            </svg>
          </div>
        </section>

        {/* ═══ QUICK INFO STRIP ═══ */}
        <div className="border-b border-border/20 bg-card/50">
          <div className="container mx-auto px-4">
            <div className="flex items-center gap-0 overflow-x-auto scrollbar-hide py-0">
              {[
                { icon: MapPin, label: 'المدينة', value: court.city },
                { icon: Hash, label: 'الرمز البريدي', value: court.postalCode || '—' },
                { icon: Clock, label: 'الدوام', value: 'الإثنين – الجمعة' },
                { icon: Gavel, label: 'التخصص', value: cfg.label },
                ...(court.phone ? [{ icon: Phone, label: 'الهاتف', value: court.phone }] : []),
              ].map((item, i) => (
                <div key={i} className={cn(
                  'flex items-center gap-2.5 px-5 py-3.5 shrink-0 border-r border-border/20 last:border-0',
                )}>
                  <div className={cn('p-1.5 rounded-lg shrink-0', cfg.bg)}>
                    <item.icon className={cn('h-3.5 w-3.5', cfg.text)} />
                  </div>
                  <div>
                    <p className="text-[10px] text-muted-foreground leading-none">{item.label}</p>
                    <p className="text-xs font-semibold text-foreground mt-0.5">{item.value}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* ═══ MAIN CONTENT ═══ */}
        <main className="container mx-auto px-4 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">

            {/* ═══ MAIN COLUMN ═══ */}
            <div className="lg:col-span-2 space-y-6">

              {/* الخريطة التفاعلية */}
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
                <Card className={cn('overflow-hidden border shadow-md', cfg.border)}>
                  <div className={cn('h-1 w-full bg-gradient-to-r', cfg.gradient)} />
                  <div className="p-4 border-b border-border/20 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <MapPin className={cn('h-4 w-4', cfg.text)} />
                      <span className="text-sm font-bold">الموقع على الخريطة</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground bg-muted/40 rounded-full px-3 py-1" dir="ltr">
                      {court.lat.toFixed(4)}°N, {Math.abs(court.lng).toFixed(4)}°O
                    </div>
                  </div>
                  <div style={{ height: '380px' }}>
                    <MapContainer center={[court.lat, court.lng]} zoom={15}
                      style={{ width: '100%', height: '100%' }} scrollWheelZoom={false}>
                      <TileLayer
                        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                      />
                      <Marker position={[court.lat, court.lng]} icon={createMarkerIcon(cfg.mapColor)}>
                        <Popup>
                          <div className="text-sm font-medium text-center" style={{ direction: 'rtl', minWidth: 160 }}>
                            <div className="font-bold mb-1">{court.label}</div>
                            <div className="text-gray-600 text-xs">{court.address}</div>
                          </div>
                        </Popup>
                      </Marker>
                    </MapContainer>
                  </div>
                  <div className="p-4 border-t border-border/20 flex flex-wrap gap-2 items-center justify-between bg-muted/20">
                    <div className="flex gap-2">
                      <a href={googleMapsUrl} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" className="gap-1.5 rounded-full text-xs h-8">
                          <Navigation2 className="h-3.5 w-3.5" /> Google Maps
                        </Button>
                      </a>
                      <a href={wazeUrl} target="_blank" rel="noopener noreferrer">
                        <Button size="sm" variant="outline" className="gap-1.5 rounded-full text-xs h-8">
                          <Navigation2 className="h-3.5 w-3.5" /> Waze
                        </Button>
                      </a>
                    </div>
                    <ShareButtons url={fullUrl} title={court.label} />
                  </div>
                </Card>
              </motion.div>

              {/* الاختصاص القضائي */}
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }}>
                <Card className={cn('border shadow-sm overflow-hidden', cfg.border)}>
                  <div className={cn('h-1 w-full bg-gradient-to-r', cfg.gradient)} />
                  <CardContent className="p-6 space-y-5">
                    {/* العنوان */}
                    <div className="flex items-center gap-3">
                      <div className={cn('p-2.5 rounded-xl', cfg.bg)}>
                        <Gavel className={cn('h-5 w-5', cfg.text)} />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-foreground">الاختصاص القضائي</h2>
                        <p className={cn('text-xs font-medium', cfg.text)}>{cfg.label}</p>
                      </div>
                    </div>

                    {/* وصف الاختصاص */}
                    <div className={cn('rounded-xl p-4 border', cfg.bg, cfg.border)}>
                      <p className="text-sm text-foreground leading-relaxed font-medium">
                        {court.jurisdiction}
                      </p>
                    </div>

                    {/* أنواع القضايا */}
                    <div>
                      <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <BookOpen className="h-3.5 w-3.5" /> أنواع القضايا المقبولة
                      </h3>
                      <div className="flex flex-wrap gap-2">
                        {court.caseTypes.map(t => (
                          <Badge key={t} variant="secondary" className={cn('text-xs rounded-full border', cfg.border)}>
                            {t}
                          </Badge>
                        ))}
                      </div>
                    </div>

                    {/* رموز الملفات */}
                    <div>
                      <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-3 flex items-center gap-1.5">
                        <Hash className="h-3.5 w-3.5" /> رموز الملفات (على منصة محاكم.ما)
                      </h3>
                      <div className="space-y-2">
                        {codeRanges[court.category].map(r => (
                          <div key={r.range}
                            className={cn('flex items-center gap-3 text-sm rounded-lg px-3 py-2', cfg.bg)}>
                            <code className={cn('text-xs font-mono font-bold rounded-md px-2 py-0.5 shrink-0', cfg.badge)}>
                              {r.range}
                            </code>
                            <span className="text-muted-foreground text-xs">{r.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* رابط البوابة */}
                    <div className="pt-2 border-t border-border/20">
                      <a href={`${MAHAKIM_PORTAL}/fr/recherche?juridiction=${encodeURIComponent(court.portalLabel)}`}
                        target="_blank" rel="noopener noreferrer"
                        className={cn('inline-flex items-center gap-2 text-sm font-semibold hover:underline', cfg.text)}>
                        <ExternalLink className="h-4 w-4" />
                        ابحث في ملفات هذه المحكمة على محاكم.ما
                      </a>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>

              {/* التسلسل الهرمي — موقع المحكمة */}
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }}>
                <Card className="border border-border/30 shadow-sm overflow-hidden">
                  <CardContent className="p-6">
                    <h2 className="text-base font-bold flex items-center gap-2 mb-5">
                      <Network className="h-5 w-5 text-muted-foreground" />
                      موقع المحكمة في التسلسل الهرمي
                    </h2>

                    <div className="space-y-2">
                      {/* محكمة النقض */}
                      <div className="flex items-center gap-3 p-3 rounded-xl bg-red-50 dark:bg-red-950/20 border border-red-500/20">
                        <div className="w-8 h-8 rounded-lg bg-red-500/15 flex items-center justify-center shrink-0">
                          <Scale className="h-4 w-4 text-red-500" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-bold text-foreground">محكمة النقض</p>
                          <p className="text-[10px] text-muted-foreground">درجة 3 — أعلى سلطة قضائية</p>
                        </div>
                        <Badge className="bg-red-100 text-red-600 dark:bg-red-900/40 dark:text-red-400 border-0 text-[10px]">الرباط</Badge>
                      </div>

                      {/* سهم */}
                      <div className="flex items-center justify-center">
                        <div className="w-px h-4 bg-border" />
                        <ChevronDown className="h-4 w-4 text-muted-foreground absolute" />
                      </div>

                      {/* محكمة الاستئناف */}
                      {court.parentCourt ? (
                        <Link to={`/court-map/${court.parentCourt.slug}`}
                          className={cn('flex items-center gap-3 p-3 rounded-xl border hover:shadow-md transition-all group', cfg.bg, cfg.border)}>
                          <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', cfg.badge.replace('text-', 'bg-').replace('bg-', 'bg-').split(' ')[0] + ' bg-opacity-20')}>
                            <Icon className={cn('h-4 w-4', cfg.text)} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-foreground group-hover:text-primary transition-colors">{court.parentCourt.label}</p>
                            <p className="text-[10px] text-muted-foreground">درجة 2 — محكمة الاستئناف</p>
                          </div>
                          <ArrowLeft className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors shrink-0" />
                        </Link>
                      ) : (
                        <div className={cn('flex items-center gap-3 p-3 rounded-xl border ring-2 ring-offset-1', cfg.bg, cfg.border, 'ring-primary/30')}>
                          <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', cfg.bg)}>
                            <Icon className={cn('h-4 w-4', cfg.text)} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-bold text-foreground">{court.label}</p>
                            <p className="text-[10px] text-muted-foreground">درجة 2 — محكمة الاستئناف</p>
                          </div>
                          <Badge className={cn(cfg.badge, 'border-0 text-[10px]')}>أنت هنا</Badge>
                        </div>
                      )}

                      {/* سهم */}
                      {court.level === 'ابتدائية' && (
                        <>
                          <div className="flex items-center justify-center">
                            <div className="w-px h-4 bg-border" />
                          </div>
                          {/* المحكمة الحالية إن كانت ابتدائية */}
                          <div className={cn('flex items-center gap-3 p-3 rounded-xl border ring-2 ring-offset-1', cfg.bg, cfg.border, 'ring-primary/30')}>
                            <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', cfg.bg)}>
                              <Building2 className={cn('h-4 w-4', cfg.text)} />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-bold text-foreground">{court.label}</p>
                              <p className="text-[10px] text-muted-foreground">درجة 1 — محكمة ابتدائية</p>
                            </div>
                            <Badge className={cn(cfg.badge, 'border-0 text-[10px]')}>أنت هنا</Badge>
                          </div>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>

              {/* المحاكم التابعة — عرض شبكي */}
              {court.childCourts.length > 0 && (
                <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
                  <Card className="border border-border/30 shadow-sm overflow-hidden">
                    <CardContent className="p-6">
                      <h2 className="text-base font-bold flex items-center gap-2 mb-5">
                        <Network className={cn('h-5 w-5', cfg.text)} />
                        المحاكم الابتدائية التابعة ({court.childCourts.length})
                      </h2>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {court.childCourts.map(c => (
                          <Link key={c.slug} to={`/court-map/${c.slug}`}
                            className={cn(
                              'flex items-center gap-3 p-3 rounded-xl border transition-all group hover:shadow-md',
                              cfg.bg, cfg.border
                            )}>
                            <div className={cn('w-7 h-7 rounded-lg flex items-center justify-center shrink-0', cfg.badge)}>
                              <Building2 className="h-3.5 w-3.5" />
                            </div>
                            <span className="text-xs font-medium text-foreground group-hover:text-primary transition-colors truncate">
                              {c.label}
                            </span>
                            <ArrowLeft className="h-3 w-3 text-muted-foreground group-hover:text-primary shrink-0 mr-auto transition-colors" />
                          </Link>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              )}

              {/* الأسئلة الشائعة */}
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.3 }}>
                <Card className="border border-border/30 shadow-sm overflow-hidden">
                  <CardContent className="p-6">
                    <h2 className="text-base font-bold flex items-center gap-2 mb-4">
                      <div className={cn('p-1.5 rounded-lg', cfg.bg)}>
                        <svg className={cn('h-4 w-4', cfg.text)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" />
                        </svg>
                      </div>
                      أسئلة شائعة عن {court.label}
                    </h2>
                    <div>
                      {faqItems.map((faq, i) => (
                        <FaqItem key={i} question={faq.question} answer={faq.answer} />
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            </div>

            {/* ═══ SIDEBAR ═══ */}
            <div className="space-y-4 lg:sticky lg:top-20 lg:self-start">

              {/* بوابة محاكم.ما */}
              <Card className={cn('border-0 overflow-hidden shadow-md')}>
                <div className={cn('p-5 bg-gradient-to-br text-white', cfg.gradient)}>
                  <div className="flex items-center gap-2 mb-3">
                    <Globe className="h-5 w-5" />
                    <h3 className="text-sm font-bold">بوابة محاكم.ما الرسمية</h3>
                  </div>
                  <p className="text-xs text-white/80 leading-relaxed mb-4">
                    ابحث عن ملفاتك القضائية في {court.label} عبر البوابة الرسمية لوزارة العدل.
                  </p>
                  <a href={`${MAHAKIM_PORTAL}/fr/recherche?juridiction=${encodeURIComponent(court.portalLabel)}`}
                    target="_blank" rel="noopener noreferrer" className="w-full block">
                    <Button size="sm" className="w-full rounded-full gap-2 text-xs bg-white text-gray-900 hover:bg-white/90 font-bold">
                      <ExternalLink className="h-3.5 w-3.5" />
                      فتح محاكم.ما
                    </Button>
                  </a>
                </div>
              </Card>

              {/* المحكمة الأم */}
              {court.parentCourt && (
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-4">
                    <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3 flex items-center gap-1.5">
                      <ArrowRight className="h-3.5 w-3.5" /> محكمة الاستئناف الأم
                    </h3>
                    <Link to={`/court-map/${court.parentCourt.slug}`}
                      className={cn('flex items-center gap-3 p-3 rounded-xl border group hover:shadow-sm transition-all', cfg.bg, cfg.border)}>
                      <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center shrink-0', cfg.badge)}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <span className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors leading-tight">
                        {court.parentCourt.label}
                      </span>
                      <ArrowLeft className="h-4 w-4 text-muted-foreground group-hover:text-primary shrink-0 mr-auto transition-colors" />
                    </Link>
                  </CardContent>
                </Card>
              )}

              {/* محاكم في نفس الدائرة */}
              {siblingCourtsInSameAC.length > 0 && (
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-4">
                    <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3 flex items-center gap-1.5">
                      <Star className="h-3.5 w-3.5" /> محاكم أخرى في نفس الدائرة
                    </h3>
                    <ul className="space-y-1">
                      {siblingCourtsInSameAC.map(c => (
                        <li key={c.label}>
                          <Link to={`/court-map/${c.label.replace(/\s+/g, '-').replace(/[^\u0600-\u06FF\w-]/g, '')}`}
                            className="flex items-center gap-2 text-xs text-muted-foreground hover:text-primary transition-colors py-2 px-2 rounded-lg hover:bg-accent group">
                            <div className={cn('w-1.5 h-1.5 rounded-full shrink-0', cfg.text.replace('text-', 'bg-'))} />
                            <span className="group-hover:underline truncate">{c.label}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {/* محاكم نفس المدينة */}
              {court.sameCityCourts.length > 0 && (
                <Card className="border border-border/30 shadow-sm">
                  <CardContent className="p-4">
                    <h3 className="text-xs font-bold text-muted-foreground uppercase tracking-widest mb-3 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5" /> محاكم أخرى في {court.city}
                    </h3>
                    <ul className="space-y-1">
                      {court.sameCityCourts.map(c => (
                        <li key={c.slug}>
                          <Link to={`/court-map/${c.slug}`}
                            className="flex items-center gap-2 text-xs text-muted-foreground hover:text-primary transition-colors py-2 px-2 rounded-lg hover:bg-accent group">
                            <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/40 shrink-0" />
                            <span className="group-hover:underline">{c.label}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {/* زر العودة */}
              <Link to="/court-map">
                <Button variant="outline" size="sm" className="w-full rounded-full gap-2 text-xs">
                  <ArrowLeft className="h-3.5 w-3.5" />
                  خريطة المحاكم الكاملة
                </Button>
              </Link>
            </div>

          </div>
        </main>

        {/* ═══════════════════ CTA ═══════════════════ */}
        <section className="border-t border-border/15 bg-gradient-to-b from-background to-muted/20 py-16">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto">

              <div className="text-center mb-10 space-y-2">
                <p className="text-xs text-muted-foreground uppercase tracking-widest font-medium">
                  لأنك تبحث عن {court.label}...
                </p>
                <h2 className="text-2xl md:text-3xl font-bold text-foreground leading-snug">
                  هل لديك نزاع لم تجد له حلاً بعد؟
                </h2>
                <p className="text-muted-foreground text-sm max-w-xl mx-auto leading-relaxed">
                  كثير ممن يبحثون عن عنوان المحكمة يواجهون مشكلة قانونية لا يعرفون كيف يبدؤون.
                  اعرف حقوقك قبل أن تخطو خطوتك الأولى.
                </p>
              </div>

              <div className="relative rounded-2xl overflow-hidden border border-primary/20 bg-gradient-to-br from-primary/5 via-background to-legal-gold/5 shadow-xl shadow-primary/5">
                <div className={cn('h-1.5 w-full bg-gradient-to-r', cfg.gradient)} />
                <div className="p-8 md:p-10">
                  <div className="flex flex-col md:flex-row items-start gap-8">
                    <div className="shrink-0">
                      <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-primary to-legal-navy flex items-center justify-center shadow-xl shadow-primary/30">
                        <Sparkles className="h-7 w-7 text-primary-foreground" />
                      </div>
                    </div>
                    <div className="flex-1 space-y-4">
                      <div>
                        <h3 className="text-lg md:text-xl font-bold text-foreground mb-1.5">
                          المستشار القانوني الذكي — مجاناً
                        </h3>
                        <p className="text-sm text-muted-foreground leading-relaxed">
                          لست مضطراً لدفع تعريفة محامٍ لمعرفة موقفك القانوني.
                          أجب على بضعة أسئلة، وسيحلل نظامنا وضعك وفق القانون المغربي ويقترح الخطوات المناسبة.
                        </p>
                      </div>
                      <ul className="space-y-2">
                        {[
                          'يحلل وضعك القانوني حسب التشريعات المغربية',
                          'يقترح الإجراءات المناسبة لقضيتك',
                          'يساعدك على تحضير وثائقك قبل لقاء المحامي',
                        ].map(point => (
                          <li key={point} className="flex items-start gap-2.5 text-sm text-muted-foreground">
                            <span className={cn('mt-0.5 w-4 h-4 rounded-full shrink-0 flex items-center justify-center', cfg.bg)}>
                              <Check className={cn('h-2.5 w-2.5', cfg.text)} />
                            </span>
                            {point}
                          </li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap items-center gap-3 pt-2">
                        <Link to="/ai-consultation">
                          <Button className="rounded-full gap-2 shadow-md shadow-primary/20 px-6" size="lg">
                            <MessageSquare className="h-4 w-4" />
                            ابدأ استشارتك المجانية
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                        <Link to="/auth">
                          <Button variant="outline" size="lg" className="rounded-full gap-2 px-6">
                            تسجيل الدخول
                          </Button>
                        </Link>
                      </div>
                      <p className="text-[11px] text-muted-foreground/60 pt-1">
                        لا يستلزم إنشاء حساب — الاستشارة الأولى مجانية تماماً
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-8 text-center">
                <p className="text-xs text-muted-foreground">
                  لديك ملف في {court.label}؟{' '}
                  <Link to="/auth" className={cn('font-semibold hover:underline', cfg.text)}>
                    سجّل دخولك وتابع ملفاتك تلقائياً
                  </Link>
                  {' '}— نربطها مباشرة ببوابة محاكم.ما.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* FOOTER */}
        <footer className="border-t border-border/20 py-10">
          <div className="container mx-auto px-4">
            <div className="flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center">
                  <Scale className="h-3.5 w-3.5 text-primary-foreground" />
                </div>
                <span className="font-bold text-foreground text-sm">نِـبـراس - الخبير القانوني</span>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted-foreground">
                <Link to="/" className="hover:text-foreground transition-colors">الرئيسية</Link>
                <Link to="/blog" className="hover:text-foreground transition-colors">المقالات</Link>
                <Link to="/court-map" className="hover:text-foreground transition-colors">خريطة المحاكم</Link>
                <Link to="/ai-consultation" className="hover:text-foreground transition-colors">المستشار الذكي</Link>
              </div>
              <p className="text-[11px] text-muted-foreground/50">&copy; {new Date().getFullYear()} نِـبـراس - الخبير القانوني</p>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
};

export default CourtDetail;
