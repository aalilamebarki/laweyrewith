import { createContext, useContext, useState, useEffect, ReactNode } from 'react';

export type Language = 'ar' | 'fr';

interface LanguageContextType {
  lang: Language;
  setLang: (l: Language) => void;
  t: (key: string) => string;
  dir: 'rtl' | 'ltr';
}

const translations: Record<Language, Record<string, string>> = {
  ar: {
    // Navigation
    'nav.dashboard': 'لوحة التحكم',
    'nav.cases': 'القضايا',
    'nav.clients': 'الموكلون',
    'nav.sessions': 'الجلسات',
    'nav.billing': 'الفوترة',
    'nav.documents': 'الوثائق',
    'nav.reports': 'التقارير',
    'nav.settings': 'الإعدادات',
    'nav.logout': 'تسجيل الخروج',
    // Common
    'common.save': 'حفظ',
    'common.cancel': 'إلغاء',
    'common.delete': 'حذف',
    'common.edit': 'تعديل',
    'common.add': 'إضافة',
    'common.search': 'بحث',
    'common.loading': 'جارٍ التحميل...',
    'common.confirm': 'تأكيد',
    'common.close': 'إغلاق',
    'common.back': 'رجوع',
    'common.yes': 'نعم',
    'common.no': 'لا',
    'common.actions': 'الإجراءات',
    'common.status': 'الحالة',
    'common.date': 'التاريخ',
    'common.name': 'الاسم',
    'common.phone': 'الهاتف',
    'common.email': 'البريد الإلكتروني',
    'common.address': 'العنوان',
    'common.notes': 'ملاحظات',
    // Cases
    'cases.title': 'القضايا',
    'cases.new': 'قضية جديدة',
    'cases.number': 'رقم القضية',
    'cases.client': 'الموكل',
    'cases.court': 'المحكمة',
    'cases.status.active': 'نشطة',
    'cases.status.closed': 'مغلقة',
    'cases.status.suspended': 'موقوفة',
    // Clients
    'clients.title': 'الموكلون',
    'clients.new': 'موكل جديد',
    // Settings
    'settings.title': 'الإعدادات',
    'settings.license': 'الترخيص',
    'settings.database': 'قاعدة البيانات',
    'settings.office': 'بيانات المكتب',
    'settings.security': 'الأمان',
    // License
    'license.title': 'ترخيص النظام',
    'license.active': 'الترخيص نشط',
    'license.inactive': 'لا يوجد ترخيص',
    'license.activate': 'تفعيل الترخيص',
    'license.enter_key': 'أدخل كود الترخيص',
    'license.plan': 'الباقة',
    'license.expires': 'تنتهي في',
    'license.days_left': 'يوم متبقٍ',
    'license.holder': 'اسم المرخَّص له',
    // Database
    'db.title': 'إعدادات قاعدة البيانات',
    'db.connection': 'رابط الاتصال',
    'db.test': 'اختبار الاتصال',
    'db.connected': 'متصل بنجاح',
    'db.failed': 'فشل الاتصال',
  },
  fr: {
    // Navigation
    'nav.dashboard': 'Tableau de bord',
    'nav.cases': 'Affaires',
    'nav.clients': 'Clients',
    'nav.sessions': 'Audiences',
    'nav.billing': 'Facturation',
    'nav.documents': 'Documents',
    'nav.reports': 'Rapports',
    'nav.settings': 'Paramètres',
    'nav.logout': 'Déconnexion',
    // Common
    'common.save': 'Enregistrer',
    'common.cancel': 'Annuler',
    'common.delete': 'Supprimer',
    'common.edit': 'Modifier',
    'common.add': 'Ajouter',
    'common.search': 'Rechercher',
    'common.loading': 'Chargement...',
    'common.confirm': 'Confirmer',
    'common.close': 'Fermer',
    'common.back': 'Retour',
    'common.yes': 'Oui',
    'common.no': 'Non',
    'common.actions': 'Actions',
    'common.status': 'Statut',
    'common.date': 'Date',
    'common.name': 'Nom',
    'common.phone': 'Téléphone',
    'common.email': 'E-mail',
    'common.address': 'Adresse',
    'common.notes': 'Notes',
    // Cases
    'cases.title': 'Affaires',
    'cases.new': 'Nouvelle affaire',
    'cases.number': 'Numéro de dossier',
    'cases.client': 'Client',
    'cases.court': 'Tribunal',
    'cases.status.active': 'Active',
    'cases.status.closed': 'Clôturée',
    'cases.status.suspended': 'Suspendue',
    // Clients
    'clients.title': 'Clients',
    'clients.new': 'Nouveau client',
    // Settings
    'settings.title': 'Paramètres',
    'settings.license': 'Licence',
    'settings.database': 'Base de données',
    'settings.office': 'Cabinet',
    'settings.security': 'Sécurité',
    // License
    'license.title': 'Licence du système',
    'license.active': 'Licence active',
    'license.inactive': 'Aucune licence',
    'license.activate': 'Activer la licence',
    'license.enter_key': 'Entrez le code de licence',
    'license.plan': 'Forfait',
    'license.expires': 'Expire le',
    'license.days_left': 'jours restants',
    'license.holder': 'Titulaire de licence',
    // Database
    'db.title': 'Configuration de la base de données',
    'db.connection': "URL de connexion",
    'db.test': 'Tester la connexion',
    'db.connected': 'Connecté avec succès',
    'db.failed': 'Échec de connexion',
  },
};

const LanguageContext = createContext<LanguageContextType>({
  lang: 'ar',
  setLang: () => {},
  t: (k) => k,
  dir: 'rtl',
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(() => {
    return (localStorage.getItem('app_lang') as Language) || 'ar';
  });

  const setLang = (l: Language) => {
    setLangState(l);
    localStorage.setItem('app_lang', l);
    document.documentElement.dir = l === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = l;
  };

  useEffect(() => {
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.lang = lang;
  }, [lang]);

  const t = (key: string): string => {
    return translations[lang][key] || translations['ar'][key] || key;
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, dir: lang === 'ar' ? 'rtl' : 'ltr' }}>
      {children}
    </LanguageContext.Provider>
  );
}

export const useLanguage = () => useContext(LanguageContext);
