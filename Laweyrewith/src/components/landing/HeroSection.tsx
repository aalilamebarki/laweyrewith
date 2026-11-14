import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, ArrowLeft, ArrowRight, ShieldCheck, Scale } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import teamPhoto1 from '@/assets/team-1.png';

const HeroSection = () => {
  const { t, lang } = useLanguage();
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      navigate(`/blog?q=${encodeURIComponent(searchQuery.trim())}`);
    } else {
      navigate('/blog');
    }
  };

  const handleQuickTag = (tag: string) => {
    navigate(`/blog?q=${encodeURIComponent(tag)}`);
  };

  return (
    <section className="relative overflow-hidden bg-[#F6F4EF] dark:bg-[#121416] border-b border-[#E3DFD6] dark:border-[#2A2E33] pt-8 md:pt-14 pb-14 md:pb-20">
      {/* Editorial Watermark Background Grid */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.035] dark:opacity-[0.02]"
        style={{
          backgroundImage: `linear-gradient(#16191D 1px, transparent 1px), linear-gradient(90deg, #16191D 1px, transparent 1px)`,
          backgroundSize: '48px 48px',
        }}
      />

      <div className="max-w-7xl mx-auto px-4 md:px-8 relative z-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          
          {/* Main Editorial Column (7 Columns) */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="lg:col-span-7 flex flex-col justify-center"
          >
            {/* Sovereign Archival Tag */}
            <div className="inline-flex items-center gap-2.5 text-xs text-[#A47E35] font-medium mb-4">
              <span className="w-5 h-[1.5px] bg-[#A47E35]"></span>
              <span className="tracking-wide">
                {t('منصة الإرشاد والاجتهاد القضائي المغربي', 'Plateforme de Jurisprudence & Doctrine Marocaine')}
              </span>
            </div>

            {/* Editorial Headline */}
            <h1 className="font-naskh text-[36px] sm:text-[46px] md:text-[54px] leading-[1.2] font-bold text-[#16191D] dark:text-[#ECEEF3] mb-6 tracking-tight">
              {t('افهم القانون،', 'Comprenez le droit,')}
              <br />
              <span className="text-[#1F5A4E] dark:text-[#98D2C3]">
                {t('قبل أن يفهم عليك.', "avant qu'il ne vous comprenne.")}
              </span>
            </h1>

            {/* Dignified Editorial Narrative */}
            <p className="text-[16px] md:text-[18px] text-[#5B6169] dark:text-[#8A929B] leading-[1.8] max-w-2xl mb-8">
              {t(
                'مرجع رقمي رصين يجمع نصوص التشريع المغربي، قرارات محكمة النقض، ونماذج المقالات القضائية. صمم بدقة لحماية حقوق المتقاضين وتسهيل عمل هيئات الدفاع في مسطرة التقاضي المدنية والتجارية.',
                'Référence d\'autorité fédérant la législation marocaine, les arrêts de la Cour de Cassation et les actes de procédure civile et commerciale pour les justiciables et professionnels du droit.'
              )}
            </p>

            {/* Direct Action Buttons */}
            <div className="flex flex-wrap items-center gap-4 mb-8">
              <button
                onClick={() => navigate('/blog')}
                className="bg-[#1F5A4E] hover:bg-[#17473D] text-white text-[15px] font-medium px-6 py-3 rounded-[6px] shadow-sm transition-all flex items-center gap-2 group"
              >
                <span>{t('ابحث في المقالات القانونية', 'Parcourir la doctrine')}</span>
                {lang === 'ar' ? (
                  <ArrowLeft className="w-4 h-4 transition-transform group-hover:-translate-x-1" />
                ) : (
                  <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-1" />
                )}
              </button>

              <button
                onClick={() => navigate('/case-tracker')}
                className="text-[15px] font-medium text-[#16191D] dark:text-[#ECEEF3] hover:text-[#1F5A4E] dark:hover:text-[#98D2C3] transition-colors inline-flex items-center gap-2 py-3 px-3 border border-transparent hover:border-[#E3DFD6] dark:hover:border-[#2A2E33] rounded-[6px]"
              >
                <Scale className="w-4 h-4 text-[#A47E35]" />
                <span>{t('تتبع ملفك القضائي', 'Suivre un dossier')}</span>
              </button>
            </div>

            {/* Integrated Legal Search Bar */}
            <form onSubmit={handleSearch} className="max-w-xl mb-3">
              <div className="bg-white dark:bg-[#1A1D20] rounded-[6px] border border-[#E3DFD6] dark:border-[#2A2E33] p-1.5 shadow-sm flex items-center focus-within:border-[#1F5A4E] dark:focus-within:border-[#98D2C3] transition-all">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t(
                    'عن ماذا تبحث؟ مثال: أجل الاستئناف في القضايا المدنية',
                    'Rechercher: ex. Délai d\'appel en matière civile, pension...'
                  )}
                  className="w-full bg-transparent text-[14px] md:text-[15px] text-[#16191D] dark:text-white placeholder:text-[#5B6169]/70 dark:placeholder:text-[#8A929B]/70 px-3 py-2 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-[#F6F4EF] hover:bg-[#E3DFD6] dark:bg-[#24282D] dark:hover:bg-[#2A2E33] text-[#16191D] dark:text-white rounded-[4px] border border-[#E3DFD6] dark:border-[#2A2E33] flex items-center justify-center transition-colors text-xs font-medium gap-1.5 shrink-0"
                >
                  <Search className="w-4 h-4 text-[#5B6169] dark:text-[#8A929B]" />
                  <span className="hidden sm:inline">{t('بحث', 'Chercher')}</span>
                </button>
              </div>
            </form>

            {/* Procedural Legal Tags */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#5B6169] dark:text-[#8A929B]">
              <span className="font-medium text-[#16191D] dark:text-white">{t('شائع:', 'Thèmes:')}</span>
              {[
                { ar: 'مدونة الأسرة', fr: 'Code de la Famille' },
                { ar: 'حوادث الشغل', fr: 'Accidents du Travail' },
                { ar: 'التقييد الاحتياطي', fr: 'Prénotation' },
                { ar: 'الأمر بالأداء', fr: 'Injonction de Payer' },
                { ar: 'صعوبات المقاولة', fr: 'Difficultés Entreprise' },
              ].map((item, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleQuickTag(lang === 'ar' ? item.ar : item.fr)}
                  className="hover:text-[#1F5A4E] dark:hover:text-[#98D2C3] underline decoration-[#E3DFD6] dark:decoration-[#2A2E33] transition-colors"
                >
                  {lang === 'ar' ? item.ar : item.fr}
                </button>
              ))}
            </div>

          </motion.div>

          {/* Archival Editorial Portrait Column (5 Columns) */}
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.15 }}
            className="lg:col-span-5 flex justify-center lg:justify-end"
          >
            <div className="relative w-full max-w-[420px]">
              {/* Outer Architectural Hairline Accent */}
              <div className="absolute -inset-2.5 border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[12px] pointer-events-none hidden sm:block"></div>

              {/* Main Portrait Card */}
              <div className="relative overflow-hidden rounded-[10px] border border-[#E3DFD6] dark:border-[#2A2E33] bg-white dark:bg-[#1A1D20] shadow-sm">
                
                {/* Founder / Legal Portrait */}
                <div className="relative h-[440px] sm:h-[500px] overflow-hidden bg-[#E3DFD6]/20">
                  <img
                    src={teamPhoto1}
                    alt="الأستاذ علي لمباركي — المؤسس والمستشار القانوني"
                    className="w-full h-full object-cover object-top transition-transform duration-700 hover:scale-[1.02]"
                    style={{
                      filter: 'contrast(1.05) saturate(0.95)',
                    }}
                  />

                  {/* Brass Archival Seal Overlay at the bottom */}
                  <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-[#16191D]/95 via-[#16191D]/70 to-transparent p-5 text-white">
                    <div className="flex items-center justify-between text-xs font-tabular mb-1.5">
                      <span className="text-[#A47E35] flex items-center gap-1.5 font-medium">
                        <span className="w-2 h-2 rounded-full bg-[#A47E35]"></span>
                        {t('الأستاذ علي لمباركي', 'Me Ali Lembarki')}
                      </span>
                      <span className="text-[#F6F4EF]/80 font-mono text-[11px] bg-black/30 px-2 py-0.5 rounded-[3px] border border-white/10">
                        {t('مقتطف توثيقي', 'Cabinet Juridique')}
                      </span>
                    </div>
                    <div className="text-[13px] text-[#ECEEF3] font-medium leading-snug">
                      {t('المؤسس والخبير في مساطر التقاضي وقانون الأعمال', 'Fondateur & Expert en Contentieux et Droit des Affaires')}
                    </div>
                    <div className="text-[11px] text-[#E3DFD6]/80 flex items-center gap-1.5 mt-1 font-tabular">
                      <ShieldCheck className="w-3.5 h-3.5 text-[#3D7A55]" />
                      <span>{t('هيئة المحامين بالدار البيضاء • مرجع رسمي معتمد', 'Barreau de Casablanca • Référence Certifiée')}</span>
                    </div>
                  </div>

                </div>

              </div>
            </div>
          </motion.div>

        </div>
      </div>
    </section>
  );
};

export default HeroSection;
