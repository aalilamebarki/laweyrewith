import { useState, useRef, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getAuthToken } from '@/lib/authClient';
import { cn } from '@/lib/utils';
import { Search, Gavel, Users, CalendarDays, FileSignature, Loader2, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useLanguage } from '@/context/LanguageContext';
import { displayCaseNumber, formatSessionDate } from '@/lib/formatters';

interface CaseResult {
  id: string;
  title: string;
  case_number: string | null;
  court: string | null;
  status: string;
}

interface ClientResult {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
}

interface SessionResult {
  id: string;
  case_id: string;
  session_date: string;
  required_action: string;
  case_title: string | null;
  case_court: string | null;
}

interface DocumentResult {
  id: string;
  title: string;
  doc_type: string;
  case_id: string | null;
}

interface SearchApiResponse {
  cases: CaseResult[];
  clients: ClientResult[];
  sessions: SessionResult[];
  documents: DocumentResult[];
}

type ResultType = 'case' | 'client' | 'session' | 'document';

interface DisplayResult {
  type: ResultType;
  id: string;
  caseId?: string;
  title: string;
  subtitle: string;
}

interface ResultGroup {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  results: DisplayResult[];
}

function stripDiacritics(text: string): string {
  return text.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/g, '');
}

const DEBOUNCE_MS = 300;
const MIN_QUERY_LEN = 2;

const DOC_TYPE_KEYS = ['memo', 'letter', 'contract', 'power_of_attorney', 'pleading', 'defense'] as const;
type DocTypeKey = typeof DOC_TYPE_KEYS[number];
const DOC_TYPE_TRANSLATION_KEYS: Record<DocTypeKey, string> = {
  memo: 'search.docType.memo',
  letter: 'search.docType.letter',
  contract: 'search.docType.contract',
  power_of_attorney: 'search.docType.power_of_attorney',
  pleading: 'search.docType.pleading',
  defense: 'search.docType.defense',
};

function isDocTypeKey(v: string): v is DocTypeKey {
  return (DOC_TYPE_KEYS as readonly string[]).includes(v);
}

