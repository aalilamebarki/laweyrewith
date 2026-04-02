/**
 * GET /blog/rss.xml — RSS 2.0 Feed
 * مهم لـ GEO: Google يستخدم RSS لاكتشاف المحتوى الجديد في AI Overview
 * يُعاد توليده كل 10 دقائق (ISR)
 */
import { getArticles } from '@/lib/api';
import { NextResponse } from 'next/server';

const SITE_URL  = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3002';
const SITE_NAME = 'محاماة ذكية';
const SITE_DESC = 'مقالات قانونية متخصصة في القانون المغربي';

export const revalidate = 600;

function escapeXml(str: string): string {
  return (str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET() {
  const articles = await getArticles({ limit: 50 });

  const items = articles.map(article => {
    const url      = `${SITE_URL}/blog/${article.slug}`;
    const pubDate  = new Date(article.published_at || article.created_at).toUTCString();
    const image    = article.cover_image
      ? `\n      <enclosure url="${escapeXml(article.cover_image)}" type="image/jpeg" length="0" />`
      : '';
    const tags     = (article.tags || []).map(t => `\n      <category>${escapeXml(t)}</category>`).join('');

    return `    <item>
      <title>${escapeXml(article.title)}</title>
      <link>${url}</link>
      <guid isPermaLink="true">${url}</guid>
      <description>${escapeXml(article.excerpt || '')}</description>
      <pubDate>${pubDate}</pubDate>
      <author>info@mahama-zakia.ma (${SITE_NAME})</author>${tags}${image}
    </item>`;
  }).join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:atom="http://www.w3.org/2005/Atom"
  xmlns:content="http://purl.org/rss/1.0/modules/content/"
  xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <title>${escapeXml(SITE_NAME)} — المدونة القانونية</title>
    <link>${SITE_URL}/blog</link>
    <description>${escapeXml(SITE_DESC)}</description>
    <language>ar</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <atom:link href="${SITE_URL}/blog/rss.xml" rel="self" type="application/rss+xml" />
    <image>
      <url>${SITE_URL}/icon-512.png</url>
      <title>${escapeXml(SITE_NAME)}</title>
      <link>${SITE_URL}/blog</link>
    </image>
    <copyright>© ${new Date().getFullYear()} ${SITE_NAME}</copyright>
${items}
  </channel>
</rss>`;

  return new NextResponse(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=600, s-maxage=600, stale-while-revalidate=86400',
    },
  });
}
