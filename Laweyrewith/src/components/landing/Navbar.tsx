import { useState, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Menu, X, ShieldCheck, ChevronRight, ChevronLeft } from 'lucide-react';
import SmartLink from '@/components/SmartLink';
import { useLanguage } from '@/context/LanguageContext';

const Navbar = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const { t, lang, setLang } = useLanguage();

  const navLinks = [
    { to: '/blog', label: t('المقالات', 'Articles') },
    { to: '/legal-fee-calculator', label: t('حاسبة الرسوم', 'Calculateur Taxes') },
    { to: '/cassation', label: t('قرارات النقض', 'Arrêts de cassation') },
    { to: '/court-map', label: t('الخريطة القضائية', 'Carte Judiciaire') },
    { to: '/documents', label: t('النماذج والوثائق', 'Modèles & Actes') },
    { to: '/ai-consultation', label: t('المستشار الذكي', 'Assistant IA') },
    { to: '/about', label: t('من نحن', 'À propos') },
  ];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isActive = (to: string) => location.pathname === to || (to !== '/' && location.pathname.startsWith(to));

  return (
    <header className="sticky top-0 z-50 w-full transition-all duration-300">
      {/* TOP SOVEREIGN BAR */}
      <div className="border-b border-[#E3DFD6] dark:border-[#2A2E33] bg-[#F6F4EF] dark:bg-[#121416] text-[#5B6169] dark:text-[#8A929B] text-[12px] py-1.5 px-4 md:px-8 font-tabular">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 text-[#1F5A4E] dark:text-[#98D2C3] font-medium">
              <span className="w-1.5 h-1.5 rounded-full bg-[#1F5A4E] dark:bg-[#98D2C3] animate-pulse"></span>
              {t('المنظومة القانونية المحينة', 'Système Juridique Officiel')}
            </span>
            <span className="text-[#E3DFD6] dark:text-[#2A2E33] hidden sm:inline">|</span>
            <span className="hidden sm:inline">
              {t('المملكة المغربية • نصوص الجريدة الرسمية محينة 2026', 'Royaume du Maroc • Textes du Bulletin Officiel à jour 2026')}
            </span>
          </div>
          <div className="flex items-center gap-4 text-[11px]">
            <span className="text-[#A47E35] flex items-center gap-1 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 text-[#A47E35]" />
              {t('توثيق رسمي موحد', 'Référence Certifiée')}
            </span>
            <span className="text-[#5B6169] dark:text-[#8A929B] font-mono hidden md:inline">CAS-2026/MA</span>
          </div>
        </div>
      </div>

      {/* PRIMARY NAVIGATION HEADER */}
      <nav className={`border-b border-[#E3DFD6] dark:border-[#2A2E33] transition-all duration-300 ${
        scrolled
          ? 'bg-[#F6F4EF] dark:bg-[#16191D] shadow-md'
          : 'bg-[#F6F4EF] dark:bg-[#16191D]'
      }`}>
        <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-8 h-16 md:h-20 flex items-center justify-between gap-2">
          
          {/* Logo & Brand */}
          <div className="flex items-center gap-8 min-w-0">
            <SmartLink to="/" className="flex items-center gap-2 sm:gap-3 group min-w-0">
              <div className="w-9 h-9 rounded-[6px] bg-[#1F5A4E] flex items-center justify-center text-white shadow-sm shrink-0 transition-transform group-hover:scale-105">
                {/* Brass Oil Lamp (نبراس) Icon */}
                <svg className="w-5 h-5 text-[#A47E35]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2c.5 1.5 1.5 2.5 1.5 4 0 1.5-.7 2.7-1.5 3.3C11.2 8.7 10.5 7.5 10.5 6c0-1.5 1-2.5 1.5-4z"/>
                  <path fillRule="evenodd" d="M19 12c0-2-1.5-3.5-3.5-3.5H9C6 8.5 4 10.5 4 13.5c0 2.2 1.5 4.2 3.7 4.8-.4 1.2-1.4 2.2-2.7 2.7h14c-1.8-.7-3-2.1-3-4 1.8-.6 3-2.2 3-5zm-5 1.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" clipRule="evenodd"/>
                </svg>
              </div>
              <div className="flex flex-col min-w-0">
                <span className="font-naskh text-xl sm:text-2xl whitespace-nowrap font-bold tracking-tight text-[#16191D] dark:text-[#ECEEF3] leading-none">
                  {t('نبراس', 'NIBRAS')}
                </span>
                <span className={`hidden sm:block text-[10px] text-[#5B6169] dark:text-[#8A929B] mt-0.5 whitespace-nowrap ${lang === 'ar' ? '' : 'tracking-widest font-mono'}`}>
                  {t('الخبير القانوني', 'LEGAL INTELLIGENCE')}
                </span>
              </div>
            </SmartLink>

            {/* Desktop Navigation Links */}
            <div className="hidden xl:flex items-center gap-5 text-[14px] font-medium text-[#5B6169] dark:text-[#8A929B]">
              {navLinks.map((link) => (
                <SmartLink
                  key={link.to}
                  to={link.to}
                  className={`py-1 whitespace-nowrap transition-colors relative ${
                    isActive(link.to)
                      ? 'text-[#1F5A4E] dark:text-[#98D2C3] font-semibold'
                      : 'hover:text-[#16191D] dark:hover:text-white'
                  }`}
                >
                  {link.label}
                  {isActive(link.to) && (
                    <span className="absolute bottom-[-6px] inset-x-0 h-[2px] bg-[#1F5A4E] dark:bg-[#98D2C3]" />
                  )}
                </SmartLink>
              ))}
            </div>
          </div>

          {/* Right/Left Controls: Language, Lawyer Login & CTA */}
          <div className="flex items-center gap-2 sm:gap-3 md:gap-5 shrink-0">
            {/* Language Switcher Pill */}
            <div className="flex items-center bg-[#FFFFFF] dark:bg-[#1A1D20] px-2 py-1 rounded-[6px] border border-[#E3DFD6] dark:border-[#2A2E33] text-[12px] font-tabular">
              <button
                type="button"
                onClick={() => setLang('ar')}
                className={`px-1.5 py-0.5 rounded-[4px] transition-colors ${
                  lang === 'ar'
                    ? 'bg-[#1F5A4E] text-white font-semibold'
                    : 'text-[#5B6169] dark:text-[#8A929B] hover:text-[#16191D]'
                }`}
              >
                عربي
              </button>
              <span className="text-[#E3DFD6] dark:text-[#2A2E33] mx-1">/</span>
              <button
                type="button"
                onClick={() => setLang('fr')}
                className={`px-1.5 py-0.5 rounded-[4px] transition-colors ${
                  lang === 'fr'
                    ? 'bg-[#1F5A4E] text-white font-semibold'
                    : 'text-[#5B6169] dark:text-[#8A929B] hover:text-[#16191D]'
                }`}
              >
                FR
              </button>
            </div>

            {/* Quiet Lawyer Portal Login */}
            <SmartLink
              to="/auth"
              className="hidden sm:inline-flex text-[13px] text-[#5B6169] dark:text-[#8A929B] hover:text-[#16191D] dark:hover:text-white font-medium px-2 py-1 transition-colors"
            >
              {t('دخول المحامين', 'Accès Avocats')}
            </SmartLink>

            {/* Primary Atlas Green CTA (Architectural 6px radius) */}
            <SmartLink
              to="/ai-consultation"
              className="hidden sm:inline-flex items-center justify-center whitespace-nowrap bg-[#1F5A4E] hover:bg-[#17473D] text-white text-[13px] md:text-[14px] font-medium px-4 md:px-5 py-2 md:py-2.5 rounded-[6px] transition-all shadow-sm gap-1.5"
            >
              <span>{t('استشارة فورية', 'Consultation')}</span>
              {lang === 'ar' ? (
                <ChevronLeft className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
            </SmartLink>

            {/* Mobile Menu Toggle */}
            <button
              className="p-2 rounded-[6px] border border-[#E3DFD6] dark:border-[#2A2E33] bg-[#FFFFFF] dark:bg-[#1A1D20] text-[#16191D] dark:text-white xl:hidden"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle Navigation"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>

        </div>
      </nav>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="xl:hidden bg-[#F6F4EF] dark:bg-[#16191D] border-b border-[#E3DFD6] dark:border-[#2A2E33] overflow-hidden"
          >
            <div className="px-6 py-4 space-y-2">
              {navLinks.map((link) => (
                <SmartLink
                  key={link.to}
                  to={link.to}
                  className={`block px-3 py-2.5 rounded-[6px] text-sm transition-all ${
                    isActive(link.to)
                      ? 'text-[#1F5A4E] dark:text-[#98D2C3] font-semibold bg-[#E3DFD6]/40 dark:bg-[#2A2E33]/40'
                      : 'text-[#5B6169] dark:text-[#8A929B] hover:text-[#16191D] dark:hover:text-white'
                  }`}
                  onClick={() => setMobileOpen(false)}
                >
                  {link.label}
                </SmartLink>
              ))}
              <div className="pt-2 border-t border-[#E3DFD6] dark:border-[#2A2E33] flex flex-col gap-2">
                <SmartLink
                  to="/ai-consultation"
                  className="w-full text-center py-2.5 text-sm font-medium text-white bg-[#1F5A4E] hover:bg-[#17473D] rounded-[6px]"
                  onClick={() => setMobileOpen(false)}
                >
                  {t('استشارة فورية', 'Consultation')}
                </SmartLink>
                <SmartLink
                  to="/auth"
                  className="w-full text-center py-2.5 text-sm font-medium text-[#16191D] dark:text-white border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[6px] bg-white dark:bg-[#1A1D20]"
                  onClick={() => setMobileOpen(false)}
                >
                  {t('دخول المحامين • بوابة المكتب', 'Connexion Cabinet Avocat')}
                </SmartLink>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
};

export default Navbar;
