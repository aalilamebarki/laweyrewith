/**
 * RelatedArticlesGrid.tsx
 * Semantic related articles component.
 * Uses entity-based matching to surface the most contextually relevant articles.
 * Renders with proper semantic HTML for SEO + GEO.
 */

import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Calendar, Clock, ArrowLeft, Tag } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { Article } from '@/lib/contentService';

interface RelatedArticlesGridProps {
  articles: Article[];
  currentCategory?: string;
  currentTags?: string[];
}

function scoreRelevance(article: Article, currentTags: string[]): number {
  if (!currentTags?.length) return 0;
  return article.tags?.filter(t => currentTags.includes(t)).length || 0;
}

const RelatedArticlesGrid = ({ articles, currentCategory, currentTags = [] }: RelatedArticlesGridProps) => {
  if (!articles?.length) return null;

  const sorted = [...articles].sort(
    (a, b) => scoreRelevance(b, currentTags) - scoreRelevance(a, currentTags),
  );

  return (
    <section
      aria-label="مقالات ذات صلة"
      className="mt-16 pt-12 border-t border-border/15 print:hidden"
    >
      <header className="flex items-center justify-between mb-8">
        <div>
          <h2 className="text-xl font-bold text-foreground">مقالات ذات صلة</h2>
          {currentCategory && (
            <p className="text-xs text-muted-foreground mt-1">
              من تصنيف{' '}
              <span className="text-primary font-medium">{currentCategory}</span>
            </p>
          )}
        </div>
        <Link
          to="/blog"
          className="flex items-center gap-1.5 text-xs text-primary hover:underline"
          aria-label="عرض جميع المقالات"
        >
          عرض الكل <ArrowLeft className="h-3 w-3" />
        </Link>
      </header>

      <div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5"
        role="list"
        aria-label="قائمة المقالات ذات الصلة"
      >
        {sorted.map((article, i) => {
          const sharedTags = article.tags?.filter(t => currentTags.includes(t)) || [];
          return (
            <motion.article
              key={article.id}
              role="listitem"
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.45, delay: i * 0.07 }}
            >
              <Link
                to={`/blog/${article.slug}`}
                className="group block h-full rounded-2xl border border-border/15 bg-card overflow-hidden hover:shadow-xl hover:border-primary/10 hover:-translate-y-0.5 transition-all duration-400"
                aria-label={`اقرأ مقال: ${article.title}`}
              >
                {article.cover_image && (
                  <div className="relative h-44 overflow-hidden">
                    <img
                      src={article.cover_image}
                      alt={article.title}
                      width={600}
                      height={340}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-600"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-foreground/20 to-transparent" />
                    {article.category && (
                      <Badge className="absolute top-3 right-3 bg-card/85 backdrop-blur-xl text-[9px] px-2.5 py-1 border border-border/15 text-foreground rounded-lg gap-1">
                        <Tag className="h-2.5 w-2.5" />
                        {article.category}
                      </Badge>
                    )}
                  </div>
                )}

                <div className="p-4 space-y-2.5">
                  {sharedTags.length > 0 && (
                    <div className="flex flex-wrap gap-1" aria-label="وسوم مشتركة">
                      {sharedTags.slice(0, 2).map(tag => (
                        <span
                          key={tag}
                          className="text-[9px] bg-primary/8 text-primary px-2 py-0.5 rounded-full font-medium"
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}

                  <h3 className="font-bold text-foreground text-[14px] leading-relaxed line-clamp-2 group-hover:text-primary transition-colors duration-300">
                    {article.title}
                  </h3>

                  {article.excerpt && (
                    <p className="text-[12px] text-muted-foreground line-clamp-2 leading-relaxed">
                      {article.excerpt}
                    </p>
                  )}

                  <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-1 border-t border-border/15">
                    <time
                      dateTime={article.created_at}
                      className="flex items-center gap-1"
                    >
                      <Calendar className="h-3 w-3" aria-hidden="true" />
                      {new Date(article.created_at).toLocaleDateString('ar-MA', {
                        year: 'numeric', month: 'short', day: 'numeric',
                      })}
                    </time>
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {article.reading_time || 5} د
                    </span>
                  </div>
                </div>

                <div className="h-[2px] bg-gradient-to-l from-transparent via-primary/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              </Link>
            </motion.article>
          );
        })}
      </div>
    </section>
  );
};

export default RelatedArticlesGrid;
