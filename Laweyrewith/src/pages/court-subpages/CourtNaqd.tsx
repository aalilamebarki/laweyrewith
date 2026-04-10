import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Gavel, Scale, BookOpen, Users, FileText, Hash,
  ChevronLeft, ArrowLeft, CheckCircle, AlertCircle,
  Layers, GitBranch, Clock, Star, Shield, ExternalLink, Info,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import CourtSubpageLayout, { COURT_MAP_SUBPAGES } from '@/components/CourtSubpageLayout';
import { useQuery } from '@tanstack/react-query';

const SITE_URL = 'https://www.mouhami-ma.com';
const PAGE_URL = `${SITE_URL}/court-map/محكمة-النقض`;

const CHAMBERS = [
  { name: 'الغرفة المدنية الأولى',     desc: 'القضايا المدنية العامة، الحالة المدنية، الأهلية، نزاعات الأسرة بعد الطعن' },
  { name: 'الغرفة المدنية الثانية',    desc: 'الكراء، الحيازة، الملكية الشائعة، التحملات العقارية' },
  { name: 'الغرفة التجارية',            desc: 'النزاعات التجارية، صعوبات المقاولة، الإفلاس، الأوراق التجارية' },
  { name: 'الغرفة الاجتماعية',          desc: 'قانون الشغل، الضمان الاجتماعي، حوادث الشغل وحوادث السير' },
  { name: 'الغرفة الجنائية',            desc: 'الطعن في الأحكام الجنائية والجنحية الاستئنافية، القضايا الأمنية' },
  { name: 'الغرفة الإدارية',            desc: 'الطعن في قرارات محاكم الاستئناف الإدارية، نزاعات الوظيفة العمومية' },
  { name: 'الغرفة العقارية',            desc: 'نزاعات التحفيظ العقاري، الرهون، الحجز العقاري، القسمة القضائية' },
];

const CONDITIONS = [
  'تقديم المقال عبر محامٍ مقبول للترافع أمام محكمة النقض (إلزامي بنص القانون)',
  'احترام أجل الطعن: 30 يوماً من تاريخ تبليغ القرار الاستئنافي (10 أيام في المادة الجنائية)',
  'وجود وسيلة نقض قانونية صريحة (خرق القانون، انعدام التعليل، تناقض الأحكام...)',
  'انتهاء مرحلة الاستئناف بشكل صحيح (إلا في حالات الطعن المباشر بالنقض)',
  'إيداع الكفالة القانونية المقررة — مع الإشارة إلى حالات الإعفاء أدناه',
  'عدم سبق البت في النزاع بحكم نهائي بات (مبدأ قوة الشيء المقضي به)',
];

const KAFALA_EXEMPTIONS = [
  'القضايا الاجتماعية وقانون الشغل (الغرفة الاجتماعية)',
  'قضايا الأحوال الشخصية والأسرة (النفقة، الحضانة، الطلاق)',
  'القضايا الجنائية (المادة الزجرية — الكفالة لا تُطلب)',
  'المساعدة القضائية (المستفيدون من المساعدة القضائية المجانية)',
  'الإدارات والجماعات الترابية والمؤسسات العمومية',
  'النيابات العامة في طعونها',
];

interface AdalaRuling {
  title: string;
  chamber: string;
  date: string;
  number: string;
  url: string;
  summary?: string;
}

