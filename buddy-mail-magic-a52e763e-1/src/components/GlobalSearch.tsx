import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useAuth, AppRole } from '@/hooks/useAuth';
import { cn } from '@/lib/utils';
import { Search, Gavel, Users, CalendarDays, Loader2, X } from 'lucide-react';
import { Input } from '@/components/ui/input';

interface SearchResultCase {
  type: 'case';
  id: string;
  title: string;
  subtitle: string;
}

interface SearchResultClient {
  type: 'client';
  id: string;
  title: string;
  subtitle: string;
}

interface SearchResultSession {
  type: 'session';
  id: string;
  caseId: string;
  title: string;
  subtitle: string;
}

type SearchResult = SearchResultCase | SearchResultClient | SearchResultSession;

interface ResultGroup {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  results: SearchResult[];
}

function stripDiacritics(text: string): string {
  return text.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/g, '');
}

function canSearchCases(role: AppRole | null): boolean {
  return role === 'director' || role === 'partner' || role === 'clerk' || role === 'trainee';
}

function canSearchClients(role: AppRole | null): boolean {
  return role === 'director' || role === 'partner' || role === 'clerk';
}

function canSearchSessions(role: AppRole | null): boolean {
  return role === 'director' || role === 'partner' || role === 'clerk' || role === 'trainee' || role === 'procedures_clerk';
}

const DEBOUNCE_MS = 300;
const MIN_QUERY_LEN = 2;
const MAX_RESULTS_PER_GROUP = 4;

