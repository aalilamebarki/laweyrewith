import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Scale, BookOpen, ArrowLeft, ChevronLeft, CheckCircle,
  MapPin, Hash, Landmark, Briefcase, ShieldCheck, Gavel, Users, FileText,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import CourtSubpageLayout, { COURT_MAP_SUBPAGES } from '@/components/CourtSubpageLayout';

const SITE_URL = 'https://www.mouhami-ma.com';
const PAGE_URL = `${SITE_URL}/court-map/الاختصاص-القضائي`;

const MATERIAL_JURISDICTIONS = [
  {
    title: 'الاختصاص المدني', icon: Landmark, color: 'blue',
    courts: ['المحاكم الابتدائية — قضايا القسم المدني', 'محاكم الاستئناف — غرفة مدنية'],
    items: [
      'القضايا المدنية العامة (عقود، ضرر، مسؤولية)',
      'دعاوى الأحوال الشخصية (زواج، طلاق، نسب، حضانة، نفقة)',
      'قضايا العقار والحيازة والملكية والتحفيظ العقاري',
      'الدعاوى الاجتماعية (قانون الشغل، الضمان الاجتماعي)',
      'قضايا الكراء والحيازة العقارية',
      'المنازعات المتعلقة بالحالة المدنية والجنسية',
    ],
  },
  {
    title: 'الاختصاص التجاري', icon: Briefcase, color: 'amber',
    courts: ['المحاكم التجارية الابتدائية', 'محاكم الاستئناف التجارية'],
    items: [
      'النزاعات بين التجار بسبب نشاطهم التجاري',
      'القضايا المتعلقة بالشركات التجارية وفروعها وتصفيتها',
      'صعوبات المقاولة: الوقاية والتسوية والتصفية القضائية',
      'النزاعات المتعلقة بالملكية التجارية والصناعية',
      'عقود التأمين التجارية وقضايا التحكيم',
      'الاختصاص يُحدَّد بالطبيعة التجارية للنزاع لا بالقيمة — لا يوجد حد أدنى قيمي للمحاكم التجارية (م.5 ق.53-95)',
    ],
  },
  {
    title: 'الاختصاص الإداري', icon: ShieldCheck, color: 'emerald',
    courts: ['المحاكم الإدارية الابتدائية', 'محاكم الاستئناف الإدارية', 'الغرفة الإدارية — محكمة النقض'],
    items: [
      'الطعن بالإلغاء في القرارات الإدارية غير المشروعة',
      'دعاوى التعويض عن أضرار الأعمال الإدارية',
      'منازعات الوظيفة العمومية والتأديب الإداري',
      'المنازعات الضريبية والجمركية',
      'عقود الصفقات العمومية والاستثمار العام',
      'منازعات الانتخابات المحلية والجهوية',
    ],
  },
  {
    title: 'الاختصاص الجنائي / الزجري', icon: Gavel, color: 'rose',
    courts: ['القسم الجنحي للمحاكم الابتدائية', 'غرفة الجنايات في محاكم الاستئناف', 'الغرفة الجنائية — محكمة النقض'],
    items: [
      'الجنح: الجرائم المعاقب عليها بالسجن من شهر إلى 5 سنوات',
      'الجنايات: الجرائم المعاقب عليها بالسجن أكثر من 5 سنوات أو الإعدام',
      'المخالفات: الجرائم البسيطة المعاقب عليها بغرامة أو حبس لمدة قصيرة',
      'قضايا الأحداث أمام غرفة قضاء الأحداث',
      'دعوى الحق المدني المنضمة للدعوى العمومية',
      'الجرائم السياسية والأمنية أمام المحكمة الجنائية المتخصصة',
    ],
  },
];

