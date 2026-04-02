/**
 * /blog/[slug] — صفحة المقال الفردي
 * SSG: تُولَّد مسبقاً لكل مقال عند البناء
 * ISR: إعادة توليد تلقائية كل 10 دقائق
 * Google يقرأ كل كلمة فور الطلب — بدون JavaScript
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import {
  getArticle, getRelatedArticles, getAllSlugs, calcReadingTime,
  type Article,
} from '@/lib/api';
import {
  buildArticleSchema, buildFaqSchema, buildBreadcrumbSchema,
} from '@/lib/schema';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3002';
const SITE_NAME = 'محاماة ذكية';

/* ── توليد المسارات الثابتة ── */
export async function generateStaticParams() {
  const slugs = await getAllSlugs();
  return slugs.map(slug => ({ slug }));
}

/* ── ISR ── */
export const revalidate = 600;

/* ── Metadata ديناميكية ── */
export async function generateMetadata({
  params,
}: {
  params: { slug: string };
}): Promise<Metadata> {
  const article = await getArticle(params.slug);
  if (!article) return { title: 'مقال غير موجود' };

  const url = `${SITE_URL}/blog/${params.slug}`;
  return {
    title: article.seo_title || article.title,
    description: article.seo_description || article.excerpt,
    alternates: { canonical: url },
    openGraph: {
      title: article.seo_title || article.title,
      description: article.seo_description || article.excerpt,
      url,
      type: 'article',
      locale: 'ar_MA',
      images: article.cover_image ? [{ url: article.cover_image, width: 1200, height: 630, alt: article.title }] : [],
      publishedTime: article.published_at || article.created_at,
      modifiedTime: article.updated_at,
      section: article.category,
      tags: article.tags,
    },
    twitter: {
      card: 'summary_large_image',
      title: article.seo_title || article.title,
      description: article.seo_description || article.excerpt,
      images: article.cover_image ? [article.cover_image] : [],
    },
  };
}

/* ── معالج الكيانات القانونية ── */
const ENTITIES: { pattern: RegExp; href: string; title: string }[] = [
  { pattern: /مدونة الأسرة/g, href: '/blog?search=مدونة+الأسرة', title: 'القانون 70.03 — مدونة الأسرة المغربية' },
  { pattern: /محكمة النقض/g, href: 'http://localhost:5000/court-map/court-naqd', title: 'محكمة النقض — أعلى هيئة قضائية في المغرب' },
  { pattern: /قانون الشغل/g, href: '/blog?search=قانون+الشغل', title: 'مدونة الشغل المغربية — القانون 65-99' },
  { pattern: /وزارة العدل/g, href: 'https://www.justice.gov.ma', title: 'الموقع الرسمي لوزارة العدل المغربية' },
];

function linkEntities(html: string): string {
  let out = html;
  for (const e of ENTITIES) {
    out = out.replace(e.pattern, m =>
      `<a href="${e.href}" title="${e.title}" class="entity-link">${m}</a>`
    );
  }
  return out;
}

