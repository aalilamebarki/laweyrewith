import { useMemo, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarDays, Check, Copy, FileText, Hash, Landmark, Printer, Scale } from 'lucide-react';
import SEOHead from '@/components/SEOHead';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';
import { useToast } from '@/hooks/use-toast';
import { fetchCassationDecision } from '@/lib/cassation-public';
import { normalizeForHighlight } from '@/lib/cassation-highlight';

/** Wraps the searched words in <mark>, matching Arabic letter variants (أ/ا, ة/ه...). */
function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  if (!terms.length) return <>{text}</>;
  const parts = text.split(/(\s+)/);
  return (
    <>
      {parts.map((w, i) => {
        const n = normalizeForHighlight(w);
        const hit = n.length > 1 && terms.some((t) => n.includes(t));
        return hit ? <mark key={i} className="bg-legal-gold/20 text-foreground rounded px-0.5">{w}</mark> : w;
      })}
    </>
  );
}

const CassationDecision = () => {
  const { slug = '' } = useParams<{ slug: string }>();
  const [params] = useSearchParams();
  const q = params.get('q') || '';
  const { t } = useLanguage();
  const { toast } = useToast();
  const [copied, setCopied] = useState<'citation' | 'text' | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['cassation-decision', slug],
    queryFn: () => fetchCassationDecision(slug),
    staleTime: 3600_000,
    retry: (n, err) => !String((err as Error)?.message).includes('not_found') && n < 2,
  });

  const terms = useMemo(
    () => normalizeForHighlight(q).split(/\s+/).filter((w) => w.length > 2).map((w) => w.replace(/^(وال|بال|كال|فال|لل|ال)/, '')).filter((w) => w.length > 1),
    [q],
  );

  const copy = async (kind: 'citation' | 'text', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      toast({ title: t('تعذر النسخ', 'Copie impossible'), variant: 'destructive' });
    }
  };

  if (isLoading) {
    return (
      <div className="container mx-auto px-4 py-10 max-w-3xl space-y-4 animate-pulse">
        <div className="h-6 bg-muted rounded w-2/3" />
        <div className="h-4 bg-muted rounded w-1/2" />
        {Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-4 bg-muted rounded w-full" />)}
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="container mx-auto px-4 py-20 max-w-xl text-center space-y-4">
        <SEOHead title={t('قرار غير موجود', 'Arrêt introuvable')} path={`/cassation/${slug}`} noIndex />
        <Scale className="h-10 w-10 mx-auto text-muted-foreground/50" />
        <p className="text-muted-foreground">{t('لم يتم العثور على هذا القرار.', 'Cet arrêt est introuvable.')}</p>
        <Button asChild variant="outline" className="rounded-full">
          <Link to="/cassation">{t('العودة إلى البحث', 'Retour à la recherche')}</Link>
        </Button>
      </div>
    );
  }

  const r = data.ruling;
  const paragraphs = r.text.split(/\n+/).map((p) => p.trim()).filter(Boolean);
  const meta = [
    { icon: Hash, label: t('رقم القرار', 'N° de l’arrêt'), value: r.decision_number, ltr: true },
    { icon: FileText, label: t('رقم الملف', 'N° du dossier'), value: r.docket_number, ltr: true },
    { icon: CalendarDays, label: t('التاريخ', 'Date'), value: r.date_ar },
    { icon: Landmark, label: t('الغرفة', 'Chambre'), value: r.chamber },
  ].filter((m) => m.value);

  return (
    <>
      <SEOHead
        title={r.title}
        description={r.summary.slice(0, 155)}
        path={`/cassation/${r.slug}`}
        type="article"
        publishedTime={r.date || undefined}
        section={r.chamber || undefined}
      />

      <div className="container mx-auto px-4 pt-4">
        <AutoBreadcrumb overrideLastLabel={`${t('القرار عدد', 'Arrêt n°')} ${r.decision_number || ''}`} />
      </div>

      <div className="container mx-auto px-4 py-6 md:py-10">
        <div className="max-w-3xl mx-auto">
          <Link to={q ? `/cassation?q=${encodeURIComponent(q)}` : '/cassation'}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-primary mb-5 print:hidden">
            <ArrowRight className="h-4 w-4 ltr:rotate-180" />
            {q ? t('العودة إلى نتائج البحث', 'Retour aux résultats') : t('كل القرارات', 'Tous les arrêts')}
          </Link>

          <header className="space-y-4 mb-6">
            <Badge className="bg-legal-gold/10 text-legal-gold border-legal-gold/20 rounded-full">{t('محكمة النقض', 'Cour de cassation')}</Badge>
            <h1 className="text-xl sm:text-2xl md:text-3xl font-bold text-foreground leading-snug" dir="rtl">{r.title}</h1>
            <dl className="grid grid-cols-2 gap-3">
              {meta.map((m) => (
                <div key={m.label} className="rounded-xl border border-border/40 bg-card p-3">
                  <dt className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><m.icon className="h-3 w-3" />{m.label}</dt>
                  <dd className="font-semibold text-sm text-foreground mt-1" dir={m.ltr ? 'ltr' : undefined}
                    style={m.ltr ? { textAlign: 'start' } : undefined}>{m.value}</dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2 print:hidden">
              <Button size="sm" className="rounded-full gap-1.5" onClick={() => copy('citation', r.citation)}>
                {copied === 'citation' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {t('نسخ المرجع', 'Copier la référence')}
              </Button>
              <Button size="sm" variant="outline" className="rounded-full gap-1.5" onClick={() => copy('text', `${r.citation}\n\n${r.text}`)}>
                {copied === 'text' ? <Check className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                {t('نسخ النص كاملاً', 'Copier le texte')}
              </Button>
              <Button size="sm" variant="outline" className="rounded-full gap-1.5" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />{t('طباعة', 'Imprimer')}
              </Button>
            </div>
          </header>

          <article className="rounded-2xl border border-border/40 bg-card p-5 sm:p-8 space-y-4 text-[15px] sm:text-base leading-loose text-foreground" dir="rtl" lang="ar">
            {paragraphs.map((p, i) => (
              <p key={i}><Highlighted text={p} terms={terms} /></p>
            ))}
          </article>

          <p className="text-[11px] text-muted-foreground/80 mt-4" dir="rtl">{data.attribution}</p>

          <div className="mt-8 rounded-2xl border border-primary/20 bg-primary/5 p-5 space-y-3 print:hidden">
            <p className="font-semibold text-foreground">{t('تكتب مقالاً افتتاحياً أو مذكرة؟', 'Vous rédigez une requête ou un mémoire ?')}</p>
            <p className="text-sm text-muted-foreground">
              {t('نبراس يكتب مسودة المقال والمذكرة الجوابية والتعقيبية ويستشهد تلقائياً بقرارات محكمة النقض المناسبة لملفك.',
                 'NIBRAS rédige vos requêtes et mémoires en citant automatiquement les arrêts pertinents de la Cour de cassation.')}
            </p>
            <Button asChild size="sm" className="rounded-full"><Link to="/auth">{t('جرّب نبراس', 'Essayer NIBRAS')}</Link></Button>
          </div>

          {data.related.length > 0 && (
            <section className="mt-10 space-y-3 print:hidden">
              <h2 className="text-lg font-bold text-foreground">{t('قرارات في موضوع قريب', 'Arrêts sur un sujet proche')}</h2>
              {data.related.map((x) => (
                <Link key={x.slug} to={`/cassation/${x.slug}`}
                  className="block rounded-xl border border-border/40 bg-card p-4 hover:border-primary/30 transition-colors">
                  <div className="flex flex-wrap gap-2 text-xs text-muted-foreground mb-1">
                    <span>{t('القرار عدد', 'Arrêt n°')} <span dir="ltr">{x.decision_number}</span></span>
                    <span>·</span><span>{x.date_ar}</span>
                  </div>
                  <p className="text-sm text-muted-foreground line-clamp-2" dir="rtl">{x.excerpt}</p>
                </Link>
              ))}
            </section>
          )}
        </div>
      </div>
    </>
  );
};

export default CassationDecision;
