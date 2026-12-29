import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ChevronRight, ChevronLeft, Home } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import type { Language } from '@/context/LanguageContext';

interface BreadcrumbItem {
  label: string;
  path: string;
}

interface AutoBreadcrumbProps {
  overrideLastLabel?: string;
}

const AutoBreadcrumb = ({ overrideLastLabel }: AutoBreadcrumbProps = {}) => {
  const { pathname } = useLocation();
  const { lang } = useLanguage();

  const routeLabels: Record<string, { ar: string; fr: string }> = {
    '': { ar: 'الرئيسية', fr: 'Accueil' },
    'blog': { ar: 'المقالات', fr: 'Articles' },
    'cassation': { ar: 'قرارات محكمة النقض', fr: 'Arrêts de la Cour de cassation' },
    'about': { ar: 'من نحن', fr: 'À propos' },
    'court-map': { ar: 'خريطة المحاكم', fr: 'Carte des tribunaux' },
    'ai-consultation': { ar: 'المستشار الذكي', fr: 'Consultant intelligent' },
    'legal-fee-calculator': { ar: 'حاسبة الرسوم', fr: 'Calculateur de frais' },
    'case-tracker': { ar: 'متابعة الملفات', fr: 'Suivi des dossiers' },
    'dashboard': { ar: 'لوحة التحكم', fr: 'Tableau de bord' },
    'cases': { ar: 'الملفات', fr: 'Dossiers' },
    'court-sessions': { ar: 'يومية الجلسات', fr: 'Agenda des audiences' },
    'clients': { ar: 'الموكلون', fr: 'Clients' },
    'articles': { ar: 'المقالات', fr: 'Articles' },
    'analytics': { ar: 'الإحصائيات', fr: 'Statistiques' },
    'settings': { ar: 'الإعدادات', fr: 'Paramètres' },
    'profile': { ar: 'الملف الشخصي', fr: 'Profil' },
    'users': { ar: 'المستخدمون', fr: 'Utilisateurs' },
    'newsletter': { ar: 'النشرة البريدية', fr: 'Newsletter' },
    'reports': { ar: 'التقارير', fr: 'Rapports' },
    'seo': { ar: 'إعدادات SEO', fr: 'Paramètres SEO' },
    'audit-log': { ar: 'سجل النشاط', fr: "Journal d'activité" },
    'client-dashboard': { ar: 'لوحة تحكم العميل', fr: 'Tableau de bord client' },
    'knowledge-base': { ar: 'قاعدة المعرفة', fr: 'Base de connaissances' },
    'documents': { ar: 'المستندات', fr: 'Documents' },
    'document-generator': { ar: 'المستندات', fr: 'Documents' },
    'document-templates': { ar: 'المستندات', fr: 'Documents' },
    'letterheads': { ar: 'الترويسات', fr: 'En-têtes' },
    'billing': { ar: 'الفوترة والمالية', fr: 'Facturation et finances' },
    'tasks': { ar: 'المهام', fr: 'Tâches' },
    'legal-deadlines': { ar: 'الآجال القانونية', fr: 'Délais légaux' },
    'legal-requests': { ar: 'الطلبات القانونية', fr: 'Requêtes juridiques' },
    'cassation': { ar: 'قرارات النقض', fr: 'Arrêts de cassation' },
    'ruling-search': { ar: 'البحث الدلالي', fr: 'Recherche sémantique' },
    'session-calendar': { ar: 'تقويم الجلسات', fr: 'Calendrier des audiences' },
    'finance': { ar: 'المالية', fr: 'Finances' },
    'fee-statements': { ar: 'مذكرات الأتعاب', fr: "Notes d'honoraires" },
    'archive-primary': { ar: 'الملفات الابتدائية', fr: 'Dossiers de première instance' },
    'archive-appeal': { ar: 'ملفات الاستئناف', fr: "Dossiers d'appel" },
    'archive-cassation': { ar: 'ملفات النقض', fr: 'Dossiers de cassation' },
    'central-archive': { ar: 'الأرشيف المركزي', fr: 'Archives centrales' },
    'ai-settings': { ar: 'إعدادات الذكاء الاصطناعي', fr: 'Paramètres IA' },
  };

  function buildBreadcrumbs(pathname: string, lang: Language): BreadcrumbItem[] {
    const segments = pathname.split('/').filter(Boolean);
    if (segments.length === 0) return [];

    const homeLabel = routeLabels['']?.[lang] || (lang === 'ar' ? 'الرئيسية' : 'Accueil');
    const crumbs: BreadcrumbItem[] = [{ label: homeLabel, path: '/' }];

    let currentPath = '';
    for (const segment of segments) {
      currentPath += `/${segment}`;
      const label = routeLabels[segment]?.[lang] || decodeURIComponent(segment);
      crumbs.push({ label, path: currentPath });
    }

    return crumbs;
  }

  if (pathname === '/') return null;

  const crumbs = buildBreadcrumbs(pathname, lang);
  if (overrideLastLabel && crumbs.length > 0) {
    crumbs[crumbs.length - 1].label = overrideLastLabel;
  }
  if (crumbs.length < 2) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.label,
      item: `${origin}${crumb.path}`,
    })),
  };

  return (
    <>
      <Helmet>
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>
      <nav aria-label={lang === 'ar' ? 'مسار التنقل' : "Fil d'Ariane"} className="mb-4">
        <ol className="flex items-center gap-1 text-xs text-muted-foreground flex-wrap">
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <li key={crumb.path} className="flex items-center gap-1">
                {index > 0 && (lang === 'ar'
                  ? <ChevronLeft className="h-3 w-3 text-muted-foreground/50" />
                  : <ChevronRight className="h-3 w-3 text-muted-foreground/50" />
                )}
                {isLast ? (
                  <span className="text-foreground font-medium">
                    {index === 0 && <Home className="h-3 w-3 inline me-1" />}
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    to={crumb.path}
                    className="hover:text-foreground transition-colors"
                  >
                    {index === 0 && <Home className="h-3 w-3 inline me-1" />}
                    {crumb.label}
                  </Link>
                )}
              </li>
            );
          })}
        </ol>
      </nav>
    </>
  );
};

export default AutoBreadcrumb;
