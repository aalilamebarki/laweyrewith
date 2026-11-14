import { motion } from 'framer-motion';
import { Target, Shield, Eye, Scale, BookOpen, Check } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const TrustSection = () => {
  const { t } = useLanguage();

  const standards = [
    {
      icon: Target,
      title: t('دقة الاستدلال والمطابقة التشريعية', 'Rigueur des Références Légales'),
      description: t(
        'كل مقال أو نموذج معزز بنصوص الفصول المحددة من ظهير الالتزامات والعقود، المسطرة المدنية، أو مدونة التجارة والأسرة.',
        'Chaque analyse est articulée autour des articles précis des codes et lois en vigueur au Maroc.'
      ),
    },
    {
      icon: Shield,
      title: t('رصانة قرارات محكمة النقض', 'Jurisprudence de Cassation'),
      description: t(
        'استحضار أحدث المبادئ القضائية المستقرة الصادرة عن غرف محكمة النقض لضمان سلامة التكييف القانوني.',
        'Prise en compte des revirements et arrêts de principe récents de la plus haute juridiction.'
      ),
    },
    {
      icon: Eye,
      title: t('شفافية المصادر وأرقام الجريدة الرسمية', 'Transparence & Bulletin Officiel'),
      description: t(
        'توثيق تواريخ صدور القوانين وأرقام نشرها بالجريدة الرسمية لتيسير الرقابة والتثبت من سريان النصوص.',
        'Citations systématiques des dates de promulgation et numéros de publication au Bulletin Officiel.'
      ),
    },
    {
      icon: Scale,
      title: t('الوضوح الإجرائي دون تسطيح معرفي', 'Clarté Procédurale sans Vulgarisation Abusive'),
      description: t(
        'صياغة محكمة بلغة عربية قانونية سليمة تجمع بين الدقة الفنية الأكاديمية ووضوح المسار للمتقاضي وهيئة الدفاع.',
        'Une langue juridique soignée alliant rigueur académique et lisibilité opérationnelle.'
      ),
    },
  ];

  return (
    <section className="py-16 md:py-24 bg-white dark:bg-[#1A1D20] border-b border-[#E3DFD6] dark:border-[#2A2E33]">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          
          {/* Text & Commitments (7 cols) */}
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs text-[#A47E35] font-semibold font-tabular">
              <span className="w-4 h-[1px] bg-[#A47E35]"></span>
              <span>{t('معايير الصرامة الأكاديمية والمهنية', 'Standards d\'Excellence & Déontologie')}</span>
            </div>

            <h2 className="font-naskh text-3xl md:text-4xl font-bold text-[#16191D] dark:text-[#ECEEF3] leading-tight">
              {t('منهجية العمل القانوني الرصين', 'Une Méthodologie Juridique Rigoureuse')}
            </h2>

            <p className="text-[15px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed max-w-xl font-tabular">
              {t(
                'المنصات القانونية تبنى على الثقة المطلقة في المعلومة. في نبراس، يخضع كل مقال ونموذج لمراجعة ثنائية تضمن تطابقه الكامل مع العمل القضائي المغربي المعاصر.',
                'L\'intelligence juridique exige une rigueur absolue. Chaque publication est soumise à une double relecture assurant sa conformité avec la pratique judiciaire marocaine contemporaine.'
              )}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
              {standards.map((std, i) => (
                <div
                  key={i}
                  className="rounded-[8px] border border-[#E3DFD6] dark:border-[#2A2E33] bg-[#F6F4EF] dark:bg-[#121416] p-4 space-y-2 hover:border-[#1F5A4E] transition-colors"
                >
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-[4px] bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center text-[#1F5A4E] dark:text-[#98D2C3] shrink-0">
                      <std.icon className="w-3.5 h-3.5" />
                    </div>
                    <h3 className="font-naskh font-bold text-[#16191D] dark:text-[#ECEEF3] text-[14px]">
                      {std.title}
                    </h3>
                  </div>
                  <p className="text-[12px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed">
                    {std.description}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Documentary Legal Books Photograph (5 cols) */}
          <div className="lg:col-span-5 flex justify-center">
            <div className="relative w-full max-w-[400px]">
              <div className="absolute -inset-2 border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[12px] pointer-events-none hidden sm:block"></div>
              
              <div className="relative rounded-[10px] border border-[#E3DFD6] dark:border-[#2A2E33] overflow-hidden bg-[#F6F4EF] shadow-sm">
                <img
                  src="/images/legal-books.png"
                  alt="مجموعة أمهات كتب الفقه والقانون المغربي والمجلات القضائية"
                  className="w-full h-[460px] object-cover object-center"
                  style={{ filter: 'contrast(1.05) saturate(0.95)' }}
                />
                
                <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-[#16191D]/95 via-[#16191D]/60 to-transparent p-5 text-white">
                  <div className="text-xs text-[#A47E35] font-semibold mb-1 font-tabular">
                    {t('المصادر الفقهية المعتمدة', 'Fonds Documentaire')}
                  </div>
                  <div className="text-[13px] text-[#ECEEF3] font-medium leading-snug font-tabular">
                    {t('مجموعة قرارات المجلس الأعلى ومحكمة النقض • نصوص الجريدة الرسمية', 'Recueil des Arrêts de la Cour Suprême & Cassation')}
                  </div>
                </div>
              </div>
            </div>
          </div>

        </div>
      </div>
    </section>
  );
};

export default TrustSection;
