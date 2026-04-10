import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ShieldCheck, BookOpen, ArrowLeft, ChevronLeft, CheckCircle,
  Hash, Scale, FileText, Gavel, Building2, Clock, MapPin, AlertCircle,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import CourtSubpageLayout, { COURT_MAP_SUBPAGES } from '@/components/CourtSubpageLayout';

const SITE_URL = 'https://www.mouhami-ma.com';
const PAGE_URL = `${SITE_URL}/court-map/المحاكم-الادارية`;

const ADMIN_COURTS = [
  { city: 'الرباط', level: 'ابتدائية واستئنافية' },
  { city: 'الدار البيضاء', level: 'ابتدائية واستئنافية' },
  { city: 'مراكش', level: 'ابتدائية واستئنافية' },
  { city: 'فاس', level: 'ابتدائية واستئنافية' },
  { city: 'أكادير', level: 'ابتدائية' },
  { city: 'مكناس', level: 'ابتدائية' },
  { city: 'وجدة', level: 'ابتدائية' },
];

const JURISDICTION_ITEMS = [
  { icon: '📋', title: 'الطعن بالإلغاء', desc: 'الطعن في القرارات الإدارية غير المشروعة الصادرة عن الإدارات العمومية والجماعات الترابية والمؤسسات العمومية' },
  { icon: '💼', title: 'التعويض الإداري', desc: 'دعاوى تعويض الأضرار الناجمة عن أعمال الإدارة وقراراتها وإهمالها في حق الأفراد والشركات' },
  { icon: '👔', title: 'الوظيفة العمومية', desc: 'نزاعات الموظفين مع الإدارات (التعيين، الترقية، التأديب، الإعفاء، التقاعد)' },
  { icon: '🏦', title: 'المنازعات الضريبية', desc: 'الطعن في قرارات الضرائب والرسوم الإدارية الصادرة عن الإدارة الجبائية والجمارك' },
  { icon: '🏗', title: 'الصفقات العمومية', desc: 'نزاعات عقود الأشغال العامة والخدمات والتوريد المبرمة مع الدولة والجماعات الترابية' },
  { icon: '🗳', title: 'الانتخابات المحلية', desc: 'الطعون في نتائج انتخابات المجالس الجماعية والإقليمية والجهوية' },
  { icon: '🌳', title: 'نزاعات التوطين والتعمير', desc: 'الطعن في قرارات رخص البناء والتجزئة وتصاميم التهيئة ونزع الملكية للمنفعة العامة' },
  { icon: '⚕', title: 'مسؤولية المستشفيات العمومية', desc: 'دعاوى التعويض عن الأخطاء الطبية في المستشفيات والمراكز الصحية العمومية' },
];

