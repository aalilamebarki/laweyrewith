/**
 * TagsCloud.tsx
 * Semantic tags & entity navigation component.
 * Tags are rendered as navigable links (→ /blog?tag=X) to form an
 * internal linking network that benefits both SEO and GEO readability.
 * Supports external entity links (e.g. Wikipedia, official sites).
 */

import { Link } from 'react-router-dom';
import { Tag, ExternalLink } from 'lucide-react';
import { motion } from 'framer-motion';

interface TagItem {
  label: string;
  href?: string;
  type?: 'tag' | 'entity-internal' | 'entity-external';
  count?: number;
}

interface TagsCloudProps {
  tags?: string[];
  entities?: { label: string; href: string; type: 'internal' | 'external' }[];
  title?: string;
  className?: string;
}

const TagsCloud = ({ tags = [], entities = [], title = 'الوسوم والكيانات', className = '' }: TagsCloudProps) => {
  if (!tags.length && !entities.length) return null;

  const tagItems: TagItem[] = tags.map(t => ({
    label: t,
    href: `/blog?tag=${encodeURIComponent(t)}`,
    type: 'tag',
  }));

  const entityItems: TagItem[] = entities.map(e => ({
    label: e.label,
    href: e.href,
    type: e.type === 'internal' ? 'entity-internal' : 'entity-external',
  }));

  const allItems = [...tagItems, ...entityItems];

  return (
    <nav
      aria-label={title}
      className={`rounded-2xl border border-border/20 bg-card p-4 ${className}`}
    >
      <div className="flex items-center gap-1.5 mb-3">
        <Tag className="h-3.5 w-3.5 text-legal-gold" aria-hidden="true" />
        <span className="text-xs font-semibold text-foreground">{title}</span>
      </div>

      <div
        className="flex flex-wrap gap-1.5"
        role="list"
        aria-label="قائمة الوسوم"
      >
        {allItems.map((item, i) => {
          const isExternal = item.type === 'entity-external';
          const isEntity = item.type !== 'tag';

          const className = [
            'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-medium',
            'border transition-all duration-200 cursor-pointer',
            isEntity
              ? 'border-primary/20 bg-primary/5 text-primary hover:bg-primary/10'
              : 'border-border/30 bg-muted/40 text-muted-foreground hover:border-primary/20 hover:bg-primary/5 hover:text-primary',
          ].join(' ');

          return (
            <motion.div
              key={i}
              role="listitem"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.2, delay: i * 0.03 }}
            >
              {item.href ? (
                isExternal ? (
                  <a
                    href={item.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={className}
                    title={`${item.label} — مصدر خارجي`}
                    aria-label={`${item.label} (يفتح في نافذة جديدة)`}
                  >
                    {item.label}
                    <ExternalLink className="h-2.5 w-2.5 opacity-60" aria-hidden="true" />
                  </a>
                ) : (
                  <Link
                    to={item.href}
                    className={className}
                    title={item.label}
                    aria-label={`بحث عن ${item.label}`}
                  >
                    {item.label}
                  </Link>
                )
              ) : (
                <span className={className}>{item.label}</span>
              )}
            </motion.div>
          );
        })}
      </div>
    </nav>
  );
};

export default TagsCloud;
