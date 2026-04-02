/**
 * sitemap.ts — Dynamic sitemap for the Next.js blog
 * Fetched from the Express backend at build/revalidation time
 */
import type { MetadataRoute } from 'next';
import { getArticles } from '@/lib/api';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3002';

export const revalidate = 3600; // إعادة توليد كل ساعة

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const articles = await getArticles({ limit: 2000 });

  const staticPages: MetadataRoute.Sitemap = [
    {
      url: `${SITE_URL}/blog`,
      lastModified: new Date(),
      changeFrequency: 'daily',
      priority: 0.9,
    },
  ];

  const articlePages: MetadataRoute.Sitemap = articles.map(article => ({
    url: `${SITE_URL}/blog/${article.slug}`,
    lastModified: new Date(article.updated_at || article.created_at),
    changeFrequency: 'weekly' as const,
    priority: 0.8,
  }));

  return [...staticPages, ...articlePages];
}
