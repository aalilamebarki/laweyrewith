import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, HeartHandshake, Siren, ScrollText, Landmark, Globe, Briefcase } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const DomainsSection = () => {
  const { t, lang } = useLanguage();

  const legalDomains = [
    {
      icon: ScrollText,
      code: 'DOC-CIVIL',
      title: t('قانون الالتزامات والعقود', 'Droit Civil & Obligations'),
      description: t('العقود، المسؤولية المدنية، التعويضات، وآجال التقادم وفق ق.ل.ع.', 'Contrats, obligations, responsabilité civile et délais de prescription.'),
      articles: 52,
    },
    {
      icon: HeartHandshake,
      code: 'DOC-FAM',
      title: t('مدونة الأسرة المغربية', 'Code de la Famille'),
      description: t('الزواج، مسطرة التطليق، الحضانة، مستحقات النفقة، وتوزيع الإرث الشرعي.', 'Mariage, divorce judiciaire, garde d\'enfants, pensions et dévolution successorale.'),
      articles: 45,
    },
    {
      icon: Briefcase,
      code: 'DOC-COMM',
      title: t('القانون التجاري والشركات', 'Droit Commercial & Sociétés'),
      description: t('تأسيس الشركات، نزاعات الشركاء، مسطرة الأمر بالأداء، ومعالجة صعوبات المقاولة.', 'Sociétés, injonction de payer, contentieux commercial et difficultés d\'entreprises.'),
      articles: 31,
    },
    {
      icon: Landmark,
      code: 'DOC-IMMOB',
      title: t('التحفيظ العقاري والحقوق العينية', 'Immatriculation Foncière & Réel'),
      description: t('إجراءات التحفيظ، مطالب التحفيظ، التقييد الاحتياطي، ودعاوى استحقاق العقار.', 'Immatriculation foncière, prénotations conservatoires et litiges immobiliers.'),
      articles: 28,
    },
    {
      icon: Siren,
      code: 'DOC-PENAL',
      title: t('المسطرة الجنائية وحقوق الدفاع', 'Procédure Pénale & Défense'),
      description: t('إجراءات الحراسة النظرية، التحقيق الإعدادي، ضمانات المحاكمة العادلة والطعون.', 'Garde à vue, instruction préparatoire, garanties de défense et pourvois.'),
      articles: 38,
    },
    {
      icon: Globe,
      code: 'DOC-ADMIN',
      title: t('القضاء الإداري والصفقات', 'Contentieux Administratif'),
      description: t('دعاوى الإلغاء لتجاوز السلطة، نزاعات الصفقات العمومية، والمسؤولية الإدارية.', 'Recours pour excès de pouvoir, marchés publics et contentieux administratif.'),
      articles: 22,
    },
  ];

  return (
    <section className="py-16 md:py-24 bg-[#F6F4EF] dark:bg-[#121416] border-b border-[#E3DFD6] dark:border-[#2A2E33]">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        
        {/* Editorial Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-12 pb-6 border-b border-[#E3DFD6] dark:border-[#2A2E33] gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs text-[#A47E35] font-medium mb-2 font-tabular">
              <span className="w-4 h-[1px] bg-[#A47E35]"></span>
              <span>{t('فروع التشريع والاجتهاد', 'Branches Juridiques & Jurisprudence')}</span>
            </div>
            <h2 className="font-naskh text-3xl md:text-4xl font-bold text-[#16191D] dark:text-[#ECEEF3]">
              {t('منظومة الفقه والتشريع المتخصص', 'Doctrine et Textes Législatifs')}
            </h2>
          </div>
          <p className="text-[14px] text-[#5B6169] dark:text-[#8A929B] max-w-md leading-relaxed font-tabular">
            {t(
              'تحليلات معمقة ونصوص محينة مطابقة لمقتضيات الجريدة الرسمية وقرارات محكمة النقض.',
              'Analyses rigoureuses et textes à jour conformes au Bulletin Officiel et arrêts de Cassation.'
            )}
          </p>
        </div>

        {/* Archival Domain Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {legalDomains.map((domain, i) => (
            <motion.div
              key={i}
              whileHover={{ y: -2 }}
              transition={{ duration: 0.2 }}
            >
              <Link
                to={`/blog?q=${encodeURIComponent(domain.title)}`}
                className="group block h-full bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[10px] p-6 hover:border-[#1F5A4E] dark:hover:border-[#98D2C3] transition-all shadow-[0_2px_8px_-2px_rgba(22,25,29,0.04)]"
              >
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-[#E3DFD6] dark:border-[#2A2E33]">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-[6px] bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center text-[#1F5A4E] dark:text-[#98D2C3] group-hover:bg-[#1F5A4E] group-hover:text-white transition-colors">
                      <domain.icon className="w-4 h-4" />
                    </div>
                    <span className="font-mono text-[11px] text-[#5B6169] dark:text-[#8A929B] tracking-wider uppercase font-tabular">
                      {domain.code}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-[#1F5A4E] dark:text-[#98D2C3] bg-[#F0F6F2] dark:bg-[#1F5A4E]/20 px-2 py-0.5 rounded-[4px] border border-[#3D7A55]/20 font-tabular">
                    {domain.articles} {t('مرجعا', 'textes')}
                  </span>
                </div>

                <h3 className="font-naskh text-lg font-bold text-[#16191D] dark:text-[#ECEEF3] mb-2 group-hover:text-[#1F5A4E] dark:group-hover:text-[#98D2C3] transition-colors">
                  {domain.title}
                </h3>

                <p className="text-[13px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed mb-4">
                  {domain.description}
                </p>

                <div className="flex items-center gap-1.5 text-xs text-[#1F5A4E] dark:text-[#98D2C3] font-medium pt-2 border-t border-[#E3DFD6]/60 dark:border-[#2A2E33]/60">
                  <span>{t('تصفح المقالات والقرارات', 'Consulter la doctrine')}</span>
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

export default DomainsSection;
