import { Link } from 'react-router-dom';
import SEOHead from '@/components/SEOHead';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import { motion } from 'framer-motion';
import {
  Scale, Shield, Target, Eye, BookOpen, Users, Gavel,
  Landmark, Award, Globe, ArrowLeft, ArrowRight, ShieldCheck
} from 'lucide-react';
import TeamSection from '@/components/TeamSection';
import { useLanguage } from '@/context/LanguageContext';

const About = () => {
  const { t, lang } = useLanguage();

  const timeline = [
    {
      year: '2024',
      title: t('انطلاق مبادرة التوثيق الفقهي', 'Lancement de l\'Initiative Doctrinale'),
      desc: t('تأسيس منصة نبراس كمرجع مستقل لتبسيط وتوثيق نصوص القانون المغربي وحماية حقوق الدفاع.', 'Fondation de NIBRAS en tant que recueil indépendant pour vulgariser et sécuriser le droit marocain.'),
      icon: Landmark,
    },
    {
      year: '2025',
      title: t('فهرسة قرارات محكمة النقض', 'Indexation des Arrêts de Cassation'),
      desc: t('تجميع وتصنيف أكثر من 200 مقال مرجعي وتحليل فقهي لقرارات الغرف المدنية والتجارية والاجتماعية.', 'Structuration de plus de 200 articles doctrinaux et analyses d\'arrêts des chambres spécialisées.'),
      icon: BookOpen,
    },
    {
      year: '2025',
      title: t('إطلاق محرك الاستشارة والذكاء القانوني', 'Moteur d\'Intelligence Juridique'),
      desc: t('تطوير مستشار ذكي يستند مباشرة إلى فصول القوانين النافذة ومستخرجات الجريدة الرسمية.', 'Déploiement d\'un assistant de recherche appuyé strictement sur les textes promulgués.'),
      icon: Scale,
    },
    {
      year: '2026',
      title: t('المنظومة الرقمية الشاملة للمحامين', 'Plateforme Intégrée des Cabinets'),
      desc: t('تكامل حاسبة الرسوم القضائية، خرائط المحاكم الوطنية، ومولدات المذكرات ونماذج المقالات.', 'Intégration du calculateur de taxes, de la carte judiciaire et du générateur d\'actes de procédure.'),
      icon: Globe,
    },
  ];

  const values = [
    {
      icon: Target,
      title: t('الدقة التشريعية', 'Précision Législative'),
      desc: t('كل معلومة مؤصلة بنص الفصل القانوني ورقم الجريدة الرسمية وتاريخ السريان.', 'Chaque donnée est référencée à l\'article de loi et au Bulletin Officiel.'),
    },
    {
      icon: Shield,
      title: t('النزاهة الأكاديمية', 'Intégrité Académique'),
      desc: t('نلتزم بالحياد المهني والموضوعية العلمية في استعراض الاتجاهات القضائية.', 'Engagement de neutralité et de rigueur scientifique dans l\'analyse des recours.'),
    },
    {
      icon: Eye,
      title: t('شفافية المصادر', 'Transparence des Sources'),
      desc: t('نورد دائما أرقام الملفات وتواريخ القرارات الصادرة عن محاكم الموضوع ومحكمة النقض.', 'Citations systématiques des numéros de pourvois et arrêts de principe.'),
    },
    {
      icon: Users,
      title: t('الوضوح الإجرائي', 'Clarté Opérationnelle'),
      desc: t('بيان المساطر والآجال القانونية بلغة رصينة ومفهومة لكافة المتقاضين وهيئات الدفاع.', 'Explication méthodique des voies de recours et délais pour tous les justiciables.'),
    },
  ];

  return (
    <>
      <SEOHead
        title={lang === 'ar' ? 'من نحن — نبراس المنصة القانونية للمملكة المغربية' : 'À propos — NIBRAS Plateforme Juridique Marocaine'}
        description={lang === 'ar' ? 'تعرف على هيئة تحرير نبراس ومبادرة توثيق وتيسير المنظومة القانونية المغربية تحت إشراف متخصصين في القضاء والقانون.' : "Découvrez le comité de rédaction de NIBRAS et notre mission d'unification et d'accessibilité du droit marocain."}
        path="/about"
      />

      <div className="min-h-screen bg-[#F6F4EF] dark:bg-[#121416] text-[#16191D] dark:text-[#ECEEF3] pt-6 md:pt-10">
        <div className="max-w-7xl mx-auto px-4 md:px-8 mb-6">
          <AutoBreadcrumb />
        </div>

        {/* Hero Section */}
        <section className="border-b border-[#E3DFD6] dark:border-[#2A2E33] pb-16 md:pb-24">
          <div className="max-w-7xl mx-auto px-4 md:px-8">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
              
              <div className="lg:col-span-7 space-y-6">
                <div className="inline-flex items-center gap-2 text-xs text-[#A47E35] font-semibold font-tabular">
                  <span className="w-4 h-[1px] bg-[#A47E35]"></span>
                  <span>{t('المشروع والرؤية المؤسساتية', 'Mission & Engagement')}</span>
                </div>

                <h1 className="font-naskh text-3xl sm:text-4xl md:text-5xl font-bold text-[#16191D] dark:text-[#ECEEF3] leading-[1.25]">
                  {t('نوثق القانون المغربي', 'Nous Documentons le Droit Marocain')}
                  <br />
                  <span className="text-[#1F5A4E] dark:text-[#98D2C3]">
                    {t('بأعلى درجات الرصانة والمسؤولية.', 'avec la plus haute exigence de rigueur.')}
                  </span>
                </h1>

                <p className="text-[16px] text-[#5B6169] dark:text-[#8A929B] leading-[1.8] max-w-2xl font-tabular">
                  {t(
                    'نبراس هي منصة إرشاد واجتهاد قضائي مغربي أسست لتكون جسرا موثوقا بين النصوص التشريعية والواقع العملي في محاكم المملكة. نهدف لحماية حقوق الدفاع، وضبط حساب الرسوم والمصاريف، وتيسير فهم مساطر التقاضي للمتقاضي وللمحامي على حد سواء.',
                    'NIBRAS est une plateforme marocaine de doctrine et de pratique judiciaire conçue pour offrir un pont rigoureux entre la législation et la réalité des tribunaux du Royaume.'
                  )}
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2 font-tabular">
                  <div className="flex items-center gap-2 text-xs text-[#1F5A4E] dark:text-[#98D2C3] font-medium bg-white dark:bg-[#1A1D20] px-3 py-1.5 rounded-[4px] border border-[#E3DFD6] dark:border-[#2A2E33]">
                    <ShieldCheck className="w-4 h-4 text-[#3D7A55]" />
                    <span>{t('إشراف مهني معتمد', 'Supervision Professionnelle Agréée')}</span>
                  </div>
                  <div className="text-xs text-[#5B6169] dark:text-[#8A929B]">
                    {t('الدار البيضاء • الرباط • المملكة المغربية', 'Casablanca • Rabat • Royaume du Maroc')}
                  </div>
                </div>
              </div>

              {/* Architectural Court Photograph */}
              <div className="lg:col-span-5 flex justify-center">
                <div className="relative w-full max-w-[420px]">
                  <div className="absolute -inset-2 border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[12px] pointer-events-none hidden sm:block"></div>
                  <div className="relative rounded-[10px] border border-[#E3DFD6] dark:border-[#2A2E33] overflow-hidden bg-white shadow-sm">
                    <img
                      src="/images/arch-moroccan.png"
                      alt="مدخل المحكمة والعدالة المغربية — عمارة أندلسية مغربية عريقة"
                      className="w-full h-[460px] object-cover object-center"
                      style={{ filter: 'contrast(1.05) saturate(0.95)' }}
                    />
                    <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-[#16191D]/95 via-[#16191D]/60 to-transparent p-5 text-white">
                      <div className="text-xs text-[#A47E35] font-semibold mb-1 font-tabular">
                        {t('المحكمة الابتدائية المدنية • الدار البيضاء', 'Tribunal de Première Instance Civile')}
                      </div>
                      <div className="text-[12px] text-[#E3DFD6] font-tabular">
                        {t('العدل أساس الملك • التزام دستوري راسخ', 'La justice est le fondement du pouvoir')}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </section>

        {/* Timeline */}
        <section className="py-16 md:py-24 border-b border-[#E3DFD6] dark:border-[#2A2E33] bg-white dark:bg-[#1A1D20]">
          <div className="max-w-4xl mx-auto px-4 md:px-8">
            <div className="text-center mb-14 space-y-2">
              <span className="text-xs text-[#A47E35] font-semibold font-tabular">
                {t('محطات التطور', 'Historique & Jalons')}
              </span>
              <h2 className="font-naskh text-3xl font-bold text-[#16191D] dark:text-[#ECEEF3]">
                {t('مسار بناء المرجع القانوني', 'Le Parcours de Fondation')}
              </h2>
            </div>

            <div className="space-y-6">
              {timeline.map((item, i) => (
                <div
                  key={i}
                  className="flex flex-col sm:flex-row items-start gap-4 p-6 rounded-[10px] border border-[#E3DFD6] dark:border-[#2A2E33] bg-[#F6F4EF] dark:bg-[#121416]"
                >
                  <div className="w-12 h-12 rounded-[6px] bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center text-[#1F5A4E] dark:text-[#98D2C3] shrink-0 font-tabular font-bold text-sm">
                    {item.year}
                  </div>
                  <div className="flex-1">
                    <h3 className="font-naskh text-lg font-bold text-[#16191D] dark:text-[#ECEEF3] mb-1">
                      {item.title}
                    </h3>
                    <p className="text-[14px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Values */}
        <section className="py-16 md:py-24 border-b border-[#E3DFD6] dark:border-[#2A2E33]">
          <div className="max-w-7xl mx-auto px-4 md:px-8">
            <div className="text-center mb-14 space-y-2">
              <span className="text-xs text-[#A47E35] font-semibold font-tabular">
                {t('المبادئ الحاكمة', 'Principes Fondateurs')}
              </span>
              <h2 className="font-naskh text-3xl font-bold text-[#16191D] dark:text-[#ECEEF3]">
                {t('ميثاق الالتزام والنزاهة المهنية', 'Charte d\'Engagement Déontologique')}
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {values.map((v, i) => (
                <div
                  key={i}
                  className="bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[10px] p-6 space-y-3 shadow-sm hover:border-[#1F5A4E] transition-colors"
                >
                  <div className="w-9 h-9 rounded-[6px] bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center text-[#1F5A4E] dark:text-[#98D2C3]">
                    <v.icon className="w-4 h-4" />
                  </div>
                  <h3 className="font-naskh font-bold text-[#16191D] dark:text-[#ECEEF3] text-base">
                    {v.title}
                  </h3>
                  <p className="text-[13px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed">
                    {v.desc}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Committee & Founder Team */}
        <TeamSection variant="compact" />

        {/* Bottom Institutional Link */}
        <section className="py-14 text-center bg-white dark:bg-[#1A1D20]">
          <div className="max-w-2xl mx-auto px-4 space-y-4">
            <h3 className="font-naskh text-2xl font-bold text-[#16191D] dark:text-[#ECEEF3]">
              {t('هل تود استشارة هيئة التحرير أو طرح تساؤل مسطري؟', 'Une question procédurale ou besoin d\'une orientation ?')}
            </h3>
            <p className="text-[14px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed">
              {t(
                'فريقنا ومستشارنا القانوني الذكي في خدمتكم للبحث في نصوص الفصول وقرارات محكمة النقض.',
                'Notre équipe et l\'assistant sont à votre disposition pour analyser vos points de droit.'
              )}
            </p>
            <div className="pt-2">
              <Link
                to="/ai-consultation"
                className="inline-flex items-center gap-2 bg-[#1F5A4E] hover:bg-[#17473D] text-white px-6 py-3 rounded-[6px] text-sm font-medium transition-colors"
              >
                <span>{t('اطرح استشارتك الآن', 'Accéder au Moteur de Recherche')}</span>
                {lang === 'ar' ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
              </Link>
            </div>
          </div>
        </section>

      </div>
    </>
  );
};

export default About;
