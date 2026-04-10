import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Scale, ArrowLeft, ArrowRight, Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ThemeToggle from '@/components/ThemeToggle';
import SmartLink from '@/components/SmartLink';
import { useLanguage } from '@/context/LanguageContext';

const Navbar = () => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const { t, lang } = useLanguage();

  const navLinks = [
    { to: '/blog', label: t('المقالات', 'Articles') },
    { to: '/documents', label: t('الوثائق', 'Documents') },
    { to: '/court-map', label: t('خريطة المحاكم', 'Carte des tribunaux') },
    { to: '/ai-consultation', label: t('المستشار الذكي', 'Assistant IA') },
    { to: '/about', label: t('من نحن', 'À propos') },
  ];

  const mobileNavLinks = [
    { to: '/blog', label: t('المقالات القانونية', 'Articles juridiques') },
    { to: '/documents', label: t('مركز الوثائق', 'Centre de documents') },
    { to: '/court-map', label: t('خريطة المحاكم', 'Carte des tribunaux') },
    { to: '/legal-fee-calculator', label: t('حاسبة الرسوم', 'Calculateur de frais') },
    { to: '/ai-consultation', label: t('المستشار الذكي', 'Assistant IA') },
    { to: '/about', label: t('من نحن', 'À propos') },
  ];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const isActive = (to: string) => location.pathname === to || location.pathname.startsWith(to + '/');

  return (
    <nav className={`fixed top-0 inset-x-0 z-50 transition-all duration-500 ${
      scrolled
        ? 'bg-background/90 backdrop-blur-xl border-b border-border shadow-sm'
        : 'bg-transparent'
    }`}>
      <div className="container mx-auto px-4 flex items-center justify-between h-16 md:h-20">
        <SmartLink to="/" className="flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center">
            <Scale className="h-5 w-5 text-primary-foreground" />
          </div>
          <span className="text-lg font-bold text-foreground">{t('نِـبـراس - الخبير القانوني', 'NIBRAS - Elite Juris')}</span>
        </SmartLink>

        <div className="hidden md:flex items-center gap-1">
          {navLinks.map(link => (
            <SmartLink
              key={link.to}
              to={link.to}
              className={`relative px-4 py-2 text-sm transition-colors rounded-lg ${
                isActive(link.to)
                  ? 'text-primary font-medium'
                  : 'text-muted-foreground hover:text-foreground hover:bg-accent'
              }`}
            >
              {link.label}
              {isActive(link.to) && (
                <motion.span
                  layoutId="navbar-active-indicator"
                  className="absolute bottom-0 start-2 end-2 h-0.5 bg-primary rounded-full"
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                />
              )}
            </SmartLink>
          ))}
          <ThemeToggle />
          <div className="w-px h-6 bg-border mx-2" />
          <SmartLink to="/auth">
            <Button size="sm" className="rounded-full px-5 gap-2">
              {t('ابدأ الآن', 'Commencer')}
              {lang === 'ar' ? <ArrowLeft className="h-3.5 w-3.5" /> : <ArrowRight className="h-3.5 w-3.5" />}
            </Button>
          </SmartLink>
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            className="p-2 rounded-lg hover:bg-accent"
            onClick={() => setMobileOpen(!mobileOpen)}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.2 }}
            className="md:hidden bg-background/95 backdrop-blur-xl border-b border-border overflow-hidden"
          >
            <div className="p-5 space-y-2 text-right">
              {mobileNavLinks.map(link => (
                <SmartLink
                  key={link.to}
                  to={link.to}
                  className={`block px-4 py-3 rounded-xl text-sm transition-all ${
                    isActive(link.to)
                      ? 'text-primary font-medium bg-primary/5 border-e-2 border-primary'
                      : 'text-muted-foreground hover:text-foreground hover:bg-accent'
                  }`}
                  onClick={() => setMobileOpen(false)}
                >
                  {link.label}
                </SmartLink>
              ))}
              <SmartLink to="/auth" onClick={() => setMobileOpen(false)}>
                <Button size="sm" className="w-full mt-2 rounded-full">{t('تسجيل الدخول', 'Se connecter')}</Button>
              </SmartLink>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </nav>
  );
};

export default Navbar;
