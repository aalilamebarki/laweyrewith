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
import { Plus, Search, Trash2, Pencil, FolderOpen, Download, Gavel, X, Loader2, UserPlus, AlertCircle } from 'lucide-react';
import { apiDelete } from '@/lib/api';
import { displayCaseNumber, formatDateShort } from '@/lib/formatters';
import { useCasesPaginated } from '@/hooks/useCases';
import { useClients } from '@/hooks/useClients';
import { toast } from 'sonner';
import CreateCaseDialog from '@/components/cases/CreateCaseDialog';
import ImportCaseDialog from '@/components/cases/ImportCaseDialog';
import AssignPartiesDialog from '@/components/cases/AssignPartiesDialog';
import PageHeader from '@/components/PageHeader';

const PAGE_SIZE = 20;

const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, { label: string; className: string }> = {
    active:   { label: 'نشط', className: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800' },
    closed:   { label: 'مغلق', className: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-400 dark:border-slate-700' },
    pending:  { label: 'معلق', className: 'bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800' },
    appealed: { label: 'استئناف', className: 'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-400 dark:border-blue-800' },
    archived: { label: 'مؤرشف', className: 'bg-neutral-100 text-neutral-500 border-neutral-200 dark:bg-neutral-800/60 dark:text-neutral-400 dark:border-neutral-700' },
  };
  const s = map[status] || { label: status, className: 'bg-muted text-muted-foreground border-border' };
  return <Badge variant="outline" className={`text-[11px] font-medium border ${s.className}`}>{s.label}</Badge>;
};

const Cases = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const preselectedClientId = searchParams.get('client_id');

  // Pagination & search state
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [filterClientId, setFilterClientId] = useState<string>(preselectedClientId || '');

  // Debounce search input — 300ms
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Reset to page 1 when search or filter changes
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
  const loading = casesLoading || clientsLoading;

  const [dialogOpen, setDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [editingCase, setEditingCase] = useState<unknown>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingCase, setDeletingCase] = useState<unknown>(null);
  const [assignPartiesOpen, setAssignPartiesOpen] = useState(false);
  const [assigningCase, setAssigningCase] = useState<unknown>(null);

  // ملف من محاكم: رقم الملف بتنسيق رقم/رمز/سنة (مثال: 16/1613/2025)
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
      toast.success('تم حذف الملف وجميع مستنداته ✅');
    } catch {
      toast.error('خطأ في حذف الملف');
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
        title="الملفات"
        subtitle={selectedClientName
          ? `عرض ملفات: ${selectedClientName}`
          : debouncedSearch
            ? `${totalCount} نتيجة`
            : `${totalCount} ملف`}
        icon={<Gavel className="h-4 w-4" />}
        actions={
          <>
            {filterClientId && (
              <Button variant="outline" size="sm" onClick={() => setFilterClientId('')} className="gap-1.5 h-8 text-xs text-muted-foreground">
                <X className="h-3.5 w-3.5" /> إلغاء الفلتر
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={() => setImportDialogOpen(true)} className="gap-1.5 h-8 text-xs">
              <Download className="h-3.5 w-3.5" /> استيراد
            </Button>
            <Button size="sm" onClick={openNew} className="gap-1.5 h-8 text-xs shadow-sm shadow-primary/20">
              <Plus className="h-3.5 w-3.5" /> ملف جديد
            </Button>
          </>
        }
      />

      {/* Search & Filter Bar */}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="بحث بالعنوان أو رقم الملف..."
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            className="pr-9 h-9 text-sm"
            data-testid="input-search-cases"
          />
        </div>
        <SearchableSelect
          options={[
            { value: 'all', label: 'كل الموكلين' },
            ...clients.map(c => ({ value: c.id, label: c.full_name, sublabel: c.phone || undefined })),
          ]}
          value={filterClientId || 'all'}
          onValueChange={(v) => setFilterClientId(v === 'all' ? '' : v)}
          placeholder="كل الموكلين"
          searchPlaceholder="ابحث باسم الموكل..."
          triggerClassName="w-full sm:w-[200px] h-9 text-sm"
        />
      </div>

      {/* Mobile: card view */}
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
              <p className="font-medium text-muted-foreground">لا توجد ملفات</p>
              <p className="text-xs text-muted-foreground/60 mt-1">ابدأ بإنشاء أول ملف قضائي</p>
            </div>
            <Button size="sm" variant="outline" onClick={openNew} className="gap-1.5 h-8 text-xs">
              <Plus className="h-3.5 w-3.5" /> إنشاء ملف
            </Button>
          </div>
        ) : (
          <>
            {cases.map((c) => (
              <div
                key={c.id}
                className="group flex items-start gap-3 p-3.5 rounded-xl border border-border/60 bg-card hover:bg-accent/30 hover:border-border cursor-pointer transition-all"
                onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                data-testid={`case-card-${c.id}`}
              >
                <div className="h-9 w-9 rounded-xl bg-indigo-50 dark:bg-indigo-950/40 flex items-center justify-center shrink-0 border border-indigo-100/60 dark:border-indigo-900/40">
                  <Gavel className="h-4 w-4 text-indigo-500" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground text-sm truncate">{getClientName(c)}</p>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">ضد: {getOpposingLabel(c)}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 rounded-lg" onClick={(e) => { e.stopPropagation(); openEdit(c); }} data-testid={`btn-edit-case-${c.id}`}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 rounded-lg text-destructive hover:bg-destructive/10" onClick={(e) => { e.stopPropagation(); openDelete(c); }} data-testid={`btn-delete-case-${c.id}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                    <StatusBadge status={c.status} />
                    {c.case_type && <Badge variant="secondary" className="text-[10px] h-4 px-1.5">{c.case_type}</Badge>}
                    {c.court && <span className="text-[10px] text-muted-foreground">{c.court}</span>}
                    {isPendingScrape(c) && (
                      <Badge variant="outline" className="text-[10px] h-4 px-1.5 gap-1 border-amber-300 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20">
                        <Loader2 className="h-2.5 w-2.5 animate-spin" /> جاري الجلب
                      </Badge>
                    )}
                    {isSyncFailed(c) && (
                      <button
                        onClick={(e) => { e.stopPropagation(); navigate(`/dashboard/cases/${c.id}`); }}
                        className="inline-flex items-center gap-1 text-[10px] px-1.5 h-4 rounded border border-red-300 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors"
                        title="فشل جلب البيانات — انقر لمعرفة السبب وإعادة المحاولة"
                      >
                        <AlertCircle className="h-2.5 w-2.5" /> فشل الجلب
                      </button>
                    )}
                    {needsPartyAssign(c) && (
                      <button
                        onClick={(e) => openAssignParties(e, c)}
                        className="inline-flex items-center gap-1 text-[10px] px-1.5 h-4 rounded border border-primary/40 text-primary bg-primary/5 hover:bg-primary/10 transition-colors"
                      >
                        <UserPlus className="h-2.5 w-2.5" /> حدد الأطراف
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
            <PaginationBar page={page} pageCount={pageCount} totalCount={totalCount} pageSize={PAGE_SIZE} onPageChange={setPage} />
          </>
        )}
      </div>

      {/* Desktop: table view */}
      <Card className="hidden md:block">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>العنوان</TableHead>
                  <TableHead>لفائدة</TableHead>
                  <TableHead>ضد</TableHead>
                  <TableHead>النوع</TableHead>
                  <TableHead>المحكمة</TableHead>
                  <TableHead>رقم الملف</TableHead>
                  <TableHead>الحالة</TableHead>
                  <TableHead>التاريخ</TableHead>
                  <TableHead className="w-24">إجراءات</TableHead>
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
                  <TableRow><TableCell colSpan={9} className="text-center py-8 text-muted-foreground">لا توجد ملفات</TableCell></TableRow>
                ) : (
                  cases.map((c) => (
                    <TableRow key={c.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/dashboard/cases/${c.id}`)}>
                      <TableCell className="font-medium">{c.title}</TableCell>
                      <TableCell>{getClientName(c)}</TableCell>
                      <TableCell>{getOpposingLabel(c)}</TableCell>
                      <TableCell>{c.case_type || '—'}</TableCell>
                      <TableCell>{c.court || '—'}</TableCell>
                      <TableCell className="text-right font-mono text-sm" dir="ltr">{displayCaseNumber(c.case_number) || '—'}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <StatusBadge status={c.status} />
                          {isPendingScrape(c) && (
                            <Badge variant="outline" className="text-[10px] px-1.5 gap-1 border-amber-300 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20">
                              <Loader2 className="h-2.5 w-2.5 animate-spin" /> جاري الجلب
                            </Badge>
                          )}
                          {isSyncFailed(c) && (
                            <Badge variant="outline" className="text-[10px] px-1.5 gap-1 border-red-300 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20">
                              <AlertCircle className="h-2.5 w-2.5" /> فشل الجلب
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
                              title="تحديد الأطراف الموكِّلين"
                              onClick={(e) => openAssignParties(e, c)}
                            >
                              <UserPlus className="h-4 w-4" />
                            </Button>
                          )}
                          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={(e) => { e.stopPropagation(); openEdit(c); }}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10" onClick={(e) => { e.stopPropagation(); openDelete(c); }}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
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

      {/* Create/Edit Case Dialog (shared component) */}
      <CreateCaseDialog
        open={dialogOpen}
        onOpenChange={handleDialogClose}
        onCreated={handleCaseCreated}
        editingCase={editingCase}
        preselectedClientId={filterClientId || undefined}
      />

      {/* Delete Confirmation */}
      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>حذف الملف</AlertDialogTitle>
            <AlertDialogDescription>
              سيتم حذف هذا الملف وجميع المستندات المرتبطة به نهائياً. هل أنت متأكد؟
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">حذف</AlertDialogAction>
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
