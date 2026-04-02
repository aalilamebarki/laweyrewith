/**
 * /blog — قائمة المقالات
 * SSG: تُولَّد مسبقاً عند البناء + ISR كل 5 دقائق
 * Google يقرأ المحتوى كاملاً بدون JavaScript
 */
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { getArticles } from '@/lib/api';
import { buildBlogSchema } from '@/lib/schema';

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3002';
const SITE_NAME = 'محاماة ذكية';

const CATEGORIES = [
  'الكل', 'قضايا الأسرة', 'قضايا الكراء', 'قضايا الشغل',
  'قضايا عقارية', 'قضايا تجارية', 'قضايا جنائية', 'قضايا إدارية',
  'قضايا مدنية', 'إجراءات قانونية',
];

/* ── Metadata ── */
export const metadata: Metadata = {
  title: 'المدونة القانونية — مقالات قانونية مغربية متخصصة',
  description: 'مقالات قانونية متخصصة في القانون المغربي: قضايا الأسرة، الكراء، الشغل، العقار والقضايا التجارية.',
  alternates: { canonical: `${SITE_URL}/blog` },
  openGraph: {
    title: 'المدونة القانونية | محاماة ذكية',
    description: 'مقالات قانونية متخصصة في القانون المغربي',
    url: `${SITE_URL}/blog`,
    type: 'website',
    locale: 'ar_MA',
  },
};

/* ISR: إعادة بناء الصفحة كل 5 دقائق تلقائياً */
export const revalidate = 300;