const LOCAL_JURISDICTION = [
  { title: 'القاعدة العامة', desc: 'المحكمة المختصة محلياً هي محكمة موطن المدعى عليه. إذا كان المدعى عليه شخصاً معنوياً، فمحكمة مركز إدارته الرئيسي.' },
  { title: 'في العقود', desc: 'يمكن رفع الدعوى أمام محكمة مكان تنفيذ العقد أو محكمة المكان الذي عُقد فيه الاتفاق، بديلاً لمحكمة موطن المدعى عليه.' },
  { title: 'في قضايا العقار', desc: 'الاختصاص المحلي الحصري لمحكمة موقع العقار. هذا الاختصاص من النظام العام لا يمكن الاتفاق على تجاوزه.' },
  { title: 'في الطلاق والأحوال الشخصية', desc: 'محكمة آخر موطن مشترك للزوجين أو محكمة موطن الزوجة أو ممثلها الشرعي.' },
  { title: 'في المادة الجنائية', desc: 'محكمة مكان ارتكاب الجريمة، أو محكمة محل اعتقال المتهم أو محل إقامته.' },
  { title: 'الاختصاص الاتفاقي', desc: 'يجوز للأطراف التجاريين الاتفاق بشرط صريح على تحديد محكمة مختلفة، ما لم يكن الاختصاص حصرياً بنص القانون.' },
];

