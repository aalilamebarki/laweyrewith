/**
 * ArticleRenderer.tsx
 * Smart article HTML renderer with:
 *  - Proper semantic HTML5 structure for GEO/SEO
 *  - Automatic entity recognition & linking (legal terms → internal or Wikipedia pages)
 *  - Bold/italic emphasis at paragraph start for AI readability (GEO micro-structure)
 *  - Image lazy-loading with explicit width/height (CLS prevention)
 *  - Code block syntax highlighting (inline)
 *  - Heading ID injection for ToC navigation
 */

import { useMemo, memo } from 'react';

/* ─── Legal entity dictionary ────────────────────────────────────────────── */
interface Entity {
  pattern: RegExp;
  label: string;
  href: string;
  type: 'internal' | 'external';
  title: string;
}

const LEGAL_ENTITIES: Entity[] = [
  {
    pattern: /مدونة الأسرة/g,
    label: 'مدونة الأسرة',
    href: '/blog?search=مدونة+الأسرة',
    type: 'internal',
    title: 'القانون 70.03 — مدونة الأسرة المغربية',
  },
  {
    pattern: /محكمة النقض/g,
    label: 'محكمة النقض',
    href: '/court-map/court-naqd',
    type: 'internal',
    title: 'محكمة النقض — أعلى هيئة قضائية في المغرب',
  },
  {
    pattern: /قانون الشغل/g,
    label: 'قانون الشغل',
    href: '/blog?search=قانون+الشغل',
    type: 'internal',
    title: 'مدونة الشغل المغربية — القانون 65-99',
  },
  {
    pattern: /المحكمة التجارية/g,
    label: 'المحكمة التجارية',
    href: '/court-map/court-tijari',
    type: 'internal',
    title: 'المحاكم التجارية — اختصاص النزاعات التجارية',
  },
  {
    pattern: /المحاكم الإدارية/g,
    label: 'المحاكم الإدارية',
    href: '/court-map/court-administrative',
    type: 'internal',
    title: 'المحاكم الإدارية المغربية',
  },
  {
    pattern: /قانون المسطرة المدنية/g,
    label: 'قانون المسطرة المدنية',
    href: 'https://ar.wikipedia.org/wiki/قانون_المسطرة_المدنية_المغربي',
    type: 'external',
    title: 'قانون المسطرة المدنية المغربي — ويكيبيديا',
  },
  {
    pattern: /المجلس الأعلى للسلطة القضائية/g,
    label: 'المجلس الأعلى للسلطة القضائية',
    href: 'https://www.cspj.ma',
    type: 'external',
    title: 'الموقع الرسمي للمجلس الأعلى للسلطة القضائية',
  },
  {
    pattern: /وزارة العدل/g,
    label: 'وزارة العدل',
    href: 'https://www.justice.gov.ma',
    type: 'external',
    title: 'الموقع الرسمي لوزارة العدل المغربية',
  },
];

/* ─── Entity linker ──────────────────────────────────────────────────────── */
function linkEntities(html: string): string {
  let result = html;
  for (const entity of LEGAL_ENTITIES) {
    result = result.replace(entity.pattern, (match) => {
      const rel = entity.type === 'external' ? ' rel="noopener noreferrer"' : '';
      const target = entity.type === 'external' ? ' target="_blank"' : '';
      return `<a href="${entity.href}"${target}${rel} title="${entity.title}" class="entity-link">${match}</a>`;
    });
  }
  return result;
}

/* ─── Image attribute fixer (CLS prevention) ────────────────────────────── */
function fixImages(html: string): string {
  return html.replace(/<img([^>]*)>/gi, (match, attrs) => {
    const hasLoading = /loading=/i.test(attrs);
    const hasDims = /width=/i.test(attrs) && /height=/i.test(attrs);
    let newAttrs = attrs;
    if (!hasLoading) newAttrs += ' loading="lazy"';
    if (!hasDims) newAttrs += ' width="800" height="450"';
    newAttrs += ' decoding="async"';
    return `<img${newAttrs}>`;
  });
}

