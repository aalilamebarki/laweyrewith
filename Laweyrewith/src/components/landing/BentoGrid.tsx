import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Gavel, Newspaper, ScrollText, Landmark, ShieldCheck, ArrowLeft, ArrowRight } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const BentoGrid = () => {
  const { t, lang } = useLanguage();

  const bentoItems = [
    {
      title: t('قرارات واجتهادات محكمة النقض', 'Arrêts de la Cour de Cassation'),
      subtitle: t('غرفة الأحوال الشخصية، المدنية، والتجارية', 'Chambres Civile, Commerciale & Statut Personnel'),
      desc: t('مستخرجات مبادئ الأحكام الصادرة عن محكمة النقض بالرباط مع أرقام القرارات وتواريخ النشر.', 'Sommaires de jurisprudence de la Cour de Cassation avec numérotation officielle et dates.'),
      icon: Gavel,
      refTag: 'CASS-JURIS-2026',
      link: '/court-map',
      span: 'lg:col-span-8',
    },
    {
      title: t('نصوص الجريدة الرسمية المحينة', 'Bulletin Officiel du Royaume'),
      subtitle: t('الظهائر الشريفة والمراسيم التنفيذية', 'Dahirs Royaux & Décrets'),
      desc: t('رصد فوري لآخر القوانين الصادرة في الجريدة الرسمية للمملكة المغربية.', 'Veille réglementaire et textes publiés au Bulletin Officiel.'),
      icon: Newspaper,
      refTag: 'B.O. MAROC',
      link: '/blog',
      span: 'lg:col-span-4',
    },
    {
      title: t('الدليل العملي للمساطر والآجال', 'Guide Procédural & Délais'),
      subtitle: t('حساب مواعيد الطعن والاستئناف بدقة', 'Sécurisation des Délais de Recours'),
      desc: t('جداول دقيقة لآجال الاستئناف، النقض، والأوامر الاستعجالية وفق قانون المسطرة المدنية.', 'Tableaux des délais impératifs d\'appel, pourvoi et mesures conservatoires.'),
      icon: ScrollText,
      refTag: 'CPC-ART-134',
      link: '/blog',
      span: 'lg:col-span-4',
    },
    {
      title: t('حاسبة الرسوم والمصاريف القضائية', 'Taxes Judiciaires & Dépens'),
      subtitle: t('تطبيق جدول الرسوم القضائية المغربية', 'Barème Légal des Taxes'),
      desc: t('حساب تلقائي للرسم القضائي النسبي والثابت، وصندوق التكافل، ومصاريف الخبرة.', 'Simulation des taxes de plaidoirie, taxes proportionnelles et droits de greffe.'),
      icon: Landmark,
      refTag: 'TARIF-JUD-MA',
      link: '/legal-fee-calculator',
      span: 'lg:col-span-4',
    },
    {
      title: t('الاستشارة الذكية الموثقة', 'Intelligence Juridique Sourcée'),
      subtitle: t('إجابات معللة بفصول القانون والاجتهاد', 'Doctrine et Textes à l\'Appui'),
      desc: t('مستشار قانوني مدرب على التشريع المغربي يمنحك استنتاجات مدعومة بأرقام المواد.', 'Moteur de recherche doctrinal répondant avec rigueur et références aux articles de loi.'),
      icon: ShieldCheck,
      refTag: 'AI-LEGAL-ENGINE',
      link: '/ai-consultation',
      span: 'lg:col-span-4',
    },
  ];

  return (
    <section className="py-16 md:py-24 bg-[#F6F4EF] dark:bg-[#121416] border-b border-[#E3DFD6] dark:border-[#2A2E33]">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 pb-6 border-b border-[#E3DFD6] dark:border-[#2A2E33] gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs text-[#A47E35] font-semibold mb-2 font-tabular">
              <span className="w-4 h-[1px] bg-[#A47E35]"></span>
              <span>{t('المصادر الرسمية المعتمدة', 'Sources & Documentation')}</span>
            </div>
            <h2 className="font-naskh text-3xl md:text-4xl font-bold text-[#16191D] dark:text-[#ECEEF3]">
              {t('ركائز البنية التشريعية والاجتهادية', 'Piliers de la Doctrine et Jurisprudence')}
            </h2>
          </div>
          <p className="text-[14px] text-[#5B6169] dark:text-[#8A929B] max-w-md leading-relaxed font-tabular">
            {t(
              'بيانات قانونية مفهرسة وفق أعلى معايير التوثيق الأكاديمي والممارسة القضائية.',
              'Données juridiques structurées répondant aux standards d\'indexation judiciaire et doctrinale.'
            )}
          </p>
        </div>

        {/* Bento Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {bentoItems.map((item, idx) => (
            <div key={idx} className={item.span}>
              <Link
                to={item.link}
                className="group flex flex-col justify-between h-full bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[10px] p-6 md:p-8 hover:border-[#1F5A4E] dark:hover:border-[#98D2C3] transition-all shadow-[0_2px_8px_-2px_rgba(22,25,29,0.04)]"
              >
                <div>
                  <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#E3DFD6] dark:border-[#2A2E33]">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-[6px] bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center text-[#1F5A4E] dark:text-[#98D2C3] group-hover:bg-[#1F5A4E] group-hover:text-white transition-colors">
                        <item.icon className="w-4 h-4" />
                      </div>
                      <span className="font-mono text-[11px] text-[#5B6169] dark:text-[#8A929B] tracking-wider uppercase font-tabular">
                        {item.refTag}
                      </span>
                    </div>
                    {lang === 'ar' ? (
                      <ArrowLeft className="w-4 h-4 text-[#5B6169] group-hover:text-[#1F5A4E] dark:group-hover:text-[#98D2C3] group-hover:-translate-x-1 transition-all" />
                    ) : (
                      <ArrowRight className="w-4 h-4 text-[#5B6169] group-hover:text-[#1F5A4E] dark:group-hover:text-[#98D2C3] group-hover:translate-x-1 transition-all" />
                    )}
                  </div>

                  <h3 className="font-naskh text-xl md:text-2xl font-bold text-[#16191D] dark:text-[#ECEEF3] mb-1 group-hover:text-[#1F5A4E] dark:group-hover:text-[#98D2C3] transition-colors">
                    {item.title}
                  </h3>
                  
                  <div className="text-xs text-[#A47E35] font-medium mb-3 font-tabular">
                    {item.subtitle}
                  </div>

                  <p className="text-[13px] md:text-[14px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed">
                    {item.desc}
                  </p>
                </div>

                <div className="pt-4 mt-4 border-t border-[#E3DFD6]/70 dark:border-[#2A2E33]/70 flex items-center justify-between text-xs text-[#5B6169] dark:text-[#8A929B] font-tabular">
                  <span>{t('الاطلاع على التفاصيل والوثائق', 'Consulter la ressource')}</span>
                  <span className="text-[#1F5A4E] dark:text-[#98D2C3] font-semibold">←</span>
                </div>
              </Link>
            </div>
          ))}
        </div>

      </div>
    </section>
  );
};

export default BentoGrid;
