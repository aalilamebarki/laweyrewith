/**
 * articleSchema.ts
 * Dynamic JSON-LD schema builder for articles.
 * Generates: Article · FAQPage · BreadcrumbList · Organization · WebSite · WebPage
 * Fully aligned with Schema.org + Google's 2025 structured data guidelines.
 */

import type { Article } from './contentService';

const SITE_NAME = 'نِـبـراس - الخبير القانوني';
const SITE_URL = typeof window !== 'undefined' ? window.location.origin : '';
const SITE_LOGO = `${SITE_URL}/og-image.png`;

/* ─── Organization (reused across schemas) ───────────────────────────────── */
const buildOrganization = () => ({
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: SITE_NAME,
  url: SITE_URL,
  logo: {
    '@type': 'ImageObject',
    url: SITE_LOGO,
    width: 1200,
    height: 630,
  },
  sameAs: [
    'https://www.facebook.com/mohamatazakia',
    'https://twitter.com/mohamatazakia',
  ],
  description: 'منصة قانونية مغربية متخصصة في تبسيط القانون وتقديم المحتوى القانوني الموثّق.',
  areaServed: { '@type': 'Country', name: 'Morocco' },
  knowsAbout: ['القانون المغربي', 'مدونة الأسرة', 'قانون الشغل', 'القانون التجاري', 'القانون الإداري'],
});

/* ─── WebSite schema ─────────────────────────────────────────────────────── */
export const buildWebSiteSchema = () => ({
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  '@id': `${SITE_URL}/#website`,
  name: SITE_NAME,
  url: SITE_URL,
  inLanguage: 'ar',
  publisher: { '@id': `${SITE_URL}/#organization` },
  potentialAction: {
    '@type': 'SearchAction',
    target: { '@type': 'EntryPoint', urlTemplate: `${SITE_URL}/blog?search={search_term_string}` },
    'query-input': 'required name=search_term_string',
  },
});

/* ─── Article schema ─────────────────────────────────────────────────────── */
export const buildArticleSchema = (article: Article, canonicalUrl: string) => ({
  '@context': 'https://schema.org',
  '@type': article.schema_type || 'Article',
  '@id': `${canonicalUrl}#article`,
  headline: article.seo_title || article.title,
  description: article.seo_description || article.excerpt,
  inLanguage: 'ar',
  url: canonicalUrl,
  image: article.cover_image
    ? {
        '@type': 'ImageObject',
        url: article.cover_image,
        width: 1200,
        height: 630,
      }
    : undefined,
  datePublished: article.published_at || article.created_at,
  dateModified: article.updated_at,
  author: buildOrganization(),
  publisher: { '@id': `${SITE_URL}/#organization` },
  mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
  articleSection: article.category,
  keywords: article.tags?.join(', '),
  wordCount: article.word_count,
  timeRequired: `PT${article.reading_time || 5}M`,
  isAccessibleForFree: true,
  isPartOf: { '@id': `${SITE_URL}/#website` },
});

/* ─── FAQPage schema ─────────────────────────────────────────────────────── */
export const buildFaqSchema = (faq: { question: string; answer: string }[]) => {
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
};

/* ─── BreadcrumbList schema ──────────────────────────────────────────────── */
export const buildBreadcrumbSchema = (article: Article) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: [
    { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: SITE_URL },
    { '@type': 'ListItem', position: 2, name: 'المدونة', item: `${SITE_URL}/blog` },
    {
      '@type': 'ListItem', position: 3,
      name: article.category || 'عام',
      item: `${SITE_URL}/blog?category=${encodeURIComponent(article.category || 'عام')}`,
    },
    { '@type': 'ListItem', position: 4, name: article.title },
  ],
});

/* ─── WebPage schema ─────────────────────────────────────────────────────── */
export const buildWebPageSchema = (article: Article, canonicalUrl: string) => ({
  '@context': 'https://schema.org',
  '@type': 'WebPage',
  '@id': canonicalUrl,
  url: canonicalUrl,
  name: article.seo_title || article.title,
  description: article.seo_description || article.excerpt,
  inLanguage: 'ar',
  isPartOf: { '@id': `${SITE_URL}/#website` },
  about: { '@id': `${canonicalUrl}#article` },
  datePublished: article.published_at || article.created_at,
  dateModified: article.updated_at,
  breadcrumb: { '@id': `${canonicalUrl}#breadcrumb` },
  speakable: {
    '@type': 'SpeakableSpecification',
    cssSelector: ['h1', '.article-excerpt', '#article-body h2'],
  },
});

/* ─── Blog listing schema ────────────────────────────────────────────────── */
export const buildBlogSchema = (articleCount: number) => ({
  '@context': 'https://schema.org',
  '@type': 'Blog',
  '@id': `${SITE_URL}/blog#blog`,
  name: `مدونة ${SITE_NAME}`,
  description: 'مقالات قانونية متخصصة في القانون المغربي: قضايا الأسرة، الكراء، الشغل، العقار والقضايا التجارية.',
  url: `${SITE_URL}/blog`,
  inLanguage: 'ar',
  publisher: buildOrganization(),
  blogPost: [],
  totalItems: articleCount,
});

/* ─── Aggregate helper: all schemas for an article page ─────────────────── */
export const buildAllArticleSchemas = (article: Article, canonicalUrl: string) => {
  const schemas: object[] = [
    buildOrganization(),
    buildArticleSchema(article, canonicalUrl),
    buildBreadcrumbSchema(article),
    buildWebPageSchema(article, canonicalUrl),
  ];
  if (article.faq?.length) {
    const faqSchema = buildFaqSchema(article.faq);
    if (faqSchema) schemas.push(faqSchema);
  }
  return schemas;
};