function AdalaSection() {
  const { data, isLoading, isError } = useQuery<AdalaRuling[]>({
    queryKey: ['adala-search', 'النقض'],
    queryFn: async () => {
      const res = await fetch('/api/adala/search?q=' + encodeURIComponent('النقض'));
      if (!res.ok) throw new Error('fetch failed');
      return res.json();
    },
    staleTime: 1000 * 60 * 60,
    retry: 1,
  });

  return (
    <section id="section-adala" className="scroll-mt-20 border-t border-border/20 pt-8">
      <h2 className="text-xl font-bold text-foreground mb-2 flex items-center gap-2">
        <ExternalLink className="h-5 w-5 text-primary" /> بوابة عدالة — قرارات محكمة النقض
      </h2>
      <p className="text-xs text-muted-foreground mb-4">
        قرارات رسمية منشورة على{' '}
        <a href="https://adala.justice.gov.ma" target="_blank" rel="noopener noreferrer"
          className="text-primary underline underline-offset-2 hover:text-primary/80">
          adala.justice.gov.ma
        </a>{' '}— البوابة الرسمية لوزارة العدل المغربية
      </p>

      {isLoading && (
        <div className="flex items-center justify-center py-8 text-muted-foreground text-xs gap-2">
          <Clock className="h-4 w-4 animate-spin" /> جارٍ تحميل القرارات...
        </div>
      )}

      {isError && (
        <div className="rounded-xl border border-border/40 bg-muted/30 p-5 text-center space-y-3">
          <p className="text-sm text-muted-foreground">تعذّر تحميل القرارات تلقائياً</p>
          <a
            href="https://adala.justice.gov.ma/production/html/AR/SearchArret.htm"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground text-xs font-medium hover:bg-primary/90 transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            تصفح قرارات النقض على بوابة عدالة
          </a>
        </div>
      )}

      {data && data.length > 0 && (
        <div className="space-y-2">
          {data.map((ruling, i) => (
            <a
              key={i}
              href={ruling.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start gap-3 p-3 rounded-xl border border-border/40 bg-card hover:border-primary/30 hover:bg-primary/5 transition-colors group"
            >
              <div className="h-7 w-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-primary text-xs font-bold">{i + 1}</div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-foreground leading-snug line-clamp-2">{ruling.title}</p>
                <div className="flex items-center gap-3 mt-1 flex-wrap">
                  <span className="text-[10px] text-muted-foreground">{ruling.chamber}</span>
                  <span className="text-[10px] text-muted-foreground font-mono" dir="ltr">{ruling.date}</span>
                  {ruling.number && <Badge className="text-[9px] bg-primary/10 text-primary border-0 px-1.5 py-0">رقم {ruling.number}</Badge>}
                </div>
                {ruling.summary && <p className="text-[11px] text-muted-foreground mt-1 line-clamp-1">{ruling.summary}</p>}
              </div>
              <ExternalLink className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors shrink-0 mt-1" />
            </a>
          ))}
          <div className="text-center pt-2">
            <a
              href="https://adala.justice.gov.ma/production/html/AR/SearchArret.htm"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-xs text-primary hover:underline"
            >
              <ExternalLink className="h-3 w-3" />
              عرض المزيد على بوابة عدالة الرسمية
            </a>
          </div>
        </div>
      )}

      {data && data.length === 0 && !isLoading && (
        <div className="text-center py-6 text-muted-foreground text-xs">
          <a href="https://adala.justice.gov.ma/production/html/AR/SearchArret.htm" target="_blank" rel="noopener noreferrer"
            className="text-primary underline">تصفح القرارات على بوابة عدالة مباشرةً</a>
        </div>
      )}
    </section>
  );
}

const GROUNDS = [
  { title: 'خرق القانون الداخلي',           desc: 'تطبيق نص قانوني خاطئ أو تفسيره تفسيراً غير صحيح وفق المادة 369 من ق.م.م' },
  { title: 'انعدام الأساس القانوني',         desc: 'صدور الحكم دون استناد إلى نص تشريعي أو تنظيمي يُبرره' },
  { title: 'انعدام أو قصور التعليل',         desc: 'خلو الحكم من أسباب كافية تُبرر المنطوق أو تناقض الأسباب فيما بينها' },
  { title: 'تجاوز حدود السلطة',              desc: 'البت فيما لا ولاية للمحكمة على الفصل فيه' },
  { title: 'مخالفة قواعد المسطرة الجوهرية',  desc: 'الإخلال بحق الدفاع، المواجهة، أو قواعد الإثبات الإلزامية' },
  { title: 'التناقض بين الأحكام',            desc: 'تعارض حكمين نهائيين صادرَين في النزاع ذاته' },
];

export default function CourtNaqd() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': PAGE_URL,
        headline: 'محكمة النقض المغربية — التشكيل والاختصاصات وإجراءات الطعن',
        description: 'دليل قانوني شامل عن محكمة النقض المغربية: هيكلها، غرفها السبع المتخصصة، شروط قبول الطعن، وسائل النقض وفق القانون التنظيمي 38.15',
        author: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
        publisher: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني', logo: { '@type': 'ImageObject', url: `${SITE_URL}/logo.png` } },
        url: PAGE_URL,
        inLanguage: 'ar',
        dateModified: '2025-01-01',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم', item: `${SITE_URL}/court-map` },
          { '@type': 'ListItem', position: 3, name: 'محكمة النقض', item: PAGE_URL },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'ما هي مدة الطعن بالنقض في المغرب؟',
            acceptedAnswer: { '@type': 'Answer', text: 'أجل الطعن بالنقض هو 30 يوماً من تاريخ تبليغ الحكم الاستئنافي المطعون فيه، وفق الفصل 358 من قانون المسطرة المدنية.' },
          },
          {
            '@type': 'Question',
            name: 'هل يلزم محامٍ للترافع أمام محكمة النقض؟',
            acceptedAnswer: { '@type': 'Answer', text: 'نعم، يشترط أن يكون المحامي مقبولاً للترافع أمام محكمة النقض بموجب قانون تنظيم مهنة المحاماة.' },
          },
          {
            '@type': 'Question',
            name: 'كم عدد غرف محكمة النقض المغربية؟',
            acceptedAnswer: { '@type': 'Answer', text: 'تضم محكمة النقض سبع غرف متخصصة: المدنية الأولى، المدنية الثانية، التجارية، الاجتماعية، الجنائية، الإدارية، والعقارية. أما الدفع بعدم الدستورية (الفصل 133) فيُحال إلى المحكمة الدستورية، ولا تختص به محكمة النقض.' },
          },
        ],
      },
    ],
  };

  return (
    <CourtSubpageLayout
      activeSlug="محكمة-النقض"
      breadcrumbs={[
        { label: 'خريطة المحاكم', href: '/court-map' },
        { label: 'محكمة النقض' },
      ]}
    >
      <Helmet>
        <title>محكمة النقض المغربية — التشكيل والغرف والطعن بالنقض | نِـبـراس - الخبير القانوني</title>
        <meta name="description" content="دليل قانوني شامل ومحدّث عن محكمة النقض في المغرب: هيكلها التنظيمي، غرفها السبع المتخصصة، شروط قبول الطعن، وسائل النقض، وأجال الإيداع وفق القانون التنظيمي 38.15." />
        <meta name="keywords" content="محكمة النقض المغرب, الطعن بالنقض, وسائل النقض, غرف محكمة النقض السبع, محامي النقض, قانون المسطرة المدنية, القانون التنظيمي 38.15, أجل الطعن بالنقض" />
        <link rel="canonical" href={PAGE_URL} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content="محكمة النقض المغربية — التشكيل والغرف والطعن بالنقض" />
        <meta property="og:description" content="دليل قانوني شامل ومحدّث عن محكمة النقض في المغرب: غرفها السبع المتخصصة، شروط الطعن، ووسائل النقض." />
        <meta property="og:url" content={PAGE_URL} />
        <meta property="og:locale" content="ar_MA" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="محكمة النقض المغربية — التشكيل والطعن بالنقض" />
        <meta name="twitter:description" content="دليل قانوني شامل: غرف محكمة النقض، شروط قبول الطعن، وسائل النقض في المغرب." />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
        <html lang="ar" dir="rtl" />
      </Helmet>

      {/* HERO */}
      <section className="relative overflow-hidden bg-gradient-to-b from-legal-navy/[0.07] via-background to-background py-12 md:py-16">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute top-0 right-0 w-[500px] h-[500px] rounded-full bg-primary/[0.05] blur-[100px]" />
        </div>
        <div className="container mx-auto px-4 relative z-10 max-w-4xl">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }} className="space-y-5">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge className="bg-legal-gold/10 text-legal-gold border-legal-gold/25 text-xs">
                <Gavel className="h-3 w-3 ml-1" /> القانون التنظيمي 38.15
              </Badge>
              <Badge variant="outline" className="text-xs">المادة 1 — محكمة النقض</Badge>
            </div>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-foreground leading-tight">
              محكمة النقض<br />
              <span className="bg-gradient-to-l from-primary via-legal-gold to-legal-emerald bg-clip-text text-transparent text-2xl sm:text-3xl">
                قمة الهرم القضائي المغربي
              </span>
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl">
              محكمة النقض هي أعلى هيئة قضائية في المملكة المغربية، مقرها الرباط، تتولى توحيد تفسير القانون وضمان تطبيقه السليم
              على كامل التراب الوطني. أُسِّست بموجب الظهير الشريف الصادر في 27 سبتمبر 1957،
              وأعيد تنظيمها وفق القانون التنظيمي رقم 38.15 المتعلق بالسلطة القضائية.
            </p>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Clock className="h-3.5 w-3.5" />
              <span>آخر تحديث: يناير 2025 — وفق أحدث التعديلات التشريعية</span>
            </div>
          </motion.div>
        </div>
      </section>

      {/* TABLE OF CONTENTS */}
      <section className="container mx-auto px-4 max-w-4xl mb-8">
        <Card className="border-border/40">
          <CardContent className="p-4">
            <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" /> فهرس المحتوى
            </h2>
            <ol className="space-y-1.5 text-xs text-muted-foreground list-decimal list-inside">
              {['التشكيل والهيكل التنظيمي', 'الغرف المتخصصة', 'اختصاصات محكمة النقض', 'شروط قبول الطعن بالنقض', 'وسائل الطعن بالنقض', 'الأجال الإجرائية', 'أسئلة شائعة'].map((item, i) => (
                <li key={i}><a href={`#section-${i + 1}`} className="hover:text-primary transition-colors">{item}</a></li>
              ))}
            </ol>
          </CardContent>
        </Card>
      </section>

      <div className="container mx-auto px-4 max-w-4xl space-y-12 pb-8">
        {/* SECTION 1 */}
        <section id="section-1" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary" /> التشكيل والهيكل التنظيمي
          </h2>
          <div className="prose-sm text-muted-foreground space-y-3 leading-relaxed">
            <p>
              تتكون محكمة النقض من <strong className="text-foreground">الرئيس الأول</strong>، والنواب الأولون، ورؤساء الغرف، والمستشارون.
              يُساعد الرئيسَ الأولَ وكيلُ الملك العام في تسيير شؤون النيابة العامة، ويُعاونه المحامون العامون.
            </p>
            <p>
              تنعقد محكمة النقض في هيئات متعددة حسب طبيعة القضية: الغرفة المنفردة (ثلاثة مستشارين)،
              الهيئة الكاملة للغرفة (خمسة مستشارين على الأقل)، وجلسات الغرف المجتمعة للبت
              في القضايا التي تستوجب توحيد الاجتهاد القضائي.
            </p>
            <div className="grid sm:grid-cols-3 gap-3 mt-4">
              {[
                { icon: Star, label: 'الرئيس الأول', desc: 'يرأس المحكمة وجلسات الغرف المجتمعة' },
                { icon: Users, label: 'المستشارون', desc: 'ينظرون في الطعون ويصدرون الأحكام' },
                { icon: Shield, label: 'النيابة العامة', desc: 'وكيل الملك العام والمحامون العامون' },
              ].map(({ icon: Icon, label, desc }) => (
                <div key={label} className="bg-muted/30 rounded-xl p-3 space-y-1">
                  <div className="flex items-center gap-2">
                    <Icon className="h-4 w-4 text-primary" />
                    <span className="text-xs font-bold text-foreground">{label}</span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">{desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 2 */}
        <section id="section-2" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-primary" /> الغرف المتخصصة السبع
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {CHAMBERS.map((ch, i) => (
              <div key={i} className="flex items-start gap-3 p-3 rounded-xl border border-border/40 bg-card hover:border-primary/20 transition-colors">
                <div className="h-7 w-7 rounded-lg bg-primary/10 flex items-center justify-center shrink-0 text-primary text-xs font-bold">{i + 1}</div>
                <div>
                  <p className="text-xs font-bold text-foreground">{ch.name}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{ch.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 3 */}
        <section id="section-3" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Scale className="h-5 w-5 text-primary" /> اختصاصات محكمة النقض
          </h2>
          <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">
            <p>تختص محكمة النقض بمراقبة مدى احترام القانون دون إعادة الفصل في الوقائع. اختصاصاتها تشمل:</p>
            <ul className="space-y-2">
              {[
                'النظر في طعون النقض المرفوعة ضد الأحكام والقرارات الصادرة ابتدائياً في آخر درجة وانتهائياً عن محاكم الاستئناف',
                'الفصل في تنازع الاختصاص بين محاكم من درجات مختلفة',
                'النظر في طلبات نقل الدعوى من محكمة إلى أخرى لدواعي الأمن أو حسن سير العدالة',
                'البت في طلبات تفسير أحكامها وإصلاح الأخطاء المادية الواردة فيها',
                'الفصل في طلبات مراجعة الأحكام الجنائية النهائية',
                'توحيد الاجتهاد القضائي من خلال قرارات الغرف المجتمعة',
              ].map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* SECTION 4 */}
        <section id="section-4" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" /> شروط قبول الطعن بالنقض
          </h2>
          <div className="space-y-2">
            {CONDITIONS.map((cond, i) => (
              <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-primary/5 border border-primary/10">
                <div className="h-5 w-5 rounded-full bg-primary text-primary-foreground text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">{i + 1}</div>
                <p className="text-xs text-foreground">{cond}</p>
              </div>
            ))}
          </div>
        </section>

        {/* KAFALA EXEMPTIONS */}
        <section className="scroll-mt-20 -mt-2">
          <div className="rounded-xl border border-amber-200/50 bg-amber-50/30 dark:bg-amber-950/10 dark:border-amber-800/30 p-4 space-y-3">
            <h3 className="text-sm font-bold text-amber-700 dark:text-amber-400 flex items-center gap-2">
              <Info className="h-4 w-4" /> حالات الإعفاء من الكفالة القانونية (الفصل 366 ق.م.م)
            </h3>
            <ul className="grid sm:grid-cols-2 gap-1.5">
              {KAFALA_EXEMPTIONS.map((ex, i) => (
                <li key={i} className="flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                  <CheckCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-600" />{ex}
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* DIC NOTE */}
        <section className="scroll-mt-20 -mt-2">
          <div className="rounded-xl border border-blue-200/50 bg-blue-50/30 dark:bg-blue-950/10 dark:border-blue-800/30 p-4 space-y-2">
            <h3 className="text-sm font-bold text-blue-700 dark:text-blue-400 flex items-center gap-2">
              <AlertCircle className="h-4 w-4" /> الدفع بعدم الدستورية — الفصل 133 من الدستور
            </h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              يختلف <strong>الدفع بعدم الدستورية</strong> عن طعون النقض العادية. حين يُثيره أحد الأطراف أثناء التقاضي،
              تتولى محكمة النقض <strong>الإحالة</strong> إلى المحكمة الدستورية للبت فيه — ولا تختص بالفصل فيه مباشرةً.
              المحكمة الدستورية هي الجهة المختصة حصراً بالرقابة على دستورية القوانين.
            </p>
          </div>
        </section>

        {/* SECTION 5 */}
        <section id="section-5" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-primary" /> وسائل الطعن بالنقض
          </h2>
          <div className="space-y-3">
            {GROUNDS.map((g, i) => (
              <div key={i} className="p-4 rounded-xl border border-border/40 bg-card space-y-1.5">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Hash className="h-3.5 w-3.5 text-primary" /> {g.title}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{g.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 6 */}
        <section id="section-6" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" /> الأجال الإجرائية الجوهرية
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-muted/50">
                  <th className="text-right p-3 font-bold text-foreground border-b border-border/40">الإجراء</th>
                  <th className="text-right p-3 font-bold text-foreground border-b border-border/40">الأجل</th>
                  <th className="text-right p-3 font-bold text-foreground border-b border-border/40">المرجع القانوني</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {[
                  ['إيداع مقال الطعن بالنقض (مدني / تجاري / إداري)', '30 يوماً من التبليغ', 'الفصل 358 ق.م.م'],
                  ['إيداع مقال الطعن بالنقض (جنائي — جنايات وجنح)', '10 أيام من النطق', 'الفصل 528 ق.م.ج'],
                  ['إيداع المذكرات الجوابية', '30 يوماً من التبليغ', 'الفصل 374 ق.م.م'],
                  ['تعيين جلسة النظر', 'لا يُحدَّد قانوناً', 'قواعد عمل المحكمة'],
                  ['إيداع الكفالة (مدني)', 'مع إيداع المقال', 'الفصل 366 ق.م.م'],
                  ['إيداع الكفالة (جنائي / اجتماعي)', 'معفى — لا تُطلب', 'إعفاء قانوني صريح'],
                ].map(([action, delay, ref], i) => (
                  <tr key={i} className={i % 2 === 0 ? 'bg-background' : 'bg-muted/20'}>
                    <td className="p-3 text-foreground">{action}</td>
                    <td className="p-3 font-mono text-primary font-semibold" dir="ltr">{delay}</td>
                    <td className="p-3 text-muted-foreground">{ref}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQ */}
        <section id="section-7" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" /> أسئلة شائعة
          </h2>
          <div className="space-y-3">
            {[
              {
                q: 'هل ينقل الطعن بالنقض تنفيذ الحكم المطعون فيه؟',
                a: 'لا، الطعن بالنقض لا يوقف التنفيذ بقوة القانون إلا في الحالات المنصوص عليها صراحةً في القانون. يمكن طلب وقف التنفيذ بصفة استعجالية.',
              },
              {
                q: 'ما هو الفرق بين نقض الحكم مع الإحالة ودون إحالة؟',
                a: 'نقض الحكم مع الإحالة يعني إعادة القضية إلى محكمة الاستئناف ذاتها أو غيرها للبت فيها. أما النقض دون إحالة فيعني أن محكمة النقض تفصل في الجوهر مباشرةً (وهو استثناء).',
              },
              {
                q: 'ما هي قرارات الغرف المجتمعة؟',
                a: 'تنعقد الغرف المجتمعة عند الاختلاف بين اجتهادات الغرف أو لتوحيد مبدأ قانوني. قراراتها ملزمة لجميع المحاكم.',
              },
            ].map(({ q, a }, i) => (
              <div key={i} className="rounded-xl border border-border/40 bg-card p-4 space-y-2">
                <h3 className="text-sm font-bold text-foreground">{q}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ADALA PORTAL */}
        <AdalaSection />

        {/* RELATED PAGES */}
        <section className="border-t border-border/20 pt-8">
          <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
            <ArrowLeft className="h-4 w-4 text-primary" /> مواضيع ذات صلة
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {COURT_MAP_SUBPAGES.filter(p => p.slug !== 'محكمة-النقض').slice(0, 4).map(p => (
              <Link key={p.slug} to={`/court-map/${p.slug}`}
                className="flex items-center justify-between p-3 rounded-xl border border-border/40 hover:border-primary/30 hover:bg-primary/5 transition-colors group">
                <span className="text-xs font-medium text-foreground">{p.label}</span>
                <ChevronLeft className="h-3.5 w-3.5 text-muted-foreground group-hover:text-primary transition-colors" />
              </Link>
            ))}
          </div>
        </section>
      </div>
    </CourtSubpageLayout>
  );
}
