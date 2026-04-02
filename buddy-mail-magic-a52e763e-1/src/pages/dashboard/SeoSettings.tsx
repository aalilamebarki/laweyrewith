import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  Globe, Rss, FileCode, RefreshCw, ExternalLink,
  CheckCircle2, AlertCircle, Clock, TrendingUp,
} from 'lucide-react';
import { apiPublicGet, apiPost } from '@/lib/api';

const BLOG_URL    = import.meta.env.VITE_BLOG_URL || 'http://localhost:3002';
const BACKEND_URL = import.meta.env.VITE_API_URL  || '';

interface ArticleStats {
  total: number;
  published: number;
  draft: number;
  lastPublished: string | null;
  categories: Record<string, number>;
  avgSeoScore: number;
}

interface SeoCheck {
  label: string;
  url: string;
  status: 'ok' | 'error' | 'loading';
  details?: string;
}

function seoScore(a: {
  seo_title?: string; title?: string;
  seo_description?: string; excerpt?: string;
  slug?: string; cover_image?: string;
  tags?: string[]; category?: string;
  faq?: unknown[];
}): number {
  let score = 0;
  const title = a.seo_title || a.title || '';
  if (title.length >= 30 && title.length <= 60) score += 20;
  const desc = a.seo_description || a.excerpt || '';
  if (desc.length >= 120 && desc.length <= 160) score += 20;
  if (a.slug) score += 15;
  if (a.cover_image) score += 15;
  if ((a.tags?.length || 0) >= 3) score += 10;
  if (a.category) score += 10;
  if ((a.faq as unknown[])?.length >= 2) score += 10;
  score += 10;
  return Math.min(score, 100);
}