export default function CourtJurisdiction() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': PAGE_URL,
        headline: 'الاختصاص القضائي في المغرب — النوعي والمحلي والقيمي',
        description: 'دليل شامل عن قواعد الاختصاص القضائي في المغرب: الاختصاص النوعي (مدني، تجاري، إداري، جنائي)، الاختصاص المحلي، والاختصاص القيمي.',
        url: PAGE_URL,
        inLanguage: 'ar',
        author: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
        publisher: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم', item: `${SITE_URL}/court-map` },
          { '@type': 'ListItem', position: 3, name: 'الاختصاص القضائي', item: PAGE_URL },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'ما هو الاختصاص النوعي للمحاكم في المغرب؟',
            acceptedAnswer: { '@type': 'Answer', text: 'الاختصاص النوعي يحدد نوع المحكمة المختصة بالنظر في القضية (مدنية، تجارية، إدارية أو جنائية) بحسب طبيعة النزاع وأطرافه.' },
          },
          {
            '@type': 'Question',
            name: 'هل للمحاكم التجارية حد أدنى قيمي للاختصاص؟',
            acceptedAnswer: { '@type': 'Answer', text: 'لا يوجد حد أدنى قيمي للمحاكم التجارية في القانون المغربي. الاختصاص يُحدَّد بالطبيعة التجارية للنزاع لا بقيمته (المادة 5 من القانون 53-95). أما الاختصاص القيمي في المسطرة المدنية العامة فيتعلق بالمحاكم الابتدائية (الفصل 18 ق.م.م) لا بالمحاكم التجارية.' },
          },
        ],
      },
    ],
  };

  const colorMap: Record<string, string> = {
    blue: 'bg-blue-500/5 border-blue-500/20 text-blue-600',
    amber: 'bg-amber-500/5 border-amber-500/20 text-amber-600',
    emerald: 'bg-emerald-500/5 border-emerald-500/20 text-emerald-600',
    rose: 'bg-rose-500/5 border-rose-500/20 text-rose-600',
  };

  return (
    <CourtSubpageLayout
      activeSlug="الاختصاص-القضائي"
      breadcrumbs={[
        { label: 'خريطة المحاكم', href: '/court-map' },
        { label: 'الاختصاص القضائي' },
      ]}
    >
      <Helmet>
        <title>الاختصاص القضائي في المغرب — النوعي والمحلي والقيمي | نِـبـراس - الخبير القانوني</title>
        <meta name="description" content="دليل شامل عن قواعد الاختصاص القضائي في المغرب: النوعي (مدني، تجاري، إداري، جنائي)، المحلي (موطن المدعى عليه، مكان العقد، موقع العقار)، والقيمي." />
        <meta name="keywords" content="الاختصاص القضائي المغرب, الاختصاص النوعي, الاختصاص المحلي, الاختصاص القيمي, المحاكم المختصة, قانون المسطرة المدنية, قضايا تجارية, محاكم إدارية" />
        <link rel="canonical" href={PAGE_URL} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content="الاختصاص القضائي في المغرب — النوعي والمحلي والقيمي" />
        <meta property="og:description" content="دليل شامل عن قواعد تحديد المحكمة المختصة في المغرب: الاختصاص النوعي والمحلي والقيمي." />
        <meta property="og:url" content={PAGE_URL} />
        <meta property="og:locale" content="ar_MA" />
        <meta name="twitter:card" content="summary_large_image" />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      <section className="relative overflow-hidden bg-gradient-to-b from-legal-navy/[0.06] via-background to-background py-12 md:py-16">
        <div className="container mx-auto px-4 relative z-10 max-w-4xl">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <Badge className="bg-legal-gold/10 text-legal-gold border-legal-gold/25 text-xs">
              <Scale className="h-3 w-3 ml-1" /> ق.م.م — الفصول 1 إلى 27
            </Badge>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-foreground leading-tight">
              الاختصاص القضائي<br />
              <span className="bg-gradient-to-l from-primary via-legal-gold to-legal-emerald bg-clip-text text-transparent text-2xl sm:text-3xl">
                كيف تحدد المحكمة الصحيحة لقضيتك؟
              </span>
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl">
              يُعدّ تحديد المحكمة المختصة الخطوة الأولى والجوهرية في أي دعوى قضائية. يميز قانون المسطرة المدنية المغربي بين
              ثلاثة أنواع من الاختصاص: النوعي (طبيعة النزاع)، المحلي (الجغرافيا)، والقيمي (مقدار الطلب).
              مخالفة قواعد الاختصاص تُفضي إلى الإحالة أو البطلان.
            </p>
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-4xl space-y-12 pb-8">
        <Card className="border-border/40">
          <CardContent className="p-4">
            <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2"><BookOpen className="h-4 w-4 text-primary" /> فهرس المحتوى</h2>
            <ol className="grid sm:grid-cols-2 gap-1.5 text-xs text-muted-foreground list-decimal list-inside">
              {['الاختصاص النوعي', 'الاختصاص المحلي', 'الاختصاص القيمي', 'تنازع الاختصاص', 'الدفع بعدم الاختصاص'].map((item, i) => (
                <li key={i}><a href={`#js-${i + 1}`} className="hover:text-primary transition-colors">{item}</a></li>
              ))}
            </ol>
          </CardContent>
        </Card>

        {/* MATERIAL */}
        <section id="js-1" className="scroll-mt-20 space-y-5">
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Hash className="h-5 w-5 text-primary" /> الاختصاص النوعي
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            يُحدد الاختصاص النوعي المحكمة الصالحة للنظر في القضية بحسب طبيعتها — مدنية، تجارية، إدارية أو جنائية.
            هذا النوع من الاختصاص من النظام العام، ولا يجوز الاتفاق على مخالفته بين الأطراف.
          </p>
          <div className="grid md:grid-cols-2 gap-4">
            {MATERIAL_JURISDICTIONS.map((mj) => {
              const Icon = mj.icon;
              return (
                <motion.div key={mj.title} initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}
                  className="rounded-xl border border-border/40 bg-card overflow-hidden">
                  <div className={`p-3 flex items-center gap-2 border-b border-border/20 ${colorMap[mj.color]}`}>
                    <Icon className="h-4 w-4 shrink-0" />
                    <h3 className="text-xs font-bold">{mj.title}</h3>
                  </div>
                  <div className="p-3 space-y-2">
                    <div className="flex flex-wrap gap-1 mb-2">
                      {mj.courts.map(c => <Badge key={c} variant="outline" className="text-[9px]">{c}</Badge>)}
                    </div>
                    <ul className="space-y-1">
                      {mj.items.map((item, i) => (
                        <li key={i} className="flex items-start gap-1.5 text-[11px] text-muted-foreground">
                          <CheckCircle className="h-3 w-3 text-primary shrink-0 mt-0.5" />{item}
                        </li>
                      ))}
                    </ul>
                  </div>
                </motion.div>
              );
            })}
          </div>
        </section>

        {/* LOCAL */}
        <section id="js-2" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <MapPin className="h-5 w-5 text-primary" /> الاختصاص المحلي (الترابي)
          </h2>
          <p className="text-sm text-muted-foreground leading-relaxed mb-4">
            يُحدد الاختصاص المحلي المحكمة الأجدر نظراً من بين محاكم من نفس النوع.
            القاعدة العامة: محكمة موطن المدعى عليه، مع استثناءات متعددة:
          </p>
          <div className="grid sm:grid-cols-2 gap-3">
            {LOCAL_JURISDICTION.map(({ title, desc }, i) => (
              <div key={i} className="p-3 rounded-xl border border-border/40 bg-card space-y-1">
                <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <span className="h-4 w-4 rounded-full bg-primary/10 text-primary text-[9px] font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                  {title}
                </h3>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* VALUE */}
        <section id="js-3" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" /> الاختصاص القيمي (بحسب المبلغ)
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  {['نطاق الدعوى', 'المحكمة المختصة', 'قابلية الطعن'].map(h => (
                    <th key={h} className="text-right p-3 font-bold text-foreground border-b border-border/40">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {[
                  ['دون 3,000 درهم (مدني)', 'قاضي القرب', 'غير قابل للاستئناف'],
                  ['3,001 — 20,000 درهم (مدني)', 'المحكمة الابتدائية', 'قابل للاستئناف'],
                  ['أكثر من 20,000 درهم (تجاري)', 'المحكمة التجارية', 'قابل للاستئناف التجاري'],
                  ['طلبات الشغل دون 5,000 درهم', 'المحكمة الابتدائية (قسم اجتماعي)', 'نهائي غير قابل للاستئناف'],
                  ['طلبات الشغل 5,001+ درهم', 'المحكمة الابتدائية (قسم اجتماعي)', 'قابل للاستئناف'],
                  ['جميع المنازعات الإدارية', 'المحكمة الإدارية', 'قابل للاستئناف الإداري'],
                ].map(([scope, court, appeal], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 text-foreground font-medium">{scope}</td>
                    <td className="p-3 text-muted-foreground">{court}</td>
                    <td className="p-3">
                      <Badge className={`text-[10px] ${appeal.includes('غير قابل') ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>{appeal}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* CONFLICT */}
        <section id="js-4" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Scale className="h-5 w-5 text-primary" /> تنازع الاختصاص
          </h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-card border border-border/40 space-y-2">
              <h3 className="text-sm font-bold text-foreground">التنازع الإيجابي</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                عندما تدعي محكمتان اختصاصهما بالنظر في النزاع ذاته. يفصل في هذا التنازع رئيس المجلس الأعلى
                (الرئيس الأول لمحكمة النقض) بأمر.
              </p>
            </div>
            <div className="p-4 rounded-xl bg-card border border-border/40 space-y-2">
              <h3 className="text-sm font-bold text-foreground">التنازع السلبي</h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                عندما ترفض محكمتان الاختصاص. يُعيَّن حينها بأمر من الرئيس الأول لمحكمة النقض المحكمةُ
                التي يجب عليها الفصل في النزاع.
              </p>
            </div>
          </div>
        </section>

        {/* PLEA */}
        <section id="js-5" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Gavel className="h-5 w-5 text-primary" /> الدفع بعدم الاختصاص
          </h2>
          <div className="space-y-3 text-sm text-muted-foreground">
            <p className="leading-relaxed">
              يجب تقديم الدفع بعدم الاختصاص <strong className="text-foreground">قبل كل دفاع في الموضوع</strong>،
              وإلا اعتُبر الطرف متخلياً عنه. تمييز بالغ الأهمية:
            </p>
            <div className="grid sm:grid-cols-2 gap-3">
              {[
                { title: 'الدفع بعدم الاختصاص النوعي', desc: 'من النظام العام — تُثيره المحكمة تلقائياً في أي مرحلة من مراحل الدعوى ولو لأول مرة أمام النقض.', badge: 'نظام عام', color: 'rose' },
                { title: 'الدفع بعدم الاختصاص المحلي', desc: 'ليس من النظام العام في الغالب — يجب على الأطراف إثارته في وقت مبكر وإلا سقط حقهم.', badge: 'قواعد عادية', color: 'amber' },
              ].map(({ title, desc, badge, color }, i) => (
                <div key={i} className={`p-3 rounded-xl border ${color === 'rose' ? 'border-rose-200/40 bg-rose-50/20' : 'border-amber-200/40 bg-amber-50/20'} space-y-1.5`}>
                  <div className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 text-primary" />
                    <h3 className="text-xs font-bold text-foreground">{title}</h3>
                  </div>
                  <p className="text-[11px] leading-relaxed">{desc}</p>
                  <Badge className={`text-[9px] ${color === 'rose' ? 'bg-rose-100 text-rose-700' : 'bg-amber-100 text-amber-700'}`}>{badge}</Badge>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-border/20 pt-8">
          <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2"><ArrowLeft className="h-4 w-4 text-primary" /> مواضيع ذات صلة</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {COURT_MAP_SUBPAGES.filter(p => p.slug !== 'الاختصاص-القضائي').slice(0, 4).map(p => (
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
