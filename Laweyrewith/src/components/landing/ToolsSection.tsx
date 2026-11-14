import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Calculator, Scale, FileText, Bot, ArrowLeft, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const ToolsSection = () => {
  const { t, lang } = useLanguage();

  const legalTools = [
    {
      icon: Calculator,
      code: 'TAX-CALC',
      title: t('حاسبة الرسوم ومصاريف الدعوى', 'Calculateur des Taxes Judiciaires'),
      description: t(
        'حساب دقيق وشامل للرسم القضائي، صندوق التكافل، ومصاريف التبليغ والتنفيذ وفق جدول المصاريف القضائية.',
        'Calcul automatisé de la taxe judiciaire, taxe de plaidoirie et frais de notification/exécution.'
      ),
      link: '/legal-fee-calculator',
      badge: t('محين 2026', 'À jour'),
      features: [
        t('المحاكم الابتدائية والتجارية', '1ère Instance & Commercial'),
        t('استئناف وقضايا النقض', 'Cour d\'Appel & Cassation'),
      ],
    },
    {
      icon: Scale,
      code: 'DOSSIER-TRACK',
      title: t('تتبع مآل الملفات والجلسات', 'Suivi de Procédure & Séances'),
      description: t(
        'الاطلاع الفوري على منطوق الأحكام، تواريخ المداولة، وإجراءات الخبرة والتبليغ المسجلة بمحاكم المملكة.',
        'Consultation directe du dispositif des jugements, dates d\'audiences et mesures d\'instruction.'
      ),
      link: '/case-tracker',
      badge: t('مباشر', 'Direct'),
      features: [
        t('ربط مباشر مع سجل المحاكم', 'Registre judiciaire'),
        t('إشعارات الآجال والطعن', 'Alertes délais de recours'),
      ],
    },
    {
      icon: FileText,
      code: 'ACT-GEN',
      title: t('مركز نماذج المقالات والمذكرات', 'Générateur d\'Actes & Modèles'),
      description: t(
        'صياغة نظامية لمقالات افتتاح الدعوى، المذكرات الجوابية، والمحاضر الموثقة طبقا للمسطرة المدنية.',
        'Modèles normés d\'assignations, mémoires en réponse et requêtes conformes au CPC marocain.'
      ),
      link: '/documents',
      badge: t('معياري', 'Standard'),
      features: [
        t('صيغ قانونية معتمدة', 'Formules juridiques certifiées'),
        t('تصدير فوري PDF/DOCX', 'Export immédiat'),
      ],
    },
    {
      icon: Bot,
      code: 'JURIS-AI',
      title: t('المستشار القانوني بالذكاء الاصطناعي', 'Assistant d\'Intelligence Juridique'),
      description: t(
        'استشارات قانونية فورية مدعومة بنصوص المواد القانونية ومطابقة لقرارات الغرف بمحكمة النقض.',
        'Assistance immédiate appuyée par les articles de lois et arrêts des chambres de Cassation.'
      ),
      link: '/ai-consultation',
      badge: t('موثق بالمراجع', 'Sourcé'),
      features: [
        t('استدلال بفصول القانون', 'Citations légales strictes'),
        t('اجتهادات محكمة النقض', 'Arrêts de Cassation récents'),
      ],
    },
  ];

  return (
    <section className="py-16 md:py-24 bg-white dark:bg-[#1A1D20] border-b border-[#E3DFD6] dark:border-[#2A2E33]">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 pb-6 border-b border-[#E3DFD6] dark:border-[#2A2E33] gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs text-[#1F5A4E] dark:text-[#98D2C3] font-semibold mb-2 font-tabular">
              <span className="w-2 h-2 rounded-full bg-[#1F5A4E] dark:bg-[#98D2C3]"></span>
              <span>{t('أدوات العمل الإجرائي الميداني', 'Outils Pratiques & Procéduraux')}</span>
            </div>
            <h2 className="font-naskh text-3xl md:text-4xl font-bold text-[#16191D] dark:text-[#ECEEF3]">
              {t('منظومة الأدوات المسطرية والحسابية', 'Outils Pratiques et Calculs Judiciaires')}
            </h2>
          </div>
          <p className="text-[14px] text-[#5B6169] dark:text-[#8A929B] max-w-md leading-relaxed font-tabular">
            {t(
              'صممت لتقليص أخطاء حساب الرسوم وضبط الآجال القانونية وإعداد المقالات القضائية بسرعة ودقة متناهية.',
              'Conçus pour éliminer les erreurs de calcul de taxes, sécuriser les délais de recours et standardiser les actes.'
            )}
          </p>
        </div>

        {/* 4 Tools Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {legalTools.map((tool, i) => (
            <motion.div
              key={i}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.2 }}
            >
              <Link
                to={tool.link}
                className="group flex flex-col justify-between h-full bg-[#F6F4EF] dark:bg-[#121416] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[10px] p-6 md:p-7 hover:border-[#1F5A4E] dark:hover:border-[#98D2C3] transition-all shadow-sm"
              >
                <div>
                  <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#E3DFD6] dark:border-[#2A2E33]">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-[6px] bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center text-[#1F5A4E] dark:text-[#98D2C3] group-hover:bg-[#1F5A4E] group-hover:text-white transition-colors">
                        <tool.icon className="w-5 h-5" />
                      </div>
                      <span className="font-mono text-[11px] text-[#5B6169] dark:text-[#8A929B] tracking-wider uppercase font-tabular">
                        {tool.code}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-[#A47E35] bg-[#FBF6EE] dark:bg-[#A47E35]/15 px-2.5 py-0.5 rounded-[4px] border border-[#A47E35]/30 font-tabular">
                      {tool.badge}
                    </span>
                  </div>

                  <h3 className="font-naskh text-xl font-bold text-[#16191D] dark:text-[#ECEEF3] mb-2 group-hover:text-[#1F5A4E] dark:group-hover:text-[#98D2C3] transition-colors">
                    {tool.title}
                  </h3>

                  <p className="text-[13px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed mb-5">
                    {tool.description}
                  </p>

                  <div className="space-y-1.5 mb-6">
                    {tool.features.map((feat, fIdx) => (
                      <div key={fIdx} className="flex items-center gap-2 text-xs text-[#16191D] dark:text-[#ECEEF3] font-tabular">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#3D7A55]" />
                        <span>{feat}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#E3DFD6] dark:border-[#2A2E33] text-xs font-medium text-[#1F5A4E] dark:text-[#98D2C3]">
                  <span>{t('فتح الأداة وتطبيق الحساب', 'Accéder à l\'outil')}</span>
                  {lang === 'ar' ? (
                    <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-1" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1" />
                  )}
                </div>
              </Link>
            </motion.div>
          ))}
        </div>

      </div>
    </section>
  );
};

export default ToolsSection;