const SeoSettings = () => {
  const [stats, setStats]       = useState<ArticleStats | null>(null);
  const [checks, setChecks]     = useState<SeoCheck[]>([]);
  const [revalidating, setRevalidating] = useState(false);
  const [loadingStats, setLoadingStats] = useState(true);

  const SEO_CHECKS: SeoCheck[] = [
    { label: 'صفحة المدونة',       url: `${BLOG_URL}/blog`,        status: 'loading' },
    { label: 'Sitemap.xml',         url: `${BLOG_URL}/sitemap.xml`, status: 'loading' },
    { label: 'RSS Feed',            url: `${BLOG_URL}/blog/rss.xml`,status: 'loading' },
    { label: 'Robots.txt',          url: `${BLOG_URL}/robots.txt`,  status: 'loading' },
    { label: 'Sitemap (Backend)',   url: `${BACKEND_URL}/sitemap.xml`, status: 'loading' },
    { label: 'Robots (Backend)',    url: `${BACKEND_URL}/robots.txt`,  status: 'loading' },
  ];

  async function loadStats() {
    setLoadingStats(true);
    try {
      const res = await apiPublicGet<{ data: {
        seo_title?: string; title?: string;
        seo_description?: string; excerpt?: string;
        slug?: string; cover_image?: string;
        tags?: string[]; category?: string;
        faq?: unknown[];
        status: string;
        created_at: string;
      }[] }>('/api/crud/articles?status=all&limit=500');
      const articles = res.data || [];
      const published = articles.filter(a => a.status === 'published');
      const draft     = articles.filter(a => a.status === 'draft');

      const cats: Record<string, number> = {};
      articles.forEach(a => { if (a.category) cats[a.category] = (cats[a.category] || 0) + 1; });

      const scores = articles.map(seoScore);
      const avgSeoScore = scores.length
        ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
        : 0;

      const sorted = [...published].sort((a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );

      setStats({
        total: articles.length,
        published: published.length,
        draft: draft.length,
        lastPublished: sorted[0]?.created_at || null,
        categories: cats,
        avgSeoScore,
      });
    } catch { }
    setLoadingStats(false);
  }

  async function runChecks() {
    setChecks(SEO_CHECKS.map(c => ({ ...c, status: 'loading' })));
    const results = await Promise.allSettled(
      SEO_CHECKS.map(async (check) => {
        try {
          const res = await fetch(check.url, { signal: AbortSignal.timeout(6000) });
          return { ...check, status: res.ok ? 'ok' as const : 'error' as const, details: `${res.status} ${res.statusText}` };
        } catch (err: any) {
          return { ...check, status: 'error' as const, details: err.message };
        }
      })
    );
    setChecks(results.map(r => r.status === 'fulfilled' ? r.value : { ...SEO_CHECKS[0], status: 'error' as const }));
  }

  async function revalidateAll() {
    setRevalidating(true);
    try {
      await fetch(`${BLOG_URL}/api/revalidate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secret: 'mahama-revalidate-2025' }),
      });
      toast.success('تم تحديث كل صفحات المدونة فوراً ✅');
    } catch {
      toast.error('فشل التحديث — تأكد أن المدونة تعمل');
    }
    setRevalidating(false);
  }

  useEffect(() => {
    loadStats();
    runChecks();
  }, []);

  const scoreColor = (s: number) =>
    s >= 80 ? 'text-green-600 dark:text-green-400' :
    s >= 50 ? 'text-yellow-600 dark:text-yellow-400' : 'text-red-500';

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">لوحة SEO</h1>
          <p className="text-muted-foreground text-sm">مراقبة وتحسين ظهور المدونة في محركات البحث</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { loadStats(); runChecks(); }} className="gap-1.5">
            <RefreshCw className="h-3.5 w-3.5" /> تحديث
          </Button>
          <Button onClick={revalidateAll} disabled={revalidating} className="gap-2">
            <RefreshCw className={`h-4 w-4 ${revalidating ? 'animate-spin' : ''}`} />
            {revalidating ? 'جاري التحديث...' : 'تحديث فوري للمدونة'}
          </Button>
        </div>
      </div>

      {/* ── Stats ── */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: 'إجمالي المقالات', value: stats?.total ?? '—', icon: '📄' },
          { label: 'منشور',           value: stats?.published ?? '—', icon: '✅' },
          { label: 'مسودة',           value: stats?.draft ?? '—', icon: '📝' },
          {
            label: 'متوسط SEO',
            value: loadingStats ? '—' : `${stats?.avgSeoScore ?? 0}%`,
            icon: '🎯',
            color: stats?.avgSeoScore ? scoreColor(stats.avgSeoScore) : '',
          },
        ].map((s, i) => (
          <Card key={i}>
            <CardContent className="p-4 flex items-center gap-3">
              <span className="text-2xl">{s.icon}</span>
              <div>
                <p className={`text-xl font-bold ${s.color || 'text-foreground'}`}>{s.value}</p>
                <p className="text-xs text-muted-foreground">{s.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">

        {/* ── SEO Checks ── */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <Globe className="h-4 w-4" /> فحص صحة الروابط
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {(checks.length ? checks : SEO_CHECKS).map((c, i) => (
              <div key={i} className="flex items-center justify-between py-2 border-b last:border-0">
                <div className="flex items-center gap-2.5">
                  {c.status === 'loading' ? (
                    <div className="w-4 h-4 rounded-full border-2 border-muted-foreground border-t-transparent animate-spin" />
                  ) : c.status === 'ok' ? (
                    <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                  ) : (
                    <AlertCircle className="h-4 w-4 text-red-500 shrink-0" />
                  )}
                  <div>
                    <p className="text-sm font-medium">{c.label}</p>
                    {c.details && (
                      <p className="text-[10px] text-muted-foreground">{c.details}</p>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant={c.status === 'ok' ? 'default' : c.status === 'error' ? 'destructive' : 'secondary'} className="text-[9px]">
                    {c.status === 'loading' ? 'فحص...' : c.status === 'ok' ? '✓ يعمل' : '✗ خطأ'}
                  </Badge>
                  <a href={c.url} target="_blank" rel="noopener noreferrer"
                    className="text-muted-foreground hover:text-foreground transition-colors">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* ── Resources ── */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <FileCode className="h-4 w-4" /> موارد SEO المتاحة
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {[
              {
                icon: <Globe className="h-4 w-4 text-blue-500" />,
                label: 'Sitemap.xml الديناميكي',
                desc: 'يتحدث تلقائياً كل ساعة ويشمل كل المقالات',
                url: `${BLOG_URL}/sitemap.xml`,
                badge: 'Next.js',
              },
              {
                icon: <FileCode className="h-4 w-4 text-purple-500" />,
                label: 'Robots.txt',
                desc: 'يوجّه Googlebot لفهرسة المدونة فقط',
                url: `${BLOG_URL}/robots.txt`,
                badge: 'Next.js',
              },
              {
                icon: <Rss className="h-4 w-4 text-orange-500" />,
                label: 'RSS Feed',
                desc: 'مهم لـ Google AI Overview — يكتشف المحتوى الجديد',
                url: `${BLOG_URL}/blog/rss.xml`,
                badge: 'GEO',
              },
              {
                icon: <TrendingUp className="h-4 w-4 text-green-500" />,
                label: 'On-demand ISR',
                desc: 'عند النشر تتحدث صفحة المدونة فوراً في 5 ثوانٍ',
                url: `${BLOG_URL}/api/revalidate`,
                badge: 'تلقائي',
              },
              {
                icon: <Globe className="h-4 w-4 text-gray-500" />,
                label: 'Sitemap (Backend)',
                desc: 'يشمل كل صفحات الموقع من Express',
                url: `${BACKEND_URL}/sitemap.xml`,
                badge: 'Express',
              },
            ].map((r, i) => (
              <div key={i} className="flex items-start gap-3 py-2 border-b last:border-0">
                <div className="mt-0.5">{r.icon}</div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium">{r.label}</p>
                    <Badge variant="outline" className="text-[9px]">{r.badge}</Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-0.5">{r.desc}</p>
                </div>
                <a href={r.url} target="_blank" rel="noopener noreferrer"
                  className="shrink-0 text-muted-foreground hover:text-foreground transition-colors mt-0.5">
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {/* ── Categories ── */}
      {stats?.categories && Object.keys(stats.categories).length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">توزيع المقالات حسب التصنيف</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {Object.entries(stats.categories)
                .sort(([, a], [, b]) => b - a)
                .map(([cat, count]) => (
                  <div key={cat} className="rounded-xl border bg-card p-3">
                    <p className="font-medium text-sm truncate">{cat}</p>
                    <p className="text-2xl font-bold text-foreground mt-1">{count}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {Math.round((count / (stats.total || 1)) * 100)}% من الكل
                    </p>
                  </div>
                ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── Last Published ── */}
      {stats?.lastPublished && (
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <Clock className="h-5 w-5 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium">آخر مقال منشور</p>
              <p className="text-xs text-muted-foreground">
                {new Date(stats.lastPublished).toLocaleDateString('ar-MA', {
                  year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit',
                })}
              </p>
            </div>
            <Separator orientation="vertical" className="h-8 mx-2" />
            <div className="flex gap-2">
              <a href={`${BLOG_URL}/blog`} target="_blank" rel="noopener noreferrer">
                <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                  <Globe className="h-3.5 w-3.5" /> فتح المدونة
                </Button>
              </a>
              <a href={`${BACKEND_URL}/sitemap.xml`} target="_blank" rel="noopener noreferrer">
                <Button variant="outline" size="sm" className="gap-1.5 text-xs">
                  <FileCode className="h-3.5 w-3.5" /> Sitemap
                </Button>
              </a>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default SeoSettings;
