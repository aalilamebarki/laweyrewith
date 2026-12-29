import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Search, X, Landmark, CalendarDays, Hash, Loader2, Scale } from 'lucide-react';
import SEOHead from '@/components/SEOHead';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/LanguageContext';
import { fetchCassationSearch, fetchCassationStats } from '@/lib/cassation-public';

const EXAMPLES = ['الطرد التعسفي', 'التقادم', 'النفقة', 'الإفراغ للاحتياج', 'الشفعة'];

const CassationSearch = () => {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') || '';
  const chamber = params.get('chamber') || '';
  const year = params.get('year') || '';
  const [input, setInput] = useState(q);

  useEffect(() => { setInput(q); }, [q]);

  // the URL holds the search, so results can be shared and the back button works
  const update = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    setParams(next, { replace: true });
  };

  useEffect(() => {
    const id = setTimeout(() => { if (input.trim() !== q) update({ q: input.trim() }); }, 450);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  const stats = useQuery({ queryKey: ['cassation-stats'], queryFn: fetchCassationStats, staleTime: 3600_000 });

  const search = useInfiniteQuery({
    queryKey: ['cassation-search', q, chamber, year],
    queryFn: ({ pageParam }) => fetchCassationSearch({ q, chamber, year, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 300_000,
  });

  const results = search.data?.pages.flatMap((p) => p.results) ?? [];
  const available = stats.data?.available !== false && search.data?.pages[0]?.available !== false;
  const count = stats.data?.count;

  return (
    <>
      <SEOHead
        title={t('قرارات محكمة النقض المغربية – بحث في النصوص الكاملة', 'Arrêts de la Cour de cassation du Maroc – recherche plein texte')}
        description={t(
          `ابحث مجاناً في ${count ? count.toLocaleString('fr-FR') : 'آلاف'} قرار من قرارات محكمة النقض المغربية بنصوصها الكاملة، حسب الموضوع أو رقم القرار أو الغرفة أو السنة.`,
          'Recherchez gratuitement dans les arrêts de la Cour de cassation marocaine, en texte intégral.',
        )}
        path="/cassation"
      />

      <div className="container mx-auto px-4 pt-4">
        <AutoBreadcrumb />
      </div>

      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-legal-navy/[0.04] via-background to-background" />
        <div className="container mx-auto px-4 relative z-10 py-10 md:py-16">
          <div className="max-w-3xl mx-auto text-center space-y-5">
            <Badge className="bg-legal-gold/10 text-legal-gold border-legal-gold/20 px-4 py-1.5 text-xs rounded-full">
              <Landmark className="h-3 w-3 ms-0 me-1.5" />
              {count ? t(`${count.toLocaleString('fr-FR')} قرار بنصه الكامل`, `${count.toLocaleString('fr-FR')} arrêts en texte intégral`) : t('قرارات محكمة النقض', 'Cour de cassation')}
            </Badge>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-foreground leading-[1.2]">
              {t('قرارات', 'Arrêts de la')}{' '}
              <span className="bg-gradient-to-l from-primary via-legal-gold to-legal-emerald bg-clip-text text-transparent">
                {t('محكمة النقض', 'Cour de cassation')}
              </span>
            </h1>
            <p className="text-muted-foreground max-w-xl mx-auto text-sm sm:text-base leading-relaxed">
              {t('ابحث بالموضوع أو بكلمات من النص أو برقم القرار (مثلاً 2023/80) أو برقم الملف.',
                 "Recherchez par sujet, par mots du texte, par numéro d'arrêt (ex. 2023/80) ou de dossier.")}
            </p>
            <div className="relative max-w-xl mx-auto">
              <Search className="absolute start-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground pointer-events-none" />
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') update({ q: input.trim() }); }}
                placeholder={t('مثال: الطرد التعسفي للأجير', 'Ex. : licenciement abusif')}
                className="ps-12 pe-16 h-14 text-base rounded-2xl border-border/40 bg-card shadow-lg shadow-foreground/[0.03]"
                aria-label={t('بحث في القرارات', 'Rechercher dans les arrêts')}
              />
              {input && (
                <button
                  onClick={() => { setInput(''); update({ q: '' }); }}
                  className="absolute end-4 top-1/2 -translate-y-1/2 h-7 w-7 rounded-full bg-muted flex items-center justify-center"
                  aria-label={t('مسح', 'Effacer')}
                >
                  <X className="h-3.5 w-3.5 text-muted-foreground" />
                </button>
              )}
            </div>
            {!q && (
              <div className="flex flex-wrap justify-center gap-2 text-xs">
                {EXAMPLES.map((ex) => (
                  <button key={ex} onClick={() => update({ q: ex })}
                    className="px-3 py-1.5 rounded-full bg-muted/50 hover:bg-muted text-muted-foreground transition-colors">
                    {ex}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Filters */}
      <div className="border-y border-border/30 bg-background">
        <div className="container mx-auto px-4 py-3 flex flex-col sm:flex-row gap-3 sm:items-center">
          <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-0.5 flex-1 min-w-0">
            <button onClick={() => update({ chamber: '' })}
              className={`shrink-0 px-4 py-2 rounded-full text-xs font-medium transition-colors ${!chamber ? 'bg-primary text-primary-foreground' : 'bg-muted/50 text-muted-foreground hover:bg-muted'}`}>
              {t('كل الغرف', 'Toutes les chambres')}
            </button>
            {stats.data?.chambers.map((c) => (
              <button key={c.key} onClick={() => update({ chamber: c.key })}
                className={`shrink-0 px-4 py-2 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${chamber === c.key ? 'bg-primary text-primary-foreground' : 'bg-muted/50 text-muted-foreground hover:bg-muted'}`}>
                {c.name} <span className="opacity-60">({c.count.toLocaleString('fr-FR')})</span>
              </button>
            ))}
          </div>
          <select
            value={year}
            onChange={(e) => update({ year: e.target.value })}
            className="h-9 rounded-full border border-border/40 bg-card px-4 text-xs shrink-0 sm:w-36"
            aria-label={t('السنة', 'Année')}
          >
            <option value="">{t('كل السنوات', 'Toutes les années')}</option>
            {stats.data?.years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
      </div>

      {/* Results */}
      <div className="container mx-auto px-4 py-8 md:py-12">
        <div className="max-w-3xl mx-auto space-y-4">
          {!available ? (
            <p className="text-center text-muted-foreground py-16">
              {t('قاعدة القرارات غير متوفرة حالياً.', 'La base des arrêts est indisponible pour le moment.')}
            </p>
          ) : search.isLoading ? (
            Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="rounded-2xl border border-border/30 p-5 space-y-3 animate-pulse">
                <div className="h-4 bg-muted rounded w-1/3" />
                <div className="h-5 bg-muted rounded w-3/4" />
                <div className="h-4 bg-muted rounded w-full" />
              </div>
            ))
          ) : search.isError ? (
            <p className="text-center text-destructive py-16">{t('تعذر البحث. حاول مرة أخرى.', 'La recherche a échoué. Réessayez.')}</p>
          ) : results.length === 0 ? (
            <div className="text-center py-16 space-y-3">
              <Scale className="h-10 w-10 mx-auto text-muted-foreground/50" />
              <p className="text-muted-foreground">{t('لا توجد قرارات مطابقة. جرّب كلمات أخرى أو أزل التصفية.', 'Aucun arrêt trouvé. Essayez d’autres mots ou retirez les filtres.')}</p>
            </div>
          ) : (
            <>
              <p className="text-sm text-muted-foreground">
                {q ? t('الأكثر صلة بالبحث أولاً', 'Les plus pertinents d’abord') : t('أحدث القرارات أولاً', 'Les plus récents d’abord')}
              </p>
              {results.map((r) => (
                <Link key={r.slug} to={`/cassation/${r.slug}${q ? `?q=${encodeURIComponent(q)}` : ''}`}
                  className="block rounded-2xl border border-border/40 bg-card p-5 hover:border-primary/30 hover:shadow-md transition-all">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground mb-2">
                    {r.chamber && <Badge variant="secondary" className="rounded-full font-normal">{r.chamber}</Badge>}
                    {r.date_ar && <span className="flex items-center gap-1"><CalendarDays className="h-3 w-3" />{r.date_ar}</span>}
                    {r.docket_number && <span className="flex items-center gap-1" dir="ltr"><Hash className="h-3 w-3" />{r.docket_number}</span>}
                  </div>
                  <h2 className="font-bold text-foreground leading-snug mb-2">
                    {t('القرار عدد', 'Arrêt n°')} <span dir="ltr">{r.decision_number}</span>
                  </h2>
                  <p className="text-sm text-muted-foreground leading-relaxed line-clamp-4 whitespace-pre-line" dir="rtl">{r.excerpt}</p>
                </Link>
              ))}
              {search.hasNextPage && (
                <div className="text-center pt-2">
                  <Button variant="outline" className="rounded-full" onClick={() => search.fetchNextPage()} disabled={search.isFetchingNextPage}>
                    {search.isFetchingNextPage && <Loader2 className="h-4 w-4 animate-spin me-2" />}
                    {t('عرض المزيد', 'Afficher plus')}
                  </Button>
                </div>
              )}
            </>
          )}
          {(search.data?.pages[0]?.attribution || stats.data?.attribution) && (
            <p className="text-[11px] text-muted-foreground/80 text-center pt-6" dir="rtl">
              {search.data?.pages[0]?.attribution || stats.data?.attribution}
            </p>
          )}
        </div>
      </div>
    </>
  );
};

export default CassationSearch;
