/**
 * Content Service — CMS-ready API abstraction layer.
 * Swap the `ADAPTER` env var (or edit `activeAdapter`) to plug in any headless CMS:
 *   'local'       → current Express/PostgreSQL backend  (default)
 *   'sanity'      → Sanity.io
 *   'contentful'  → Contentful
 *   'strapi'      → Strapi v4/v5
 *
 * All public consumers call the same interface regardless of the adapter.
 */

const ADAPTER = (import.meta.env.VITE_CMS_ADAPTER as string) || 'local';
const BASE_URL = import.meta.env.VITE_API_BASE_URL || '';

/* ─── Normalised article shape ───────────────────────────────────────────── */
export interface Article {
  id: string | number;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  tags: string[];
  cover_image: string | null;
  reading_time: number;
  word_count?: number;
  author_name?: string;
  author_url?: string;
  seo_title?: string;
  seo_description?: string;
  schema_type?: string;
  faq?: { question: string; answer: string }[];
  entities?: { label: string; href: string; type: 'internal' | 'external' }[];
  published_at: string;
  created_at: string;
  updated_at: string;
  status: 'published' | 'draft';
}

export interface ArticleListParams {
  status?: 'published' | 'draft' | 'all';
  category?: string;
  tag?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface ArticleListResult {
  data: Article[];
  total: number;
}

/* ─── In-memory cache (1 min TTL) ────────────────────────────────────────── */
const cache = new Map<string, { value: unknown; expiresAt: number }>();
function cacheGet<T>(key: string): T | null {
  const entry = cache.get(key);
  if (!entry || Date.now() > entry.expiresAt) { cache.delete(key); return null; }
  return entry.value as T;
}
function cacheSet(key: string, value: unknown, ttlMs = 60_000): void {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

/* ─── Adapters ────────────────────────────────────────────────────────────── */

async function localFetch<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE_URL}${path}`, { headers: { 'Accept': 'application/json' } });
  if (!res.ok) throw new Error(`[ContentService] HTTP ${res.status} ${path}`);
  const json = await res.json();
  return (json.data ?? json) as T;
}

const adapters = {
  /** ── Local Express/PostgreSQL backend ── */
  local: {
    async listArticles(params: ArticleListParams): Promise<ArticleListResult> {
      const q = new URLSearchParams();
      if (params.status && params.status !== 'all') q.set('status', params.status);
      else if (!params.status) q.set('status', 'published');
      if (params.category) q.set('category', params.category);
      if (params.tag) q.set('tag', params.tag);
      if (params.search) q.set('search', params.search);
      if (params.limit) q.set('limit', String(params.limit));
      if (params.offset) q.set('offset', String(params.offset));
      const key = `list:${q.toString()}`;
      const cached = cacheGet<ArticleListResult>(key);
      if (cached) return cached;
      const raw = await localFetch<{ data: Article[]; total?: number }>(`/api/crud/articles?${q}`);
      const result: ArticleListResult = { data: raw.data ?? (raw as unknown as Article[]), total: raw.total ?? 0 };
      cacheSet(key, result);
      return result;
    },

    async getArticle(slug: string): Promise<Article | null> {
      const key = `article:${slug}`;
      const cached = cacheGet<Article>(key);
      if (cached) return cached;
      try {
        const raw = await localFetch<Article>(`/api/crud/articles/${slug}`);
        cacheSet(key, raw, 120_000);
        return raw;
      } catch { return null; }
    },

    async getRelated(slug: string, category: string, limit = 3): Promise<Article[]> {
      const key = `related:${slug}:${category}`;
      const cached = cacheGet<Article[]>(key);
      if (cached) return cached;
      const res = await this.listArticles({ category, limit: limit + 1 });
      const filtered = res.data.filter(a => a.slug !== slug).slice(0, limit);
      cacheSet(key, filtered);
      return filtered;
    },
  },

  /** ── Sanity.io (stub — wire up your projectId/dataset) ── */
  sanity: {
    async listArticles(_params: ArticleListParams): Promise<ArticleListResult> {
      /* TODO: const { createClient } = await import('@sanity/client');
         const client = createClient({ projectId: '...', dataset: 'production', useCdn: true });
         const data = await client.fetch(GROQ_QUERY);
         return { data: data.map(normaliseSanity), total: data.length }; */
      throw new Error('[ContentService] Sanity adapter not configured');
    },
    async getArticle(_slug: string): Promise<Article | null> { return null; },
    async getRelated(_slug: string, _category: string, _limit?: number): Promise<Article[]> { return []; },
  },

  /** ── Contentful (stub) ── */
  contentful: {
    async listArticles(_params: ArticleListParams): Promise<ArticleListResult> {
      /* TODO: import contentful and use Entry API */
      throw new Error('[ContentService] Contentful adapter not configured');
    },
    async getArticle(_slug: string): Promise<Article | null> { return null; },
    async getRelated(_slug: string, _category: string, _limit?: number): Promise<Article[]> { return []; },
  },

  /** ── Strapi v4/v5 (stub) ── */
  strapi: {
    async listArticles(_params: ArticleListParams): Promise<ArticleListResult> {
      /* TODO: fetch from STRAPI_BASE_URL/api/articles?filters[status][$eq]=published */
      throw new Error('[ContentService] Strapi adapter not configured');
    },
    async getArticle(_slug: string): Promise<Article | null> { return null; },
    async getRelated(_slug: string, _category: string, _limit?: number): Promise<Article[]> { return []; },
  },
} as const;

type AdapterKey = keyof typeof adapters;
const activeAdapter = adapters[(ADAPTER as AdapterKey) in adapters ? (ADAPTER as AdapterKey) : 'local'];

/* ─── Public API ──────────────────────────────────────────────────────────── */
export const ContentService = {
  listArticles: (p: ArticleListParams = {}) => activeAdapter.listArticles(p),
  getArticle: (slug: string) => activeAdapter.getArticle(slug),
  getRelated: (slug: string, category: string, limit?: number) =>
    activeAdapter.getRelated(slug, category, limit),

  /** Utility: calculate reading time from HTML string */
  calcReadingTime(htmlContent: string): number {
    const text = htmlContent.replace(/<[^>]+>/g, '');
    const words = text.trim().split(/\s+/).length;
    return Math.max(1, Math.ceil(words / 200));
  },
};
