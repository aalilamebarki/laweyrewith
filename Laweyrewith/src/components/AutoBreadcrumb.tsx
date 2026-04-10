import { Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { ChevronLeft, Home } from 'lucide-react';

const routeLabels: Record<string, string> = {
  '': 'الرئيسية',
  'blog': 'المقالات',
  'about': 'من نحن',
  'court-map': 'خريطة المحاكم',
  'documents': 'مركز الوثائق',
  'ai-consultation': 'المستشار الذكي',
  'legal-fee-calculator': 'حاسبة الرسوم',
  'case-tracker': 'تتبع القضايا',
  'dashboard': 'لوحة التحكم',
  'cases': 'الملفات',
  'court-sessions': 'يومية الجلسات',
  'clients': 'الموكلين',
  'articles': 'المقالات',
  'analytics': 'الإحصائيات',
  'settings': 'الإعدادات',
  'profile': 'الملف الشخصي',
  'users': 'المستخدمون',
  'newsletter': 'النشرة البريدية',
  'reports': 'التقارير',
  'seo': 'إعدادات SEO',
  'audit-log': 'سجل النشاط',
  'client-dashboard': 'لوحة الموكل',
  'knowledge-base': 'قاعدة المعرفة',
  'document-generator': 'مولّد المستندات',
  'letterheads': 'الترويسات',
  'billing': 'الفوترة والمالية',
  'archive-primary': 'الملفات الابتدائية',
  'archive-notification': 'الملفات التبليغية',
  'archive-execution': 'الملفات التنفيذية',
  'central-archive': 'الأرشيف المركزي',
};

interface BreadcrumbItem {
  label: string;
  path: string;
}

function buildBreadcrumbs(pathname: string): BreadcrumbItem[] {
  const segments = pathname.split('/').filter(Boolean);
  if (segments.length === 0) return [];

  const crumbs: BreadcrumbItem[] = [{ label: 'الرئيسية', path: '/' }];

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
      <nav aria-label="مسار التنقل" className="mb-4">
        <ol className="flex items-center gap-1 text-xs text-muted-foreground flex-wrap">
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <li key={crumb.path} className="flex items-center gap-1">
                {index > 0 && <ChevronLeft className="h-3 w-3 text-muted-foreground/50" />}
                {isLast ? (
                  <span className="text-foreground font-medium">
                    {index === 0 && <Home className="h-3 w-3 inline ml-1" />}
                    {crumb.label}
                  </span>
                ) : (
                  <Link
                    to={crumb.path}
                    className="hover:text-foreground transition-colors"
                  >
                    {index === 0 && <Home className="h-3 w-3 inline ml-1" />}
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