const GlobalSearch = () => {
  const { t, lang } = useLanguage();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [apiResults, setApiResults] = useState<SearchApiResponse | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const navigate = useNavigate();

  const placeholderText = lang === 'ar'
    ? 'ابحث عن ملف، موكل، جلسة، قرار قضائي...'
    : 'Rechercher un dossier, client, audience...';

  const closeDropdown = useCallback(() => setOpen(false), []);

  const clearSearch = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (abortRef.current) { abortRef.current.abort(); abortRef.current = null; }
    setQuery('');
    setApiResults(null);
    setLoading(false);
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
      if (e.key === 'Escape') {
        clearSearch();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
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
      setApiResults(null);
      setLoading(false);
      return;
    }

    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    try {
      const token = getAuthToken();
      if (!token) {
        setApiResults(null);
        setLoading(false);
        return;
      }

      const res = await fetch(`/api/global-search?q=${encodeURIComponent(q)}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: controller.signal,
      });

      if (!res.ok) {
        setApiResults(null);
      } else {
        const data: SearchApiResponse = await res.json();
        setApiResults(data);
      }
    } catch (err: unknown) {
      if ((err as { name?: string }).name !== 'AbortError') setApiResults(null);
    } finally {
      if (abortRef.current === controller) {
        setLoading(false);
        abortRef.current = null;
      }
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (query.length < MIN_QUERY_LEN) {
      setApiResults(null);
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

  const handleSelect = (result: DisplayResult) => {
    switch (result.type) {
      case 'case':
        navigate(`/dashboard/cases/${result.id}`);
        break;
      case 'client':
        navigate(`/dashboard/clients`);
        break;
      case 'session':
        navigate(result.caseId ? `/dashboard/cases/${result.caseId}` : '/dashboard/court-sessions');
        break;
      case 'document':
        navigate(result.caseId ? `/dashboard/cases/${result.caseId}` : '/dashboard/document-generator');
        break;
    }
    clearSearch();
  };

  const caseDisplayResults: DisplayResult[] = (apiResults?.cases ?? []).map(c => ({
    type: 'case',
    id: c.id,
    title: c.title,
    subtitle: [c.case_number ? displayCaseNumber(c.case_number, lang) : null, c.court].filter(Boolean).join(' · '),
  }));

  const clientDisplayResults: DisplayResult[] = (apiResults?.clients ?? []).map(c => ({
    type: 'client',
    id: c.id,
    title: c.full_name,
    subtitle: c.phone || c.email || '',
  }));

  const sessionDisplayResults: DisplayResult[] = (apiResults?.sessions ?? []).map(s => ({
    type: 'session',
    id: s.id,
    caseId: s.case_id,
    title: s.case_title ?? s.required_action,
    subtitle: [formatSessionDate(s.session_date, lang, 'numeric'), s.case_court].filter(Boolean).join(' · '),
  }));

  const documentDisplayResults: DisplayResult[] = (apiResults?.documents ?? []).map(d => ({
    type: 'document',
    id: d.id,
    caseId: d.case_id ?? undefined,
    title: d.title,
    subtitle: isDocTypeKey(d.doc_type) ? t(DOC_TYPE_TRANSLATION_KEYS[d.doc_type]) : d.doc_type,
  }));

  const groups: ResultGroup[] = [
    ...(caseDisplayResults.length > 0
      ? [{ label: t('search.group.cases'), icon: Gavel, results: caseDisplayResults }]
      : []),
    ...(clientDisplayResults.length > 0
      ? [{ label: t('search.group.clients'), icon: Users, results: clientDisplayResults }]
      : []),
    ...(sessionDisplayResults.length > 0
      ? [{ label: t('search.group.sessions'), icon: CalendarDays, results: sessionDisplayResults }]
      : []),
    ...(documentDisplayResults.length > 0
      ? [{ label: t('search.group.documents'), icon: FileSignature, results: documentDisplayResults }]
      : []),
  ];

  const hasResults = groups.length > 0;
  const showDropdown = open && query.length >= MIN_QUERY_LEN;
  const isEmpty = !loading && query.length >= MIN_QUERY_LEN && !hasResults;

  const iconForType = (type: ResultType): React.ComponentType<{ className?: string }> => {
    if (type === 'case') return Gavel;
    if (type === 'client') return Users;
    if (type === 'session') return CalendarDays;
    return FileSignature;
  };

  return (
    <div ref={containerRef} className="relative w-full max-w-md">
      <div className="relative flex items-center">
        <Search className="absolute start-3 h-4 w-4 text-muted-foreground pointer-events-none" />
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
          placeholder={placeholderText}
          className="h-9 text-xs ps-9 pe-16 bg-background border-[#bfc9c4] dark:border-border rounded-md placeholder:text-muted-foreground/60 focus:border-[#1f5a4e] focus:ring-1 focus:ring-[#1f5a4e] text-foreground w-full transition-all"
          autoComplete="off"
        />
        <div className="absolute end-2.5 flex items-center gap-1">
          {loading && (
            <Loader2 className="h-3.5 w-3.5 text-muted-foreground animate-spin pointer-events-none" />
          )}
          {!loading && query.length > 0 && (
            <button
              onClick={clearSearch}
              className="h-4 w-4 text-muted-foreground hover:text-foreground transition-colors"
              aria-label={t('search.clear')}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline-flex px-1.5 py-0.5 bg-[#FAF9F5] dark:bg-muted border border-[#bfc9c4] dark:border-border rounded text-[10px] font-mono text-muted-foreground select-none pointer-events-none">
            Ctrl K
          </kbd>
        </div>
      </div>

      {showDropdown && (
        <div
          className={cn(
            'absolute top-full mt-1.5 start-0 w-full min-w-[340px] z-50',
            'rounded-xl border border-[#bfc9c4] dark:border-border bg-popover shadow-lg shadow-black/10',
            'text-start overflow-hidden'
          )}
        >
          {loading && !hasResults && (
            <div className="py-8 flex flex-col items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span className="text-xs">{t('search.loading')}</span>
            </div>
          )}

          {isEmpty && (
            <div className="py-8 flex flex-col items-center gap-2 text-center px-4">
              <Search className="h-8 w-8 text-muted-foreground/30" />
              <p className="text-sm font-medium text-foreground">{t('search.noResults')}</p>
              <p className="text-xs text-muted-foreground">
                {t('search.noResultsFor')} "{query}"{t('search.tryOther')}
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
                        key={`${result.type}-${result.id}`}
                        onClick={() => handleSelect(result)}
                        className="w-full flex items-start gap-3 px-3 py-2 hover:bg-accent transition-colors text-start"
                      >
                        <div className="h-7 w-7 rounded-md bg-muted flex items-center justify-center shrink-0 mt-0.5">
                          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-foreground truncate leading-tight">
                            {result.title}
                          </p>
                          {result.subtitle && (
                            <p className={`text-[11px] text-muted-foreground truncate mt-0.5 leading-tight ${result.type === 'case' ? 'case-number-ltr' : ''}`}>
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
