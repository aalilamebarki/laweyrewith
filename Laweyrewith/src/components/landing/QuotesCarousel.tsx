import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Quote, ChevronLeft, ChevronRight, Scale } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const QuotesCarousel = () => {
  const [active, setActive] = useState(0);
  const { t, lang } = useLanguage();

  const legalMaxims = [
    {
      text: t('العدل أساس الملك، وضمان استقرار المعاملات بين الناس.', 'La justice est le fondement de la souveraineté et le garant des transactions.'),
      author: t('قاعدة فقهية دستورية متواترة', 'Maxime de Droit Constitutionnel'),
      source: t('أصول القضاء المغربي', 'Jurisprudence Fondamentale'),
      code: 'MAXIM-01',
    },
    {
      text: t('الأصل في الأمور براءة الذمة، والمدعي هو الملزم بإثبات ما يخالف الأصل.', 'La liberté d\'obligation est la règle; la preuve incombe à celui qui allègue le contraire.'),
      author: t('الفصل 399 من ظهير الالتزامات والعقود', 'Article 399 du Dahir des Obligations et Contrats'),
      source: t('قانون الالتزامات والعقود المغربي', 'Code des Obligations et des Contrats'),
      code: 'DOC-ART-399',
    },
    {
      text: t('لا جريمة ولا عقوبة إلا بنص قانوني سابق وصريح، والشك يفسر دائما لصالح المتهم.', 'Nulle infraction, nulle peine sans loi antérieure; le doute profite toujours à l\'accusé.'),
      author: t('مبدأ الشرعية الجنائية • الفصل 3 من القانون الجنائي', 'Principe de Légalité • Article 3 du Code Pénal'),
      source: t('القانون الجنائي المغربي', 'Code Pénal Marocain'),
      code: 'CP-ART-03',
    },
    {
      text: t('حق الدفاع حق مقدس ومضمون في سائر مراحل الخصومة القضائية.', 'Les droits de la défense sont sacrés et garantis à toutes les phases du procès.'),
      author: t('الفصل 120 من الدستور المغربي', 'Article 120 de la Constitution Marocaine'),
      source: t('دستور المملكة المغربية', 'Constitution du Royaume du Maroc'),
      code: 'CONST-120',
    },
  ];

  useEffect(() => {
    const timer = setInterval(() => {
      setActive((prev) => (prev + 1) % legalMaxims.length);
    }, 7000);
    return () => clearInterval(timer);
  }, [legalMaxims.length]);

  const current = legalMaxims[active];

  return (
    <section className="py-14 md:py-20 bg-[#F6F4EF] dark:bg-[#121416] border-b border-[#E3DFD6] dark:border-[#2A2E33]">
      <div className="max-w-4xl mx-auto px-4 md:px-8">
        
        {/* Header Tag */}
        <div className="text-center mb-8">
          <span className="inline-flex items-center gap-1.5 text-xs text-[#A47E35] font-semibold font-tabular">
            <Scale className="w-3.5 h-3.5 text-[#A47E35]" />
            <span>{t('القواعد الفقهية الكبرى والمبادئ الدستورية', 'Maximes & Principes Fondamentaux')}</span>
          </span>
        </div>

        {/* Quote Card */}
        <div className="relative bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[10px] p-8 md:p-12 shadow-sm">
          
          {/* Top Info Bar */}
          <div className="flex items-center justify-between pb-4 mb-6 border-b border-[#E3DFD6] dark:border-[#2A2E33] text-xs font-tabular">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#1F5A4E]"></span>
              <span className="font-mono text-[#5B6169] dark:text-[#8A929B] uppercase">{current.code}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => setActive((prev) => (prev - 1 + legalMaxims.length) % legalMaxims.length)}
                className="w-7 h-7 rounded-[4px] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center hover:bg-[#F6F4EF] text-[#5B6169]"
                aria-label="Previous"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <span className="text-[#5B6169] px-1 text-[11px] font-mono">
                {active + 1} / {legalMaxims.length}
              </span>
              <button
                onClick={() => setActive((prev) => (prev + 1) % legalMaxims.length)}
                className="w-7 h-7 rounded-[4px] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center hover:bg-[#F6F4EF] text-[#5B6169]"
                aria-label="Next"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>
          </div>

          <AnimatePresence mode="wait">
            <motion.div
              key={active}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3 }}
              className="space-y-6"
            >
              <div className="statutory-article">
                <blockquote className="font-naskh text-xl sm:text-2xl md:text-3xl font-bold text-[#16191D] dark:text-[#ECEEF3] leading-[1.6]">
                  « {current.text} »
                </blockquote>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-4 border-t border-[#E3DFD6]/70 dark:border-[#2A2E33]/70 font-tabular text-xs">
                <div>
                  <div className="font-bold text-[#1F5A4E] dark:text-[#98D2C3] text-[13px]">
                    {current.author}
                  </div>
                  <div className="text-[#5B6169] dark:text-[#8A929B]">
                    {current.source}
                  </div>
                </div>
                <div className="text-[11px] text-[#A47E35] font-semibold bg-[#FBF6EE] dark:bg-[#A47E35]/15 px-2.5 py-1 rounded-[4px] border border-[#A47E35]/20 self-start sm:self-center">
                  {t('نص تشريعي واجب النفاذ', 'Texte à Portée Impérative')}
                </div>
              </div>
            </motion.div>
          </AnimatePresence>

        </div>
      </div>
    </section>
  );
};

export default QuotesCarousel;
