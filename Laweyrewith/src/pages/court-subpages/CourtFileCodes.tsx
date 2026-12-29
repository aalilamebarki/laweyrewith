import { Helmet } from 'react-helmet-async';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Hash, BookOpen, ArrowLeft, ChevronLeft, Landmark, Briefcase, ShieldCheck,
  Gavel, Scale, FileText, Search, Info, Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import CourtSubpageLayout, { COURT_MAP_SUBPAGES } from '@/components/CourtSubpageLayout';
import { useState, useMemo } from 'react';
import { useLanguage } from '@/context/LanguageContext';

const SITE_URL = 'https://www.mouhami-ma.com';
const PAGE_URL = `${SITE_URL}/court-map/رموز-الملفات-القضائية`;

interface CodeEntry { code: string; label: string; category: 'civil' | 'penal' | 'commercial' | 'administrative' | 'land' | 'family'; details: string }

const ALL_CODES: CodeEntry[] = [
  // Civil
  { code: '11xx', label: 'رئاسة — استعجالي مدني', category: 'civil', details: 'القضايا الاستعجالية أمام رئيس المحكمة الابتدائية' },
  { code: '12xx', label: 'كراء — نزاعات الإيجار', category: 'civil', details: 'دعاوى الإخلاء والكراء والأكرية السكنية والمهنية والتجارية' },
  { code: '13xx', label: 'مدني — موضوع عام', category: 'civil', details: 'الدعاوى المدنية العامة (عقود، مسؤولية، تعويض، شركات...)' },
  { code: '14xx', label: 'أحوال شخصية — رمز قديم (استعيض عنه بـ 51xx)', category: 'civil', details: 'الزواج، الطلاق، الخلع، الحضانة، النفقة، الإرث — كان يستخدم قبل إنشاء أقسام قضاء الأسرة. أغلب المحاكم تستخدم الآن رمز 51xx' },
  { code: '15xx', label: 'اجتماعي — قانون الشغل', category: 'civil', details: 'نزاعات عقود الشغل والطرد التعسفي والضمان الاجتماعي وحوادث الشغل' },
  { code: '16xx', label: 'عقار — تحفيظ ورهن', category: 'civil', details: 'نزاعات التحفيظ العقاري، الرهون، الشفعة، القسمة العقارية' },
  { code: '17xx', label: 'قرب — دعاوى المبالغ الصغيرة', category: 'civil', details: 'الدعاوى التي لا تتجاوز 5,000 درهم أمام قاضي القرب (المحاكم الابتدائية الكبرى)' },
  { code: '1403', label: 'عقاري — طالب التحفيظ', category: 'land', details: 'ملفات طلب التحفيظ العقاري — الطرف: طالب التحفيظ (مدعي)' },
  { code: '1453', label: 'عقاري — المتعرض على التحفيظ', category: 'land', details: 'ملفات التعرض على التحفيظ — الطرف: المتعرض (مدعى عليه)' },
  // Family Court / قضاء الأسرة
  { code: '51xx', label: 'قضاء الأسرة — أحوال شخصية (الرمز المعتمد)', category: 'family', details: 'الزواج، الطلاق، الخلع، التطليق، الحضانة، النفقة، الإرث، الولاية — أمام قسم قضاء الأسرة وفق مدونة الأسرة (القانون 70.03)' },
  { code: '52xx', label: 'الأحداث — حماية الطفولة', category: 'family', details: 'الأطفال في وضعية صعبة، التدابير الحمائية، انتزاع الولاية — قسم الأحداث المدني، مستقل عن القسم الجنائي للأحداث (23xx)' },
  // Penal
  { code: '21xx', label: 'جنحي — موضوع', category: 'penal', details: 'الجرائم الجنحية العادية أمام القسم الجنحي (سجن شهر إلى 5 سنوات)' },
  { code: '22xx', label: 'جنحي — استئنافي', category: 'penal', details: 'استئناف الأحكام الجنحية أمام غرفة الاستئناف الجنائية' },
  { code: '23xx', label: 'أحداث — قضاء الأحداث الجنائي', category: 'penal', details: 'الجرائم المنسوبة للقاصرين — قسم الأحداث الزجري (مستقل عن 52xx المدني)' },
  { code: '24xx', label: 'تحقيق — قاضي التحقيق', category: 'penal', details: 'ملفات التحقيق الجنائي لدى قاضي التحقيق في الجنايات والجنح الخطيرة' },
  { code: '25xx', label: 'حوادث السير والشغل', category: 'penal', details: 'حوادث السير وحوادث الشغل ذات الطابع الجنائي (الغرامة + التعويض)' },
  { code: '26xx', label: 'جنح بسيطة — مخالفات', category: 'penal', details: 'المخالفات والجنح البسيطة التي لا تستوجب التحقيق' },
  { code: '31xx', label: 'شكايات مدنية', category: 'penal', details: 'الشكايات المودعة من طرف الأطراف المتضررة لدى النيابة العامة' },
  { code: '32xx', label: 'محاضر الضابطة القضائية', category: 'penal', details: 'المحاضر المحالة من الشرطة القضائية والدرك الملكي' },
  { code: '41xx', label: 'تنفيذ زجري', category: 'penal', details: 'تنفيذ الأحكام الجنائية — تنفيذ العقوبات السالبة للحرية' },
  { code: '61xx', label: 'تنفيذ مدني — حجز', category: 'civil', details: 'الحجز على المنقولات والمطلوبات لدى الغير' },
  { code: '62xx', label: 'تنفيذ مدني — بيع عقاري', category: 'civil', details: 'بيع العقار بالمزاد العلني في إطار تنفيذ الأحكام' },
  { code: '63xx', label: 'تبليغات مدنية', category: 'civil', details: 'تبليغ الإجراءات والوثائق القضائية للأطراف' },
  { code: '68xx', label: 'إنابات قضائية', category: 'civil', details: 'الإنابات القضائية المحلية والدولية' },
  // Commercial
  { code: '81xx', label: 'استعجالي تجاري — رئيس', category: 'commercial', details: 'الأمور الاستعجالية أمام رئيس المحكمة التجارية' },
  { code: '82xx', label: 'تجاري — موضوع', category: 'commercial', details: 'النزاعات التجارية العامة أمام هيئة الحكم' },
  { code: '83xx', label: 'صعوبات المقاولة', category: 'commercial', details: 'مساطر الإنقاذ والتسوية والتصفية القضائية' },
  { code: '84xx', label: 'تبليغات تجارية', category: 'commercial', details: 'تبليغ الإجراءات والوثائق في المادة التجارية' },
  { code: '85xx', label: 'تنفيذات تجارية', category: 'commercial', details: 'تنفيذ الأحكام التجارية والسندات التنفيذية' },
  // Administrative
  { code: '71xx', label: 'إداري — ابتدائي', category: 'administrative', details: 'الطعون الإدارية والتعويض أمام المحاكم الإدارية الابتدائية' },
  { code: '72xx', label: 'إداري — استئنافي', category: 'administrative', details: 'استئناف الأحكام الإدارية أمام محاكم الاستئناف الإدارية' },
  { code: '73xx', label: 'تبليغات إدارية', category: 'administrative', details: 'تبليغ الوثائق والإجراءات في القضايا الإدارية' },
  { code: '74xx', label: 'تنفيذ إداري', category: 'administrative', details: 'تنفيذ الأحكام الإدارية وأوامر الدفع الإدارية' },
  { code: '75xx', label: 'استعجالي إداري', category: 'administrative', details: 'وقف التنفيذ الإداري والإجراءات الاستعجالية الإدارية' },
];

