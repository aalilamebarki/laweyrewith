/**
 * useLastRoute — حفظ واستئناف آخر صفحة في لوحة التحكم
 * Persists the last visited dashboard path and redirects to it on next visit.
 */
import { useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const STORAGE_KEY = 'law_last_route';

// Paths that are "entry" paths — we want to redirect AWAY from these if there's a saved route
const ROOT_PATHS = new Set(['/dashboard', '/dashboard/']);

/**
 * Call inside the Dashboard shell (DashboardInner).
 * Saves every sub-path navigation to localStorage.
 * On first render at the root /dashboard, redirects to the last saved path.
 */
export function useLastRoute() {
  const location = useLocation();
  const navigate = useNavigate();

  // — Restore: redirect from /dashboard root to the last saved route
  useEffect(() => {
    if (!ROOT_PATHS.has(location.pathname)) return;
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && saved.startsWith('/dashboard/')) {
      navigate(saved, { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // intentionally only on mount

  // — Save: persist every dashboard sub-path change
  useEffect(() => {
    if (!location.pathname.startsWith('/dashboard')) return;
    if (ROOT_PATHS.has(location.pathname)) return;
    localStorage.setItem(STORAGE_KEY, location.pathname + location.search);
  }, [location.pathname, location.search]);
}
