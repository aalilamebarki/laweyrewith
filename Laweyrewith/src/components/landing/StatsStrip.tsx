import { useLanguage } from '@/context/LanguageContext';

const StatsStrip = () => {
  const { t } = useLanguage();

  const facts = [
    {
      value: '+200',
      label: t('مقال قانوني محرر بدقة', 'Articles juridiques rigoureux'),
      meta: t('تغطية شاملة للمساطر', 'Doctrine & Procédure'),
    },
    {
      value: '92',
      label: t('محكمة على الخريطة القضائية', 'Tribunaux cartographiés'),
      meta: t('ابتدائية واستئناف ونقض', '1ère Instance, Appel & Cassation'),
    },
    {
      value: '+15,000',
      label: t('استشارة وإرشاد منجز', 'Orientations délivrées'),
      meta: t('وفق الاجتهاد القضائي', 'Conforme à la jurisprudence'),
    },
    {
      value: '100%',
      label: t('مطابقة للجريدة الرسمية', 'Conformité Bulletin Officiel'),
      meta: t('تحديث مستمر للتشريعات', 'Textes législatifs à jour'),
    },
  ];

  return (
    <section className="border-b border-[#E3DFD6] dark:border-[#2A2E33] bg-white/70 dark:bg-[#1A1D20]/70">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-8">
        <div className="grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-[#E3DFD6] dark:divide-[#2A2E33]">
          {facts.map((fact, idx) => (
            <div key={idx} className="px-4 md:px-6 py-4 md:py-2">
              <div className="font-naskh text-2xl sm:text-3xl md:text-4xl font-bold text-[#16191D] dark:text-[#ECEEF3] font-tabular mb-1">
                {fact.value}
              </div>
              <div className="text-[13px] md:text-[14px] font-medium text-[#16191D] dark:text-white leading-snug">
                {fact.label}
              </div>
              <div className="text-[11px] text-[#5B6169] dark:text-[#8A929B] mt-0.5 font-tabular">
                {fact.meta}
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
};

export default StatsStrip;