/* ─── Heading ID injector (for ToC) ─────────────────────────────────────── */
function injectHeadingIds(html: string): string {
  let idx = 0;
  return html.replace(/<h([23])([^>]*)>/gi, (_: string, level: string, attrs: string) => {
    if (/id=/i.test(attrs)) return `<h${level}${attrs}>`;
    return `<h${level}${attrs} id="heading-${idx++}">`;
  });
}

/* ─── GEO micro-structure: bold first sentence of each paragraph ─────────── */
function emphasizeLeads(html: string): string {
  return html.replace(/<p>([^<]{20,}?[.،؛])\s/g, (_match, sentence) => {
    return `<p><strong class="geo-lead">${sentence}</strong> `;
  });
}

/* ─── Main processor ─────────────────────────────────────────────────────── */
function processContent(raw: string, options: RendererOptions): string {
  let html = raw;
  html = injectHeadingIds(html);
  html = fixImages(html);
  if (options.linkEntities) html = linkEntities(html);
  if (options.emphasizeLeads) html = emphasizeLeads(html);
  return html;
}

/* ─── Component ──────────────────────────────────────────────────────────── */
interface RendererOptions {
  linkEntities?: boolean;
  emphasizeLeads?: boolean;
}

interface ArticleRendererProps {
  content: string;
  className?: string;
  options?: RendererOptions;
}

const ArticleRenderer = memo(({ content, className = '', options = {} }: ArticleRendererProps) => {
  const { linkEntities: doLink = true, emphasizeLeads: doEmphasize = false } = options;

  const processedHtml = useMemo(
    () => processContent(content, { linkEntities: doLink, emphasizeLeads: doEmphasize }),
    [content, doLink, doEmphasize],
  );

  return (
    <div
      id="article-body"
      className={`legal-article-content
        prose prose-lg max-w-none dark:prose-invert
        prose-headings:text-foreground prose-headings:font-bold prose-headings:leading-[1.4]
        prose-h2:text-[1.35rem] sm:prose-h2:text-[1.55rem] md:prose-h2:text-[1.75rem] prose-h2:mt-14 prose-h2:mb-6
        prose-h3:text-[1.15rem] sm:prose-h3:text-[1.25rem] md:prose-h3:text-[1.35rem] prose-h3:mt-10 prose-h3:mb-4
        prose-p:text-foreground/75 prose-p:leading-[2.15] prose-p:text-[15px] sm:prose-p:text-[16px] md:prose-p:text-[17px] prose-p:mb-6
        prose-a:text-primary prose-a:font-medium prose-a:no-underline hover:prose-a:underline
        prose-strong:text-foreground prose-strong:font-semibold
        prose-ul:my-5 prose-ul:space-y-1 prose-ol:my-5 prose-ol:space-y-1
        prose-li:text-foreground/75 prose-li:text-[15px] sm:prose-li:text-[16px]
        prose-img:rounded-2xl prose-img:shadow-xl prose-img:my-8
        prose-blockquote:border-r-[3px] prose-blockquote:border-legal-gold prose-blockquote:bg-legal-gold/[0.04]
        prose-blockquote:rounded-2xl prose-blockquote:py-5 prose-blockquote:px-6
        prose-table:text-sm prose-thead:bg-muted/40 prose-th:font-bold prose-th:text-foreground prose-td:text-foreground/75
        prose-code:text-primary prose-code:bg-primary/[0.07] prose-code:rounded-md prose-code:px-1.5 prose-code:py-0.5
        ${className}`}
      dangerouslySetInnerHTML={{ __html: processedHtml }}
      aria-label="محتوى المقال"
    />
  );
});

ArticleRenderer.displayName = 'ArticleRenderer';
export default ArticleRenderer;
