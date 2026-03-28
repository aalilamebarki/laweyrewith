import { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { motion, AnimatePresence } from 'framer-motion';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { COURT_HIERARCHY, type AppellateCourt, type CourtCategory } from '@/lib/court-mapping';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Scale, Search, Building2, ChevronDown, ChevronUp,
  Gavel, CalendarDays, ExternalLink, LayoutGrid, List,
  Network, MapPin, ArrowLeft, Landmark, Briefcase,
  ShieldCheck, TreePine, ChevronLeft,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import Navbar from '@/components/landing/Navbar';
import Footer from '@/components/landing/Footer';

type ViewMode = 'tree' | 'cards' | 'table';

const CATEGORY_CONFIG: Record<CourtCategory, { label: string; icon: typeof Scale; color: string; bg: string; border: string; count: number }> = {
  civil: {
    label: 'محاكم مدنية وجنائية',
    icon: Landmark,
    color: 'text-blue-600 dark:text-blue-400',
    bg: 'bg-blue-50 dark:bg-blue-950/50',
    border: 'border-blue-200 dark:border-blue-800',
    count: COURT_HIERARCHY.filter(c => c.category === 'civil').length,
  },
  commercial: {
    label: 'محاكم تجارية',
    icon: Briefcase,
    color: 'text-amber-600 dark:text-amber-400',
    bg: 'bg-amber-50 dark:bg-amber-950/50',
    border: 'border-amber-200 dark:border-amber-800',
    count: COURT_HIERARCHY.filter(c => c.category === 'commercial').length,
  },
  administrative: {
    label: 'محاكم إدارية',
    icon: ShieldCheck,
    color: 'text-emerald-600 dark:text-emerald-400',
    bg: 'bg-emerald-50 dark:bg-emerald-950/50',
    border: 'border-emerald-200 dark:border-emerald-800',
    count: COURT_HIERARCHY.filter(c => c.category === 'administrative').length,
  },
};

const totalPrimary = COURT_HIERARCHY.reduce((sum, c) => sum + c.primaryCourts.length, 0);

const CourtMap = () => {
  const [viewMode, setViewMode] = useState<ViewMode>('tree');
  const [search, setSearch] = useState('');
  const [expandedCourts, setExpandedCourts] = useState<Set<string>>(new Set());
  const { user } = useAuth();

  const { data: courtStats } = useQuery({
    queryKey: ['court_stats', user?.id],
    queryFn: async () => {
      const session = await supabase.auth.getSession();
      const token = session.data.session?.access_token;
      if (!token) return { stats: [], authenticated: false };
      const res = await fetch('/api/courts/stats', {
        headers: { Authorization: `Bearer ${token}` },
      });
      return res.json();
    },
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });

  const statsMap = useMemo(() => {
    const map: Record<string, { cases: number; sessions: number }> = {};
    if (courtStats?.stats) {
      for (const s of courtStats.stats) {
        map[s.court] = { cases: s.cases, sessions: s.sessions };
      }
    }
    return map;
  }, [courtStats]);

  const filteredHierarchy = useMemo(() => {
    if (!search.trim()) return COURT_HIERARCHY;
    const q = search.trim().toLowerCase();
    return COURT_HIERARCHY.filter(court =>
      court.label.toLowerCase().includes(q) ||
      court.primaryCourts.some(pc => pc.label.toLowerCase().includes(q))
    );
  }, [search]);

  const toggleCourt = (label: string) => {
    setExpandedCourts(prev => {
      const next = new Set(prev);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });
  };

  const expandAll = (category: CourtCategory) => {
    const courts = filteredHierarchy.filter(c => c.category === category);
    setExpandedCourts(prev => {
      const next = new Set(prev);
      const allExpanded = courts.every(c => next.has(c.label));
      if (allExpanded) {
        courts.forEach(c => next.delete(c.label));
      } else {
        courts.forEach(c => next.add(c.label));
      }
      return next;
    });
  };

  const getCourtBadge = (courtName: string) => {
    const stat = statsMap[courtName];
    if (!stat || (stat.cases === 0 && stat.sessions === 0)) return null;
    return stat;
  };

  const renderTreeView = (courts: AppellateCourt[]) => (
    <div className="space-y-2">
      {courts.map((court) => {
        const isExpanded = expandedCourts.has(court.label);
        const config = CATEGORY_CONFIG[court.category];
        const badge = getCourtBadge(court.label);

        return (
          <div key={court.label} className="group">
            <button
              onClick={() => toggleCourt(court.label)}
              className={cn(
                'w-full flex items-center gap-3 p-3 rounded-xl border transition-all duration-200',
                'hover:shadow-md hover:-translate-y-0.5',
                isExpanded ? `${config.bg} ${config.border}` : 'bg-card border-border hover:border-border/80',
              )}
            >
              <div className={cn('h-9 w-9 rounded-lg flex items-center justify-center shrink-0', config.bg)}>
                <config.icon className={cn('h-4 w-4', config.color)} />
              </div>
              <div className="flex-1 text-right min-w-0">
                <p className="text-sm font-semibold text-foreground truncate">{court.label}</p>
                <p className="text-[11px] text-muted-foreground">
                  {court.primaryCourts.length} محكمة ابتدائية
                </p>
              </div>
              {badge && user && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {badge.cases > 0 && (
                    <Badge variant="secondary" className="h-5 px-1.5 text-[10px] gap-1">
                      <Gavel className="h-2.5 w-2.5" />
                      {badge.cases}
                    </Badge>
                  )}
                  {badge.sessions > 0 && (
                    <Badge variant="outline" className="h-5 px-1.5 text-[10px] gap-1 border-blue-300 text-blue-600">
                      <CalendarDays className="h-2.5 w-2.5" />
                      {badge.sessions}
                    </Badge>
                  )}
                </div>
              )}
              {isExpanded ? (
                <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
              ) : (
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
              )}
            </button>

            <AnimatePresence>
              {isExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.25 }}
                  className="overflow-hidden"
                >
                  <div className="mr-5 mt-1 border-r-2 border-dashed border-border pr-4 space-y-1 py-2">
                    {court.primaryCourts.map((pc) => {
                      const pcBadge = getCourtBadge(pc.label);
                      return (
                        <div
                          key={pc.label}
                          className="flex items-center gap-2.5 p-2.5 rounded-lg hover:bg-accent/50 transition-colors group/item"
                        >
                          <div className="h-2 w-2 rounded-full bg-border shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-foreground truncate">{pc.label}</p>
                          </div>
                          {pcBadge && user && (
                            <div className="flex items-center gap-1 shrink-0">
                              {pcBadge.cases > 0 && (
                                <span className="text-[10px] text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                                  {pcBadge.cases} ملف
                                </span>
                              )}
                              {pcBadge.sessions > 0 && (
                                <span className="text-[10px] text-blue-600 bg-blue-50 dark:bg-blue-950/40 px-1.5 py-0.5 rounded">
                                  {pcBadge.sessions} جلسة
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </div>
  );

  const renderCardsView = (courts: AppellateCourt[]) => (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {courts.map((court) => {
        const config = CATEGORY_CONFIG[court.category];
        const badge = getCourtBadge(court.label);
        return (
          <motion.div
            key={court.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
          >
            <Card className={cn('border transition-all hover:shadow-lg hover:-translate-y-1', config.border)}>
              <CardContent className="p-4">
                <div className="flex items-start gap-3 mb-3">
                  <div className={cn('h-10 w-10 rounded-xl flex items-center justify-center shrink-0', config.bg)}>
                    <config.icon className={cn('h-5 w-5', config.color)} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-foreground leading-snug">{court.label}</p>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {court.primaryCourts.length} محكمة ابتدائية
                    </p>
                  </div>
                  {badge && user && badge.cases > 0 && (
                    <Badge className="shrink-0 text-[10px]">{badge.cases} ملف</Badge>
                  )}
                </div>
                <div className="space-y-1">
                  {court.primaryCourts.slice(0, 4).map(pc => (
                    <div key={pc.label} className="flex items-center gap-2 text-xs text-muted-foreground">
                      <MapPin className="h-3 w-3 shrink-0" />
                      <span className="truncate">{pc.label}</span>
                    </div>
                  ))}
                  {court.primaryCourts.length > 4 && (
                    <p className="text-[10px] text-muted-foreground/60 pr-5">
                      + {court.primaryCourts.length - 4} محكمة أخرى
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        );
      })}
    </div>
  );

  const renderTableView = (courts: AppellateCourt[]) => (
    <div className="rounded-xl border border-border overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-muted/50 border-b border-border">
            <th className="text-right p-3 text-xs font-semibold text-muted-foreground">محكمة الاستئناف</th>
            <th className="text-right p-3 text-xs font-semibold text-muted-foreground">التخصص</th>
            <th className="text-center p-3 text-xs font-semibold text-muted-foreground">عدد المحاكم الابتدائية</th>
            {user && (
              <>
                <th className="text-center p-3 text-xs font-semibold text-muted-foreground">الملفات</th>
                <th className="text-center p-3 text-xs font-semibold text-muted-foreground">الجلسات</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {courts.map((court, i) => {
            const config = CATEGORY_CONFIG[court.category];
            const badge = getCourtBadge(court.label);
            return (
              <tr
                key={court.label}
                className={cn('border-b border-border/50 hover:bg-accent/30 transition-colors cursor-pointer', i % 2 === 0 ? 'bg-transparent' : 'bg-muted/20')}
                onClick={() => toggleCourt(court.label)}
              >
                <td className="p-3">
                  <div className="flex items-center gap-2">
                    <config.icon className={cn('h-4 w-4 shrink-0', config.color)} />
                    <span className="font-medium text-foreground">{court.label}</span>
                  </div>
                </td>
                <td className="p-3">
                  <Badge variant="outline" className={cn('text-[10px]', config.color, config.border)}>
                    {config.label.replace('محاكم ', '')}
                  </Badge>
                </td>
                <td className="p-3 text-center font-mono text-foreground">{court.primaryCourts.length}</td>
                {user && (
                  <>
                    <td className="p-3 text-center font-mono">{badge?.cases || 0}</td>
                    <td className="p-3 text-center font-mono">{badge?.sessions || 0}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const renderView = (courts: AppellateCourt[]) => {
    if (courts.length === 0) {
      return (
        <div className="text-center py-16">
          <Search className="h-10 w-10 text-muted-foreground/30 mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">لا توجد نتائج للبحث "{search}"</p>
        </div>
      );
    }
    switch (viewMode) {
      case 'tree': return renderTreeView(courts);
      case 'cards': return renderCardsView(courts);
      case 'table': return renderTableView(courts);
    }
  };

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: "خريطة المحاكم المغربية",
    description: "التسلسل الهرمي الكامل للنظام القضائي المغربي: محاكم الاستئناف والمحاكم الابتدائية",
    url: typeof window !== 'undefined' ? window.location.href : '',
  };

  return (
    <>
      <Helmet>
        <title>خريطة المحاكم المغربية — محاماة ذكية</title>
        <meta name="description" content="خريطة تفاعلية شاملة للنظام القضائي المغربي: 32 محكمة استئناف (مدنية، تجارية، إدارية) وكل المحاكم الابتدائية التابعة لها." />
        <meta name="keywords" content="محاكم المغرب، محكمة الاستئناف، المحكمة الابتدائية، المحكمة التجارية، المحكمة الإدارية، خريطة المحاكم" />
        <script type="application/ld+json">{JSON.stringify(jsonLd)}</script>
      </Helmet>

      <Navbar />

      <main className="min-h-screen pt-20 pb-16" dir="rtl">
        <div className="container mx-auto px-4 max-w-6xl">

          {/* Header */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center mb-10"
          >
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-primary/10 text-primary text-xs font-medium mb-4">
              <Scale className="h-3.5 w-3.5" />
              النظام القضائي المغربي
            </div>
            <h1 className="text-3xl md:text-4xl font-bold text-foreground mb-3">
              خريطة المحاكم
            </h1>
            <p className="text-muted-foreground max-w-2xl mx-auto">
              التسلسل الهرمي الكامل للمحاكم المغربية: من محكمة النقض إلى محاكم الاستئناف والمحاكم الابتدائية
            </p>
          </motion.div>

          {/* Stats Overview */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-8"
          >
            <div className="p-4 rounded-2xl border border-primary/20 bg-primary/5 text-center">
              <p className="text-2xl font-black text-primary">1</p>
              <p className="text-[11px] text-muted-foreground mt-1">محكمة النقض</p>
            </div>
            {(Object.entries(CATEGORY_CONFIG) as [CourtCategory, typeof CATEGORY_CONFIG[CourtCategory]][]).map(([key, config]) => (
              <div key={key} className={cn('p-4 rounded-2xl border text-center', config.border, config.bg)}>
                <p className={cn('text-2xl font-black', config.color)}>{config.count}</p>
                <p className="text-[11px] text-muted-foreground mt-1">
                  {key === 'civil' ? 'استئناف مدني' : key === 'commercial' ? 'استئناف تجاري' : 'استئناف إداري'}
                </p>
              </div>
            ))}
          </motion.div>

          {/* Cassation Court */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="mb-6"
          >
            <div className="p-4 rounded-2xl border-2 border-primary/30 bg-gradient-to-l from-primary/5 to-transparent flex items-center gap-4">
              <div className="h-12 w-12 rounded-xl bg-primary flex items-center justify-center shrink-0 shadow-lg shadow-primary/30">
                <Scale className="h-6 w-6 text-primary-foreground" />
              </div>
              <div>
                <p className="text-lg font-bold text-foreground">محكمة النقض</p>
                <p className="text-xs text-muted-foreground">الرباط — أعلى هيئة قضائية في المملكة المغربية</p>
              </div>
              <div className="flex-1" />
              <a
                href="https://www.courdecassation.ma"
                target="_blank"
                rel="noopener noreferrer"
                className="hidden md:flex"
              >
                <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                  <ExternalLink className="h-3 w-3" />
                  الموقع الرسمي
                </Button>
              </a>
            </div>
          </motion.div>

          {/* Search + View Controls */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 mb-6">
            <div className="relative flex-1 w-full">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="ابحث عن محكمة..."
                className="pr-9 h-10"
              />
            </div>
            <div className="flex items-center gap-1 bg-muted/50 rounded-lg p-0.5 border border-border">
              {([
                { mode: 'tree' as ViewMode, icon: Network, label: 'شجرة' },
                { mode: 'cards' as ViewMode, icon: LayoutGrid, label: 'بطاقات' },
                { mode: 'table' as ViewMode, icon: List, label: 'جدول' },
              ]).map(v => (
                <Button
                  key={v.mode}
                  variant={viewMode === v.mode ? 'secondary' : 'ghost'}
                  size="sm"
                  className="gap-1.5 h-8 text-xs px-3"
                  onClick={() => setViewMode(v.mode)}
                >
                  <v.icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{v.label}</span>
                </Button>
              ))}
            </div>
          </div>

          {/* Tabs */}
          <Tabs defaultValue="civil" className="space-y-6">
            <TabsList className="bg-muted/50 border border-border p-1 h-auto flex-wrap">
              {(Object.entries(CATEGORY_CONFIG) as [CourtCategory, typeof CATEGORY_CONFIG[CourtCategory]][]).map(([key, config]) => (
                <TabsTrigger
                  key={key}
                  value={key}
                  className="gap-2 data-[state=active]:shadow-sm text-xs sm:text-sm px-3 sm:px-4"
                >
                  <config.icon className="h-4 w-4" />
                  {config.label}
                  <Badge variant="secondary" className="h-4 px-1.5 text-[10px]">
                    {config.count}
                  </Badge>
                </TabsTrigger>
              ))}
            </TabsList>

            {(Object.keys(CATEGORY_CONFIG) as CourtCategory[]).map(category => {
              const courts = filteredHierarchy.filter(c => c.category === category);
              const config = CATEGORY_CONFIG[category];
              return (
                <TabsContent key={category} value={category} className="space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="text-xs text-muted-foreground">
                      {courts.length} محكمة استئناف · {courts.reduce((s, c) => s + c.primaryCourts.length, 0)} محكمة ابتدائية
                    </p>
                    {viewMode === 'tree' && courts.length > 0 && (
                      <Button variant="ghost" size="sm" className="text-xs h-7 gap-1" onClick={() => expandAll(category)}>
                        {courts.every(c => expandedCourts.has(c.label)) ? 'طي الكل' : 'توسيع الكل'}
                      </Button>
                    )}
                  </div>
                  {renderView(courts)}
                </TabsContent>
              );
            })}
          </Tabs>

          {/* Bottom Summary */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 0.3 }}
            className="mt-10 p-5 rounded-2xl border border-border bg-muted/20 text-center"
          >
            <p className="text-xs text-muted-foreground mb-2">المصدر: مرسوم 2.23.665 — التنظيم القضائي للمملكة المغربية</p>
            <div className="flex flex-wrap justify-center gap-4 text-xs text-muted-foreground">
              <span>إجمالي محاكم الاستئناف: <strong className="text-foreground">{COURT_HIERARCHY.length}</strong></span>
              <span>إجمالي المحاكم الابتدائية: <strong className="text-foreground">{totalPrimary}</strong></span>
            </div>
            <div className="mt-3">
              <a href="https://www.mahakim.ma" target="_blank" rel="noopener noreferrer">
                <Button variant="outline" size="sm" className="gap-2 text-xs">
                  <ExternalLink className="h-3 w-3" />
                  بوابة محاكم الرسمية
                </Button>
              </a>
            </div>
          </motion.div>
        </div>
      </main>

      <Footer />
    </>
  );
};

export default CourtMap;