const GlobalSearch = () => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const navigate = useNavigate();
  const { role } = useAuth();

  const closeDropdown = useCallback(() => {
    setOpen(false);
  }, []);

  const clearSearch = useCallback(() => {
    setQuery('');
    setResults([]);
    setOpen(false);
    inputRef.current?.blur();
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        closeDropdown();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') clearSearch();
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [closeDropdown, clearSearch]);

  const runSearch = useCallback(async (rawQuery: string) => {
    const q = stripDiacritics(rawQuery.trim());
    if (q.length < MIN_QUERY_LEN) {
      setResults([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const pattern = `%${q}%`;
    const fetches: Promise<SearchResult[]>[] = [];

    if (canSearchCases(role)) {
      fetches.push(
        supabase
          .from('cases')
          .select('id, title, case_number, court')
          .or(`title.ilike.${pattern},case_number.ilike.${pattern}`)
          .limit(MAX_RESULTS_PER_GROUP)
          .then(({ data }) =>
            (data ?? []).map(
              (c): SearchResultCase => ({
                type: 'case',
                id: c.id,
                title: c.title,
                subtitle: [c.case_number, c.court].filter(Boolean).join(' · '),
              })
            )
          )
          .catch(() => [])
      );
    }

    if (canSearchClients(role)) {
      fetches.push(
        supabase
          .from('clients')
          .select('id, full_name, phone, email')
          .or(`full_name.ilike.${pattern},phone.ilike.${pattern},email.ilike.${pattern}`)
          .limit(MAX_RESULTS_PER_GROUP)
          .then(({ data }) =>
            (data ?? []).map(
              (c): SearchResultClient => ({
                type: 'client',
                id: c.id,
                title: c.full_name,
                subtitle: c.phone || c.email || '',
              })
            )
          )
          .catch(() => [])
      );
    }

    if (canSearchSessions(role)) {
      fetches.push(
        supabase
          .from('court_sessions')
          .select('id, case_id, session_date, required_action, cases!inner(title, court)')
          .or(`cases.title.ilike.${pattern},cases.court.ilike.${pattern},required_action.ilike.${pattern}`)
          .limit(MAX_RESULTS_PER_GROUP)
          .then(({ data }) =>
            (data ?? []).map(
              (s): SearchResultSession => {
                const caseRow = s.cases as { title: string; court: string | null } | null;
                return {
                  type: 'session',
                  id: s.id,
                  caseId: s.case_id,
                  title: caseRow?.title ?? s.required_action,
                  subtitle: [s.session_date, caseRow?.court].filter(Boolean).join(' · '),
                };
              }
            )
          )
          .catch(() => [])
      );
    }

    const groups = await Promise.all(fetches);
    setResults(groups.flat());
    setLoading(false);
  }, [role]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.length < MIN_QUERY_LEN) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    debounceRef.current = setTimeout(() => {
      runSearch(query);
    }, DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [query, runSearch]);

  const handleSelect = (result: SearchResult) => {
    if (result.type === 'case') {
      navigate(`/dashboard/cases/${result.id}`);
    } else if (result.type === 'client') {
      navigate(`/dashboard/clients?highlight=${result.id}`);
    } else if (result.type === 'session') {
      navigate(`/dashboard/court-sessions`);
    }
    clearSearch();
  };

  const caseResults = results.filter((r): r is SearchResultCase => r.type === 'case');
  const clientResults = results.filter((r): r is SearchResultClient => r.type === 'client');
  const sessionResults = results.filter((r): r is SearchResultSession => r.type === 'session');

  const groups: ResultGroup[] = [
    ...(caseResults.length > 0
      ? [{ label: 'الملفات', icon: Gavel, results: caseResults }]
      : []),
    ...(clientResults.length > 0
      ? [{ label: 'الموكلين', icon: Users, results: clientResults }]
      : []),
    ...(sessionResults.length > 0
      ? [{ label: 'الجلسات', icon: CalendarDays, results: sessionResults }]
      : []),
  ];

  const showDropdown = open && query.length >= MIN_QUERY_LEN;
  const hasResults = results.length > 0;
  const isEmpty = !loading && query.length >= MIN_QUERY_LEN && !hasResults;

  const iconForType = (type: SearchResult['type']) => {
    if (type === 'case') return Gavel;
    if (type === 'client') return Users;
    return CalendarDays;
  };

  return (
    <div ref={containerRef} className="relative w-full max-w-sm" dir="rtl">
      <div className="relative flex items-center">
        <Search className="absolute right-2.5 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
        <Input
          ref={inputRef}
          type="search"
          value={query}
          onChange={e => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (query.length >= MIN_QUERY_LEN) setOpen(true);
          }}
          placeholder="بحث في الملفات والموكلين والجلسات..."
          className="h-8 text-xs pr-8 pl-7 bg-muted/60 border-border/50 placeholder:text-muted-foreground/60 focus:bg-background focus:border-primary/40 w-full"
          autoComplete="off"
        />
        {loading && (
          <Loader2 className="absolute left-2 h-3.5 w-3.5 text-muted-foreground animate-spin" />
        )}
        {!loading && query.length > 0 && (
          <button
            onClick={clearSearch}
            className="absolute left-2 h-3.5 w-3.5 text-muted-foreground hover:text-foreground transition-colors"
            aria-label="مسح البحث"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          className={cn(
            'absolute top-full mt-1.5 right-0 w-full min-w-[340px] z-50',
            'rounded-xl border border-border bg-popover shadow-lg shadow-black/10',
            'text-right overflow-hidden'
          )}
          dir="rtl"
        >
          {loading && !hasResults && (
            <div className="py-8 flex flex-col items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-xs">جاري البحث...</span>
            </div>
          )}

          {isEmpty && (
            <div className="py-8 flex flex-col items-center gap-2 text-center px-4">
              <Search className="h-8 w-8 text-muted-foreground/30" />
              <p className="text-sm font-medium text-foreground">لا توجد نتائج</p>
              <p className="text-xs text-muted-foreground">
                لم يُعثر على نتائج لـ "{query}"، جرّب كلمات أخرى
              </p>
            </div>
          )}

          {hasResults && (
            <div className="py-1 max-h-[400px] overflow-y-auto">
              {groups.map((group, gi) => (
                <div key={group.label}>
                  {gi > 0 && <div className="h-px bg-border/60 mx-2 my-0.5" />}
                  <div className="px-3 py-1.5 flex items-center gap-1.5">
                    <group.icon className="h-3 w-3 text-muted-foreground/60" />
                    <span className="text-[10px] font-bold text-muted-foreground/60 uppercase tracking-widest">
                      {group.label}
                    </span>
                  </div>
                  {group.results.map(result => {
                    const Icon = iconForType(result.type);
                    return (
                      <button
                        key={result.id}
                        onClick={() => handleSelect(result)}
                        className="w-full flex items-start gap-3 px-3 py-2 hover:bg-accent transition-colors text-right"
                      >
                        <div className="h-7 w-7 rounded-md bg-muted flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground truncate leading-tight">
                            {result.title}
                          </p>
                          {result.subtitle && (
                            <p className="text-[11px] text-muted-foreground truncate mt-0.5 leading-tight">
                              {result.subtitle}
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default GlobalSearch;