/* ── الصفحة ── */
export default async function ArticlePage({ params }: { params: { slug: string } }) {
  const [article, ] = await Promise.all([
    getArticle(params.slug),
  ]);

  if (!article) notFound();

  const related = await getRelatedArticles(params.slug, article.category, 3);
  const wordCount = article.content?.replace(/<[^>]+>/g, '').split(/\s+/).length || 0;
  const readingTime = article.reading_time || calcReadingTime(article.content || '');
  const canonicalUrl = `${SITE_URL}/blog/${params.slug}`;
  const formattedDate = new Date(article.created_at).toLocaleDateString('ar-MA', {
    year: 'numeric', month: 'long', day: 'numeric',
  });

  const schemas = [
    buildArticleSchema(article, canonicalUrl),
    buildBreadcrumbSchema(article, SITE_URL),
    ...(article.faq?.length ? [buildFaqSchema(article.faq)].filter(Boolean) : []),
  ];

  const processedContent = linkEntities(article.content || '');

  return (
    <>
      {/* JSON-LD */}
      {schemas.map((s, i) => (
        <script
          key={i}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(s) }}
        />
      ))}

      <div className="min-h-screen bg-white dark:bg-gray-950">

        {/* ── NAV ── */}
        <header className="sticky top-0 z-50 bg-white/90 dark:bg-gray-950/90 backdrop-blur-xl border-b border-gray-200 dark:border-gray-800">
          <nav className="container mx-auto px-4 h-14 flex items-center justify-between" aria-label="التنقل الرئيسي">
            <Link href="/" className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-900 to-blue-600 flex items-center justify-center text-white text-xs font-bold">م</div>
              <span className="font-bold text-gray-900 dark:text-white text-sm hidden sm:block">{SITE_NAME}</span>
            </Link>
            <div className="flex items-center gap-1">
              <Link href="/blog" className="flex items-center gap-1 text-xs text-gray-600 dark:text-gray-400 hover:text-blue-700 px-3 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors">
                ← المدونة
              </Link>
            </div>
          </nav>
        </header>

        {/* ── ARTICLE ── */}
        <main id="main-content">

          {/* Hero */}
          <section className="relative container mx-auto px-4 pt-8 sm:pt-12 pb-4 max-w-4xl">

            {/* Breadcrumb */}
            <nav aria-label="مسار التنقل" className="flex items-center gap-1.5 text-[11px] text-gray-500 mb-8">
              <Link href="/" className="hover:text-blue-600 transition-colors">الرئيسية</Link>
              <span>›</span>
              <Link href="/blog" className="hover:text-blue-600 transition-colors">المدونة</Link>
              <span>›</span>
              <Link href={`/blog?category=${encodeURIComponent(article.category || 'عام')}`} className="hover:text-blue-600 transition-colors">
                {article.category || 'عام'}
              </Link>
            </nav>

            {/* Category */}
            <div className="flex items-center gap-2 mb-5">
              <span className="text-[11px] font-semibold text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-3.5 py-1.5 rounded-full">
                ⚖️ {article.category || 'عام'}
              </span>
              {article.updated_at !== article.created_at && (
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/30 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
                  تم التحديث
                </span>
              )}
            </div>

            {/* H1 */}
            <h1
              data-speakable="true"
              className="text-[1.7rem] sm:text-[2.2rem] md:text-[2.8rem] font-bold text-gray-900 dark:text-white leading-[1.3] mb-5"
            >
              {article.title}
            </h1>

            {/* Excerpt */}
            {article.excerpt && (
              <p
                data-speakable="true"
                className="article-excerpt text-base sm:text-lg text-gray-600 dark:text-gray-400 leading-[1.8] mb-8 max-w-3xl"
              >
                {article.excerpt}
              </p>
            )}

            {/* Meta */}
            <div className="flex flex-wrap items-center gap-3 pb-8 border-b border-gray-100 dark:border-gray-800">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-gradient-to-br from-blue-900/10 to-yellow-500/10 flex items-center justify-center text-lg border border-gray-200 dark:border-gray-700">
                  ⚖️
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">{SITE_NAME}</p>
                  <p className="text-[11px] text-gray-500">محتوى قانوني موثّق</p>
                </div>
              </div>
              <div className="flex items-center gap-2 flex-wrap mr-auto">
                {[
                  { icon: '📅', text: formattedDate },
                  { icon: '🕐', text: `${readingTime} دقائق قراءة` },
                  { icon: '📝', text: `${wordCount.toLocaleString('ar-MA')} كلمة` },
                ].map((m, i) => (
                  <span key={i} className="flex items-center gap-1.5 text-[11px] text-gray-500 bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-full">
                    {m.icon} {m.text}
                  </span>
                ))}
              </div>
            </div>
          </section>

          {/* Cover Image */}
          {article.cover_image && (
            <div className="container mx-auto px-4 mt-6 max-w-4xl">
              <figure>
                <div className="relative rounded-2xl overflow-hidden shadow-2xl aspect-[16/9] sm:aspect-[2.2/1] bg-gray-100 dark:bg-gray-800">
                  <Image
                    src={article.cover_image}
                    alt={article.title}
                    fill
                    priority
                    sizes="(max-width: 1200px) 100vw, 900px"
                    className="object-cover"
                  />
                </div>
                <figcaption className="sr-only">{article.title}</figcaption>
              </figure>
            </div>
          )}

          {/* Content + Sidebar */}
          <div className="container mx-auto px-4 py-10 sm:py-14 max-w-6xl">
            <div className="flex gap-12">

              {/* SIDEBAR */}
              {article.tags?.length > 0 && (
                <aside className="hidden lg:block w-64 shrink-0" aria-label="معلومات المقال">
                  <div className="sticky top-20 space-y-4">

                    {/* Tags */}
                    <nav aria-label="الوسوم" className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4">
                      <p className="text-xs font-bold text-gray-900 dark:text-white mb-3 flex items-center gap-1.5">
                        🏷️ الوسوم
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {article.tags.map(tag => (
                          <Link
                            key={tag}
                            href={`/blog?search=${encodeURIComponent(tag)}`}
                            className="text-[10px] px-2.5 py-1 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-blue-300 hover:text-blue-700 dark:hover:text-blue-400 transition-all"
                          >
                            {tag}
                          </Link>
                        ))}
                      </div>
                    </nav>

                    {/* AI Consultation CTA */}
                    <div className="rounded-2xl bg-gradient-to-br from-blue-900 to-blue-700 p-5 text-white">
                      <p className="text-sm font-bold mb-1">هل لديك سؤال؟</p>
                      <p className="text-[11px] text-blue-200 mb-3">احصل على إجابة فورية من المستشار الذكي</p>
                      <a
                        href="http://localhost:5000/ai-consultation"
                        className="block text-center bg-white text-blue-700 text-[11px] font-semibold px-4 py-2 rounded-xl hover:bg-blue-50 transition-colors"
                      >
                        اسأل المستشار ←
                      </a>
                    </div>
                  </div>
                </aside>
              )}

              {/* ARTICLE BODY */}
              <article className="flex-1 min-w-0" itemScope itemType="https://schema.org/Article">
                <meta itemProp="headline" content={article.title} />
                <meta itemProp="datePublished" content={article.published_at || article.created_at} />
                <meta itemProp="dateModified" content={article.updated_at} />
                <meta itemProp="author" content={SITE_NAME} />

                {/* Summary box */}
                {article.excerpt && (
                  <div className="mb-10 rounded-[20px] border border-yellow-200 dark:border-yellow-800 bg-yellow-50 dark:bg-yellow-900/10 p-6 sm:p-8">
                    <div className="flex items-center gap-3 mb-4">
                      <div className="w-10 h-10 rounded-xl bg-yellow-500/20 flex items-center justify-center text-lg">✨</div>
                      <div>
                        <h2 className="font-bold text-gray-900 dark:text-white text-[15px]">خلاصة المقال</h2>
                        <p className="text-[11px] text-gray-500">ما ستتعلمه في هذا المقال</p>
                      </div>
                    </div>
                    <p className="text-[15px] text-gray-700 dark:text-gray-300 leading-[1.9]">{article.excerpt}</p>
                  </div>
                )}

                {/* Article content — SSR rendered HTML */}
                <div
                  className="article-body prose prose-lg max-w-none dark:prose-invert
                    prose-headings:font-bold prose-headings:text-gray-900 dark:prose-headings:text-white prose-headings:leading-[1.4]
                    prose-h2:text-[1.4rem] sm:prose-h2:text-[1.6rem] prose-h2:mt-12 prose-h2:mb-5
                    prose-h3:text-[1.15rem] sm:prose-h3:text-[1.25rem] prose-h3:mt-8 prose-h3:mb-4
                    prose-p:text-gray-700 dark:prose-p:text-gray-300 prose-p:leading-[2.1] prose-p:text-[16px] prose-p:mb-6
                    prose-a:text-blue-700 dark:prose-a:text-blue-400 prose-a:font-medium prose-a:no-underline hover:prose-a:underline
                    prose-strong:text-gray-900 dark:prose-strong:text-white
                    prose-ul:my-5 prose-ol:my-5 prose-li:text-gray-700 dark:prose-li:text-gray-300 prose-li:leading-[2]
                    prose-blockquote:border-r-4 prose-blockquote:border-yellow-400 prose-blockquote:bg-yellow-50 dark:prose-blockquote:bg-yellow-900/10
                    prose-blockquote:rounded-xl prose-blockquote:py-4 prose-blockquote:px-6 prose-blockquote:not-italic
                    prose-img:rounded-2xl prose-img:shadow-xl
                    prose-table:text-sm prose-th:font-bold"
                  dir="rtl"
                  itemProp="articleBody"
                  dangerouslySetInnerHTML={{ __html: processedContent }}
                />

                {/* FAQ Section */}
                {article.faq?.length > 0 && (
                  <section className="mt-12 rounded-2xl border border-gray-200 dark:border-gray-800 overflow-hidden" aria-label="أسئلة شائعة">
                    <div className="bg-gray-50 dark:bg-gray-900 px-6 py-4 border-b border-gray-200 dark:border-gray-800">
                      <h2 className="text-[15px] font-bold text-gray-900 dark:text-white">❓ أسئلة شائعة</h2>
                    </div>
                    <div className="divide-y divide-gray-100 dark:divide-gray-800">
                      {article.faq.map((item, i) => (
                        <div key={i} className="px-6 py-5" itemScope itemType="https://schema.org/Question">
                          <h3 className="font-semibold text-gray-900 dark:text-white text-[15px] mb-2" itemProp="name">
                            {item.question}
                          </h3>
                          <div itemScope itemType="https://schema.org/Answer" itemProp="acceptedAnswer">
                            <p className="text-gray-600 dark:text-gray-400 text-sm leading-relaxed" itemProp="text">
                              {item.answer}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* Tags (mobile) */}
                {article.tags?.length > 0 && (
                  <div className="mt-10 lg:hidden">
                    <div className="p-5 rounded-2xl border border-gray-200 dark:border-gray-800">
                      <p className="text-sm font-bold text-gray-900 dark:text-white mb-3">🏷️ الوسوم</p>
                      <div className="flex flex-wrap gap-2">
                        {article.tags.map(tag => (
                          <Link key={tag} href={`/blog?search=${encodeURIComponent(tag)}`}
                            className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:border-blue-300 hover:text-blue-700 transition-all">
                            {tag}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Disclaimer */}
                <div className="mt-12 p-5 rounded-2xl bg-gray-50 dark:bg-gray-900 border border-gray-200 dark:border-gray-800">
                  <p className="text-xs text-gray-500 leading-relaxed">
                    🛡️ <strong>إخلاء المسؤولية:</strong> هذا المقال لأغراض تعليمية فقط ولا يُعدّ بديلاً عن الاستشارة القانونية المتخصصة. يُنصح بالرجوع إلى محامٍ مرخص. © {new Date().getFullYear()} {SITE_NAME}.
                  </p>
                </div>

                {/* Share */}
                <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-4 py-6 border-y border-gray-100 dark:border-gray-800">
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300">شارك هذا المقال:</span>
                  <div className="flex items-center gap-2">
                    {[
                      { label: 'فيسبوك', icon: 'f', href: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(canonicalUrl)}`, color: 'hover:bg-[#1877F2] hover:text-white hover:border-[#1877F2]' },
                      { label: 'واتساب', icon: '💬', href: `https://wa.me/?text=${encodeURIComponent(article.title + ' ' + canonicalUrl)}`, color: 'hover:bg-[#25D366] hover:text-white hover:border-[#25D366]' },
                      { label: '𝕏', icon: '𝕏', href: `https://twitter.com/intent/tweet?url=${encodeURIComponent(canonicalUrl)}&text=${encodeURIComponent(article.title)}`, color: 'hover:bg-black hover:text-white hover:border-black' },
                    ].map(s => (
                      <a
                        key={s.label}
                        href={s.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`مشاركة على ${s.label}`}
                        className={`w-11 h-11 rounded-xl border border-gray-200 dark:border-gray-700 flex items-center justify-center text-gray-600 dark:text-gray-400 text-sm font-bold transition-all duration-300 ${s.color}`}
                      >
                        {s.icon}
                      </a>
                    ))}
                  </div>
                </div>
              </article>
            </div>

            {/* Related Articles */}
            {related.length > 0 && (
              <section className="mt-16 pt-12 border-t border-gray-100 dark:border-gray-800" aria-label="مقالات ذات صلة">
                <div className="flex items-center justify-between mb-8">
                  <div>
                    <h2 className="text-xl font-bold text-gray-900 dark:text-white">مقالات ذات صلة</h2>
                    <p className="text-xs text-gray-500 mt-1">من تصنيف <span className="text-blue-700 dark:text-blue-400 font-medium">{article.category}</span></p>
                  </div>
                  <Link href="/blog" className="text-xs text-blue-700 dark:text-blue-400 hover:underline">عرض الكل ←</Link>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5" role="list">
                  {related.map(r => (
                    <Link key={r.id} href={`/blog/${r.slug}`} className="group block" role="listitem">
                      <article className="rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden hover:shadow-xl hover:-translate-y-0.5 transition-all duration-400 h-full">
                        <div className="relative h-44 overflow-hidden bg-gray-100 dark:bg-gray-800">
                          {r.cover_image ? (
                            <Image src={r.cover_image} alt={r.title} fill
                              sizes="(max-width: 768px) 100vw, 33vw"
                              className="object-cover group-hover:scale-105 transition-transform duration-600" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-4xl">⚖️</div>
                          )}
                        </div>
                        <div className="p-4 space-y-2">
                          <h3 className="font-bold text-gray-900 dark:text-white text-[14px] leading-relaxed line-clamp-2 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                            {r.title}
                          </h3>
                          <div className="flex items-center justify-between text-[10px] text-gray-500 pt-1 border-t border-gray-100 dark:border-gray-800">
                            <time dateTime={r.created_at}>📅 {new Date(r.created_at).toLocaleDateString('ar-MA')}</time>
                            <span>🕐 {r.reading_time || 5} د</span>
                          </div>
                        </div>
                      </article>
                    </Link>
                  ))}
                </div>
              </section>
            )}
          </div>
        </main>

        {/* ── FOOTER ── */}
        <footer className="border-t border-gray-200 dark:border-gray-800 py-8 text-center text-sm text-gray-500">
          <p className="font-bold text-gray-900 dark:text-white mb-2">{SITE_NAME}</p>
          <div className="flex justify-center gap-4 text-xs mb-3">
            <Link href="/blog" className="hover:text-blue-600 transition-colors">المدونة</Link>
            <a href="http://localhost:5000/ai-consultation" className="hover:text-blue-600 transition-colors">المستشار الذكي</a>
          </div>
          <p className="text-xs text-gray-400">© {new Date().getFullYear()} {SITE_NAME}. جميع الحقوق محفوظة.</p>
        </footer>
      </div>
    </>
  );
}
