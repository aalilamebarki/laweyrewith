import { useParams, Link } from 'react-router-dom';
import { useMemo, useState, useCallback } from 'react';
import SEOHead from '@/components/SEOHead';
import DirectionsButton from '@/components/DirectionsButton';
import { MapContainer, TileLayer, Marker } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  findCourtBySlug, type CourtCategory,
} from '@/lib/court-mapping';
import {
  Scale, MapPin, Building2, ArrowLeft, ExternalLink, Landmark, Briefcase,
  ShieldCheck, Gavel, ChevronLeft, Share2, Check, Link as LinkIcon,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import ThemeToggle from '@/components/ThemeToggle';

const categoryBadgeColor: Record<CourtCategory, string> = {
  civil: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  commercial: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  administrative: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
};

const categoryLabel: Record<CourtCategory, string> = {
  civil: 'مدني', commercial: 'تجاري', administrative: 'إداري',
};

const categoryIcon: Record<CourtCategory, typeof Landmark> = {
  civil: Landmark, commercial: Briefcase, administrative: ShieldCheck,
};

function createMarkerIcon(color: string): L.DivIcon {
  return L.divIcon({
    className: 'custom-court-marker',
    html: `<div style="
      width: 20px; height: 20px;
      background: ${color};
      border: 3px solid white;
      border-radius: 50%;
      box-shadow: 0 2px 8px rgba(0,0,0,0.35);
    "></div>`,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

const MARKER_COLORS: Record<CourtCategory, string> = {
  civil: '#3b82f6', commercial: '#f59e0b', administrative: '#10b981',
};

const MAHAKIM_PORTAL = 'https://www.mahakim.ma';

const jurisdictionDescriptions: Record<CourtCategory, string> = {
  civil: 'تختص هذه المحكمة بالنظر في القضايا المدنية والجنائية والأسرية والعقارية والاجتماعية وقضاء القرب.',
  commercial: 'تختص هذه المحكمة بالنظر في النزاعات التجارية وصعوبات المقاولة والقضايا الاستعجالية التجارية.',
  administrative: 'تختص هذه المحكمة بالنظر في الطعون ضد القرارات الإدارية ومنازعات الوظيفة العمومية والضرائب.',
};

const ShareButtons = ({ url, title }: { url: string; title: string }) => {
  const [linkCopied, setLinkCopied] = useState(false);

  const handleWhatsApp = useCallback(() => {
    const text = encodeURIComponent(`${title}\n${url}`);
    window.open(`https://wa.me/?text=${text}`, '_blank', 'noopener,noreferrer');
  }, [url, title]);

  const handleCopyLink = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(url);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      const textArea = document.createElement('textarea');
      textArea.value = url;
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    }
  }, [url]);

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs text-muted-foreground flex items-center gap-1">
        <Share2 className="h-3.5 w-3.5" />
        مشاركة:
      </span>
      <Button size="sm" variant="outline" className="gap-1.5 rounded-full text-xs" onClick={handleWhatsApp}>
        <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="currentColor">
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
        </svg>
        WhatsApp
      </Button>
      <Button size="sm" variant="outline" className="gap-1.5 rounded-full text-xs" onClick={handleCopyLink}>
        {linkCopied ? <Check className="h-3.5 w-3.5 text-green-500" /> : <LinkIcon className="h-3.5 w-3.5" />}
        {linkCopied ? 'تم النسخ' : 'نسخ الرابط'}
      </Button>
    </div>
  );
};

