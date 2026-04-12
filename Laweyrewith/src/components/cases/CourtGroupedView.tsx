import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  Building2, ChevronDown, ChevronUp, Calendar, Scale,
  Link2, ArrowUpDown, SortAsc, AlertCircle, RotateCcw,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useCasesByCourt, useCasesPaginated } from '@/hooks/useCases';
import type { CaseRecord, CourtSummary } from '@/hooks/useCases';
import { CaseStatusBadge } from '@/components/shared';
import { displayCaseNumber, formatDateShort } from '@/lib/formatters';
import { cn } from '@/lib/utils';

type CourtSort = 'count' | 'alpha' | 'session';

interface CourtGroupedViewProps {
  onCourtFilter?: (court: string) => void;
}

export default function CourtGroupedView({ onCourtFilter }: CourtGroupedViewProps) {
  const { t } = useLanguage();
  const { data: courtSummaries = [], isLoading: summaryLoading, isError, refetch } = useCasesByCourt();
  const [expandedCourts, setExpandedCourts] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<CourtSort>('count');

  const sortedSummaries = useMemo(() => {
    const list = [...courtSummaries];
    if (sortBy === 'count') {
      list.sort((a, b) => b.case_count - a.case_count);
    } else if (sortBy === 'alpha') {
      list.sort((a, b) => (a.court || '').localeCompare(b.court || '', 'ar'));
    } else if (sortBy === 'session') {
      list.sort((a, b) => {
        if (!a.next_session_date && !b.next_session_date) return 0;
        if (!a.next_session_date) return 1;
        if (!b.next_session_date) return -1;
        return a.next_session_date.localeCompare(b.next_session_date);
      });
    }
    return list;
  }, [courtSummaries, sortBy]);

  const totalCases = useMemo(
    () => courtSummaries.reduce((s, c) => s + c.case_count, 0),
    [courtSummaries]
  );

  const toggleCourt = (courtKey: string) => {
    setExpandedCourts(prev => {
      const next = new Set(prev);
      if (next.has(courtKey)) next.delete(courtKey);
      else next.add(courtKey);
      return next;
    });
  };

  const courtKey = (s: CourtSummary) => s.court || '__none__';

  if (summaryLoading) {
    return (
      <div className="space-y-3">
        {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-20 w-full rounded-xl" />)}
      </div>
    );
  }

  if (isError) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
        <AlertCircle className="h-8 w-8 text-destructive/60" />
        <p className="text-sm text-muted-foreground">{t('خطأ في تحميل البيانات', 'Erreur de chargement des données')}</p>
        <Button variant="outline" size="sm" onClick={() => refetch()} className="mt-2 gap-1.5">
          <RotateCcw className="h-3.5 w-3.5" />
          {t('إعادة المحاولة', 'Réessayer')}
        </Button>
      </div>
    );
  }

  if (courtSummaries.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
        <div className="h-14 w-14 rounded-2xl bg-muted/60 flex items-center justify-center">
          <Building2 className="h-6 w-6 text-muted-foreground/40" />
        </div>
        <p className="font-medium text-muted-foreground">{t('لا توجد ملفات نشطة', 'Aucun dossier actif')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium text-muted-foreground">
            {courtSummaries.length} {t('محكمة', 'tribunal(aux)')} — {totalCases} {t('ملف', 'dossier(s)')}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
          <Select value={sortBy} onValueChange={v => setSortBy(v as CourtSort)}>
            <SelectTrigger className="h-7 text-xs w-[160px] border-dashed">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="count">{t('حسب عدد الملفات', 'Par nombre de dossiers')}</SelectItem>
              <SelectItem value="alpha">{t('حسب الاسم', 'Par nom')}</SelectItem>
              <SelectItem value="session">{t('حسب أقرب جلسة', 'Par prochaine audience')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-2">
        {sortedSummaries.map(summary => {
          const key = courtKey(summary);
          const isExpanded = expandedCourts.has(key);
          const courtName = summary.court || t('بدون محكمة', 'Sans tribunal');

          return (
            <div key={key}>
              <CourtCardHeader
                courtName={courtName}
                summary={summary}
                isExpanded={isExpanded}
                onToggle={() => toggleCourt(key)}
                onCourtFilter={onCourtFilter}
              />
              {isExpanded && (
                <CourtCardContent court={summary.court} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function CourtCardHeader({
  courtName,
  summary,
  isExpanded,
  onToggle,
  onCourtFilter,
}: {
  courtName: string;
  summary: CourtSummary;
  isExpanded: boolean;
  onToggle: () => void;
  onCourtFilter?: (court: string) => void;
}) {
  const { t } = useLanguage();

  return (
    <Card className={cn(
      "transition-all duration-200",
      isExpanded && "ring-1 ring-primary/20 rounded-b-none"
    )}>
      <div
        className="flex items-center justify-between px-4 py-3 cursor-pointer hover:bg-muted/40 transition-colors rounded-lg"
        onClick={onToggle}
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <Building2 className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-sm truncate">{courtName}</h3>
            <div className="flex items-center gap-3 mt-0.5">
              <span className="text-xs text-muted-foreground">
                {summary.case_count} {t('ملف', 'dossier(s)')}
              </span>
              {summary.next_session_date && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {formatDateShort(summary.next_session_date)}
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {onCourtFilter && summary.court && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs gap-1 text-primary hover:text-primary"
              onClick={(e) => { e.stopPropagation(); onCourtFilter(summary.court!); }}
            >
              <SortAsc className="h-3 w-3" />
              {t('تصفية', 'Filtrer')}
            </Button>
          )}
          <Badge variant="secondary" className="text-xs h-6 px-2 tabular-nums">
            {summary.case_count}
          </Badge>
          {isExpanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
        </div>
      </div>
    </Card>
  );
}

function CourtCardContent({ court }: { court: string | null }) {
  const { t } = useLanguage();
  const navigate = useNavigate();

  const { cases, loading } = useCasesPaginated({
    page: 1,
    pageSize: 100,
    court: court || '',
  });

  const mainCases = useMemo(
    () => cases.filter(c => !c.joined_to_case_id),
    [cases]
  );

  const joinedMap = useMemo(() => {
    const map: Record<string, CaseRecord[]> = {};
    for (const c of cases) {
      if (c.joined_to_case_id) {
        if (!map[c.joined_to_case_id]) map[c.joined_to_case_id] = [];
        map[c.joined_to_case_id].push(c);
      }
    }
    return map;
  }, [cases]);

  return (
    <Card className="rounded-t-none border-t-0">
      <CardContent className="pt-0 pb-3 px-3">
        {loading ? (
          <div className="space-y-2 pt-2">
            {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
          </div>
        ) : mainCases.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4 text-center">{t('لا توجد ملفات', 'Aucun dossier')}</p>
        ) : (
          <div className="space-y-1 pt-1">
            {mainCases.map(c => {
              const localJoined = joinedMap[c.id] || [];
              const joinedCount = localJoined.length > 0 ? localJoined.length : (c.joined_cases_count || 0);
              return (
                <div key={c.id}>
                  <CaseRow
                    c={c}
                    joinedCount={joinedCount}
                    onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                  />
                  {localJoined.length > 0 && (
                    <div className="ms-6 border-s-2 border-dashed border-muted-foreground/20 ps-3 space-y-0.5">
                      {localJoined.map(jc => (
                        <CaseRow
                          key={jc.id}
                          c={jc}
                          isJoined
                          onClick={() => navigate(`/dashboard/cases/${jc.id}`)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function CaseRow({
  c,
  joinedCount = 0,
  isJoined = false,
  onClick,
}: {
  c: CaseRecord;
  joinedCount?: number;
  isJoined?: boolean;
  onClick: () => void;
}) {
  const getClientName = (c: CaseRecord) => {
    if (c.clients && typeof c.clients === 'object' && 'full_name' in c.clients) {
      return (c.clients as { full_name: string }).full_name || '—';
    }
    return '—';
  };

  return (
    <div
      className={cn(
        "flex items-center gap-3 px-3 py-2 rounded-lg cursor-pointer transition-colors",
        "hover:bg-muted/60",
        isJoined && "bg-muted/30"
      )}
      onClick={onClick}
    >
      {isJoined && <Link2 className="h-3 w-3 text-blue-500 shrink-0" />}
      <Scale className={cn("h-3.5 w-3.5 shrink-0", isJoined ? "text-blue-400" : "text-muted-foreground")} />
      <div className="flex-1 min-w-0 flex items-center gap-2">
        <span className="text-xs font-mono font-semibold case-number-ltr shrink-0">
          {displayCaseNumber(c.case_number) || '—'}
        </span>
        <span className="text-xs text-muted-foreground truncate">
          {getClientName(c)}
        </span>
      </div>
      <div className="flex items-center gap-1.5 shrink-0">
        {joinedCount > 0 && (
          <Badge variant="outline" className="text-[10px] h-5 px-1.5 gap-1 border-blue-200 text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30">
            <Link2 className="h-2.5 w-2.5" />
            {joinedCount}
          </Badge>
        )}
        {c.case_type && (
          <Badge variant="secondary" className="text-[10px] h-5 px-1.5">{c.case_type}</Badge>
        )}
        <CaseStatusBadge status={c.status} />
      </div>
    </div>
  );
}
