import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Layers, Scale, BookOpen, ArrowLeft, ChevronLeft,
  CheckCircle, Clock, FileText, Gavel, GitBranch, AlertCircle, Hash,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import CourtSubpageLayout, { COURT_MAP_SUBPAGES } from '@/components/CourtSubpageLayout';

const SITE_URL = 'https://www.mouhami-ma.com';
const PAGE_URL = `${SITE_URL}/court-map/درجات-التقاضي`;

const DEGREES = [
  {
    num: 1, label: 'الدرجة الأولى', icon: '⚖', color: 'blue',
    courts: ['المحاكم الابتدائية', 'المحاكم التجارية الابتدائية', 'المحاكم الإدارية الابتدائية'],
    desc: 'تنظر في القضايا ابتداءً وتفصل في الوقائع والقانون معاً. أحكامها قابلة للطعن بالاستئناف.',
    deadline: '30 يوماً',
    deadlineRef: 'ق.م.م، الفصل 134',
    features: [
      'صلاحية التحقيق في الوقائع واستماع الشهود',
      'إصدار أحكام تمهيدية وابتدائية',
      'الأمر بالإجراءات التحفظية الاستعجالية',
      'الفصل في الدعاوى المدنية والجنائية والإدارية',
    ],
  },
  {
    num: 2, label: 'الدرجة الثانية — الاستئناف', icon: '🏛', color: 'amber',
    courts: ['محاكم الاستئناف', 'محاكم الاستئناف التجارية', 'محاكم الاستئناف الإدارية'],
    desc: 'تعيد النظر في الأحكام الابتدائية من حيث الوقائع والقانون. قراراتها قابلة للطعن بالنقض.',
    deadline: '30 يوماً',
    deadlineRef: 'ق.م.م، الفصل 134',
    features: [
      'إعادة النظر في الوقائع والقانون كاملاً',
      'قبول أدلة جديدة في حالات محددة',
      'تأييد أو تعديل أو إلغاء الحكم الابتدائي',
      'الفصل كمحكمة موضوع في بعض الدعاوى',
    ],
  },
  {
    num: 3, label: 'الدرجة الثالثة — النقض', icon: '👑', color: 'emerald',
    courts: ['محكمة النقض (الرباط)'],
    desc: 'لا تعيد النظر في الوقائع بل تراقب تطبيق القانون. أحكامها نهائية وتوحّد الاجتهاد القضائي.',
    deadline: '30 يوماً',
    deadlineRef: 'ق.م.م، الفصل 358',
    features: [
      'مراقبة صحة تطبيق القانون فقط',
      'نقض القرار مع أو بدون إحالة',
      'توحيد الاجتهاد القضائي عبر الغرف المجتمعة',
      'الفصل النهائي وغير القابل للطعن',
    ],
  },
];