export default function CourtAdministrative() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article', '@id': PAGE_URL,
        headline: 'المحاكم الإدارية في المغرب — الاختصاص والمسطرة والطعن الإداري',
        description: 'دليل شامل عن المحاكم الإدارية المغربية: اختصاصاتها، مسطرة الطعن بالإلغاء، التعويض الإداري، ودعاوى الوظيفة العمومية والمنازعات الضريبية.',
        url: PAGE_URL, inLanguage: 'ar',
        author: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
        publisher: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم', item: `${SITE_URL}/court-map` },
          { '@type': 'ListItem', position: 3, name: 'المحاكم الإدارية', item: PAGE_URL },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'ما هو أجل الطعن بالإلغاء أمام المحكمة الإدارية؟',
            acceptedAnswer: { '@type': 'Answer', text: 'أجل الطعن بالإلغاء أمام المحكمة الإدارية هو 60 يوماً من تاريخ تبليغ القرار الإداري المطعون فيه، وفق قانون المحاكم الإدارية.' },
          },
          {
            '@type': 'Question',
            name: 'كم عدد المحاكم الإدارية في المغرب؟',
            acceptedAnswer: { '@type': 'Answer', text: 'يوجد في المغرب 7 محاكم إدارية ابتدائية في الرباط والدار البيضاء ومراكش وفاس وأكادير ومكناس ووجدة، و4 محاكم استئناف إدارية.' },
          },
        ],
      },
    ],
  };

  return (
    <CourtSubpageLayout
      activeSlug="المحاكم-الادارية"
      breadcrumbs={[
        { label: 'خريطة المحاكم', href: '/court-map' },
        { label: 'المحاكم الإدارية' },
      ]}
    >
      <Helmet>
        <title>المحاكم الإدارية في المغرب — الاختصاص والطعن الإداري والتعويض | نِـبـراس - الخبير القانوني</title>
        <meta name="description" content="دليل قانوني شامل عن المحاكم الإدارية المغربية: اختصاصاتها (الطعن بالإلغاء، التعويض، الوظيفة العمومية، الضرائب)، مسطرة التقاضي الإداري، وأجال الطعن." />
        <meta name="keywords" content="المحاكم الإدارية المغرب, الطعن بالإلغاء, التعويض الإداري, دعوى الوظيفة العمومية, المنازعات الضريبية, قانون المحاكم الإدارية, القضاء الإداري المغربي" />
        <link rel="canonical" href={PAGE_URL} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content="المحاكم الإدارية في المغرب — الاختصاص والطعن الإداري" />
        <meta property="og:description" content="دليل شامل عن المحاكم الإدارية: الطعن بالإلغاء، التعويض، الوظيفة العمومية، الضرائب وأجال الطعن." />
        <meta property="og:url" content={PAGE_URL} />
        <meta property="og:locale" content="ar_MA" />
        <meta name="twitter:card" content="summary_large_image" />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      <section className="relative overflow-hidden bg-gradient-to-b from-emerald-500/[0.04] via-background to-background py-12 md:py-16">
        <div className="container mx-auto px-4 relative z-10 max-w-4xl">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/25 text-xs">
              <ShieldCheck className="h-3 w-3 ml-1" /> قانون 41.90 — المحاكم الإدارية
            </Badge>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-foreground leading-tight">
              المحاكم الإدارية<br />
              <span className="bg-gradient-to-l from-emerald-500 via-teal-500 to-green-500 bg-clip-text text-transparent text-2xl sm:text-3xl">
                صمام الأمان في مواجهة تجاوزات الإدارة
              </span>
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl">
              أُسِّست المحاكم الإدارية بالمغرب بموجب القانون رقم 41.90 الصادر سنة 1991، لتشكّل ضمانة دستورية
              في وجه تجاوزات الإدارة وقراراتها. تضمن للمواطن حق الطعن في القرارات الإدارية غير المشروعة
              والمطالبة بالتعويض عن الأضرار التي تتسبب فيها جهات الإدارة.
            </p>
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-4xl space-y-12 pb-8">
        <Card className="border-border/40">
          <CardContent className="p-4">
            <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2"><BookOpen className="h-4 w-4 text-primary" /> فهرس المحتوى</h2>
            <ol className="grid sm:grid-cols-2 gap-1.5 text-xs text-muted-foreground list-decimal list-inside">
              {['التوزيع الجغرافي', 'الاختصاص النوعي', 'مسطرة الطعن بالإلغاء', 'الأجال الإجرائية', 'رموز الملفات الإدارية', 'أسئلة شائعة'].map((item, i) => (
                <li key={i}><a href={`#ca-${i + 1}`} className="hover:text-primary transition-colors">{item}</a></li>
              ))}
            </ol>
          </CardContent>
        </Card>

        {/* GEO */}
        <section id="ca-1" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <MapPin className="h-5 w-5 text-emerald-600" /> التوزيع الجغرافي
          </h2>
          <div className="grid sm:grid-cols-2 md:grid-cols-4 gap-3">
            {ADMIN_COURTS.map(({ city, level }) => (
              <div key={city} className="p-3 rounded-xl border border-emerald-200/40 bg-emerald-50/20 dark:bg-emerald-950/10 dark:border-emerald-800/30 space-y-1">
                <p className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-emerald-600" />{city}
                </p>
                <Badge className="text-[9px] bg-emerald-100 text-emerald-700">{level}</Badge>
              </div>
            ))}
          </div>
        </section>

        {/* JURISDICTION */}
        <section id="ca-2" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Scale className="h-5 w-5 text-emerald-600" /> الاختصاص النوعي
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {JURISDICTION_ITEMS.map(({ icon, title, desc }) => (
              <div key={title} className="p-4 rounded-xl border border-border/40 bg-card space-y-2">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span className="text-base">{icon}</span>{title}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* PROCEDURE */}
        <section id="ca-3" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <FileText className="h-5 w-5 text-emerald-600" /> مسطرة الطعن بالإلغاء
          </h2>
          <div className="space-y-3">
            {[
              { step: 1, title: 'التحقق من الشروط', desc: 'القرار قابل للطعن، احترام أجل 60 يوماً، وجود مصلحة شخصية ومباشرة للطاعن، وعدم البديل بإلغاء سابق.' },
              { step: 2, title: 'تقديم العريضة', desc: 'تُقدَّم العريضة إلى كتابة ضبط المحكمة الإدارية مع نسخ منها بعدد المستأنف عليهم. يُرفق القرار المطعون فيه إن أمكن.' },
              { step: 3, title: 'الإحالة على المفوض الملكي', desc: 'يبدي المفوض الملكي (النيابة العامة في القضاء الإداري) رأيه القانوني غير الملزم في الدعوى.' },
              { step: 4, title: 'مرحلة التحقيق', desc: 'تطلب المحكمة من الإدارة ملف القرار المطعون فيه وتكتفي في الغالب بالوثائق المكتوبة.' },
              { step: 5, title: 'المداولة والحكم', desc: 'تُصدر المحكمة حكمها إما بإلغاء القرار أو رفض الطعن. لا تملك المحكمة سلطة توجيه أوامر للإدارة في القانون الإداري التقليدي.' },
            ].map(({ step, title, desc }) => (
              <div key={step} className="flex gap-4 items-start">
                <div className="h-8 w-8 rounded-full bg-emerald-500/10 text-emerald-600 font-bold text-sm flex items-center justify-center shrink-0">{step}</div>
                <div className="flex-1 pb-4 border-b border-border/20 last:border-0">
                  <h3 className="text-sm font-bold text-foreground">{title}</h3>
                  <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* DEADLINES */}
        <section id="ca-4" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Clock className="h-5 w-5 text-emerald-600" /> الأجال الإجرائية الجوهرية
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-xs">
              <thead className="bg-emerald-50/30 dark:bg-emerald-950/20">
                <tr>
                  {['الإجراء / الدعوى', 'الأجل', 'المرجع'].map(h => (
                    <th key={h} className="text-right p-3 font-bold text-foreground border-b border-border/40">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {[
                  ['الطعن بالإلغاء في قرار إداري', '60 يوماً من التبليغ', 'ق. المحاكم الإدارية، م.23'],
                  ['الطعن في قرار ضمني بالرفض', '60 يوماً من انقضاء أجل الرد', 'م.23'],
                  ['الاستئناف أمام محاكم الاستئناف الإدارية', '30 يوماً من التبليغ', 'م.35'],
                  ['الطعن بالنقض في القرار الاستئنافي الإداري', '30 يوماً من التبليغ', 'ق.م.م، الفصل 358'],
                  ['دعوى التعويض الإداري', '4 سنوات من وقوع الضرر', 'ق. الالتزامات والعقود'],
                  ['وقف التنفيذ الاستعجالي (قبل التبليغ)', 'أجل قصير جداً — رئيس المحكمة يبتّ في 48 ساعة', 'م.24 ق. المحاكم الإدارية'],
                  ['الطعن في نتائج الانتخابات المحلية', '8 أيام من الإعلان عن النتائج', 'القانون الانتخابي'],
                ].map(([action, delay, ref], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 text-foreground font-medium">{action}</td>
                    <td className="p-3 text-emerald-600 font-bold font-mono" dir="ltr">{delay}</td>
                    <td className="p-3 text-muted-foreground text-[10px]">{ref}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* FILE CODES */}
        <section id="ca-5" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Hash className="h-5 w-5 text-emerald-600" /> رموز الملفات الإدارية
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-xs">
              <thead className="bg-emerald-50/30 dark:bg-emerald-950/20">
                <tr>
                  {['رمز الملف', 'نوع القضية', 'الجهة المختصة'].map(h => (
                    <th key={h} className="text-right p-3 font-bold text-foreground border-b border-border/40">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {[
                  ['71xx', 'محاكم إدارية ابتدائية — طعون وتعويضات', 'المحكمة الإدارية'],
                  ['72xx', 'محاكم استئناف إدارية', 'محكمة الاستئناف الإدارية'],
                  ['73xx', 'تبليغات إدارية', 'كتابة الضبط الإدارية'],
                  ['74xx', 'تنفيذات الأحكام الإدارية', 'قاضي التنفيذ الإداري'],
                  ['75xx', 'مسائل الاستعجال الإداري', 'رئيس المحكمة الإدارية'],
                  ['76xx', 'متفرقات إدارية ومراسلات', 'كتابة الضبط الإدارية'],
                ].map(([code, type, body], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 font-mono text-emerald-600 font-bold">{code}</td>
                    <td className="p-3 text-foreground">{type}</td>
                    <td className="p-3 text-muted-foreground">{body}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQ */}
        <section id="ca-6" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-emerald-600" /> أسئلة شائعة
          </h2>
          <div className="space-y-3">
            {[
              { q: 'ما الفرق بين الطعن بالإلغاء ودعوى التعويض الإداري؟', a: 'الطعن بالإلغاء يهدف إلى إبطال القرار الإداري غير المشروع. أما دعوى التعويض فتستهدف الحصول على تعويض مالي عن الأضرار الناجمة عن أعمال الإدارة، سواء شُطن أم لم يُشطن بالإلغاء.' },
              { q: 'هل يوقف الطعن بالإلغاء تنفيذ القرار الإداري؟', a: 'لا، الطعن بالإلغاء لا يوقف تنفيذ القرار بقوة القانون. يجب طلب وقف التنفيذ بصفة استعجالية أمام رئيس المحكمة الإدارية، مع إثبات الحالة الاستعجالية والضرر الجسيم.' },
              { q: 'ما هو القرار الضمني بالرفض؟', a: 'إذا تقدمت بطلب للإدارة ولم ترد خلال 60 يوماً، اعتُبر ذلك قراراً ضمنياً بالرفض يمكن الطعن فيه أمام المحكمة الإدارية خلال 60 يوماً من انقضاء الأجل.' },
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
            {COURT_MAP_SUBPAGES.filter(p => p.slug !== 'المحاكم-الادارية').slice(0, 4).map(p => (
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
