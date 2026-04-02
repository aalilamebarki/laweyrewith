/**
 * schema.ts — JSON-LD Schema builders for SEO + GEO
 */
import type { Article } from './api';

const SITE_NAME = 'محاماة ذكية';

export function buildArticleSchema(article: Article, url: string) {
  return {
    '@context': 'https://schema.org',
    '@type': article.schema_type || 'Article',
    headline: article.seo_title || article.title,
    description: article.seo_description || article.excerpt,
    image: article.cover_image ?? undefined,
    datePublished: article.published_at || article.created_at,
    dateModified: article.updated_at,
    inLanguage: 'ar',
    url,
    author: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: process.env.NEXT_PUBLIC_SITE_URL,
    },
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      url: process.env.NEXT_PUBLIC_SITE_URL,
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    articleSection: article.category,
    keywords: article.tags?.join(', '),
    isAccessibleForFree: true,
  };
}

export function buildFaqSchema(faq: { question: string; answer: string }[]) {
  if (!faq?.length) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faq.map(({ question, answer }) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer },
    })),
  };
}

export function buildBreadcrumbSchema(article: Article, siteUrl: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: siteUrl },
      { '@type': 'ListItem', position: 2, name: 'المدونة', item: `${siteUrl}/blog` },
      {
        '@type': 'ListItem', position: 3,
        name: article.category || 'عام',
        item: `${siteUrl}/blog?category=${encodeURIComponent(article.category || 'عام')}`,
      },
      { '@type': 'ListItem', position: 4, name: article.title },
    ],
  };
}

export function buildBlogSchema(siteUrl: string, count: number) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: `مدونة ${SITE_NAME}`,
    description: 'مقالات قانونية متخصصة في القانون المغربي',
    url: `${siteUrl}/blog`,
    inLanguage: 'ar',
    publisher: { '@type': 'Organization', name: SITE_NAME },
    totalItems: count,
  };
}
