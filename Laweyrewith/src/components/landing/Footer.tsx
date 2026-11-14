import { Link } from 'react-router-dom';
import { ShieldCheck, MapPin, Scale, ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

const Footer = () => {
  const { t, lang } = useLanguage();

  const links = [
    { to: '/blog', label: t('المقالات القانونية', 'Doctrine & Articles') },
    { to: '/legal-fee-calculator', label: t('حاسبة الرسوم القضائية', 'Calculateur de Taxes') },
    { to: '/court-map', label: t('خريطة محاكم المملكة', 'Carte Judiciaire du Maroc') },
    { to: '/documents', label: t('مركز نماذج المقالات', 'Modèles d\'Actes & Procédures') },
    { to: '/ai-consultation', label: t('المستشار القانوني بالذكاء الاصطناعي', 'Assistant Juridique IA') },
    { to: '/about', label: t('هيئة التحرير والمؤسس', 'Comité Éditorial & Cabinet') },
  ];

  return (
    <footer className="border-t border-[#E3DFD6] dark:border-[#2A2E33] bg-[#F6F4EF] dark:bg-[#121416] text-[#16191D] dark:text-[#ECEEF3]">
      <div className="max-w-7xl mx-auto px-4 md:px-8 py-12 md:py-16">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 md:gap-12 pb-12 border-b border-[#E3DFD6] dark:border-[#2A2E33]">
          
          {/* Brand & Demeanor */}
          <div className="md:col-span-5 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-[6px] bg-[#1F5A4E] flex items-center justify-center text-white shadow-sm shrink-0">
                <svg className="w-5 h-5 text-[#A47E35]" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2c.5 1.5 1.5 2.5 1.5 4 0 1.5-.7 2.7-1.5 3.3C11.2 8.7 10.5 7.5 10.5 6c0-1.5 1-2.5 1.5-4z"/>
                  <path fillRule="evenodd" d="M19 12c0-2-1.5-3.5-3.5-3.5H9C6 8.5 4 10.5 4 13.5c0 2.2 1.5 4.2 3.7 4.8-.4 1.2-1.4 2.2-2.7 2.7h14c-1.8-.7-3-2.1-3-4 1.8-.6 3-2.2 3-5zm-5 1.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" clipRule="evenodd"/>
                </svg>
              </div>
              <div>
                <span className="font-naskh text-2xl font-bold tracking-tight text-[#16191D] dark:text-[#ECEEF3] block leading-none">
                  {t('نبراس', 'NIBRAS')}
                </span>
                <span className="text-[10px] text-[#5B6169] dark:text-[#8A929B] tracking-widest font-mono mt-0.5 block">
                  {t('المنصة القانونية الموحدة للمملكة المغربية', 'PLATEFORME JURIDIQUE UNIFIÉE')}
                </span>
              </div>
            </div>

            <p className="text-[13px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed max-w-md font-tabular">
              {t(
                'مرجع رقمي متخصص يجمع النصوص التشريعية وقرارات محكمة النقض ونماذج المقالات القضائية، صمم لحماية حقوق الدفاع وتيسير فهم مساطر التقاضي وفق القانون المغربي.',
                'Référence documentaire fédérant la législation marocaine, les arrêts de Cassation et la pratique judiciaire pour les professionnels et justiciables.'
              )}
            </p>

            <div className="flex items-center gap-2 text-xs text-[#1F5A4E] dark:text-[#98D2C3] font-medium font-tabular">
              <ShieldCheck className="w-4 h-4 text-[#3D7A55]" />
              <span>{t('إشراف قانوني معتمد • الدار البيضاء، المملكة المغربية', 'Supervision Juridique Agréée • Casablanca, Maroc')}</span>
            </div>
          </div>

          {/* Quick Links */}
          <div className="md:col-span-4 space-y-3">
            <h4 className="font-naskh text-base font-bold text-[#16191D] dark:text-white pb-2 border-b border-[#E3DFD6] dark:border-[#2A2E33]">
              {t('الفهرس والخدمات المسطرية', 'Index & Outils Procéduraux')}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[13px]">
              {links.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  className="text-[#5B6169] dark:text-[#8A929B] hover:text-[#1F5A4E] dark:hover:text-[#98D2C3] transition-colors py-1 flex items-center gap-1.5"
                >
                  <span className="text-[#A47E35] text-[10px]">■</span>
                  <span>{link.label}</span>
                </Link>
              ))}
            </div>
          </div>

          {/* Lawyer Portal & Institutional */}
          <div className="md:col-span-3 space-y-3">
            <h4 className="font-naskh text-base font-bold text-[#16191D] dark:text-white pb-2 border-b border-[#E3DFD6] dark:border-[#2A2E33]">
              {t('بوابة المكاتب وهيئات الدفاع', 'Espace Cabinets & Avocats')}
            </h4>
            <p className="text-[12px] text-[#5B6169] dark:text-[#8A929B] leading-relaxed">
              {t(
                'فضاء مخصص لإدارة الملفات القضائية والجلسات، حساب الأتعاب، وإعداد بيانات التصفية.',
                'Gestion de dossiers contentieux, audiences, facturation et états de liquidation.'
              )}
            </p>
            <Link
              to="/auth"
              className="inline-flex items-center gap-2 px-3 py-2 rounded-[6px] bg-white dark:bg-[#1A1D20] border border-[#E3DFD6] dark:border-[#2A2E33] text-xs font-semibold text-[#16191D] dark:text-white hover:border-[#1F5A4E] transition-colors shadow-sm"
            >
              <Scale className="w-3.5 h-3.5 text-[#1F5A4E] dark:text-[#98D2C3]" />
              <span>{t('دخول هيئة المحامين', 'Connexion Cabinet')}</span>
              {lang === 'ar' ? (
                <ChevronLeft className="w-3 h-3 text-[#5B6169]" />
              ) : (
                <ChevronRight className="w-3 h-3 text-[#5B6169]" />
              )}
            </Link>
          </div>

        </div>

        {/* Legal Disclaimer & Copyright */}
        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-[12px] text-[#5B6169] dark:text-[#8A929B] font-tabular">
          <p>
            © {new Date().getFullYear()} {t('نبراس — المنصة القانونية للمملكة المغربية', 'NIBRAS - Elite Juris')}. {t('جميع الحقوق محفوظة', 'Tous droits réservés')}.
          </p>
          <div className="flex items-center gap-4 text-[11px]">
            <span className="text-[#A47E35] font-mono">CAS-2026/MA</span>
            <span>•</span>
            <span>{t('نظام التوثيق الموحد للجريدة الرسمية', 'Conformité Gazette Officielle')}</span>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
