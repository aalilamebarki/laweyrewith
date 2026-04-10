import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Briefcase, BookOpen, ArrowLeft, ChevronLeft,
  CheckCircle, Clock, Hash, Scale, FileText, MapPin, Building2, Gavel,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import CourtSubpageLayout, { COURT_MAP_SUBPAGES } from '@/components/CourtSubpageLayout';

const SITE_URL = 'https://www.mouhami-ma.com';
const PAGE_URL = `${SITE_URL}/court-map/المحاكم-التجارية`;

const COMMERCIAL_COURTS = [
  { city: 'الدار البيضاء', type: 'محكمة تجارية ومحكمة استئناف تجارية' },
  { city: 'الرباط', type: 'محكمة تجارية ومحكمة استئناف تجارية' },
  { city: 'فاس', type: 'محكمة تجارية ومحكمة استئناف تجارية' },
  { city: 'مراكش', type: 'محكمة تجارية ومحكمة استئناف تجارية' },
  { city: 'أكادير', type: 'محكمة تجارية ومحكمة استئناف تجارية' },
  { city: 'مكناس', type: 'محكمة تجارية' },
  { city: 'طنجة', type: 'محكمة تجارية' },
  { city: 'وجدة', type: 'محكمة تجارية' },
];

export default function CourtCommercial() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article', '@id': PAGE_URL,
        headline: 'المحاكم التجارية في المغرب — الاختصاص والمسطرة والتوزيع الجغرافي',
        description: 'دليل شامل عن المحاكم التجارية المغربية: اختصاصاتها، المسطرة التجارية، أنواع الملفات، وتوزيعها الجغرافي وفق قانون المحاكم التجارية.',
        url: PAGE_URL, inLanguage: 'ar',
        author: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
        publisher: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم', item: `${SITE_URL}/court-map` },
          { '@type': 'ListItem', position: 3, name: 'المحاكم التجارية', item: PAGE_URL },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'ما هو الحد القيمي لاختصاص المحاكم التجارية في المغرب؟',
            acceptedAnswer: { '@type': 'Answer', text: 'تختص المحاكم التجارية بالنزاعات التجارية التي تتجاوز قيمتها 20,000 درهم بين التجار. النزاعات دون ذلك تختص بها المحاكم الابتدائية في قسمها التجاري.' },
          },
          {
            '@type': 'Question',
            name: 'كم عدد المحاكم التجارية في المغرب؟',
            acceptedAnswer: { '@type': 'Answer', text: 'يوجد في المغرب 8 محاكم تجارية ابتدائية و5 محاكم استئناف تجارية، موزعة على مدن الدار البيضاء والرباط وفاس ومراكش وأكادير ومكناس وطنجة ووجدة.' },
          },
        ],
      },
    ],
  };

  return (
    <CourtSubpageLayout
      activeSlug="المحاكم-التجارية"
      breadcrumbs={[
        { label: 'خريطة المحاكم', href: '/court-map' },
        { label: 'المحاكم التجارية' },
      ]}
    >
      <Helmet>
        <title>المحاكم التجارية في المغرب — الاختصاص والمسطرة والتوزيع | نِـبـراس - الخبير القانوني</title>
        <meta name="description" content="دليل قانوني شامل عن المحاكم التجارية المغربية: اختصاصاتها (النزاعات التجارية، صعوبات المقاولة)، المسطرة التجارية، رموز الملفات، وتوزيعها الجغرافي في 8 مدن." />
        <meta name="keywords" content="المحاكم التجارية المغرب, قانون المحاكم التجارية, نزاعات تجارية, صعوبات المقاولة, محكمة استئناف تجارية, المسطرة التجارية, القانون التجاري المغربي" />
        <link rel="canonical" href={PAGE_URL} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content="المحاكم التجارية في المغرب — الاختصاص والمسطرة والتوزيع" />
        <meta property="og:description" content="دليل شامل عن المحاكم التجارية المغربية: اختصاصاتها، مسطرتها، وتوزيعها في 8 مدن." />
        <meta property="og:url" content={PAGE_URL} />
        <meta property="og:locale" content="ar_MA" />
        <meta name="twitter:card" content="summary_large_image" />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      <section className="relative overflow-hidden bg-gradient-to-b from-amber-500/[0.04] via-background to-background py-12 md:py-16">
        <div className="container mx-auto px-4 relative z-10 max-w-4xl">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/25 text-xs">
              <Briefcase className="h-3 w-3 ml-1" /> قانون 53.95 — المحاكم التجارية
            </Badge>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-foreground leading-tight">
              المحاكم التجارية<br />
              <span className="bg-gradient-to-l from-amber-500 via-orange-500 to-yellow-500 bg-clip-text text-transparent text-2xl sm:text-3xl">
                قضاء متخصص للنزاعات الاقتصادية
              </span>
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl">
              أُنشئت المحاكم التجارية بالمغرب بموجب القانون رقم 53.95 الصادر سنة 1997،
              لتشكّل قضاءً متخصصاً في النزاعات التجارية وصعوبات المقاولة، مع تشكيل يضم قضاة متخصصين.
              تتميز مسطرتها بالسرعة والفعالية لخدمة متطلبات الاقتصاد الوطني.
            </p>
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-4xl space-y-12 pb-8">
        <Card className="border-border/40">
          <CardContent className="p-4">
            <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2"><BookOpen className="h-4 w-4 text-primary" /> فهرس المحتوى</h2>
            <ol className="grid sm:grid-cols-2 gap-1.5 text-xs text-muted-foreground list-decimal list-inside">
              {['التوزيع الجغرافي', 'الاختصاص النوعي', 'تشكيل المحكمة', 'المسطرة التجارية', 'رموز الملفات التجارية', 'أسئلة شائعة'].map((item, i) => (
                <li key={i}><a href={`#tc-${i + 1}`} className="hover:text-primary transition-colors">{item}</a></li>
              ))}
            </ol>
          </CardContent>
        </Card>

        {/* GEO */}
        <section id="tc-1" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <MapPin className="h-5 w-5 text-amber-600" /> التوزيع الجغرافي
          </h2>
          <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
            {COMMERCIAL_COURTS.map(({ city, type }) => (
              <div key={city} className="p-3 rounded-xl border border-amber-200/40 bg-amber-50/20 dark:bg-amber-950/10 dark:border-amber-800/30 space-y-1">
                <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-amber-600" />{city}
                </p>
                <p className="text-[10px] text-muted-foreground">{type}</p>
              </div>
            ))}
          </div>
        </section>

        {/* JURISDICTION */}
        <section id="tc-2" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Scale className="h-5 w-5 text-amber-600" /> الاختصاص النوعي — ما تختص به؟
          </h2>
          <div className="grid md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-foreground mb-2 flex items-center gap-1.5"><CheckCircle className="h-4 w-4 text-emerald-500" /> في اختصاصها</h3>
              {[
                'النزاعات بين التجار الناشئة عن نشاطهم التجاري',
                'النزاعات المتعلقة بالشركات التجارية (إنشاء، حل، تصفية)',
                'مساطر صعوبات المقاولة (الوقاية، التسوية، التصفية)',
                'الملكية التجارية والصناعية والأصول التجارية',
                'عقود الإيجار التجاري ونزاعات المحل التجاري',
                'الطعن في قرارات التحكيم التجاري',
                'الدعاوى التجارية الاستعجالية أمام الرئيس',
                'تنفيذ الأحكام والقرارات في المادة التجارية',
              ].map((item, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                  <CheckCircle className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />{item}
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-foreground mb-2 flex items-center gap-1.5"><Scale className="h-4 w-4 text-rose-500" /> خارج اختصاصها</h3>
              {[
                'النزاعات التجارية التي تقل قيمتها عن 20,000 درهم',
                'قضايا العمال والموظفين مع أصحاب العمل (قسم اجتماعي)',
                'القضايا الجنائية المتعلقة بالغش التجاري',
                'نزاعات المستهلكين غير التجار',
                'القضايا الإدارية الناشئة عن قرارات إدارية',
                'نزاعات الأسرة والأحوال الشخصية',
              ].map((item, i) => (
                <div key={i} className="flex items-start gap-2 text-xs text-muted-foreground">
                  <span className="h-3.5 w-3.5 rounded-full border border-rose-400 shrink-0 mt-0.5 flex items-center justify-center text-[8px] text-rose-500">✗</span>
                  {item}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* COMPOSITION */}
        <section id="tc-3" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Gavel className="h-5 w-5 text-amber-600" /> تشكيل المحكمة التجارية
          </h2>
          <div className="grid sm:grid-cols-3 gap-3">
            {[
              { title: 'الرئيس', desc: 'يتولى رئاسة الجلسات والبت في الأمور الاستعجالية بصفة انفرادية' },
              { title: 'مستشاران', desc: 'يشاركان في هيئة الحكم الجماعية مع الرئيس في قضايا الموضوع' },
              { title: 'النيابة العامة', desc: 'يُدلي المدعي العام برأيه في قضايا صعوبات المقاولة ومسائل النظام العام' },
            ].map(({ title, desc }, i) => (
              <div key={i} className="p-4 rounded-xl bg-amber-50/20 border border-amber-200/40 dark:bg-amber-950/10 dark:border-amber-800/30 space-y-2 text-center">
                <div className="h-10 w-10 rounded-full bg-amber-500/10 flex items-center justify-center mx-auto">
                  <Briefcase className="h-5 w-5 text-amber-600" />
                </div>
                <h3 className="text-xs font-bold text-foreground">{title}</h3>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* PROCEDURE */}
        <section id="tc-4" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <FileText className="h-5 w-5 text-amber-600" /> المسطرة التجارية
          </h2>
          <div className="space-y-3">
            {[
              { step: 1, title: 'إيداع المقال الافتتاحي', desc: 'يُقدَّم إلى كتابة الضبط مرفقاً بالوثائق الثبوتية. لا يشترط محامٍ في بعض الحالات.' },
              { step: 2, title: 'تحديد الجلسة', desc: 'تُحدد كتابة الضبط موعد الجلسة وتُبلَّغ الأطراف. أجل التبليغ لا يقل عن 15 يوماً.' },
              { step: 3, title: 'مرحلة التحقيق', desc: 'يجوز للمحكمة إجراء تحقيق: تعيين خبير، الاستماع إلى الشهود، طلب وثائق إضافية.' },
              { step: 4, title: 'الجلسة والمرافعة', desc: 'تعقد الجلسة بحضور الأطراف ومحاميهم. تُودَع المستنتجات قبل موعد الحجز.' },
              { step: 5, title: 'الحكم', desc: 'يُصدر الحكم بعد المداولة. الأحكام التجارية مُنفَّذة بالتسبيق القانوني في حالات محددة.' },
            ].map(({ step, title, desc }) => (
              <div key={step} className="flex gap-4 items-start">
                <div className="h-8 w-8 rounded-full bg-amber-500/10 text-amber-600 font-bold text-sm flex items-center justify-center shrink-0">{step}</div>
                <div className="flex-1 pb-4 border-b border-border/20 last:border-0">
                  <h3 className="text-sm font-bold text-foreground">{title}</h3>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* FILE CODES */}
        <section id="tc-5" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Hash className="h-5 w-5 text-amber-600" /> رموز الملفات التجارية
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-xs">
              <thead className="bg-amber-50/30 dark:bg-amber-950/20">
                <tr>
                  {['رمز الملف', 'نوع القضية', 'الجهة المختصة'].map(h => (
                    <th key={h} className="text-right p-3 font-bold text-foreground border-b border-border/40">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {[
                  ['81xx', 'مؤسسة الرئيس — استعجالي تجاري', 'رئيس المحكمة التجارية'],
                  ['82xx', 'شعبة الموضوع — نزاعات تجارية عامة', 'هيئة الحكم الجماعية'],
                  ['83xx', 'صعوبات المقاولة — التسوية والتصفية', 'القاضي المنتدب + هيئة الحكم'],
                  ['84xx', 'تبليغات تجارية ومراسلات', 'كتابة الضبط التجارية'],
                  ['85xx', 'تنفيذات تجارية — التحصيل والحجز', 'قاضي التنفيذ التجاري'],
                ].map(([code, type, body], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 font-mono text-amber-600 font-bold">{code}</td>
                    <td className="p-3 text-foreground">{type}</td>
                    <td className="p-3 text-muted-foreground">{body}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQ */}
        <section id="tc-6" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-amber-600" /> أسئلة شائعة
          </h2>
          <div className="space-y-3">
            {[
              { q: 'هل تتطلب الدعوى أمام المحكمة التجارية توكيل محامٍ؟', a: 'لا يُشترط المحامي في الدعاوى التي تقل قيمتها عن 20,000 درهم أمام القسم التجاري للمحكمة الابتدائية. أما أمام المحكمة التجارية المتخصصة، فالتمثيل بمحامٍ واجب في قضايا الموضوع.' },
              { q: 'ما الفرق بين المحكمة التجارية ومحكمة الاستئناف التجارية؟', a: 'المحكمة التجارية تنظر في النزاعات ابتداءً (الدرجة الأولى)، بينما تنظر محكمة الاستئناف التجارية في الطعون بالاستئناف المرفوعة ضد أحكام المحاكم التجارية (الدرجة الثانية).' },
              { q: 'هل يجوز اللجوء إلى التحكيم بدل المحكمة التجارية؟', a: 'نعم، يُجيز القانون التجاري المغربي اللجوء إلى التحكيم بموجب شرط تحكيم أو عقد تحكيم. لكن أحكام التحكيم تستوجب الصيغة التنفيذية من المحكمة التجارية المختصة.' },
            ].map(({ q, a }, i) => (
              <div key={i} className="rounded-xl border border-border/40 bg-card p-4 space-y-2">
                <h3 className="text-sm font-bold text-foreground">{q}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{a}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="border-t border-border/20 pt-8">
          <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2"><ArrowLeft className="h-4 w-4 text-primary" /> مواضيع ذات صلة</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {COURT_MAP_SUBPAGES.filter(p => p.slug !== 'المحاكم-التجارية').slice(0, 4).map(p => (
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
