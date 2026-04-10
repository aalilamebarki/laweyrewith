import { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { Plus, Search, Trash2, Pencil, FolderOpen, Download, Gavel, X, Loader2, UserPlus, AlertCircle, Scale, MapPin, ChevronLeft, Archive, MoreHorizontal } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent } from '@/components/ui/dropdown-menu';
import { apiDelete } from '@/lib/api';
import { useSetCaseCategory, useArchiveCase } from '@/hooks/useArchive';
import { displayCaseNumber, formatDateShort } from '@/lib/formatters';
import { useCasesPaginated } from '@/hooks/useCases';
import { useClients } from '@/hooks/useClients';
import { toast } from 'sonner';
import CreateCaseDialog from '@/components/cases/CreateCaseDialog';
import ImportCaseDialog from '@/components/cases/ImportCaseDialog';
import AssignPartiesDialog from '@/components/cases/AssignPartiesDialog';
import PageHeader from '@/components/PageHeader';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 20;

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { label: string; className: string }> = {
    active:   { label: 'Actif', className: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800' },
    closed:   { label: 'Clôturé', className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700' },
    pending:  { label: 'En attente', className: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800' },
    appealed: { label: 'Appel', className: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800' },
    archived: { label: 'Archivé', className: 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800/60 dark:text-neutral-400 dark:border-neutral-700' },
  };
  const s = map[status] || { label: status, className: 'bg-muted text-muted-foreground border-border' };
  return <Badge variant="outline" className={`text-[11px] font-medium border ${s.className}`}>{s.label}</Badge>;
};

const Cases = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const preselectedClientId = searchParams.get('client_id');

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterClientId, setFilterClientId] = useState<string>(preselectedClientId || '');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => { setPage(1); }, [debouncedSearch, filterClientId]);

  useEffect(() => {
    if (preselectedClientId) setFilterClientId(preselectedClientId);
  }, [preselectedClientId]);

  const { cases, totalCount, pageCount, loading: casesLoading, refetch: refetchCases } = useCasesPaginated({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch,
    clientId: filterClientId,
  });

  const { clients, loading: clientsLoading } = useClients();
  const setCategoryMut = useSetCaseCategory();
  const archiveMut = useArchiveCase();
  const loading = casesLoading || clientsLoading;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [editingCase, setEditingCase] = useState<unknown>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingCase, setDeletingCase] = useState<unknown>(null);
  const [assignPartiesOpen, setAssignPartiesOpen] = useState(false);
  const [assigningCase, setAssigningCase] = useState<unknown>(null);

  const MAHAKIM_NUM_RE = /^\d+\/\d{4}\/\d{4}$/;
  const isMahakimCase = (c: unknown) => !!(c as { case_number?: string }).case_number && MAHAKIM_NUM_RE.test(((c as { case_number: string }).case_number).trim());
  const isPendingScrape = (c: unknown) => isMahakimCase(c) && !(c as { last_synced_at?: string }).last_synced_at;
  const isSyncFailed = (c: unknown) => {
    const r = c as { last_synced_at?: string; last_sync_result?: unknown; mahakim_status?: string; mahakim_judge?: string; mahakim_department?: string };
    return isMahakimCase(c) && !!r.last_synced_at && !r.last_sync_result && !r.mahakim_status && !r.mahakim_judge && !r.mahakim_department;
  };
  const needsPartyAssign = (c: unknown) => {
    const r = c as { last_synced_at?: string; mahakim_status?: string; mahakim_judge?: string; mahakim_department?: string; client_id?: string };
    return isMahakimCase(c) && !!r.last_synced_at && (r.mahakim_status || r.mahakim_judge || r.mahakim_department) && !r.client_id;
  };

  const openAssignParties = (e: React.MouseEvent, c: unknown) => {
    e.stopPropagation();
    setAssigningCase(c);
    setAssignPartiesOpen(true);
  };

  const getClientName = (c: unknown) => (c as { clients?: { full_name: string } | null }).clients?.full_name || '—';
  const getOpposingLabel = (c: unknown) => (c as { opposing_party?: string | null }).opposing_party || '—';

  const openNew = () => { setEditingCase(null); setDialogOpen(true); };
  const openEdit = (c: unknown) => { setEditingCase(c); setDialogOpen(true); };
  const openDelete = (c: unknown) => { setDeletingCase(c); setDeleteDialogOpen(true); };

  const handleDelete = async () => {
    if (!deletingCase) return;
    try {
      await apiDelete(`/api/crud/cases/${(deletingCase as { id: string }).id}`);
      await refetchCases();
      toast.success('Dossier et documents supprimés ✅');
    } catch {
      toast.error('Erreur lors de la suppression');
    }
    setDeleteDialogOpen(false);
    setDeletingCase(null);
  };

  const handleCaseCreated = useCallback(() => { refetchCases(); }, [refetchCases]);

  const handleDialogClose = (open: boolean) => {
    setDialogOpen(open);
    if (!open) setEditingCase(null);
  };

  const selectedClientName = filterClientId ? clients.find(c => c.id === filterClientId)?.full_name : null;

  return (
    <div className="space-y-4 md:space-y-5">

      <PageHeader
        title="Dossiers"
        subtitle={selectedClientName
          ? `Dossiers de : ${selectedClientName}`
          : debouncedSearch
            ? `${totalCount} résultat(s)`
            : `${totalCount} dossier(s)`}
        icon={<Gavel className="h-4 w-4" />}
        actions={
          <>
            {filterClientId && (
              <Button variant="outline" size="sm" onClick={() => setFilterClientId('')} className="gap-1.5 h-8 text-xs text-muted-foreground">
                <X className="h-3.5 w-3.5" /> Annuler le filtre
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setImportDialogOpen(true)} className="gap-1.5 h-8 text-xs">
              <Download className="h-3.5 w-3.5" /> Importer
            </Button>
            <Button size="sm" onClick={openNew} className="gap-1.5 h-8 text-xs shadow-sm shadow-primary/20">
              <Plus className="h-3.5 w-3.5" /> Nouveau dossier
            </Button>
          </>
        }
      />

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Rechercher par titre ou n° de dossier..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pl-9 h-9 text-sm"
            data-testid="input-search-cases"
          />
        </div>
        <SearchableSelect
          options={[
            { value: 'all', label: 'Tous les clients' },
            ...clients.map(c => ({ value: c.id, label: c.full_name, sublabel: c.phone || undefined })),
          ]}
          value={filterClientId || 'all'}
          onValueChange={(v) => setFilterClientId(v === 'all' ? '' : v)}
          placeholder="Tous les clients"
          searchPlaceholder="Rechercher par nom de client..."
          triggerClassName="w-full sm:w-[200px] h-9 text-sm"
        />
      </div>

      <div className="md:hidden space-y-2.5">
        {loading ? (
          <div className="space-y-2.5">
            {[...Array(4)].map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-xl" />)}
          </div>
        ) : cases.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 text-center gap-3">
            <div className="h-14 w-14 rounded-2xl bg-muted/60 flex items-center justify-center">
              <FolderOpen className="h-6 w-6 text-muted-foreground/40" />
            </div>
            <div>
              <p className="font-medium text-muted-foreground">Aucun dossier</p>
              <p className="text-xs text-muted-foreground/60 mt-1">Créez votre premier dossier</p>
            </div>
            <Button size="sm" variant="outline" onClick={openNew} className="gap-1.5 h-8 text-xs">
              <Plus className="h-3.5 w-3.5" /> Créer un dossier
            </Button>
          </div>
        ) : (
          <>
            {cases.map((c) => {
              const statusAccent: Record<string, string> = {
                active:   'border-l-emerald-500',
                pending:  'border-l-amber-500',
                closed:   'border-l-slate-400',
                appealed: 'border-l-blue-500',
                archived: 'border-l-neutral-400',
              };
              const accentClass = statusAccent[c.status] || 'border-l-slate-300';
              const caseNum = displayCaseNumber((c as {case_number?:string}).case_number);
              const clientName = getClientName(c);
              const opposing = getOpposingLabel(c);

              return (
                <div
                  key={c.id}
                  dir="ltr"
                  className={cn(
                    "group relative rounded-xl border bg-card shadow-sm overflow-hidden cursor-pointer",
                    "border-l-4 transition-all duration-200",
                    "hover:shadow-md hover:-translate-y-[1px] active:translate-y-0",
                    accentClass
                  )}
                  onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                  data-testid={`case-card-${c.id}`}
                >
                  <div className="flex items-center justify-between px-3 pt-2.5 pb-2 border-b border-border/40 bg-muted/20">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Scale className="h-3 w-3 text-muted-foreground shrink-0" />
                      {caseNum ? (
                        <span
                          className="text-xs font-mono font-semibold text-foreground tracking-wider case-number-ltr"
                        >
                          {caseNum}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">Sans numéro</span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                      {needsPartyAssign(c) && (
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 rounded-lg text-primary hover:bg-primary/10" onClick={(e) => openAssignParties(e, c)}>
                          <UserPlus className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 rounded-lg hover:bg-muted" onClick={(e) => { e.stopPropagation(); openEdit(c); }} data-testid={`btn-edit-case-${c.id}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 rounded-lg text-destructive hover:bg-destructive/10" onClick={(e) => { e.stopPropagation(); openDelete(c); }} data-testid={`btn-delete-case-${c.id}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                      <ChevronLeft className="h-4 w-4 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors mr-0.5" />
                    </div>
                  </div>

                  <div className="px-3 py-2.5 space-y-1.5">
                    <div className="flex items-start gap-1.5">
                      <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded px-1 py-0.5 shrink-0 mt-0.5 leading-tight">
                        Pour
                      </span>
                      <p className="text-sm font-bold text-foreground leading-snug">
                        {clientName}
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-px bg-border/60" />
                      <span className="text-[9px] font-bold text-rose-500 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-1.5 py-0.5 leading-tight shrink-0">
                        Contre
                      </span>
                      <div className="flex-1 h-px bg-border/60" />
                    </div>

                    <p className="text-xs text-muted-foreground leading-snug truncate pl-1">
                      {opposing}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 px-3 pb-2.5 flex-wrap">
                    <StatusBadge status={c.status} />
                    {(c as {case_type?:string}).case_type && (
                      <Badge variant="secondary" className="text-[10px] h-5 px-1.5">
                        {(c as {case_type:string}).case_type}
                      </Badge>
                    )}
                    {isPendingScrape(c) && (
                      <Badge variant="outline" className="text-[10px] h-5 px-1.5 gap-1 border-amber-300 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20">
                        <Loader2 className="h-2.5 w-2.5 animate-spin" /> Synchronisation
                      </Badge>
                    )}
                    {isSyncFailed(c) && (
                      <Badge variant="outline" className="text-[10px] h-5 px-1.5 gap-1 border-red-300 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20">
                        <AlertCircle className="h-2.5 w-2.5" /> Échec de synchronisation
                      </Badge>
                    )}
                    {(c as {court?:string}).court && (
                      <div className="flex items-center gap-1 text-[10px] text-muted-foreground ms-auto">
                        <MapPin className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate max-w-[130px]">{(c as {court:string}).court}</span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
            <PaginationBar page={page} pageCount={pageCount} totalCount={totalCount} pageSize={PAGE_SIZE} onPageChange={setPage} />
          </>
        )}
      </div>

      <Card className="hidden md:block">
        <CardContent className="p-0">
          <div className="overflow-x-auto touch-pan-x">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Titre</TableHead>
                  <TableHead>Pour</TableHead>
                  <TableHead>Contre</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Tribunal</TableHead>
                  <TableHead>N° de dossier</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="w-24">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  [...Array(5)].map((_, i) => (
                    <TableRow key={i}>
                      {[...Array(9)].map((_, j) => (
                        <TableCell key={j}><Skeleton className="h-4 w-full rounded" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : cases.length === 0 ? (
                  <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">Aucun dossier</TableCell></TableRow>
                ) : (
                  cases.map((c) => (
                    <TableRow key={c.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/dashboard/cases/${c.id}`)}>
                      <TableCell className="font-medium">{c.title}</TableCell>
                      <TableCell>{getClientName(c)}</TableCell>
                      <TableCell>{getOpposingLabel(c)}</TableCell>
                      <TableCell>{c.case_type || '—'}</TableCell>
                      <TableCell>{c.court || '—'}</TableCell>
                      <TableCell className="text-left font-mono text-sm case-number-ltr">{displayCaseNumber(c.case_number) || '—'}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <StatusBadge status={c.status} />
                          {isPendingScrape(c) && (
                            <Badge variant="outline" className="text-[10px] px-1.5 gap-1 border-amber-300 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20">
                              <Loader2 className="h-2.5 w-2.5 animate-spin" /> Synchronisation
                            </Badge>
                          )}
                          {isSyncFailed(c) && (
                            <Badge variant="outline" className="text-[10px] px-1.5 gap-1 border-red-300 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20">
                              <AlertCircle className="h-2.5 w-2.5" /> Échec de synchronisation
                            </Badge>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>{formatDateShort(c.created_at)}</TableCell>
                      <TableCell>
                        <div className="flex gap-1">
                          {needsPartyAssign(c) && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-primary hover:bg-primary/10"
                              title="Attribuer les parties"
                              onClick={(e) => openAssignParties(e, c)}
                            >
                              <UserPlus className="h-4 w-4" />
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); openEdit(c); }}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                              <Button variant="ghost" size="icon" className="h-8 w-8">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-48">
                              <DropdownMenuSub>
                                <DropdownMenuSubTrigger className="gap-2">
                                  <Gavel className="h-3.5 w-3.5" />
                                  Classer le dossier
                                </DropdownMenuSubTrigger>
                                <DropdownMenuSubContent>
                                  <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setCategoryMut.mutate({ caseId: (c as { id: string }).id, category: 'primary' }); }}>
                                    Première instance
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setCategoryMut.mutate({ caseId: (c as { id: string }).id, category: 'notification' }); }}>
                                    Notification
                                  </DropdownMenuItem>
                                  <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setCategoryMut.mutate({ caseId: (c as { id: string }).id, category: 'execution' }); }}>
                                    Exécution
                                  </DropdownMenuItem>
                                </DropdownMenuSubContent>
                              </DropdownMenuSub>
                              <DropdownMenuItem className="gap-2" onClick={(e) => { e.stopPropagation(); archiveMut.mutate((c as { id: string }).id); }}>
                                <Archive className="h-3.5 w-3.5" />
                                Archiver le dossier
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="gap-2 text-destructive focus:text-destructive" onClick={(e) => { e.stopPropagation(); openDelete(c); }}>
                                <Trash2 className="h-3.5 w-3.5" />
                                Supprimer le dossier
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          {!loading && cases.length > 0 && (
            <div className="px-4">
              <PaginationBar page={page} pageCount={pageCount} totalCount={totalCount} pageSize={PAGE_SIZE} onPageChange={setPage} />
            </div>
          )}
        </CardContent>
      </Card>

      <CreateCaseDialog
        open={dialogOpen}
        onOpenChange={handleDialogClose}
        onCreated={handleCaseCreated}
        editingCase={editingCase}
        preselectedClientId={filterClientId || undefined}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le dossier</AlertDialogTitle>
            <AlertDialogDescription>
              Ce dossier et tous ses documents seront définitivement supprimés. Êtes-vous sûr ?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Supprimer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ImportCaseDialog open={importDialogOpen} onOpenChange={setImportDialogOpen} onImported={handleCaseCreated} />

      {assigningCase && (
        <AssignPartiesDialog
          open={assignPartiesOpen}
          onOpenChange={setAssignPartiesOpen}
          caseId={(assigningCase as { id: string }).id}
          caseTitle={(assigningCase as { title: string }).title}
          onAssigned={refetchCases}
        />
      )}
    </div>
  );
};

export default Cases;