export default async function BlogPage({
  searchParams,
}: {
  searchParams: { category?: string; search?: string };
}) {
  const category = searchParams.category && searchParams.category !== 'الكل'
    ? searchParams.category
    : undefined;

  const articles = await getArticles({ category, limit: 200 });

  const filtered = searchParams.search
    ? articles.filter(a =>
        a.title.includes(searchParams.search!) ||
        a.excerpt?.includes(searchParams.search!))
    : articles;

  const blogSchema = buildBlogSchema(SITE_URL, filtered.length);

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(blogSchema) }}
      />

      <div className="min-h-screen bg-gray-50 dark:bg-gray-950">

        {/* ── NAV ── */}
        <nav className="sticky top-0 z-50 bg-white/90 dark:bg-gray-950/90 backdrop-blur-xl border-b border-gray-200 dark:border-gray-800">
          <div className="container mx-auto px-4 h-16 flex items-center justify-between">
            <Link href="/blog" className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-900 to-blue-600 flex items-center justify-center text-white text-xs font-bold">م</div>
              <span className="font-bold text-gray-900 dark:text-white text-sm">{SITE_NAME}</span>
            </Link>
            <div className="flex items-center gap-2 text-sm">
              <Link href="/blog" className="px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 font-medium text-xs">المقالات</Link>
              <a href="http://localhost:5000/ai-consultation"
                className="px-3 py-1.5 rounded-lg text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 text-xs transition-colors">
                المستشار الذكي
              </a>
            </div>
          </div>
        </nav>

        {/* ── HERO ── */}
        <header className="bg-gradient-to-b from-blue-950/5 to-transparent py-14 md:py-20">
          <div className="container mx-auto px-4 text-center space-y-5 max-w-3xl">
            <span className="inline-flex items-center gap-1.5 bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-300 border border-yellow-200 dark:border-yellow-800 px-4 py-1.5 rounded-full text-xs font-semibold">
              📚 {articles.length}+ مقال منشور
            </span>
            <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-gray-900 dark:text-white leading-tight">
              المدونة <span className="text-blue-700 dark:text-blue-400">القانونية</span>
            </h1>
            <p className="text-gray-600 dark:text-gray-400 text-sm sm:text-base leading-relaxed max-w-xl mx-auto">
              محتوى قانوني مغربي معمّق ومحدّث، مكتوب بأسلوب واضح يساعدك على فهم حقوقك والدفاع عنها
            </p>

            {/* Search */}
            <form method="GET" action="/blog" className="relative max-w-lg mx-auto" role="search">
              <input
                type="search"
                name="search"
                defaultValue={searchParams.search}
                placeholder="ابحث عن موضوع قانوني..."
                aria-label="البحث في المقالات"
                className="w-full h-12 pr-12 pl-4 rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-white shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
              />
              <button type="submit" aria-label="بحث"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-blue-600 transition-colors">
                🔍
              </button>
            </form>
          </div>
        </header>

        {/* ── CATEGORIES ── */}
        <div className="sticky top-16 z-40 bg-white/90 dark:bg-gray-950/90 backdrop-blur-xl border-b border-gray-100 dark:border-gray-800">
          <div className="container mx-auto px-4">
            <div className="flex gap-2 py-3 overflow-x-auto scrollbar-hide">
              {CATEGORIES.map(cat => (
                <Link
                  key={cat}
                  href={cat === 'الكل' ? '/blog' : `/blog?category=${encodeURIComponent(cat)}`}
                  className={`shrink-0 px-4 py-2 rounded-full text-xs font-medium transition-all ${
                    (cat === 'الكل' && !category) || cat === category
                      ? 'bg-blue-700 text-white shadow-md'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700'
                  }`}
                  aria-current={cat === (category || 'الكل') ? 'page' : undefined}
                >
                  {cat}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* ── ARTICLES ── */}
        <main id="main-content" className="container mx-auto px-4 py-10 md:py-14">

          {filtered.length === 0 ? (
            <div className="text-center py-20 space-y-4">
              <p className="text-4xl">🔍</p>
              <p className="text-lg font-semibold text-gray-900 dark:text-white">لا توجد نتائج</p>
              <p className="text-sm text-gray-500">جرّب كلمات مفتاحية مختلفة</p>
              <Link href="/blog" className="inline-block mt-4 px-6 py-2 rounded-xl bg-blue-700 text-white text-sm font-medium hover:bg-blue-800 transition-colors">
                عرض جميع المقالات
              </Link>
            </div>
          ) : (
            <>
              <p className="text-sm text-gray-500 dark:text-gray-400 mb-6">
                {filtered.length} مقال {searchParams.search && <span>لـ «{searchParams.search}»</span>}
              </p>

              {/* Featured article */}
              {!searchParams.search && !category && filtered[0] && (
                <Link href={`/blog/${filtered[0].slug}`} className="group block mb-10">
                  <article className="grid grid-cols-1 lg:grid-cols-2 rounded-3xl overflow-hidden border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-xl hover:shadow-2xl transition-all duration-500">
                    <div className="relative h-64 lg:h-[400px] overflow-hidden bg-gray-100 dark:bg-gray-800">
                      {filtered[0].cover_image ? (
                        <Image
                          src={filtered[0].cover_image}
                          alt={filtered[0].title}
                          fill
                          priority
                          sizes="(max-width: 1024px) 100vw, 50vw"
                          className="object-cover group-hover:scale-105 transition-transform duration-700"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-6xl">⚖️</div>
                      )}
                      <span className="absolute top-4 right-4 bg-yellow-500 text-white text-[10px] font-bold px-3 py-1.5 rounded-full">
                        مقال مميّز
                      </span>
                    </div>
                    <div className="p-7 lg:p-10 flex flex-col justify-center space-y-4">
                      <span className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-900/30 px-3 py-1 rounded-full w-fit">
                        {filtered[0].category || 'عام'}
                      </span>
                      <h2 className="text-xl lg:text-2xl xl:text-3xl font-bold text-gray-900 dark:text-white leading-tight group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                        {filtered[0].title}
                      </h2>
                      <p className="text-gray-600 dark:text-gray-400 text-sm leading-relaxed line-clamp-3">
                        {filtered[0].excerpt}
                      </p>
                      <div className="flex items-center gap-3 text-xs text-gray-500 pt-2">
                        <time dateTime={filtered[0].created_at}>
                          📅 {new Date(filtered[0].created_at).toLocaleDateString('ar-MA', { year: 'numeric', month: 'long', day: 'numeric' })}
                        </time>
                        <span>🕐 {filtered[0].reading_time || 5} دقائق</span>
                      </div>
                      <span className="flex items-center gap-1 text-sm text-blue-700 dark:text-blue-400 font-medium mt-2 group-hover:gap-2 transition-all">
                        اقرأ المقال كاملاً ←
                      </span>
                    </div>
                  </article>
                </Link>
              )}

              {/* Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 md:gap-6">
                {(searchParams.search || category ? filtered : filtered.slice(1)).map(article => (
                  <Link key={article.id} href={`/blog/${article.slug}`} className="group block h-full">
                    <article className="h-full rounded-2xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 overflow-hidden hover:shadow-xl hover:border-blue-200 dark:hover:border-blue-800 hover:-translate-y-1 transition-all duration-400">
                      <div className="relative h-48 overflow-hidden bg-gray-100 dark:bg-gray-800">
                        {article.cover_image ? (
                          <Image
                            src={article.cover_image}
                            alt={article.title}
                            fill
                            sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                            className="object-cover group-hover:scale-105 transition-transform duration-600"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-4xl">⚖️</div>
                        )}
                        <span className="absolute top-3 right-3 bg-white/90 dark:bg-gray-900/90 backdrop-blur text-[9px] px-2.5 py-1 border border-gray-200 dark:border-gray-700 text-gray-700 dark:text-gray-300 rounded-lg">
                          {article.category || 'عام'}
                        </span>
                      </div>
                      <div className="p-5 space-y-3">
                        <h3 className="font-bold text-gray-900 dark:text-white text-[15px] leading-relaxed line-clamp-2 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                          {article.title}
                        </h3>
                        <p className="text-sm text-gray-500 dark:text-gray-400 line-clamp-2 leading-relaxed">
                          {article.excerpt}
                        </p>
                        {article.tags?.length > 0 && (
                          <div className="flex flex-wrap gap-1" aria-label="الوسوم">
                            {article.tags.slice(0, 3).map(tag => (
                              <span key={tag} className="text-[9px] text-gray-500 bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded-full">
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center justify-between text-[11px] text-gray-500 pt-2 border-t border-gray-100 dark:border-gray-800">
                          <time dateTime={article.created_at}>
                            📅 {new Date(article.created_at).toLocaleDateString('ar-MA')}
                          </time>
                          <span>🕐 {article.reading_time || 5} د</span>
                        </div>
                      </div>
                    </article>
                  </Link>
                ))}
              </div>
            </>
          )}
        </main>

        {/* ── FOOTER ── */}
        <footer className="border-t border-gray-200 dark:border-gray-800 py-8 mt-16 text-center text-sm text-gray-500">
          <p className="font-bold text-gray-900 dark:text-white mb-2">{SITE_NAME}</p>
          <div className="flex justify-center gap-4 text-xs mb-3">
            <Link href="/blog" className="hover:text-blue-600 transition-colors">المدونة</Link>
            <a href="http://localhost:5000/ai-consultation" className="hover:text-blue-600 transition-colors">المستشار الذكي</a>
            <a href="http://localhost:5000" className="hover:text-blue-600 transition-colors">لوحة التحكم</a>
          </div>
          <p className="text-xs text-gray-400">© {new Date().getFullYear()} محاماة ذكية. جميع الحقوق محفوظة.</p>
        </footer>
      </div>
    </>
  );
}