const CourtDetail = () => {
  const { courtSlug } = useParams<{ courtSlug: string }>();
  const court = useMemo(() => findCourtBySlug(courtSlug || ''), [courtSlug]);

  if (!court) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center" dir="rtl">
        <div className="text-center space-y-4">
          <Scale className="h-16 w-16 text-muted-foreground/30 mx-auto" />
          <h1 className="text-2xl font-bold">المحكمة غير موجودة</h1>
          <p className="text-muted-foreground">لم يتم العثور على المحكمة المطلوبة</p>
          <Link to="/court-map">
            <Button variant="outline" className="gap-2 rounded-full">
              <ArrowLeft className="h-4 w-4" />
              العودة لخريطة المحاكم
            </Button>
          </Link>
        </div>
      </div>
    );
  }

  const Icon = categoryIcon[court.category];
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const courtUrl = `/court-map/${court.slug}`;
  const fullUrl = `${origin}${courtUrl}`;
  const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${court.lat},${court.lng}&travelmode=driving`;

  const seoTitle = `عنوان ${court.label} — الموقع والاتجاهات`;
  const seoDescription = `أين تقع ${court.label}؟ عنوان المحكمة: ${court.address}، ${court.city}. ${court.jurisdiction}. كيف أصل إلى ${court.label}؟ احصل على الاتجاهات والموقع الدقيق على الخريطة.`;

  const faqItems = [
    {
      question: `أين تقع ${court.label}؟`,
      answer: `تقع ${court.label} في ${court.address}، ${court.city}، المملكة المغربية.${court.postalCode ? ` الرمز البريدي: ${court.postalCode}.` : ''}`,
    },
    {
      question: `ما هو اختصاص ${court.label}؟`,
      answer: jurisdictionDescriptions[court.category],
    },
    {
      question: `كيف أصل إلى ${court.label}؟`,
      answer: `يمكنك الوصول إلى ${court.label} عبر العنوان: ${court.address}، ${court.city}. يمكنك استخدام Google Maps أو Waze للحصول على الاتجاهات المباشرة إلى المحكمة.`,
    },
  ];

  const jsonLd = [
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
      },
      geo: {
        '@type': 'GeoCoordinates',
        latitude: court.lat,
        longitude: court.lng,
      },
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
      ...(court.parentCourt ? { parentOrganization: { '@type': 'GovernmentOrganization', name: court.parentCourt.label } } : {}),
      potentialAction: {
        '@type': 'Action',
        name: `الاتجاهات إلى ${court.label}`,
        target: googleMapsUrl,
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: origin },
        { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم', item: `${origin}/court-map` },
        { '@type': 'ListItem', position: 3, name: categoryLabel[court.category], item: `${origin}/court-map?category=${court.category}` },
        { '@type': 'ListItem', position: 4, name: court.label, item: fullUrl },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqItems.map(faq => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    },
  ];

  const relatedCourts = [
    ...(court.parentCourt ? [{ ...court.parentCourt, rel: 'المحكمة الأم' }] : []),
    ...court.childCourts.slice(0, 8).map(c => ({ ...c, rel: 'محكمة تابعة' })),
    ...court.siblingCourts.slice(0, 4).map(c => ({ ...c, rel: 'محكمة شقيقة' })),
    ...court.sameCityCourts.slice(0, 4).map(c => ({ ...c, rel: 'في نفس المدينة' })),
  ];

  return (
    <>
      <SEOHead
        title={seoTitle}
        description={seoDescription}
        path={courtUrl}
        jsonLd={jsonLd}
      />

      <div className="min-h-screen bg-background" dir="rtl">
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
          </div>
        </nav>

        <div className="container mx-auto px-4 pt-4 pb-2">
          <nav className="flex items-center gap-1.5 text-xs text-muted-foreground flex-wrap">
            <Link to="/" className="hover:text-foreground transition-colors">الرئيسية</Link>
            <ChevronLeft className="h-3 w-3" />
            <Link to="/court-map" className="hover:text-foreground transition-colors">خريطة المحاكم</Link>
            <ChevronLeft className="h-3 w-3" />
            <Link to={`/court-map?category=${court.category}`} className="hover:text-foreground transition-colors">{categoryLabel[court.category]}</Link>
            <ChevronLeft className="h-3 w-3" />
            <span className="text-foreground font-medium truncate max-w-[200px]">{court.label}</span>
          </nav>
        </div>

        <main className="container mx-auto px-4 py-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <div className={cn('p-3 rounded-xl', categoryBadgeColor[court.category])}>
                    <Icon className="h-7 w-7" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h1 className="text-2xl sm:text-3xl font-bold text-foreground leading-relaxed">{court.label}</h1>
                    <div className="flex items-center gap-2 mt-2 flex-wrap">
                      <Badge className={cn('text-xs', categoryBadgeColor[court.category])}>
                        {categoryLabel[court.category]}
                      </Badge>
                      <Badge variant="outline" className="text-xs">{court.level}</Badge>
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {court.city}، المملكة المغربية
                      </span>
                    </div>
                  </div>
                </div>

                <div className="bg-card border border-border/30 rounded-xl p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm">
                    <MapPin className="h-4 w-4 text-primary shrink-0" />
                    <span className="font-medium">العنوان:</span>
                    <span className="text-muted-foreground">{court.address}</span>
                  </div>
                  {court.postalCode && (
                    <div className="flex items-center gap-2 text-sm">
                      <span className="font-medium mr-6">الرمز البريدي:</span>
                      <span className="text-muted-foreground">{court.postalCode}</span>
                    </div>
                  )}
                  <DirectionsButton
                    lat={court.lat} lng={court.lng}
                    label={court.label} address={court.address}
                    size="default"
                  />
                </div>

                <ShareButtons url={fullUrl} title={court.label} />
              </div>

              <div className="rounded-xl overflow-hidden border border-border/30 shadow-md" style={{ height: '350px' }}>
                <MapContainer
                  center={[court.lat, court.lng]}
                  zoom={14}
                  style={{ width: '100%', height: '100%' }}
                  scrollWheelZoom={false}
                  zoomControl={true}
                >
                  <TileLayer
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
                    url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  />
                  <Marker
                    position={[court.lat, court.lng]}
                    icon={createMarkerIcon(
                      court.level === 'نقض' ? '#ef4444' : MARKER_COLORS[court.category]
                    )}
                  />
                </MapContainer>
              </div>

              <Card>
                <CardContent className="p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <Gavel className="h-5 w-5 text-primary" />
                    <h2 className="text-lg font-bold">الاختصاص</h2>
                  </div>
                  <p className="text-sm text-muted-foreground leading-relaxed">{court.jurisdiction}</p>

                  <div className="flex items-center gap-2 pt-2">
                    <Building2 className="h-5 w-5 text-primary" />
                    <h3 className="text-base font-bold">أنواع القضايا المقبولة</h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {court.caseTypes.map(t => (
                      <Badge key={t} variant="secondary" className="text-xs">{t}</Badge>
                    ))}
                  </div>

                  <div className="pt-3 border-t border-border/20">
                    <a
                      href={`${MAHAKIM_PORTAL}/fr/recherche?juridiction=${encodeURIComponent(court.portalLabel)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-sm text-primary hover:underline"
                    >
                      <ExternalLink className="h-4 w-4" />
                      فتح في بوابة محاكم.ما
                    </a>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardContent className="p-5 space-y-4">
                  <h2 className="text-lg font-bold flex items-center gap-2">
                    <svg className="h-5 w-5 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <circle cx="12" cy="12" r="10" />
                      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                      <line x1="12" y1="17" x2="12.01" y2="17" />
                    </svg>
                    أسئلة شائعة
                  </h2>
                  <div className="space-y-4">
                    {faqItems.map((faq, i) => (
                      <div key={i} className="border-b border-border/20 pb-3 last:border-0">
                        <h3 className="text-sm font-semibold text-foreground mb-1">{faq.question}</h3>
                        <p className="text-sm text-muted-foreground leading-relaxed">{faq.answer}</p>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              {court.parentCourt && (
                <Card>
                  <CardContent className="p-4">
                    <h3 className="text-sm font-bold mb-3 flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary" />
                      المحكمة الأم
                    </h3>
                    <Link
                      to={`/court-map/${court.parentCourt.slug}`}
                      className="text-sm text-primary hover:underline block"
                    >
                      {court.parentCourt.label}
                    </Link>
                  </CardContent>
                </Card>
              )}

              {court.childCourts.length > 0 && (
                <Card>
                  <CardContent className="p-4">
                    <h3 className="text-sm font-bold mb-3 flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary" />
                      المحاكم التابعة ({court.childCourts.length})
                    </h3>
                    <ul className="space-y-1.5">
                      {court.childCourts.map(c => (
                        <li key={c.slug}>
                          <Link
                            to={`/court-map/${c.slug}`}
                            className="text-sm text-muted-foreground hover:text-primary transition-colors block py-0.5"
                          >
                            {c.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {court.siblingCourts.length > 0 && (
                <Card>
                  <CardContent className="p-4">
                    <h3 className="text-sm font-bold mb-3 flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-primary" />
                      محاكم شقيقة (نفس محكمة الاستئناف)
                    </h3>
                    <ul className="space-y-1.5">
                      {court.siblingCourts.slice(0, 8).map(c => (
                        <li key={c.slug}>
                          <Link
                            to={`/court-map/${c.slug}`}
                            className="text-sm text-muted-foreground hover:text-primary transition-colors block py-0.5"
                          >
                            {c.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}

              {court.sameCityCourts.length > 0 && (
                <Card>
                  <CardContent className="p-4">
                    <h3 className="text-sm font-bold mb-3 flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-primary" />
                      محاكم أخرى في {court.city}
                    </h3>
                    <ul className="space-y-1.5">
                      {court.sameCityCourts.slice(0, 6).map(c => (
                        <li key={c.slug}>
                          <Link
                            to={`/court-map/${c.slug}`}
                            className="text-sm text-muted-foreground hover:text-primary transition-colors block py-0.5"
                          >
                            {c.label}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              )}
            </div>
          </div>
        </main>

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
              <Link to="/court-map" className="hover:text-foreground transition-colors">خريطة المحاكم</Link>
            </div>
            <p className="text-[11px] text-muted-foreground/50">&copy; {new Date().getFullYear()} محاماة ذكية. جميع الحقوق محفوظة.</p>
          </div>
        </footer>
      </div>
    </>
  );
};

export default CourtDetail;
