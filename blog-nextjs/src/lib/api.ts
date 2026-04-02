/**
 * api.ts — Server-side data fetcher for Next.js
 * Fetches from the existing Express backend.
 * All calls happen on the SERVER (no API keys exposed to browser).
 */

const BACKEND = process.env.BACKEND_URL || 'http://localhost:3001';

export interface Article {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  tags: string[];
  cover_image: string | null;
  reading_time: number;
  seo_title?: string;
  seo_description?: string;
  schema_type?: string;
  faq?: { question: string; answer: string }[];
  published_at: string;
  created_at: string;
  updated_at: string;
  status: string;
}

/* جلب قائمة المقالات */
export async function getArticles(params: {
  category?: string;
  limit?: number;
  offset?: number;
} = {}): Promise<Article[]> {
  const q = new URLSearchParams({ status: 'published' });
  if (params.category) q.set('category', params.category);
  if (params.limit)    q.set('limit', String(params.limit));
  if (params.offset)   q.set('offset', String(params.offset));

  const res = await fetch(`${BACKEND}/api/crud/articles?${q}`, {
    next: { revalidate: 300 }, // ISR: إعادة توليد كل 5 دقائق
  });
  if (!res.ok) return [];
  const json = await res.json();
  return json.data ?? [];
}

/* جلب مقال واحد بالـ slug */
export async function getArticle(slug: string): Promise<Article | null> {
  const res = await fetch(`${BACKEND}/api/crud/articles/${slug}`, {
    next: { revalidate: 600 }, // ISR: إعادة توليد كل 10 دقائق
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data ?? null;
}

/* جلب المقالات ذات الصلة */
export async function getRelatedArticles(
  currentSlug: string,
  category: string,
  limit = 3,
): Promise<Article[]> {
  const all = await getArticles({ category, limit: limit + 1 });
  return all.filter(a => a.slug !== currentSlug).slice(0, limit);
}

/* جلب كل slugs للصفحات الثابتة (generateStaticParams) */
export async function getAllSlugs(): Promise<string[]> {
  const articles = await getArticles({ limit: 1000 });
  return articles.map(a => a.slug);
}

/* حساب وقت القراءة */
export function calcReadingTime(html: string): number {
  const text = html.replace(/<[^>]+>/g, '');
  const words = text.trim().split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 200));
}
