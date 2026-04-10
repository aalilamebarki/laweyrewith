import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ChevronRight, Home } from 'lucide-react';

const routeLabels: Record<string, string> = {
  '': 'Accueil',
  'blog': 'Articles',
  'about': 'À propos',
  'court-map': 'Carte des tribunaux',
  'documents': 'Centre de documents',
  'ai-consultation': 'Consultant intelligent',
  'legal-fee-calculator': 'Calculateur de frais',
  'case-tracker': 'Suivi des dossiers',
  'dashboard': 'Tableau de bord',
  'cases': 'Dossiers',
  'court-sessions': 'Agenda des audiences',
  'clients': 'Clients',
  'articles': 'Articles',
  'analytics': 'Statistiques',
  'settings': 'Paramètres',
  'profile': 'Profil',
  'users': 'Utilisateurs',
  'newsletter': 'Newsletter',
  'reports': 'Rapports',
  'seo': 'Paramètres SEO',
  'audit-log': "Journal d'activité",
  'client-dashboard': 'Tableau de bord client',
  'knowledge-base': 'Base de connaissances',
  'document-generator': 'Générateur de documents',
  'letterheads': 'En-têtes',
  'billing': 'Facturation et finances',
  'archive-primary': 'Dossiers de première instance',
  'archive-notification': 'Dossiers de notification',
  'archive-execution': "Dossiers d'exécution",
  'central-archive': 'Archives centrales',
};

interface BreadcrumbItem {
  label: string;
  path: string;
}

function buildBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return [];

  const crumbs: BreadcrumbItem[] = [{ label: 'Accueil', path: '/' }];

  let currentPath = '';
  for (const segment of segments) {
    currentPath += `/${segment}`;
    const label = routeLabels[segment] || decodeURIComponent(segment);
    crumbs.push({ label, path: currentPath });
  }

  return crumbs;
}

interface AutoBreadcrumbProps {
  overrideLastLabel?: string;
}

const AutoBreadcrumb = ({ overrideLastLabel }: AutoBreadcrumbProps = {}) => {
  const { pathname } = useLocation();

  if (pathname === '/') return null;

  const crumbs = buildBreadcrumbs(pathname);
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
      <nav aria-label="Fil d'Ariane" className="mb-4">
        <ol className="flex items-center gap-1 text-xs text-muted-foreground flex-wrap">
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <li key={crumb.path} className="flex items-center gap-1">
                {index > 0 && <ChevronRight className="h-3 w-3 text-muted-foreground/50" />}
                {isLast ? (
                  <span className="text-foreground font-medium">
                    {index === 0 && <Home className="h-3 w-3 inline mr-1" />}
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    to={crumb.path}
                    className="hover:text-foreground transition-colors"
                  >
                    {index === 0 && <Home className="h-3 w-3 inline mr-1" />}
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
