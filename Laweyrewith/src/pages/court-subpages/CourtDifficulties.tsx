import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Briefcase, BookOpen, ArrowLeft, ChevronLeft, CheckCircle,
  AlertCircle, Hash, Scale, FileText, Gavel, Clock, Users, Shield,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import CourtSubpageLayout, { COURT_MAP_SUBPAGES } from '@/components/CourtSubpageLayout';

const SITE_URL = 'https://www.mouhami-ma.com';
const PAGE_URL = `${SITE_URL}/court-map/صعوبات-المقاولة`;

const PROCEDURES = [
  {
    title: 'مسطرة الإنقاذ',
    code: '83-01',
    codeNote: 'الرمز الفرعي 83-01 — مسطرة الإنقاذ قبل التوقف عن الدفع',
    color: 'blue',
    emoji: '🛡',
    desc: 'تستهدف مساعدة المقاولة التي تواجه صعوبات قبل توقفها عن الدفع. لا تُفتح إلا بطلب من رئيس المقاولة. تُسجَّل برمز 83-01 في سجل القضايا التجارية لدى المحكمة التجارية.',
    conditions: ['المقاولة لم تتوقف بعد عن الدفع', 'وجود صعوبات يُرجَّح أنها ستؤدي إلى الإعسار', 'طلب يُقدِّمه الرئيس شخصياً', 'مشروع إنقاذ يُعدّه القاضي المنتدب'],
    outcomes: ['خطة إنقاذ تمتد حتى 10 سنوات', 'تجميد الديون خلال مرحلة المراقبة', 'استمرار النشاط والحفاظ على مناصب الشغل'],
    legalRef: 'المادة 563 وما بعدها من مدونة التجارة (القانون 15-95)',
  },
  {
    title: 'مسطرة التسوية القضائية',
    code: '83-02',
    codeNote: 'الرمز الفرعي 83-02 — مسطرة التسوية بعد التوقف عن الدفع',
    color: 'amber',
    emoji: '⚖',
    desc: 'تستهدف تسوية وضعية المقاولة التي توقفت عن الدفع مع إمكانية الاستمرار. تُفتح بمبادرة متعددة الأطراف وتُسجَّل برمز 83-02 مستقل عن مسطرة الإنقاذ (83-01).',
    conditions: ['التوقف الفعلي عن الدفع', 'وجود نشاط قابل للاستمرار', 'يُفتحها الرئيس أو دائنون أو النيابة العامة', 'ضمن شهر من التوقف عن الدفع'],
    outcomes: ['مراقبة بهدف التسوية أو التفويت', 'خطة استمرار أو تفويت المقاولة', 'مراقبة القاضي المنتدب والسنديك'],
    legalRef: 'المادة 575 وما بعدها من مدونة التجارة (القانون 15-95)',
  },
  {
    title: 'مسطرة التصفية القضائية',
    code: '83-03',
    codeNote: 'الرمز الفرعي 83-03 — مسطرة التصفية النهائية',
    color: 'rose',
    emoji: '⛔',
    desc: 'آخر الحلول — يُعلنها القاضي حين لا تجدي مسطرة الإنقاذ أو التسوية نفعاً. تُنهي نشاط المقاولة وتُسجَّل برمز 83-03 في سجل المحكمة التجارية.',
    conditions: ['استحالة استمرار نشاط المقاولة', 'فشل مسطرة الإنقاذ أو التسوية', 'غياب أي مقترح تفويت جدي'],
    outcomes: ['تعيين سنديك التصفية', 'بيع أصول المقاولة في مزاد', 'توزيع حصيلة التصفية على الدائنين بحسب الأولوية'],
    legalRef: 'المادة 620 وما بعدها من مدونة التجارة (القانون 15-95)',
  },
];

const ACTORS = [
  { title: 'رئيس المحكمة التجارية', desc: 'يُشرف على إجراءات التحقيق ويُعيّن القاضي المنتدب والسنديك ويُبتّ في مسائل الاستعجال' },
  { title: 'القاضي المنتدب', desc: 'يُتابع سير مسطرة التسوية ويُشرف على السنديك ويبتّ في الدعاوى التابعة للمسطرة' },
  { title: 'السنديك', desc: 'ممثل رسمي معيَّن من طرف المحكمة لتسيير المقاولة أو تصفيتها وحفظ مصالح الدائنين' },
  { title: 'رئيس المقاولة', desc: 'يحتفظ بسلطته الإدارية في مسطرة الإنقاذ وقد يُجرَّد منها في التسوية والتصفية' },
  { title: 'ممثل الدائنين', desc: 'يُعيَّن للدفاع عن مصالح الدائنين غير المضمونين والتنسيق بينهم' },
  { title: 'ممثل العمال', desc: 'يتولى الدفاع عن مصالح العمال في ما يتعلق بحقوقهم الاجتماعية المترتبة عن المسطرة' },
];

