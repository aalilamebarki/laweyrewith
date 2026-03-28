import { forwardRef, useCallback, useEffect, useRef } from 'react';
import { Link, LinkProps, To } from 'react-router-dom';

const exactRouteImports: Record<string, () => Promise<unknown>> = {
  '/blog': () => import('@/pages/Blog'),
  '/about': () => import('@/pages/About'),
  '/court-map': () => import('@/pages/CourtMap'),
  '/documents': () => import('@/pages/DocumentCenter'),
  '/ai-consultation': () => import('@/pages/AIConsultation'),
  '/legal-fee-calculator': () => import('@/pages/LegalFeeCalculator'),
  '/case-tracker': () => import('@/pages/CaseTracker'),
};

const prefixRouteImports: Array<[string, () => Promise<unknown>]> = [
  ['/blog/', () => import('@/pages/BlogArticle')],
  ['/documents/', () => import('@/pages/DocumentDetail')],
];

function extractPath(to: To): string {
  if (typeof to === 'string') return to.split('?')[0].split('#')[0];
  if (typeof to === 'object' && to.pathname) return to.pathname;
  return '';
}

function matchRoute(to: To): (() => Promise<unknown>) | undefined {
  const path = extractPath(to);
  if (exactRouteImports[path]) return exactRouteImports[path];
  for (const [prefix, loader] of prefixRouteImports) {
    if (path.startsWith(prefix)) return loader;
  }
  return undefined;
}

let observer: IntersectionObserver | null = null;
const observedElements = new WeakMap<Element, () => void>();

function getObserver(): IntersectionObserver {
  if (!observer) {
    observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const cb = observedElements.get(entry.target);
            if (cb) {
              cb();
              observer?.unobserve(entry.target);
              observedElements.delete(entry.target);
            }
          }
        });
      },
      { rootMargin: '200px' },
    );
  }
  return observer;
}

const SmartLink = forwardRef<HTMLAnchorElement, LinkProps>(
  ({ to, onMouseEnter, onFocus, ...props }, ref) => {
    const prefetched = useRef(false);
    const linkRef = useRef<HTMLAnchorElement | null>(null);

    const prefetch = useCallback(() => {
      if (prefetched.current) return;
      const loader = matchRoute(to);
      if (loader) {
        prefetched.current = true;
        loader();
      }
    }, [to]);

    useEffect(() => {
      const el = linkRef.current;
      if (!el || !matchRoute(to)) return;

      const obs = getObserver();
      observedElements.set(el, prefetch);
      obs.observe(el);

      return () => {
        obs.unobserve(el);
        observedElements.delete(el);
      };
    }, [to, prefetch]);

    const setRefs = useCallback(
      (node: HTMLAnchorElement | null) => {
        linkRef.current = node;
        if (typeof ref === 'function') ref(node);
        else if (ref) (ref as React.MutableRefObject<HTMLAnchorElement | null>).current = node;
      },
      [ref],
    );

    const handleMouseEnter = useCallback(
      (e: React.MouseEvent<HTMLAnchorElement>) => {
        prefetch();
        if (onMouseEnter) (onMouseEnter as (e: React.MouseEvent<HTMLAnchorElement>) => void)(e);
      },
      [prefetch, onMouseEnter],
    );

    const handleFocus = useCallback(
      (e: React.FocusEvent<HTMLAnchorElement>) => {
        prefetch();
        if (onFocus) (onFocus as (e: React.FocusEvent<HTMLAnchorElement>) => void)(e);
      },
      [prefetch, onFocus],
    );

    return (
      <Link
        ref={setRefs}
        to={to}
        onMouseEnter={handleMouseEnter}
        onFocus={handleFocus}
        {...props}
      />
    );
  },
);

SmartLink.displayName = 'SmartLink';

export default SmartLink;
