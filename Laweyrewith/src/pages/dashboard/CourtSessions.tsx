import { useState, useMemo, useCallback, useEffect } from 'react';
import { getAuthToken } from '@/lib/authClient';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { CalendarDays, Plus, Search, ChevronsUpDown, Check, FolderOpen, Pencil, Trash2, FileDown, CalendarRange, List } from 'lucide-react';
import PageHeader from '@/components/PageHeader';
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useSessions, useSessionsPaginated, type SessionRecord } from '@/hooks/useSessions';
import { useCases } from '@/hooks/useCases';
import { toast } from 'sonner';
import { format, startOfWeek, endOfWeek } from 'date-fns';
import { fr } from 'date-fns/locale/fr';
import { ar } from 'date-fns/locale/ar';
import { cn } from '@/lib/utils';
import CalendarView from '@/components/sessions/CalendarView';
import GoogleCalendarQuickAction from '@/components/sessions/GoogleCalendarQuickAction';
import { useLanguage } from '@/context/LanguageContext';
import { displayCaseNumber, formatSessionDate } from '@/lib/formatters';
import { CaseNumberInput } from '@/components/cases/CaseNumberInput';

const PAGE_SIZE = 25;

const CourtSessions = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { t, lang } = useLanguage();

  const dateFnsLocale = lang === 'ar' ? ar : fr;

  const [viewMode, setViewMode] = useState<'table' | 'calendar'>('table');
  const [exportMode, setExportMode] = useState<'day' | 'week' | null>(null);
  const [exportDate, setExportDate] = useState<Date>(new Date());

  const needsFullSessions = viewMode === 'calendar' || exportMode !== null;
  const { sessions, setSessions, refetch: refetchSessions } = useSessions({ enabled: needsFullSessions });
  const { cases } = useCases({ status: 'active' });

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterDate, setFilterDate] = useState<Date | undefined>(undefined);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => { setPage(1); }, [debouncedSearch, filterDate]);

  const dateFilterStr = filterDate ? format(filterDate, 'yyyy-MM-dd') : '';

  const {
    sessions: pagedSessions,
    totalCount,
    pageCount,
    loading: pagedLoading,
  } = useSessionsPaginated({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch,
    dateFilter: dateFilterStr,
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [casePopoverOpen, setCasePopoverOpen] = useState(false);
  const [caseSearch, setCaseSearch] = useState('');
  const [caseNumber, setCaseNumber] = useState('');

  const [editingSession, setEditingSession] = useState<unknown>(null);
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [sessionDate, setSessionDate] = useState<Date | undefined>(undefined);
  const [requiredAction, setRequiredAction] = useState('');
  const [actionPopoverOpen, setActionPopoverOpen] = useState(false);
  const [actionSearch, setActionSearch] = useState('');
  const [actionOptions, setActionOptions] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [sessionTime, setSessionTime] = useState('');
  const [courtRoom, setCourtRoom] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchActions = useCallback(async () => {
    try {
      const res = await apiGet<{ data: Array<{ label: string }> }>('/api/crud/required-actions');
      if (res.data) setActionOptions(res.data.map(d => d.label));
    } catch { }
  }, []);

  useEffect(() => { fetchActions(); }, [fetchActions]);

  const filteredActions = useMemo(() => {
    if (!actionSearch) return actionOptions;
    const normalize = (s: string) =>
      s.replace(/[\u0610-\u065F\u06D6-\u06ED]/g, '')
       .replace(/^ال/g, '').replace(/ ال/g, ' ')
       .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
       .toLowerCase().trim();
    const words = normalize(actionSearch).split(/\s+/).filter(Boolean);
    return actionOptions.filter(a => {
      const norm = normalize(a);
      return words.every(w => norm.includes(w));
    });
  }, [actionOptions, actionSearch]);

  const filteredCases = useMemo(() => {
    if (!caseSearch) return cases;
    const q = caseSearch.toLowerCase();
    return cases.filter(c =>
      c.title?.toLowerCase().includes(q) ||
      c.case_number?.toLowerCase().includes(q) ||
      c.clients?.full_name?.toLowerCase().includes(q) ||
      c.opposing_party?.toLowerCase().includes(q)
    );
  }, [cases, caseSearch]);

  const selectedCase = cases.find(c => c.id === selectedCaseId);
  const needsCaseNumber = selectedCase && !selectedCase.case_number;

  const openEditSession = (session: unknown) => {
    const s = session as SessionRecord;
    setEditingSession(s);
    setSelectedCaseId(s.case_id);
    // The API sends "YYYY-MM-DD" or a full ISO timestamp: keep the date part only (as formatSessionDate does).
    // Appending a time to an ISO string gave an Invalid Date and crashed the page on "edit session".
    const d = new Date(String(s.session_date || '').split('T')[0] + 'T00:00:00');
    setSessionDate(isNaN(d.getTime()) ? undefined : d);
    setRequiredAction(s.required_action || '');
    setNotes(s.notes || '');
    setSessionTime(s.session_time || '');
    setCourtRoom(s.court_room || '');
    setCaseNumber('');
    setDialogOpen(true);
  };

  const openAddSession = () => {
    setEditingSession(null);
    setSelectedCaseId('');
    setSessionDate(undefined);
    setRequiredAction('');
    setNotes('');
    setSessionTime('');
    setCourtRoom('');
    setCaseNumber('');
    setDialogOpen(true);
  };

  const syncToGoogleCalendar = async () => {
    try {
      const tokenRes = await apiGet<{ data: { id: string } | null }>('/api/crud/google-calendar-tokens');
      if (!tokenRes.data) return;

      const token = getAuthToken();
      if (!token) return;

      const syncFetch = await fetch('/api/gcal/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const res = { data: syncFetch.ok ? await syncFetch.json() : null, error: syncFetch.ok ? null : { message: 'sync failed' } };

      if (!res.error && res.data?.synced > 0) {
        toast.success(t('تمت مزامنة الجلسة مع تقويم Google', 'Audience synchronisée avec Google Calendar'), { icon: '📅' });
      }
    } catch {
    }
  };

  const handleSave = async () => {
    if (!sessionDate || !user) {
      toast.error(t('يرجى اختيار تاريخ الجلسة', 'Veuillez sélectionner une date d\'audience'));
      return;
    }
    if (!requiredAction.trim()) {
      toast.error(t('يرجى تحديد الإجراء المطلوب لهذه الجلسة', 'Veuillez préciser l\'action requise pour cette audience'));
      return;
    }
    if (!editingSession && !selectedCaseId) {
      toast.error(t('يرجى اختيار ملف', 'Veuillez sélectionner un dossier'));
      return;
    }
    if (!editingSession) {
      const finalCaseNumber = selectedCase?.case_number || caseNumber.trim();
      if (!finalCaseNumber) {
        toast.error(t('رقم الملف مطلوب', 'Le n° de dossier est requis'));
        return;
      }
    }
    setSaving(true);
    try {
      const s = editingSession as SessionRecord | null;
      if (!editingSession && needsCaseNumber && caseNumber.trim()) {
        await apiPut(`/api/crud/cases/${selectedCaseId}`, { case_number: caseNumber.trim() });
      }
      if (s) {
        const updatedFields = {
          session_date: format(sessionDate, 'yyyy-MM-dd'),
          required_action: requiredAction.trim(),
          notes: notes || null,
          session_time: sessionTime || null,
          court_room: courtRoom || null,
        };
        await apiPut(`/api/crud/court-sessions/${s.id}`, updatedFields);
        setSessions(prev => prev.map(sess =>
          sess.id === s.id ? { ...sess, ...updatedFields } : sess
        ));
        toast.success(t('تم تعديل الجلسة', 'Audience modifiée'));
      } else {
        const newSession = {
          case_id: selectedCaseId,
          session_date: format(sessionDate, 'yyyy-MM-dd'),
          required_action: requiredAction.trim(),
          notes: notes || null,
          session_time: sessionTime || null,
          court_room: courtRoom || null,
        };
        const res = await apiPost<{ data: SessionRecord }>('/api/crud/court-sessions', newSession);
        if (res.data) {
          await refetchSessions();
        }
        toast.success(t('تمت إضافة الجلسة', 'Audience ajoutée'));
      }
      const trimmedAction = requiredAction.trim();
      if (trimmedAction && !actionOptions.includes(trimmedAction) && user) {
        setActionOptions(prev => [...prev, trimmedAction].sort((a, b) => a.localeCompare(b, lang === 'ar' ? 'ar' : 'fr')));
        apiPost('/api/crud/required-actions', { label: trimmedAction }).catch(() => {});
      }
      setDialogOpen(false);
      setEditingSession(null);
      setSelectedCaseId('');
      setSessionDate(undefined);
      setRequiredAction('');
      setNotes('');
      setSessionTime('');
      setCourtRoom('');
      setCaseNumber('');
      syncToGoogleCalendar();
    } catch {
      toast.error(t('خطأ أثناء حفظ الجلسة', 'Erreur lors de l\'enregistrement de l\'audience'));
    }
    setSaving(false);
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm(t('هل تريد حذف هذه الجلسة؟', 'Voulez-vous supprimer cette audience ?'))) return;
    setSessions(prev => prev.filter(s => s.id !== sessionId));
    try {
      await apiDelete(`/api/crud/court-sessions/${sessionId}`);
      toast.success(t('تم حذف الجلسة', 'Audience supprimée'));
    } catch {
      toast.error(t('خطأ أثناء حذف الجلسة', 'Erreur lors de la suppression de l\'audience'));
      refetchSessions();
    }
  };

  const getSessionBadge = (date: string) => {
    const today = format(new Date(), 'yyyy-MM-dd');
    if (date === today) return <Badge className="bg-primary text-primary-foreground">{t('اليوم', 'Aujourd\'hui')}</Badge>;
    if (date > today) return <Badge variant="outline" className="text-emerald-600 border-emerald-300">{t('قادمة', 'À venir')}</Badge>;
    return <Badge variant="secondary">{t('منتهية', 'Terminée')}</Badge>;
  };

  const handleExportWord = useCallback(async (mode: 'day' | 'week') => {
    try {
      const { exportCourtSessionsWord } = await import('@/lib/export-court-sessions-docx');
      await exportCourtSessionsWord({ exportDate, mode, sessions });
      toast.success(t('تم تحميل ملف Word بنجاح', 'Fichier Word téléchargé avec succès'));
      setExportMode(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : t('تعذر إنشاء ملف Word', 'Impossible de créer le fichier Word');
      toast.error(message);
    }
  }, [sessions, exportDate, t]);

  const fmtTime = (v?: string | null) => (v ? v.slice(0, 5) : '—');

  const renderPagedTable = () => (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center justify-between">
          <span>{t('الجلسات', 'Audiences')}</span>
          {totalCount > 0 && (
            <span className="text-xs font-normal text-muted-foreground">{lang === 'ar' ? `${totalCount} جلسة` : `${totalCount} audience(s)`}</span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {pagedLoading ? (
          <div className="divide-y divide-border">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="px-4 py-4 space-y-2">
                <div className="h-4 w-1/3 bg-muted/60 rounded animate-pulse" />
                <div className="h-3 w-2/3 bg-muted/50 rounded animate-pulse" />
              </div>
            ))}
          </div>
        ) : pagedSessions.length === 0 ? (
          <div className="text-center py-12 px-4">
            <FolderOpen className="h-10 w-10 mx-auto text-muted-foreground/40 mb-2" />
            <p className="text-muted-foreground">{filterDate ? t('لا توجد جلسات في هذا التاريخ', 'Aucune audience à cette date') : debouncedSearch ? t('لا توجد جلسات مطابقة', 'Aucune audience correspondante') : t('لا توجد جلسات حاليا', 'Aucune audience pour le moment')}</p>
            <Button variant="outline" className="mt-3" size="sm" onClick={openAddSession}>{t('إضافة جلسة', 'Ajouter une audience')}</Button>
          </div>
        ) : (
          <>
            {/* Phone: one readable card per session (no sideways scrolling) */}
            <ul className="md:hidden divide-y divide-border">
              {pagedSessions.map(s => (
                <li key={s.id}>
                  <div
                    role="link"
                    tabIndex={0}
                    onClick={() => navigate(`/dashboard/cases/${s.case_id}`)}
                    onKeyDown={e => { if (e.key === 'Enter') navigate(`/dashboard/cases/${s.case_id}`); }}
                    className="px-4 py-3.5 active:bg-muted/50 cursor-pointer"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-foreground">
                          {formatSessionDate(s.session_date, lang, 'full')}
                          <span className="text-muted-foreground font-normal"> · </span>
                          <span dir="ltr" className="tabular-nums">{fmtTime(s.session_time)}</span>
                        </p>
                        <p className="text-sm text-foreground/90 mt-1 truncate">
                          {s.cases?.clients?.full_name || '—'}
                          {s.cases?.opposing_party && <span className="text-muted-foreground"> {t('ضد', 'c/')} {s.cases.opposing_party}</span>}
                        </p>
                      </div>
                      <div className="shrink-0">{getSessionBadge(s.session_date)}</div>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1.5 flex flex-wrap gap-x-2 gap-y-0.5">
                      <span className="case-number-ltr">{displayCaseNumber(s.cases?.case_number, lang) || '—'}</span>
                      <span>·</span>
                      <span>{s.cases?.court || '—'}</span>
                      {s.court_room && <><span>·</span><span>{s.court_room}</span></>}
                    </p>
                    <div className="mt-2 flex items-end justify-between gap-2">
                      <p className="text-sm text-foreground/85 line-clamp-2 min-w-0">
                        <span className="text-muted-foreground">{t('الإجراء:', 'Action :')} </span>{s.required_action || '—'}
                      </p>
                      <div className="flex gap-1 shrink-0 -me-2" onClick={e => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" className="h-9 w-9" aria-label={t('تعديل', 'Modifier')} onClick={() => openEditSession(s)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-9 w-9 text-destructive hover:text-destructive" aria-label={t('حذف', 'Supprimer')} onClick={(e) => handleDeleteSession(s.id, e)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            {/* Tablet / desktop: compact table, related fields grouped in one column */}
            <div className="hidden md:block">
              <Table className="min-w-[860px]">
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-start">{t('التاريخ والساعة', 'Date et heure')}</TableHead>
                    <TableHead className="text-start">{t('الموكل والملف', 'Client et dossier')}</TableHead>
                    <TableHead className="text-start">{t('الخصم', 'Partie adverse')}</TableHead>
                    <TableHead className="text-start">{t('المحكمة والقاعة', 'Tribunal et salle')}</TableHead>
                    <TableHead className="text-start">{t('الإجراء المطلوب', 'Action requise')}</TableHead>
                    <TableHead className="text-start">{t('الحالة', 'Statut')}</TableHead>
                    <TableHead className="text-start w-[84px]"><span className="sr-only">{t('الإجراءات', 'Actions')}</span></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagedSessions.map(s => (
                    <TableRow key={s.id} className="cursor-pointer hover:bg-muted/50 align-top" onClick={() => navigate(`/dashboard/cases/${s.case_id}`)}>
                      <TableCell className="whitespace-nowrap">
                        <p className="text-sm font-medium">{formatSessionDate(s.session_date, lang, 'full')}</p>
                        <p className="text-xs text-muted-foreground tabular-nums mt-0.5" dir="ltr">{fmtTime(s.session_time)}</p>
                      </TableCell>
                      <TableCell className="min-w-[170px]">
                        <p className="text-sm font-medium line-clamp-1">{s.cases?.clients?.full_name || '—'}</p>
                        <p className="text-xs text-muted-foreground case-number-ltr mt-0.5">{displayCaseNumber(s.cases?.case_number, lang) || '—'}</p>
                      </TableCell>
                      <TableCell className="text-sm min-w-[140px]"><span className="line-clamp-2">{s.cases?.opposing_party || '—'}</span></TableCell>
                      <TableCell className="min-w-[170px]">
                        <p className="text-sm line-clamp-1">{s.cases?.court || '—'}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{s.court_room || '—'}</p>
                      </TableCell>
                      <TableCell className="min-w-[200px]" title={[s.required_action, s.notes].filter(Boolean).join(' — ')}>
                        <p className="text-sm line-clamp-2">{s.required_action || '—'}</p>
                        {s.notes && <p className="text-xs text-muted-foreground line-clamp-1 mt-0.5">{s.notes}</p>}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{getSessionBadge(s.session_date)}</TableCell>
                      <TableCell>
                        <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                          <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={t('تعديل', 'Modifier')} onClick={() => openEditSession(s)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive" aria-label={t('حذف', 'Supprimer')} onClick={(e) => handleDeleteSession(s.id, e)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
        {!pagedLoading && pagedSessions.length > 0 && (
          <div className="px-4">
            <PaginationBar
              page={page}
              pageCount={pageCount}
              totalCount={totalCount}
              pageSize={PAGE_SIZE}
              onPageChange={setPage}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4 md:space-y-5">
      <div className="space-y-3">
        <PageHeader
          title={t('جدول الجلسات', 'Agenda des audiences')}
          subtitle={t('إدارة جلسات جميع الملفات', 'Gestion des audiences pour tous les dossiers')}
          icon={<CalendarDays className="h-4 w-4" />}
          actions={
            <Button size="sm" onClick={openAddSession} className="gap-1.5 h-8 text-xs shadow-sm shadow-primary/20">
              <Plus className="h-3.5 w-3.5" /> {t('إضافة جلسة', 'Ajouter une audience')}
            </Button>
          }
        />

        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
          <div className="flex gap-0.5 bg-muted rounded-lg p-0.5 shrink-0">
            <Button
              variant={viewMode === 'table' ? 'default' : 'ghost'}
              size="sm"
              className="gap-1 h-8 text-xs px-2.5"
              onClick={() => setViewMode('table')}
            >
              <List className="h-3.5 w-3.5" /> {t('جدول', 'Tableau')}
            </Button>
            <Button
              variant={viewMode === 'calendar' ? 'default' : 'ghost'}
              size="sm"
              className="gap-1 h-8 text-xs px-2.5"
              onClick={() => setViewMode('calendar')}
            >
              <CalendarRange className="h-3.5 w-3.5" /> {t('تقويم', 'Calendrier')}
            </Button>
          </div>

          {viewMode === 'table' && (
            <div className="relative shrink-0 w-48 sm:w-64">
              <Search className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder={t('بحث بالإجراء أو القاعة...', 'Rechercher par action ou salle...')}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="ps-8 h-8 text-xs"
              />
            </div>
          )}

          {viewMode === 'table' && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1 h-8 text-xs shrink-0">
                  <Search className="h-3.5 w-3.5" />
                  {filterDate ? format(filterDate, 'dd/MM/yyyy') : t('تصفية حسب التاريخ', 'Filtrer par date')}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar mode="single" selected={filterDate} onSelect={(d) => setFilterDate(d)} className={cn("p-3 pointer-events-auto")} />
                {filterDate && (
                  <div className="p-2 border-t">
                    <Button variant="ghost" size="sm" className="w-full" onClick={() => setFilterDate(undefined)}>{t('مسح الفلتر', 'Effacer le filtre')}</Button>
                  </div>
                )}
              </PopoverContent>
            </Popover>
          )}

          <Popover open={exportMode !== null} onOpenChange={(open) => { if (!open) setExportMode(null); }}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1 h-8 text-xs shrink-0" onClick={() => setExportMode('day')}>
                <FileDown className="h-3.5 w-3.5" /> {t('تصدير', 'Exporter')}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-4 pointer-events-auto" align="end">
              <div className="space-y-3">
                <p className="text-sm font-medium text-foreground">{t('تصدير جدول الجلسات إلى Word', 'Exporter le tableau des audiences en Word')}</p>
                <div className="flex gap-2">
                  <Button variant={exportMode === 'day' ? 'default' : 'outline'} size="sm" className="flex-1 gap-1" onClick={() => setExportMode('day')}>
                    <CalendarDays className="h-3.5 w-3.5" /> {t('يوم', 'Jour')}
                  </Button>
                  <Button variant={exportMode === 'week' ? 'default' : 'outline'} size="sm" className="flex-1 gap-1" onClick={() => setExportMode('week')}>
                    <CalendarRange className="h-3.5 w-3.5" /> {t('أسبوع', 'Semaine')}
                  </Button>
                </div>
                <Calendar mode="single" selected={exportDate} onSelect={(d) => d && setExportDate(d)} className="p-2 pointer-events-auto" />
                {exportMode === 'week' && (
                  <p className="text-xs text-muted-foreground text-center">
                    {t('الأسبوع', 'Semaine')} : {format(startOfWeek(exportDate, { weekStartsOn: 1 }), 'dd/MM')} — {format(endOfWeek(exportDate, { weekStartsOn: 1 }), 'dd/MM/yyyy')}
                  </p>
                )}
                <Button className="w-full gap-1" size="sm" onClick={() => handleExportWord(exportMode || 'day')}>
                  <FileDown className="h-4 w-4" /> {t('تحميل ملف Word', 'Télécharger le fichier Word')}
                </Button>
              </div>
            </PopoverContent>
          </Popover>

          <div className="flex-1 min-w-[8px]" />
          <GoogleCalendarQuickAction />
        </div>
      </div>

      {viewMode === 'calendar' ? (
        <CalendarView sessions={sessions} />
      ) : (
        renderPagedTable()
      )}

      <Dialog open={dialogOpen} onOpenChange={(open) => { setDialogOpen(open); if (!open) setEditingSession(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingSession ? t('تعديل الجلسة', 'Modifier l\'audience') : t('إضافة جلسة جديدة', 'Ajouter une nouvelle audience')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {!editingSession && <div className="space-y-2">
              <Label>{t('الملف', 'Dossier')} *</Label>
              <Popover open={casePopoverOpen} onOpenChange={setCasePopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    {selectedCase ? (
                      <span className="truncate">
                        {selectedCase.clients?.full_name || selectedCase.title} {selectedCase.case_number ? <span className="case-number-ltr">{`- ${displayCaseNumber(selectedCase.case_number, lang)}`}</span> : ''}
                      </span>
                    ) : t('اختر ملفا...', 'Sélectionner un dossier...')}
                    <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0 pointer-events-auto" align="start">
                  <Command>
                    <CommandInput placeholder={t('بحث بالاسم أو الرقم...', 'Rechercher par nom ou numéro...')} value={caseSearch} onValueChange={setCaseSearch} />
                    <CommandList>
                      <CommandEmpty>{t('لا توجد نتائج', 'Aucun résultat')}</CommandEmpty>
                      <CommandGroup>
                        {filteredCases.map(c => (
                          <CommandItem key={c.id} value={c.id} onSelect={() => { setSelectedCaseId(c.id); setCasePopoverOpen(false); }}>
                            <Check className={cn("h-4 w-4 ms-2", selectedCaseId === c.id ? "opacity-100" : "opacity-0")} />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{c.clients?.full_name || c.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {c.case_number && <span className="case-number-ltr">{`${displayCaseNumber(c.case_number, lang)} • `}</span>}{c.court || ''}
                              </p>
                            </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>}

            {!editingSession && needsCaseNumber && (
              <div className="space-y-2">
                <Label>{t('رقم الملف', 'N° de dossier')} *</Label>
                <CaseNumberInput
                  value={caseNumber}
                  onChange={setCaseNumber}
                />
              </div>
            )}

            <div className="space-y-2">
              <Label>{t('تاريخ الجلسة', 'Date de l\'audience')} *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start font-normal", !sessionDate && "text-muted-foreground")}>
                    <CalendarDays className="h-4 w-4 ms-2" />
                    {sessionDate ? format(sessionDate, 'PPP', { locale: dateFnsLocale }) : t('اختر التاريخ', 'Sélectionner la date')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={sessionDate} onSelect={setSessionDate} locale={dateFnsLocale} />
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-2">
              <Label>{t('الإجراء المطلوب لهذه الجلسة', 'Action requise pour cette audience')} *</Label>
              <Popover open={actionPopoverOpen} onOpenChange={setActionPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    {requiredAction || <span className="text-muted-foreground">{t('اختر الإجراء...', 'Sélectionner l\'action...')}</span>}
                    <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0 pointer-events-auto" align="start" side="bottom" avoidCollisions={false} sideOffset={4}>
                  <Command shouldFilter={false}>
                    <CommandInput
                      placeholder={t('بحث أو إضافة إجراء جديد...', 'Rechercher ou saisir une nouvelle action...')}
                      value={actionSearch}
                      onValueChange={setActionSearch}
                    />
                    <CommandList className="max-h-[220px] overflow-y-auto">
                      {filteredActions.length === 0 && !actionSearch.trim() && (
                        <CommandEmpty>{t('لا توجد خيارات', 'Aucune option')}</CommandEmpty>
                      )}
                      {actionSearch.trim() && !actionOptions.includes(actionSearch.trim()) && (
                        <CommandGroup heading={t('إضافة جديد', 'Ajouter nouveau')}>
                          <CommandItem
                            value={`__add__${actionSearch.trim()}`}
                            onSelect={() => {
                              setRequiredAction(actionSearch.trim());
                              setActionSearch('');
                              setActionPopoverOpen(false);
                            }}
                          >
                            <Plus className="h-4 w-4 ms-2" />
                            {t('إضافة:', 'Ajouter :')} <span className="font-medium me-1">{actionSearch.trim()}</span>
                          </CommandItem>
                        </CommandGroup>
                      )}
                      <CommandGroup>
                        {filteredActions.map(action => (
                          <CommandItem
                            key={action}
                            value={action}
                            onSelect={() => {
                              setRequiredAction(action);
                              setActionSearch('');
                              setActionPopoverOpen(false);
                            }}
                          >
                            <Check className={cn("h-4 w-4 ms-2", requiredAction === action ? "opacity-100" : "opacity-0")} />
                            {action}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>{t('ساعة الجلسة', 'Heure de l\'audience')}</Label>
                <Input
                  type="time"
                  value={sessionTime}
                  onChange={e => setSessionTime(e.target.value)}
                  className="w-full"
                  dir="ltr"
                />
              </div>
              <div className="space-y-2">
                <Label>{t('القاعة', 'Salle')}</Label>
                <Input
                  placeholder={t('مثال: القاعة 3', 'Ex : Salle 3')}
                  value={courtRoom}
                  onChange={e => setCourtRoom(e.target.value)}
                  className="w-full"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>{t('ملاحظات', 'Notes')}</Label>
              <Textarea
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder={t('ملاحظات اختيارية...', 'Notes optionnelles...')}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>{t('إلغاء', 'Annuler')}</Button>
            <Button onClick={handleSave} disabled={saving || !sessionDate || !requiredAction.trim()}>
              {saving ? t('جاري الحفظ...', 'Enregistrement...') : editingSession ? t('تعديل', 'Modifier') : t('إضافة', 'Ajouter')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default CourtSessions;
