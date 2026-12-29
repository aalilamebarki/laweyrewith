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
  FolderOpen, Briefcase,
} from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { useCasesByCourt, useCasesPaginated } from '@/hooks/useCases';
import type { CaseRecord, CourtSummary } from '@/hooks/useCases';
import { CaseStatusBadge } from '@/components/shared';
import { displayCaseNumber, formatDateShort, formatSessionDate } from '@/lib/formatters';
import { cn } from '@/lib/utils';

type CourtSort = 'count' | 'alpha' | 'session';

interface CourtGroupedViewProps {
  onCourtFilter?: (court: string) => void;
}

export default function CourtGroupedView({ onCourtFilter }: CourtGroupedViewProps) {
  const { t } = useLanguage();
  const { data, isLoading: summaryLoading, isError, refetch } = useCasesByCourt();
  const courtSummaries = data?.courts ?? [];
  const totalActive = data?.totalActive ?? 0;
  const showTypes = data?.showTypes ?? false;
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
        <p className="font-medium text-muted-foreground">{t('لا توجد ملفات نشطة في أي محكمة', 'Aucun dossier actif dans les tribunaux')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Building2 className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-medium text-muted-foreground">
            {courtSummaries.length} {t('محكمة', 'tribunal(aux)')} — {totalActive} {t('ملف نشط', 'dossier(s) actif(s)')}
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
                showTypes={showTypes}
              />
              {isExpanded && (
                <CourtCardContent court={summary.court} showTypes={showTypes} typeBreakdown={summary.type_breakdown} />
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
  showTypes,
}: {
  courtName: string;
  summary: CourtSummary;
  isExpanded: boolean;
  onToggle: () => void;
  onCourtFilter?: (court: string) => void;
  showTypes: boolean;
}) {
  const { t, lang } = useLanguage();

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
          <div className="min-w-0 flex-1">
            <h3 className="font-semibold text-sm truncate">{courtName}</h3>
            <div className="flex items-center gap-3 mt-0.5 flex-wrap">
              <span className="text-xs text-muted-foreground">
                {summary.case_count} {t('ملف نشط', 'dossier(s) actif(s)')}
              </span>
              {summary.next_session_date && (
                <span className="text-xs text-muted-foreground flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {formatSessionDate(summary.next_session_date, lang, 'numeric')}
                </span>
              )}
            </div>
            {showTypes && summary.type_breakdown.length > 1 && !isExpanded && (
              <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                {summary.type_breakdown.slice(0, 4).map((tb, i) => (
                  <Badge key={i} variant="outline" className="text-[10px] h-5 px-1.5 border-dashed">
                    {tb.case_type} ({tb.count})
                  </Badge>
                ))}
                {summary.type_breakdown.length > 4 && (
                  <span className="text-[10px] text-muted-foreground">+{summary.type_breakdown.length - 4}</span>
                )}
              </div>
            )}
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

function CourtCardContent({ court, showTypes, typeBreakdown }: { court: string | null; showTypes: boolean; typeBreakdown: { case_type: string; count: number }[] }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [expandedTypes, setExpandedTypes] = useState<Set<string>>(new Set());
  const [selectedType, setSelectedType] = useState<string | null>(null);

  const { cases, loading } = useCasesPaginated({
    page: 1,
    pageSize: 200,
    ...(court ? { court } : { courtIsNull: true }),
    statusFilter: 'active',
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

  const casesByType = useMemo(() => {
    if (!showTypes) return {};
    const map: Record<string, CaseRecord[]> = {};
    for (const c of mainCases) {
      const type = c.case_type || t('أخرى', 'Autres');
      if (!map[type]) map[type] = [];
      map[type].push(c);
    }
    return map;
  }, [mainCases, showTypes, t]);

  const typeKeys = useMemo(() => {
    if (typeBreakdown.length > 0) {
      return typeBreakdown.map(tb => tb.case_type).filter(t => casesByType[t]);
    }
    return Object.keys(casesByType).sort((a, b) => (casesByType[b]?.length || 0) - (casesByType[a]?.length || 0));
  }, [casesByType, typeBreakdown]);

  const toggleType = (type: string) => {
    setExpandedTypes(prev => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const filteredCases = useMemo(() => {
    if (selectedType) return mainCases.filter(c => (c.case_type || t('أخرى', 'Autres')) === selectedType);
    return mainCases;
  }, [mainCases, selectedType, t]);

  return (
    <Card className="rounded-t-none border-t-0">
      <CardContent className="pt-0 pb-3 px-3">
        {loading ? (
          <div className="space-y-2 pt-2">
            {[...Array(3)].map((_, i) => <Skeleton key={i} className="h-10 w-full rounded-lg" />)}
          </div>
        ) : mainCases.length === 0 ? (
          <p className="text-xs text-muted-foreground py-4 text-center">{t('لا توجد ملفات نشطة', 'Aucun dossier actif')}</p>
        ) : showTypes && typeKeys.length > 1 ? (
          <div className="space-y-1 pt-1">
            {selectedType && (
              <div className="flex items-center gap-2 py-1.5 px-2">
                <Button variant="ghost" size="sm" className="h-6 text-xs gap-1 px-2" onClick={() => setSelectedType(null)}>
                  <RotateCcw className="h-3 w-3" />
                  {t('كل الأنواع', 'Tous les types')}
                </Button>
                <Badge variant="secondary" className="text-xs">
                  {selectedType} ({filteredCases.length})
                </Badge>
              </div>
            )}

            {!selectedType ? (
              <div className="space-y-0.5">
                {typeKeys.map(type => {
                  const typeCases = casesByType[type] || [];
                  const backendCount = typeBreakdown.find(tb => tb.case_type === type)?.count;
                  const displayCount = backendCount ?? typeCases.length;
                  const isTypeExpanded = expandedTypes.has(type);
                  return (
                    <div key={type}>
                      <div
                        className="flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer hover:bg-muted/50 transition-colors"
                        onClick={() => toggleType(type)}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="h-7 w-7 rounded-md bg-muted/80 flex items-center justify-center shrink-0">
                            <Briefcase className="h-3.5 w-3.5 text-muted-foreground" />
                          </div>
                          <span className="text-xs font-medium truncate">{type}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge variant="outline" className="text-[10px] h-5 px-1.5 tabular-nums">
                            {displayCount}
                          </Badge>
                          {isTypeExpanded
                            ? <ChevronUp className="h-3.5 w-3.5 text-muted-foreground" />
                            : <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
                          }
                        </div>
                      </div>
                      {isTypeExpanded && (
                        <div className="ms-4 border-s-2 border-primary/15 ps-2 space-y-0.5 pb-1">
                          {typeCases.map(c => {
                            const localJoined = joinedMap[c.id] || [];
                            const joinedCount = localJoined.length > 0 ? localJoined.length : (c.joined_cases_count || 0);
                            return (
                              <div key={c.id}>
                                <CaseRow
                                  c={c}
                                  joinedCount={joinedCount}
                                  onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                                  hideType
                                />
                                {localJoined.length > 0 && (
                                  <div className="ms-6 border-s-2 border-dashed border-muted-foreground/20 ps-3 space-y-0.5">
                                    {localJoined.map(jc => (
                                      <CaseRow key={jc.id} c={jc} isJoined onClick={() => navigate(`/dashboard/cases/${jc.id}`)} hideType />
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="space-y-0.5">
                {filteredCases.map(c => {
                  const localJoined = joinedMap[c.id] || [];
                  const joinedCount = localJoined.length > 0 ? localJoined.length : (c.joined_cases_count || 0);
                  return (
                    <div key={c.id}>
                      <CaseRow c={c} joinedCount={joinedCount} onClick={() => navigate(`/dashboard/cases/${c.id}`)} hideType />
                      {localJoined.length > 0 && (
                        <div className="ms-6 border-s-2 border-dashed border-muted-foreground/20 ps-3 space-y-0.5">
                          {localJoined.map(jc => (
                            <CaseRow key={jc.id} c={jc} isJoined onClick={() => navigate(`/dashboard/cases/${jc.id}`)} hideType />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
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
  hideType = false,
}: {
  c: CaseRecord;
  joinedCount?: number;
  isJoined?: boolean;
  onClick: () => void;
  hideType?: boolean;
}) {
  const { lang } = useLanguage();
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
          {displayCaseNumber(c.case_number, lang) || '—'}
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
        {!hideType && c.case_type && (
          <Badge variant="secondary" className="text-[10px] h-5 px-1.5">{c.case_type}</Badge>
        )}
        <CaseStatusBadge status={c.status} />
      </div>
    </div>
  );
}