export default function CourtDifficulties() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article', '@id': PAGE_URL,
        headline: 'صعوبات المقاولة في المغرب — الإنقاذ والتسوية والتصفية القضائية',
        description: 'دليل قانوني شامل لمساطر صعوبات المقاولة في المغرب: الإنقاذ، التسوية القضائية، التصفية القضائية، شروط الفتح، الأطراف والإجراءات.',
        url: PAGE_URL, inLanguage: 'ar',
        author: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
        publisher: { '@type': 'Organization', name: 'نِـبـراس - الخبير القانوني' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم', item: `${SITE_URL}/court-map` },
          { '@type': 'ListItem', position: 3, name: 'صعوبات المقاولة', item: PAGE_URL },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'ما الفرق بين مسطرة الإنقاذ والتسوية القضائية في المغرب؟',
            acceptedAnswer: { '@type': 'Answer', text: 'مسطرة الإنقاذ تستهدف المقاولة قبل توقفها عن الدفع وتُفتح بطلب من الرئيس فقط. أما التسوية القضائية فتُفتح بعد التوقف الفعلي عن الدفع وتهدف إلى مواصلة النشاط أو تفويت المقاولة.' },
          },
          {
            '@type': 'Question',
            name: 'من يُعيّن السنديك في مسطرة صعوبات المقاولة؟',
            acceptedAnswer: { '@type': 'Answer', text: 'يُعيَّن السنديك بأمر من رئيس المحكمة التجارية. يمكن أن يكون محامياً أو خبيراً محاسبياً أو أي شخص تثق فيه المحكمة لتسيير المسطرة.' },
          },
        ],
      },
    ],
  };

  const colorClass: Record<string, { bg: string; text: string; border: string; badge: string }> = {
    blue: { bg: 'bg-blue-500/5', text: 'text-blue-600', border: 'border-blue-200/50', badge: 'bg-blue-100 text-blue-700' },
    amber: { bg: 'bg-amber-500/5', text: 'text-amber-600', border: 'border-amber-200/50', badge: 'bg-amber-100 text-amber-700' },
    rose: { bg: 'bg-rose-500/5', text: 'text-rose-600', border: 'border-rose-200/50', badge: 'bg-rose-100 text-rose-700' },
  };

  return (
    <CourtSubpageLayout
      activeSlug="صعوبات-المقاولة"
      breadcrumbs={[
        { label: 'خريطة المحاكم', href: '/court-map' },
        { label: 'صعوبات المقاولة' },
      ]}
    >
      <Helmet>
        <title>صعوبات المقاولة في المغرب — الإنقاذ والتسوية والتصفية القضائية | نِـبـراس - الخبير القانوني</title>
        <meta name="description" content="دليل قانوني شامل لمساطر صعوبات المقاولة في المغرب وفق مدونة التجارة: الإنقاذ (قبل التوقف)، التسوية القضائية، التصفية القضائية، شروط الفتح والأطراف والإجراءات." />
        <meta name="keywords" content="صعوبات المقاولة المغرب, التسوية القضائية, التصفية القضائية, الإنقاذ القضائي, مدونة التجارة, السنديك, القاضي المنتدب, الإعسار التجاري, محكمة تجارية" />
        <link rel="canonical" href={PAGE_URL} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content="صعوبات المقاولة في المغرب — الإنقاذ والتسوية والتصفية" />
        <meta property="og:description" content="مساطر صعوبات المقاولة: الإنقاذ والتسوية والتصفية القضائية وفق مدونة التجارة المغربية." />
        <meta property="og:url" content={PAGE_URL} />
        <meta property="og:locale" content="ar_MA" />
        <meta name="twitter:card" content="summary_large_image" />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      <section className="relative overflow-hidden bg-gradient-to-b from-amber-500/[0.04] via-background to-background py-12 md:py-16">
        <div className="container mx-auto px-4 relative z-10 max-w-4xl">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/25 text-xs">
              <Briefcase className="h-3 w-3 ml-1" /> مدونة التجارة — الكتاب الخامس (ق. 15.95)
            </Badge>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-foreground leading-tight">
              صعوبات المقاولة<br />
              <span className="bg-gradient-to-l from-amber-500 via-orange-500 to-rose-500 bg-clip-text text-transparent text-2xl sm:text-3xl">
                مساطر الإنقاذ والتسوية والتصفية القضائية
              </span>
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl">
              تُنظَّم مساطر صعوبات المقاولة في المغرب بموجب الكتاب الخامس من مدونة التجارة (القانون رقم 15.95).
              تهدف أساساً إلى إنقاذ المقاولات وصون مناصب الشغل وتسوية الديون، وتتدرّج من الإنقاذ الوقائي
              إلى التصفية النهائية حين تستعصي الحلول.
            </p>
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-4xl space-y-12 pb-8">
        <Card className="border-border/40">
          <CardContent className="p-4">
            <h2 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2"><BookOpen className="h-4 w-4 text-primary" /> فهرس المحتوى</h2>
            <ol className="grid sm:grid-cols-2 gap-1.5 text-xs text-muted-foreground list-decimal list-inside">
              {['المساطر الثلاث', 'أطراف المسطرة', 'الأجال الجوهرية', 'تأثير المسطرة على الديون', 'الجرائم التجارية المرتبطة', 'أسئلة شائعة'].map((item, i) => (
                <li key={i}><a href={`#sd-${i + 1}`} className="hover:text-primary transition-colors">{item}</a></li>
              ))}
            </ol>
          </CardContent>
        </Card>

        {/* PROCEDURES */}
        <section id="sd-1" className="scroll-mt-20 space-y-5">
          <h2 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Scale className="h-5 w-5 text-primary" /> المساطر الثلاث
          </h2>
          {PROCEDURES.map((proc) => {
            const cc = colorClass[proc.color];
            return (
              <motion.div key={proc.title} initial={{ opacity: 0, x: 20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }}
                className={`rounded-2xl border ${cc.border} ${cc.bg} overflow-hidden`}>
                <div className="p-5 border-b border-border/20">
                  <div className="flex items-start gap-3">
                    <span className="text-3xl shrink-0">{proc.emoji}</span>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h3 className="text-base font-bold text-foreground">{proc.title}</h3>
                        <Badge className={`text-[9px] font-mono ${cc.badge}`}>{proc.code}</Badge>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">{proc.desc}</p>
                      {proc.codeNote && (
                        <p className={`text-[10px] mt-1.5 font-medium ${cc.text} opacity-80`}>
                          <Hash className="h-3 w-3 inline mr-0.5" />{proc.codeNote}
                        </p>
                      )}
                      {proc.legalRef && (
                        <p className="text-[10px] mt-0.5 text-muted-foreground/70 italic">{proc.legalRef}</p>
                      )}
                    </div>
                  </div>
                </div>
                <div className="p-5 grid sm:grid-cols-2 gap-4">
                  <div>
                    <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5 text-primary" /> شروط الفتح
                    </h4>
                    <ul className="space-y-1">
                      {proc.conditions.map((c, i) => (
                        <li key={i} className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                          <span className={`h-1.5 w-1.5 rounded-full ${cc.text.replace('text-', 'bg-')} shrink-0 mt-1.5`} />{c}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
                      <CheckCircle className="h-3.5 w-3.5 text-primary" /> النتائج المحتملة
                    </h4>
                    <ul className="space-y-1">
                      {proc.outcomes.map((o, i) => (
                        <li key={i} className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                          <span className={`h-1.5 w-1.5 rounded-full ${cc.text.replace('text-', 'bg-')} shrink-0 mt-1.5`} />{o}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </motion.div>
            );
          })}
        </section>

        {/* ACTORS */}
        <section id="sd-2" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Users className="h-5 w-5 text-primary" /> أطراف المسطرة
          </h2>
          <div className="grid sm:grid-cols-2 md:grid-cols-3 gap-3">
            {ACTORS.map(({ title, desc }) => (
              <div key={title} className="p-3 rounded-xl border border-border/40 bg-card space-y-1.5">
                <h3 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Gavel className="h-3.5 w-3.5 text-primary shrink-0" />{title}
                </h3>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* DEADLINES */}
        <section id="sd-3" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Clock className="h-5 w-5 text-primary" /> الأجال الجوهرية
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-xs">
              <thead className="bg-muted/50">
                <tr>
                  {['الإجراء', 'الأجل', 'المرجع'].map(h => (
                    <th key={h} className="text-right p-3 font-bold text-foreground border-b border-border/40">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {[
                  ['تصريح رئيس المقاولة بالتوقف عن الدفع', 'خلال 30 يوماً من التوقف', 'م. 577 مدونة التجارة'],
                  ['إشعار الدائنين بالمسطرة', 'خلال 10 أيام من الحكم', 'م. 584'],
                  ['إيداع الدائنين لديونهم', '60 يوماً من الإشهار', 'م. 687'],
                  ['إعداد مشروع خطة الإنقاذ / التسوية', '6 أشهر قابلة للتجديد', 'م. 617'],
                  ['مدة مرحلة المراقبة (إنقاذ)', '6 أشهر ← 18 شهراً كحد أقصى', 'م. 593'],
                  ['مدة خطة التسوية', 'حتى 10 سنوات', 'م. 617'],
                  ['الطعن في أحكام المسطرة', '15 يوماً من التبليغ', 'م. 737'],
                ].map(([action, delay, ref], i) => (
                  <tr key={i} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                    <td className="p-3 text-foreground font-medium">{action}</td>
                    <td className="p-3 text-amber-600 font-bold font-mono" dir="ltr">{delay}</td>
                    <td className="p-3 text-muted-foreground text-[10px]">{ref}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* DEBT EFFECTS */}
        <section id="sd-4" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" /> تأثير المسطرة على الديون
          </h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {[
              { title: 'وقف المتابعات الفردية', desc: 'بمجرد الحكم بفتح المسطرة، تتوقف جميع المتابعات القضائية الفردية من الدائنين — لا يمكن رفع أو متابعة أي دعوى تحصيل خلال مرحلة المراقبة.', icon: '⏸' },
              { title: 'جدول أولويات الدائنين', desc: 'عند التصفية يُوزَّع الناتج بحسب الأولوية: ديون الشغل أولاً، ثم ديون الضريبة، ثم الدائنون المضمونون، أخيراً الدائنون العاديون.', icon: '📊' },
              { title: 'إعادة التأهيل المالي', desc: 'نجاح خطة التسوية يُنهي وضع الإعسار ويُعيد المقاولة إلى وضعها القانوني الطبيعي مع جدولة سداد الديون المتفق عليها.', icon: '✅' },
              { title: 'المسؤولية الشخصية للرئيس', desc: 'في حالات الإهمال أو سوء الإدارة، يجوز للمحكمة الحكم بتحمّل رئيس المقاولة جزءاً من ديون المقاولة شخصياً.', icon: '⚠' },
            ].map(({ title, desc, icon }) => (
              <div key={title} className="p-4 rounded-xl border border-border/40 bg-card space-y-2">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <span className="text-xl">{icon}</span>{title}
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CRIMES */}
        <section id="sd-5" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <AlertCircle className="h-5 w-5 text-primary" /> الجرائم التجارية المرتبطة بالإعسار
          </h2>
          <div className="space-y-2">
            {[
              { title: 'الإفلاس بالتقصير', desc: 'إهمال رئيس المقاولة في تدبير شؤونها بما أفضى إلى إعسارها — عقوبة سجنية وغرامة مالية.' },
              { title: 'الإفلاس بالتدليس', desc: 'إخفاء أصول أو تضخيم ديون وهمية للإفلات من التزامات الدين — عقوبة مشددة.' },
              { title: 'عدم التصريح بالتوقف في الأجل', desc: 'فشل الرئيس في التصريح بالتوقف عن الدفع خلال 30 يوماً، يُعرّضه لعقوبات مدنية وجنائية.' },
              { title: 'انتهاك قرارات القاضي المنتدب', desc: 'تصرف الرئيس في أصول المقاولة أو نقلها بعد فتح المسطرة بدون إذن قضائي.' },
            ].map(({ title, desc }, i) => (
              <div key={i} className="p-3 rounded-xl border border-rose-200/40 bg-rose-50/20 dark:bg-rose-950/10 dark:border-rose-800/30 space-y-1">
                <h3 className="text-xs font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                  <Hash className="h-3.5 w-3.5" />{title}
                </h3>
                <p className="text-[11px] text-muted-foreground">{desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="sd-6" className="scroll-mt-20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" /> أسئلة شائعة
          </h2>
          <div className="space-y-3">
            {[
              { q: 'هل يمكن فتح مسطرة صعوبات المقاولة ضد مقاول ذاتي؟', a: 'نعم، المسطرة تسري على كل تاجر طبيعي أو معنوي — بما في ذلك المقاولون الذاتيون والشركات وأصحاب الحرف التجارية.' },
              { q: 'ما هو دور النيابة العامة في مسطرة صعوبات المقاولة؟', a: 'النيابة العامة تُدلي برأيها في بعض الجلسات وتتابع الجرائم المرتبطة بالإعسار. كما يمكنها فتح مسطرة التسوية إذا تبيّن لها توقف المقاولة عن الدفع.' },
              { q: 'هل تتوقف عقود الشغل بفتح مسطرة التصفية؟', a: 'لا تتوقف عقود الشغل تلقائياً بفتح المسطرة. يستمر السنديك في تسيير المقاولة وإخطار العمال وفق الإجراءات القانونية. الديون الشغلية مصنّفة ضمن أولى الديون التي تُؤدَّى.' },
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
            {COURT_MAP_SUBPAGES.filter(p => p.slug !== 'صعوبات-المقاولة').slice(0, 4).map(p => (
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