const CATEGORY_CONFIG = {
  civil: { label: 'مدني', icon: Landmark, color: 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300', border: 'border-blue-200/50' },
  family: { label: 'قضاء الأسرة', icon: Users, color: 'bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300', border: 'border-pink-200/50' },
  penal: { label: 'زجري / جنائي', icon: Gavel, color: 'bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300', border: 'border-rose-200/50' },
  commercial: { label: 'تجاري', icon: Briefcase, color: 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300', border: 'border-amber-200/50' },
  administrative: { label: 'إداري', icon: ShieldCheck, color: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300', border: 'border-emerald-200/50' },
  land: { label: 'عقاري / تحفيظ', icon: Scale, color: 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300', border: 'border-violet-200/50' },
};

type CategoryKey = keyof typeof CATEGORY_CONFIG;

export default function CourtFileCodes() {
  const { t } = useLanguage();
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategoryKey | 'all'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_CODES.filter(c => {
      const matchCat = activeCategory === 'all' || c.category === activeCategory;
      const matchQ = !q || c.code.toLowerCase().includes(q) || c.label.toLowerCase().includes(q) || c.details.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [search, activeCategory]);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article', '@id': PAGE_URL,
        headline: 'رموز الملفات القضائية في المغرب — الدليل الشامل لأنواع الملفات',
        description: 'دليل متكامل لجميع رموز الملفات القضائية المغربية: المدنية (11xx-68xx)، الزجرية (21xx-41xx)، التجارية (81xx-85xx)، الإدارية (71xx-76xx).',
        url: PAGE_URL, inLanguage: 'ar',
        author: { '@type': 'Organization', name: 'نبراس - الخبير القانوني' },
        publisher: { '@type': 'Organization', name: 'نبراس - الخبير القانوني' },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL },
          { '@type': 'ListItem', position: 2, name: 'خريطة المحاكم', item: `${SITE_URL}/court-map` },
          { '@type': 'ListItem', position: 3, name: 'رموز الملفات القضائية', item: PAGE_URL },
        ],
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'ما معنى الرمز 51xx في الملفات القضائية؟',
            acceptedAnswer: { '@type': 'Answer', text: 'الرمز 51xx هو الرمز المعتمد حاليا لملفات قضاء الأسرة في المحاكم الابتدائية المغربية: الزواج والطلاق والخلع والحضانة والنفقة والإرث، وفق مدونة الأسرة (القانون 70.03). وقد حل محل الرمز القديم 14xx في أغلب المحاكم.' },
          },
          {
            '@type': 'Question',
            name: 'ما معنى الرمز 52xx في الملفات القضائية؟',
            acceptedAnswer: { '@type': 'Answer', text: 'الرمز 52xx خاص بملفات حماية الطفولة في القسم المدني للأحداث: الأطفال في وضعية صعبة والتدابير الحمائية وانتزاع الولاية. يختلف عن الرمز 23xx الخاص بقضاء الأحداث في الجانب الزجري (الجرائم).' },
          },
          {
            '@type': 'Question',
            name: 'ما معنى الرمز 14xx في الملفات القضائية؟',
            acceptedAnswer: { '@type': 'Answer', text: 'الرمز 14xx كان يستخدم تاريخيا لملفات الأحوال الشخصية (الزواج والطلاق والحضانة والنفقة والإرث). أغلب المحاكم الابتدائية المغربية انتقلت الآن إلى استخدام الرمز 51xx الخاص بقضاء الأسرة وفق مدونة الأسرة الحديثة.' },
          },
          {
            '@type': 'Question',
            name: 'ما الفرق بين رمز 1403 ورمز 1453 في الملفات العقارية؟',
            acceptedAnswer: { '@type': 'Answer', text: 'الرمز 1403 خاص بملفات طالب التحفيظ (المدعي في دعوى التحفيظ العقاري)، بينما الرمز 1453 خاص بالمتعرض على التحفيظ (المدعى عليه).' },
          },
        ],
      },
    ],
  };

  return (
    <CourtSubpageLayout
      activeSlug="رموز-الملفات-القضائية"
      breadcrumbs={[
        { label: 'خريطة المحاكم', href: '/court-map' },
        { label: 'رموز الملفات القضائية' },
      ]}
    >
      <Helmet>
        <title>رموز الملفات القضائية في المغرب — الدليل الشامل 2025 | نبراس - الخبير القانوني</title>
        <meta name="description" content="دليل متكامل ومحدث لجميع رموز الملفات القضائية المغربية: المدنية (11xx-17xx)، قضاء الأسرة (51xx-52xx)، الزجرية (21xx-41xx)، التجارية (81xx-85xx)، الإدارية (71xx-76xx)، العقاري (1403/1453). ابحث بسهولة عن رمز ملفك." />
        <meta name="keywords" content="رموز الملفات القضائية المغرب, رمز الملف القضائي, 1403 تحفيظ, 51xx قضاء الأسرة, 52xx الأحداث, 14xx أحوال شخصية, 82xx تجاري, 71xx إداري, أنواع الملفات القضائية, كتابة الضبط" />
        <link rel="canonical" href={PAGE_URL} />
        <meta property="og:type" content="article" />
        <meta property="og:title" content="رموز الملفات القضائية في المغرب — الدليل الشامل" />
        <meta property="og:description" content="دليل متكامل لجميع رموز الملفات القضائية المغربية: مدنية، زجرية، تجارية، إدارية وعقارية." />
        <meta property="og:url" content={PAGE_URL} />
        <meta property="og:locale" content="ar_MA" />
        <meta name="twitter:card" content="summary_large_image" />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      <section className="relative overflow-hidden bg-gradient-to-b from-legal-navy/[0.06] via-background to-background py-12 md:py-16">
        <div className="container mx-auto px-4 relative z-10 max-w-4xl">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
            <Badge className="bg-legal-gold/10 text-legal-gold border-legal-gold/25 text-xs">
              <Hash className="h-3 w-3 ml-1" /> دليل الترميز الوطني للملفات القضائية
            </Badge>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-extrabold text-foreground leading-tight">
              رموز الملفات القضائية<br />
              <span className="bg-gradient-to-l from-primary via-legal-gold to-legal-emerald bg-clip-text text-transparent text-2xl sm:text-3xl">
                افهم رقم ملفك القضائي
              </span>
            </h1>
            <p className="text-muted-foreground text-sm sm:text-base leading-relaxed max-w-2xl">
              يستخدم في المغرب نظام ترميز وطني موحد لتصنيف الملفات القضائية.
              يتكون الرمز من أربعة أرقام تدل على نوع القضية والجهة القضائية المختصة.
              فهم هذا النظام يساعدك على تحديد القسم المختص وإجراءات الإيداع الصحيحة.
            </p>
          </motion.div>
        </div>
      </section>

      <div className="container mx-auto px-4 max-w-4xl space-y-8 pb-8">
        {/* SEARCH AND FILTER */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder={t("ابحث برمز الملف أو اسم القضية...", "Rechercher par code ou nom d'affaire...")}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="ps-10"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {(['all', ...Object.keys(CATEGORY_CONFIG)] as (CategoryKey | 'all')[]).map(cat => {
              const isAll = cat === 'all';
              const cfg = isAll ? null : CATEGORY_CONFIG[cat as CategoryKey];
              return (
                <button
                  key={cat}
                  onClick={() => setActiveCategory(cat)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors border ${
                    activeCategory === cat
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-background text-muted-foreground border-border/40 hover:border-primary/30 hover:text-foreground'
                  }`}
                >
                  {isAll ? 'الكل' : cfg!.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* INFO BOX */}
        <Card className="border-primary/20 bg-primary/5">
          <CardContent className="p-4 flex gap-3">
            <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <div className="space-y-1 text-xs text-muted-foreground leading-relaxed">
              <p><strong className="text-foreground">كيف تقرأ رقم الملف؟</strong> رقم الملف يتكون من: <span className="font-mono text-primary" dir="ltr">رقم / رمز / سنة</span> — مثال: <span className="font-mono text-primary" dir="ltr">48/1403/2026</span></p>
              <p>الرمز <span className="font-mono text-primary">1403</span> يدل على نوع القضية (هنا: طالب التحفيظ العقاري). الرقم هو رقم الملف التسلسلي. السنة هي سنة التسجيل.</p>
            </div>
          </CardContent>
        </Card>

        {/* RESULTS */}
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">{filtered.length} رمز مطابق</p>
          {Object.entries(
            filtered.reduce<Record<string, CodeEntry[]>>((acc, c) => {
              if (!acc[c.category]) acc[c.category] = [];
              acc[c.category].push(c);
              return acc;
            }, {})
          ).map(([cat, codes]) => {
            const cfg = CATEGORY_CONFIG[cat as CategoryKey];
            const Icon = cfg.icon;
            return (
              <div key={cat} className="space-y-2">
                <h2 className="text-sm font-bold text-foreground flex items-center gap-2 pt-2">
                  <Icon className="h-4 w-4 text-primary" />{cfg.label}
                </h2>
                <div className="overflow-x-auto rounded-xl border border-border/40">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50">
                      <tr>
                        {['الرمز', 'نوع الملف', 'التفاصيل'].map(h => (
                          <th key={h} className="text-right p-3 font-bold text-foreground border-b border-border/40">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/20">
                      {codes.map((c, i) => (
                        <tr key={c.code} className={i % 2 === 0 ? '' : 'bg-muted/20'}>
                          <td className="p-3">
                            <Badge className={`font-mono text-[11px] ${cfg.color}`}>{c.code}</Badge>
                          </td>
                          <td className="p-3 text-foreground font-medium">{c.label}</td>
                          <td className="p-3 text-muted-foreground">{c.details}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })}
        </div>

        {/* HOW TO READ */}
        <section className="scroll-mt-20 pt-4 border-t border-border/20">
          <h2 className="text-xl font-bold text-foreground mb-4 flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" /> كيف تقرأ رقم الملف القضائي؟
          </h2>
          <div className="grid sm:grid-cols-3 gap-3">
            {[
              { title: 'الرقم التسلسلي', example: '48', desc: 'الترقيم التسلسلي للملف في السنة المعنية — يعطى عند التسجيل لدى كتابة الضبط' },
              { title: 'رمز النوع', example: '1403', desc: 'يحدد نوع القضية والقسم القضائي المختص (أنظر الجدول أعلاه)' },
              { title: 'سنة التسجيل', example: '2026', desc: 'السنة الميلادية لتسجيل الملف لدى المحكمة' },
            ].map(({ title, example, desc }) => (
              <div key={title} className="p-4 rounded-xl bg-card border border-border/40 space-y-2 text-center">
                <div className="font-mono text-2xl font-bold text-primary">{example}</div>
                <h3 className="text-xs font-bold text-foreground">{title}</h3>
                <p className="text-[11px] text-muted-foreground leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 p-3 rounded-xl bg-muted/30 text-center">
            <p className="text-xs text-muted-foreground">مثال على رقم ملف كامل: <span className="font-mono font-bold text-foreground" dir="ltr">48 / 1403 / 2026</span> — يقرأ ويعرض بالصيغة: <span className="font-mono font-bold text-primary" dir="ltr">2026/1403/48</span></p>
          </div>
        </section>

        <section className="border-t border-border/20 pt-8">
          <h2 className="text-sm font-bold text-foreground mb-4 flex items-center gap-2"><ArrowLeft className="h-4 w-4 text-primary" /> مواضيع ذات صلة</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            {COURT_MAP_SUBPAGES.filter(p => p.slug !== 'رموز-الملفات-القضائية').slice(0, 4).map(p => (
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
