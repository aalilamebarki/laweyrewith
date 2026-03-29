/**
 * useFormPersist — حفظ مسودة النماذج تلقائياً في localStorage
 * Saves form drafts to localStorage and restores them when the dialog reopens.
 *
 * Usage inside a dialog:
 *
 *   const draft = useFormPersist<MyDraft>('unique-key', { enabled: open && !editingItem });
 *
 *   // In your reset useEffect (after existing reset logic):
 *   const saved = draft.get();
 *   if (saved) { setForm(saved.form); setItems(saved.items); ... }
 *
 *   // In your change useEffect (after the form fields change):
 *   draft.save({ form, items, ... });
 *
 *   // On successful submit:
 *   draft.clear();
 */

import { useCallback, useRef } from 'react';

export function useFormPersist<T>(key: string, options: { enabled?: boolean; debounceMs?: number } = {}) {
  const { enabled = true, debounceMs = 500 } = options;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const get = useCallback((): T | null => {
    if (!enabled) return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    try { return JSON.parse(raw) as T; } catch { return null; }
  }, [key, enabled]);

  const save = useCallback((value: T) => {
    if (!enabled) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      localStorage.setItem(key, JSON.stringify(value));
    }, debounceMs);
  }, [key, enabled, debounceMs]);

  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    localStorage.removeItem(key);
  }, [key]);

  return { get, save, clear };
}
