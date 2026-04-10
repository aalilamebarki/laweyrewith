import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Scale, Menu, X, ChevronRight, BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';
import ThemeToggle from '@/components/ThemeToggle';
import { motion, AnimatePresence } from 'framer-motion';
import { cn } from '@/lib/utils';

interface BreadcrumbItem { label: string; href?: string }

interface CourtSubpageLayoutProps {
  children: React.ReactNode;
  breadcrumbs?: BreadcrumbItem[];
  activeSlug?: string;
}

export const COURT_MAP_SUBPAGES = [
  { slug: 'محكمة-النقض',           label: 'Cour de Cassation' },
  { slug: 'درجات-التقاضي',          label: 'Degrés de juridiction' },
  { slug: 'الاختصاص-القضائي',       label: 'Compétence judiciaire' },
  { slug: 'المحاكم-التجارية',        label: 'Tribunaux de commerce' },
  { slug: 'المحاكم-الادارية',        label: 'Tribunaux administratifs' },
  { slug: 'رموز-الملفات-القضائية',   label: 'Codes des dossiers' },
  { slug: 'صعوبات-المقاولة',         label: "Difficultés d'entreprise" },
];

export default function CourtSubpageLayout({ children, breadcrumbs = [], activeSlug }: CourtSubpageLayoutProps) {
  const [mobileNav, setMobileNav] = useState(false);

  return (
    <div className="min-h-screen bg-background" dir="ltr">
      <nav className="sticky top-0 z-50 bg-background/80 backdrop-blur-2xl border-b border-border/30">
        <div className="container mx-auto px-4 flex items-center justify-between h-16">
          <Link to="/" className="flex items-center gap-2.5" dir="ltr">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center">
              <Scale className="h-4 w-4 text-primary-foreground" />
            </div>
            <span className="text-sm font-bold text-foreground">NIBRAS - Elite Juris</span>
          </Link>
          <div className="hidden md:flex items-center gap-1">
            <Link to="/blog" className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-accent">Articles</Link>
            <Link to="/court-map" className="px-3 py-1.5 text-xs text-primary font-medium transition-colors rounded-lg bg-primary/5">Carte des tribunaux</Link>
            <Link to="/ai-consultation" className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-accent">Consultant IA</Link>
            <ThemeToggle />
            <div className="w-px h-5 bg-border mx-1" />
            <Link to="/auth"><Button size="sm" className="rounded-full px-5 text-xs">Connexion</Button></Link>
          </div>
          <button className="md:hidden p-2 rounded-lg hover:bg-accent" onClick={() => setMobileNav(!mobileNav)}>
            {mobileNav ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
        <AnimatePresence>
          {mobileNav && (
            <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}
              className="md:hidden bg-background/95 backdrop-blur-xl border-b border-border p-4 space-y-2">
              <Link to="/blog" className="block px-4 py-3 rounded-xl text-sm hover:bg-accent" onClick={() => setMobileNav(false)}>Articles</Link>
              <Link to="/court-map" className="block px-4 py-3 rounded-xl text-sm text-primary font-medium bg-primary/5" onClick={() => setMobileNav(false)}>Carte des tribunaux</Link>
              <Link to="/ai-consultation" className="block px-4 py-3 rounded-xl text-sm hover:bg-accent" onClick={() => setMobileNav(false)}>Consultant IA</Link>
              <Link to="/auth" onClick={() => setMobileNav(false)}><Button size="sm" className="w-full mt-2 rounded-full">Se connecter</Button></Link>
            </motion.div>
          )}
        </AnimatePresence>
      </nav>

      {breadcrumbs.length > 0 && (
        <nav aria-label="breadcrumb" className="container mx-auto px-4 py-2.5">
          <ol className="flex items-center gap-1.5 text-xs text-muted-foreground flex-wrap" itemScope itemType="https://schema.org/BreadcrumbList">
            <li itemProp="itemListElement" itemScope itemType="https://schema.org/ListItem">
              <Link to="/" itemProp="item" className="hover:text-foreground transition-colors"><span itemProp="name">Accueil</span></Link>
              <meta itemProp="position" content="1" />
            </li>
            {breadcrumbs.map((b, i) => (
              <li key={i} className="flex items-center gap-1.5" itemProp="itemListElement" itemScope itemType="https://schema.org/ListItem">
                <ChevronRight className="h-3 w-3 opacity-40" />
                {b.href ? (
                  <Link to={b.href} itemProp="item" className="hover:text-foreground transition-colors"><span itemProp="name">{b.label}</span></Link>
                ) : (
                  <span itemProp="name" className="text-foreground font-medium">{b.label}</span>
                )}
                <meta itemProp="position" content={String(i + 2)} />
              </li>
            ))}
          </ol>
        </nav>
      )}

      {children}

      <footer className="border-t border-border/20 bg-muted/20 mt-16">
        <div className="container mx-auto px-4 py-10" dir="ltr">
          <div className="flex items-center gap-3 mb-6">
            <BookOpen className="h-4 w-4 text-primary" />
            <h2 className="text-sm font-bold text-foreground">Guide de l'organisation judiciaire du Maroc</h2>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 mb-8">
            {COURT_MAP_SUBPAGES.map(p => (
              <Link key={p.slug} to={`/court-map/${p.slug}`}
                className={cn(
                  'px-3 py-2.5 rounded-xl text-xs font-medium transition-colors text-left',
                  activeSlug === p.slug
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background hover:bg-primary/5 text-muted-foreground hover:text-foreground border border-border/40'
                )}>
                {p.label}
              </Link>
            ))}
          </div>
          <div className="flex items-center justify-between text-xs text-muted-foreground pt-4 border-t border-border/20">
            <span>© {new Date().getFullYear()} NIBRAS - Elite Juris — Tous droits réservés</span>
            <Link to="/court-map" className="hover:text-primary transition-colors">Carte complète des tribunaux</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
