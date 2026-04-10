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
import { cn } from '@/lib/utils';
import CalendarView from '@/components/sessions/CalendarView';
import GoogleCalendarQuickAction from '@/components/sessions/GoogleCalendarQuickAction';

const PAGE_SIZE = 25;

const CourtSessions = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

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
    setSessionDate(new Date(s.session_date + 'T00:00:00'));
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
        toast.success('Audience synchronisée avec Google Calendar', { icon: '📅' });
      }
    } catch {
    }
  };

  const handleSave = async () => {
    if (!sessionDate || !user) {
      toast.error("Veuillez sélectionner une date d'audience");
      return;
    }
    if (!requiredAction.trim()) {
      toast.error("Veuillez préciser l'action requise pour cette audience");
      return;
    }
    if (!editingSession && !selectedCaseId) {
      toast.error('Veuillez sélectionner un dossier');
      return;
    }
    if (!editingSession) {
      const finalCaseNumber = selectedCase?.case_number || caseNumber.trim();
      if (!finalCaseNumber) {
        toast.error('Le n° de dossier est requis');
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
        toast.success('Audience modifiée');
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
        toast.success('Audience ajoutée');
      }
      const trimmedAction = requiredAction.trim();
      if (trimmedAction && !actionOptions.includes(trimmedAction) && user) {
        setActionOptions(prev => [...prev, trimmedAction].sort((a, b) => a.localeCompare(b, 'fr')));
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
      toast.error("Erreur lors de l'enregistrement de l'audience");
    }
    setSaving(false);
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Voulez-vous supprimer cette audience ?')) return;
    setSessions(prev => prev.filter(s => s.id !== sessionId));
    try {
      await apiDelete(`/api/crud/court-sessions/${sessionId}`);
      toast.success('Audience supprimée');
    } catch {
      toast.error("Erreur lors de la suppression de l'audience");
      refetchSessions();
    }
  };

  const getSessionBadge = (date: string) => {
    const today = format(new Date(), 'yyyy-MM-dd');
    if (date === today) return <Badge className="bg-primary text-primary-foreground">Aujourd'hui</Badge>;
    if (date > today) return <Badge variant="outline" className="text-emerald-600 border-emerald-300">À venir</Badge>;
    return <Badge variant="secondary">Terminée</Badge>;
  };

  const handleExportWord = useCallback(async (mode: 'day' | 'week') => {
    try {
      const { exportCourtSessionsWord } = await import('@/lib/export-court-sessions-docx');
      await exportCourtSessionsWord({ exportDate, mode, sessions });
      toast.success('Fichier Word téléchargé avec succès');
      setExportMode(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Impossible de créer le fichier Word';
      toast.error(message);
    }
  }, [sessions, exportDate]);

  const renderPagedTable = () => (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center justify-between">
          <span>Audiences</span>
          {totalCount > 0 && (
            <span className="text-xs font-normal text-muted-foreground">{totalCount} audience(s)</span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <Table className="min-w-[960px]">
            <TableHeader>
              <TableRow>
                <TableHead className="text-start">Date</TableHead>
                <TableHead className="text-start">Heure</TableHead>
                <TableHead className="text-start">Salle</TableHead>
                <TableHead className="text-start">Client</TableHead>
                <TableHead className="text-start">Partie adverse</TableHead>
                <TableHead className="text-start">N° de dossier</TableHead>
                <TableHead className="text-start">Tribunal</TableHead>
                <TableHead className="text-start">Action requise</TableHead>
                <TableHead className="text-start">Notes</TableHead>
                <TableHead className="text-start">Statut</TableHead>
                <TableHead className="text-start w-[80px]">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedLoading ? (
                [...Array(5)].map((_, i) => (
                  <TableRow key={i}>
                    {[...Array(11)].map((_, j) => (
                      <TableCell key={j}><div className="h-4 bg-muted/60 rounded animate-pulse" /></TableCell>
                    ))}
                  </TableRow>
                ))
              ) : pagedSessions.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={11} className="text-center py-12">
                    <FolderOpen className="h-10 w-10 mx-auto text-muted-foreground/40 mb-2" />
                    <p className="text-muted-foreground">{filterDate ? 'Aucune audience à cette date' : debouncedSearch ? 'Aucune audience correspondante' : 'Aucune audience pour le moment'}</p>
                    <Button variant="outline" className="mt-3" size="sm" onClick={openAddSession}>Ajouter une audience</Button>
                  </TableCell>
                </TableRow>
              ) : (
                pagedSessions.map(s => (
                  <TableRow key={s.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/dashboard/cases/${s.case_id}`)}>
                    <TableCell className="text-sm whitespace-nowrap">
                      {(() => { try { const d = new Date((s.session_date || '') + 'T00:00:00'); return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }); } catch { return '—'; } })()}
                    </TableCell>
                    <TableCell className="text-sm font-medium" dir="ltr">{s.session_time || '—'}</TableCell>
                    <TableCell className="text-sm">{s.court_room || '—'}</TableCell>
                    <TableCell className="text-sm font-medium">{s.cases?.clients?.full_name || '—'}</TableCell>
                    <TableCell className="text-sm">{s.cases?.opposing_party || '—'}</TableCell>
                    <TableCell className="text-sm case-number-ltr">{s.cases?.case_number || '—'}</TableCell>
                    <TableCell className="text-sm">{s.cases?.court || '—'}</TableCell>
                    <TableCell className="text-sm">{s.required_action || '—'}</TableCell>
                    <TableCell className="text-sm text-muted-foreground max-w-[200px] truncate">{s.notes || '—'}</TableCell>
                    <TableCell>{getSessionBadge(s.session_date)}</TableCell>
                    <TableCell>
                      <div className="flex gap-1" onClick={e => e.stopPropagation()}>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditSession(s)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={(e) => handleDeleteSession(s.id, e)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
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
          title="Agenda des audiences"
          subtitle="Gestion des audiences pour tous les dossiers"
          icon={<CalendarDays className="h-4 w-4" />}
          actions={
            <Button size="sm" onClick={openAddSession} className="gap-1.5 h-8 text-xs shadow-sm shadow-primary/20">
              <Plus className="h-3.5 w-3.5" /> Ajouter une audience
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
              <List className="h-3.5 w-3.5" /> Tableau
            </Button>
            <Button
              variant={viewMode === 'calendar' ? 'default' : 'ghost'}
              size="sm"
              className="gap-1 h-8 text-xs px-2.5"
              onClick={() => setViewMode('calendar')}
            >
              <CalendarRange className="h-3.5 w-3.5" /> Calendrier
            </Button>
          </div>

          {viewMode === 'table' && (
            <div className="relative shrink-0 w-48 sm:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Rechercher par action ou salle..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>
          )}

          {viewMode === 'table' && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="gap-1 h-8 text-xs shrink-0">
                  <Search className="h-3.5 w-3.5" />
                  {filterDate ? format(filterDate, 'dd/MM/yyyy') : 'Filtrer par date'}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="end">
                <Calendar mode="single" selected={filterDate} onSelect={(d) => setFilterDate(d)} className={cn("p-3 pointer-events-auto")} />
                {filterDate && (
                  <div className="p-2 border-t">
                    <Button variant="ghost" size="sm" className="w-full" onClick={() => setFilterDate(undefined)}>Effacer le filtre</Button>
                  </div>
                )}
              </PopoverContent>
            </Popover>
          )}

          <Popover open={exportMode !== null} onOpenChange={(open) => { if (!open) setExportMode(null); }}>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className="gap-1 h-8 text-xs shrink-0" onClick={() => setExportMode('day')}>
                <FileDown className="h-3.5 w-3.5" /> Exporter
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-4 pointer-events-auto" align="end">
              <div className="space-y-3">
                <p className="text-sm font-medium text-foreground">Exporter le tableau des audiences en Word</p>
                <div className="flex gap-2">
                  <Button variant={exportMode === 'day' ? 'default' : 'outline'} size="sm" className="flex-1 gap-1" onClick={() => setExportMode('day')}>
                    <CalendarDays className="h-3.5 w-3.5" /> Jour
                  </Button>
                  <Button variant={exportMode === 'week' ? 'default' : 'outline'} size="sm" className="flex-1 gap-1" onClick={() => setExportMode('week')}>
                    <CalendarRange className="h-3.5 w-3.5" /> Semaine
                  </Button>
                </div>
                <Calendar mode="single" selected={exportDate} onSelect={(d) => d && setExportDate(d)} className="p-2 pointer-events-auto" />
                {exportMode === 'week' && (
                  <p className="text-xs text-muted-foreground text-center">
                    Semaine : {format(startOfWeek(exportDate, { weekStartsOn: 1 }), 'dd/MM')} — {format(endOfWeek(exportDate, { weekStartsOn: 1 }), 'dd/MM/yyyy')}
                  </p>
                )}
                <Button className="w-full gap-1" size="sm" onClick={() => handleExportWord(exportMode || 'day')}>
                  <FileDown className="h-4 w-4" /> Télécharger le fichier Word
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
            <DialogTitle>{editingSession ? "Modifier l'audience" : 'Ajouter une nouvelle audience'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {!editingSession && <div className="space-y-2">
              <Label>Dossier *</Label>
              <Popover open={casePopoverOpen} onOpenChange={setCasePopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    {selectedCase ? (
                      <span className="truncate">
                        {selectedCase.clients?.full_name || selectedCase.title} {selectedCase.case_number ? <span className="case-number-ltr">{`- ${selectedCase.case_number}`}</span> : ''}
                      </span>
                    ) : 'Sélectionner un dossier...'}
                    <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0 pointer-events-auto" align="start">
                  <Command>
                    <CommandInput placeholder="Rechercher par nom ou numéro..." value={caseSearch} onValueChange={setCaseSearch} />
                    <CommandList>
                      <CommandEmpty>Aucun résultat</CommandEmpty>
                      <CommandGroup>
                        {filteredCases.map(c => (
                          <CommandItem key={c.id} value={c.id} onSelect={() => { setSelectedCaseId(c.id); setCasePopoverOpen(false); }}>
                            <Check className={cn("h-4 w-4 ml-2", selectedCaseId === c.id ? "opacity-100" : "opacity-0")} />
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{c.clients?.full_name || c.title}</p>
                              <p className="text-xs text-muted-foreground">
                                {c.case_number && <span className="case-number-ltr">{`${c.case_number} • `}</span>}{c.court || ''}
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
                <Label>N° de dossier *</Label>
                <Input
                  value={caseNumber}
                  onChange={e => setCaseNumber(e.target.value)}
                  placeholder="Exemple : 123/1234/2025"
                  dir="ltr"
                />
                <p className="text-xs text-muted-foreground">Ce dossier n'a pas encore de numéro. Saisissez le numéro complet (numéro/code/année)</p>
              </div>
            )}

            <div className="space-y-2">
              <Label>Date de l'audience *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start font-normal", !sessionDate && "text-muted-foreground")}>
                    <CalendarDays className="h-4 w-4 mr-2" />
                    {sessionDate ? format(sessionDate, 'PPP', { locale: fr }) : 'Sélectionner une date'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={sessionDate}
                    onSelect={setSessionDate}
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>
              </Popover>
            </div>

            <div className="space-y-2">
              <Label>Action requise pour cette audience *</Label>
              <Popover open={actionPopoverOpen} onOpenChange={setActionPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    {requiredAction || <span className="text-muted-foreground">Sélectionner l'action requise...</span>}
                    <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0 pointer-events-auto" align="start">
                  <Command shouldFilter={false}>
                    <CommandInput placeholder="Rechercher ou saisir une nouvelle action..." value={actionSearch} onValueChange={setActionSearch} />
                    <CommandList>
                      {filteredActions.length === 0 && !actionSearch.trim() && (
                        <CommandEmpty>Aucun résultat</CommandEmpty>
                      )}
                      {actionSearch.trim() && !actionOptions.includes(actionSearch.trim()) && (
                        <CommandGroup heading="Ajouter">
                          <CommandItem
                            value={`__add__${actionSearch.trim()}`}
                            onSelect={() => {
                              setRequiredAction(actionSearch.trim());
                              setActionSearch('');
                              setActionPopoverOpen(false);
                            }}
                          >
                            <Plus className="h-4 w-4 mr-2" />
                            Ajouter : <span className="font-medium ml-1">{actionSearch.trim()}</span>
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
                            <Check className={cn("h-4 w-4 mr-2", requiredAction === action ? "opacity-100" : "opacity-0")} />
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
                <Label>Heure de l'audience</Label>
                <Input type="time" value={sessionTime} onChange={e => setSessionTime(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Salle</Label>
                <Input value={courtRoom} onChange={e => setCourtRoom(e.target.value)} placeholder="N° ou nom de la salle" />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Notes</Label>
              <Textarea value={notes} onChange={e => setNotes(e.target.value)} placeholder="Notes optionnelles..." rows={3} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Annuler</Button>
            <Button onClick={handleSave} disabled={saving}>{saving ? 'Enregistrement...' : 'Enregistrer'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
export default CourtSessions;