export default function CourtDegrees() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': PAGE_URL,
        headline: 'درجات التقاضي في المغرب — الدرجة الأولى والاستئناف والنقض',
        description: 'دليل قانوني شامل عن درجات التقاضي الثلاث في المنظومة القضائية المغربية: الابتدائية والاستئنافية والنقض، مع أجال الطعن والإجراءات.',
        author: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
        publisher: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
        url: PAGE_URL,
        inLanguage: 'ar',
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم', item: `${SITE_URL}/court-map` },
          { '@type': 'ListItem', position: 3, name: 'درجات التقاضي', item: PAGE_URL },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'كم درجة للتقاضي في المغرب؟',
            acceptedAnswer: { '@type': 'Answer', text: 'يمر التقاضي في المغرب بثلاث درجات: الدرجة الأولى (المحاكم الابتدائية)، الدرجة الثانية (محاكم الاستئناف)، والدرجة الثالثة (محكمة النقض).' },
          },
          {
            '@type': 'Question',
            name: 'ما الفرق بين الاستئناف والنقض؟',
            acceptedAnswer: { '@type': 'Answer', text: 'الاستئناف يُعيد النظر في الوقائع والقانون معاً، بينما النقض لا ينظر في الوقائع بل يراقب فقط صحة تطبيق القانون على الوقائع الثابتة.' },
          },
        ],
      },
    ],
  };

  return (
    <CourtSubpageLayout
      activeSlug="درجات-التقاضي"
      breadcrumbs={[
        { label: 'خريطة المحاكم', href: '/court-map' },
        { label: 'درجات التقاضي' },
      ]}
    >
      <Helmet>
        <title>درجات التقاضي في المغرب — من الابتدائية إلى النقض | نِـبـراس - الخبير القانوني</title>
        <meta name="description" content="دليل قانوني شامل عن درجات التقاضي الثلاث في المنظومة القضائية المغربية: الدرجة الأولى (الابتدائي)، الدرجة الثانية (الاستئناف)، والدرجة الثالثة (النقض) — مع أجال الطعن والاختصاصات." />
        <meta name="keywords" content="درجات التقاضي المغرب, الاستئناف المغرب, النقض المغرب, محاكم ابتدائية, مراحل التقاضي, أجل الطعن بالاستئناف, القانون التنظيمي 38.15" />
        <link rel="canonical" href={PAGE_URL} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content="درجات التقاضي في المغرب — من الابتدائية إلى النقض" />
        <meta property="og:description" content="الدرجات الثلاث للتقاضي في المنظومة القضائية المغربية: الابتدائية والاستئناف والنقض، مع أجال الطعن." />
        <meta property="og:url" content={PAGE_URL} />
        <meta property="og:locale" content="ar_MA" />
        <meta name="twitter:card" content="summary_large_image" />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      {/* HERO */}
      <section className="relative overflow-hidden bg-gradient-to-b from-legal-navy/[0.06] via-background to-background py-12 md:py-16">
        <div className="container mx-auto px-4 relative z-10 max-w-4xl">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <Badge className="bg-legal-gold/10 text-legal-gold border-legal-gold/25 text-xs">
              <Layers className="h-3 w-3 ml-1" /> مبدأ التقاضي على درجتين — القانون التنظيمي 38.15
            </Badge>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-foreground leading-tight">
              درجات التقاضي<br />
              <span className="bg-gradient-to-l from-primary via-legal-gold to-legal-emerald bg-clip-text text-transparent text-2xl sm:text-3xl">
                ضمانة التقاضي العادل في المنظومة القضائية المغربية
              </span>
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl">
              يكفل الدستور المغربي مبدأ التقاضي على درجتين، مما يُتيح لكل مواطن إمكانية الطعن في الأحكام القضائية
              أمام جهة قضائية أعلى. تُنظَّم هذه الدرجات وفق القانون التنظيمي رقم 38.15 المتعلق بالسلطة القضائية
              وقانون المسطرة المدنية.
            </p>
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-4xl space-y-10 pb-8">
        {/* TOC */}
        <Card className="border-border/40">
          <CardContent className="p-4">
            <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-primary" /> فهرس المحتوى
            </h2>
            <ol className="grid sm:grid-cols-2 gap-1.5 text-xs text-muted-foreground list-decimal list-inside">
              {['الدرجات الثلاث للتقاضي', 'الأجال القانونية للطعن', 'الطعن في القضايا الجنائية', 'حالات الاستثناء والطعون المباشرة', 'الأثر الموقف للطعون', 'أسئلة شائعة'].map((item, i) => (
                <li key={i}><a href={`#sec-${i + 1}`} className="hover:text-primary transition-colors">{item}</a></li>
              ))}
            </ol>
          </CardContent>
        </Card>

        {/* DEGREES */}
        <section id="sec-1" className="scroll-mt-20 space-y-5">
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <GitBranch className="h-5 w-5 text-primary" /> الدرجات الثلاث للتقاضي
          </h2>
          {DEGREES.map((deg) => (
            <motion.div key={deg.num} initial={{ opacity: 0, x: 20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }}
              className="rounded-2xl border border-border/40 bg-card overflow-hidden">
              <div className={`px-5 py-4 flex items-center gap-4 ${deg.color === 'blue' ? 'bg-blue-500/5 border-b border-blue-500/10' : deg.color === 'amber' ? 'bg-amber-500/5 border-b border-amber-500/10' : 'bg-emerald-500/5 border-b border-emerald-500/10'}`}>
                <div className="text-2xl">{deg.icon}</div>
                <div className="flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-bold text-foreground">الدرجة {deg.num === 1 ? 'الأولى' : deg.num === 2 ? 'الثانية' : 'الثالثة'}</h3>
                    <Badge variant="outline" className="text-[10px]">{deg.label}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">{deg.desc}</p>
                </div>
                <div className="text-center shrink-0">
                  <p className="text-[10px] text-muted-foreground">أجل الطعن</p>
                  <p className="text-sm font-bold text-primary" dir="ltr">{deg.deadline}</p>
                </div>
              </div>
              <div className="p-5 grid sm:grid-cols-2 gap-4">
                <div>
                  <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5"><Scale className="h-3.5 w-3.5 text-primary" /> المحاكم المعنية</h4>
                  <ul className="space-y-1">
                    {deg.courts.map((c, i) => (
                      <li key={i} className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                        <span className="h-1 w-1 rounded-full bg-primary shrink-0" />{c}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5"><CheckCircle className="h-3.5 w-3.5 text-primary" /> الصلاحيات</h4>
                  <ul className="space-y-1">
                    {deg.features.map((f, i) => (
                      <li key={i} className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                        <span className="h-1 w-1 rounded-full bg-primary shrink-0 mt-1.5" />{f}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </motion.div>
          ))}
        </section>

        {/* DEADLINES TABLE */}
        <section id="sec-2" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" /> الأجال القانونية للطعن
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  {['نوع الطعن', 'الأجل', 'بداية الأجل', 'المرجع القانوني'].map(h => (
                    <th key={h} className="text-right p-3 font-bold text-foreground border-b border-border/40">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {[
                  ['الاستئناف في المادة المدنية', '30 يوماً', 'من تبليغ الحكم الابتدائي', 'الفصل 134 ق.م.م'],
                  ['الاستئناف في المادة التجارية', '15 يوماً', 'من تبليغ الحكم', 'ق. المحاكم التجارية، م.18'],
                  ['الاستئناف في المادة الاجتماعية (قانون الشغل)', '15 يوماً', 'من تبليغ الحكم', 'مدونة الشغل، م.588'],
                  ['الاستئناف في المادة الإدارية', '30 يوماً', 'من تبليغ الحكم', 'ق. المحاكم الإدارية، م.35'],
                  ['الاستئناف في المادة الجنائية (جنح)', '10 أيام', 'من يوم النطق بالحكم', 'الفصل 400 ق.م.ج'],
                  ['الاستئناف في المادة الجنائية (جنايات)', 'لا يقبل — يُنظر ابتدائياً', 'محكمة الاستئناف هي درجة أولى', 'الفصل 418 ق.م.ج'],
                  ['النقض في المادة المدنية / التجارية / الإدارية', '30 يوماً', 'من تبليغ القرار الاستئنافي', 'الفصل 358 ق.م.م'],
                  ['النقض في المادة الجنائية (جنايات وجنح)', '10 أيام', 'من يوم النطق بالقرار', 'الفصل 528 ق.م.ج'],
                ].map(([type, delay, start, ref], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 text-foreground font-medium">{type}</td>
                    <td className="p-3 text-primary font-bold font-mono" dir="ltr">{delay}</td>
                    <td className="p-3 text-muted-foreground">{start}</td>
                    <td className="p-3 text-muted-foreground font-mono text-[10px]">{ref}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* PENAL */}
        <section id="sec-3" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Gavel className="h-5 w-5 text-primary" /> الطعن في القضايا الجنائية
          </h2>
          <div className="grid sm:grid-cols-2 gap-4 text-sm text-muted-foreground">
            <div className="p-4 rounded-xl bg-card border border-border/40 space-y-2">
              <h3 className="text-sm font-bold text-foreground">الجنح والجنايات</h3>
              <p className="text-xs leading-relaxed">
                تُستأنف أحكام المحاكم الابتدائية الزجرية أمام غرف الاستئناف الجنائية خلال <strong className="text-foreground">10 أيام</strong>.
                تختص محكمة الاستئناف بالفصل في الجنايات ابتداءً وانتهائياً.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-card border border-border/40 space-y-2">
              <h3 className="text-sm font-bold text-foreground">قضايا الأحداث</h3>
              <p className="text-xs leading-relaxed">
                تنظر غرف قضاء الأحداث في الجرائم المنسوبة للقاصرين دون سن المسؤولية الجنائية الكاملة.
                قراراتها قابلة للاستئناف أمام غرفة متخصصة في محكمة الاستئناف.
              </p>
            </div>
          </div>
        </section>

        {/* EXCEPTIONS */}
        <section id="sec-4" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-primary" /> الطعون المباشرة والاستثناءات
          </h2>
          <div className="space-y-2">
            {[
              { title: 'الطعن المباشر بالنقض', desc: 'في بعض الحالات المنصوص عليها قانوناً، يمكن الطعن بالنقض في أحكام ابتدائية مباشرةً دون المرور بالاستئناف.' },
              { title: 'الأحكام الابتدائية النهائية', desc: 'الأحكام الصادرة بشأن طلبات لا تتجاوز قيمتها النصاب المحدد (5,000 درهم في قضايا الشغل) تكون نهائية غير قابلة للاستئناف.' },
              { title: 'التحكيم الدولي', desc: 'يجوز الطعن في أحكام التحكيم الدولي بدعوى البطلان أمام محكمة الاستئناف المختصة لأسباب محددة حصراً.' },
              { title: 'الدفع بعدم الدستورية', desc: 'يُحال إلى المحكمة الدستورية كل دفع يُثار أثناء التقاضي بشأن عدم دستورية نص قانوني مُطبَّق في القضية (الفصل 133 من الدستور).' },
            ].map(({ title, desc }, i) => (
              <div key={i} className="p-4 rounded-xl border border-amber-200/40 bg-amber-50/30 dark:bg-amber-950/10 dark:border-amber-800/30 space-y-1">
                <h3 className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                  <Hash className="h-3.5 w-3.5" /> {title}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* SUSPENSIVE EFFECT */}
        <section id="sec-5" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" /> الأثر الموقف للطعون
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  {['نوع الطعن', 'يوقف التنفيذ؟', 'ملاحظات'].map(h => (
                    <th key={h} className="text-right p-3 font-bold text-foreground border-b border-border/40">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {[
                  ['الاستئناف (مدني)', 'نعم — بقوة القانون', 'ما لم يُؤمر بالتنفيذ المعجل'],
                  ['الاستئناف (جنائي)', 'نعم — بقوة القانون', 'باستثناء التدابير الحارسة'],
                  ['النقض (مدني)', 'لا — بقوة القانون', 'يجوز طلب وقف التنفيذ استعجالاً'],
                  ['النقض (جنائي)', 'نعم — بقوة القانون', 'وقف تنفيذ العقوبة السالبة للحرية'],
                  ['التنفيذ المعجل القانوني', 'لا يوقفه الاستئناف', 'المحكمة تأمر به بنص القانون'],
                  ['التنفيذ المعجل القضائي', 'قد يوقفه الاستئناف', 'يُقدَّر حسب الظروف'],
                ].map(([type, effect, note], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 text-foreground font-medium">{type}</td>
                    <td className="p-3">
                      <Badge className={`text-[10px] ${effect.startsWith('نعم') ? 'bg-emerald-100 text-emerald-700' : effect.startsWith('لا') ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>{effect}</Badge>
                    </td>
                    <td className="p-3 text-muted-foreground">{note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQ */}
        <section id="sec-6" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" /> أسئلة شائعة
          </h2>
          <div className="space-y-3">
            {[
              { q: 'هل يمكن الاستئناف في حكم غيابي؟', a: 'يتعارض الاستئناف في الحكم الغيابي مع التعرض عليه. إذا سبق التعرض ورُفض، يصح الاستئناف. أما إذا لم يُقدَّم تعرض، فالاستئناف هو الطريق المفتوح.' },
              { q: 'ما هو حكم فوات أجل الاستئناف؟', a: 'فوات أجل الاستئناف يجعل الحكم الابتدائي نهائياً وحائزاً لقوة الشيء المقضي به. لا يقبل إعادة النظر إلا عبر دعوى المراجعة في حالات محددة.' },
              { q: 'هل يمكن الطعن بالاستئناف والنقض معاً؟', a: 'لا، الطعن بالنقض يفترض استنفاد درجة الاستئناف. لا يمكن رفع الطعنين في وقت واحد إلا في الحالات التي يُجاز فيها الطعن المباشر بالنقض.' },
            ].map(({ q, a }, i) => (
              <div key={i} className="rounded-xl border border-border/40 bg-card p-4 space-y-2">
                <h3 className="text-sm font-bold text-foreground">{q}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* RELATED */}
        <section className="border-t border-border/20 pt-8">
          <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2">
            <ArrowLeft className="h-4 w-4 text-primary" /> مواضيع ذات صلة
          </h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {COURT_MAP_SUBPAGES.filter(p => p.slug !== 'درجات-التقاضي').slice(0, 4).map(p => (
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
