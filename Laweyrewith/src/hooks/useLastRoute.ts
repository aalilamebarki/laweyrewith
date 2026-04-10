import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const STORAGE_KEY = 'law_last_route';
const SESSION_FLAG = 'law_route_restored';

const ROOT_PATHS = new Set(['/dashboard', '/dashboard/']);

export function useLastRoute() {
  const location = useLocation();
  const navigate = useNavigate();
  const restored = useRef(false);

  useEffect(() => {
    if (restored.current) return;
    restored.current = true;

    if (!ROOT_PATHS.has(location.pathname)) return;

    const alreadyRestored = sessionStorage.getItem(SESSION_FLAG);
    if (alreadyRestored) return;

    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && saved.startsWith('/dashboard/')) {
      sessionStorage.setItem(SESSION_FLAG, '1');
      navigate(saved, { replace: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!location.pathname.startsWith('/dashboard')) return;
    if (ROOT_PATHS.has(location.pathname)) {
      localStorage.removeItem(STORAGE_KEY);
      return;
    }
    localStorage.setItem(STORAGE_KEY, location.pathname + location.search);
  }, [location.pathname, location.search]);
}

export function clearLastRoute() {
  localStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem(SESSION_FLAG);
}
