import { useState, useEffect, useCallback, useMemo } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { SearchableSelect } from '@/components/ui/searchable-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { PaginationBar } from '@/components/ui/pagination-bar';
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible';
import {
  Plus, Search, Trash2, Pencil, FolderOpen, Download, Gavel, X, Loader2,
  UserPlus, AlertCircle, Scale, MapPin, ChevronLeft, Archive, MoreHorizontal,
  Filter, SortAsc, SortDesc, ChevronDown, ChevronUp, Layers, Bookmark,
  BookmarkPlus, CheckSquare, RotateCcw, Users,
} from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubTrigger, DropdownMenuSubContent } from '@/components/ui/dropdown-menu';
import { apiDelete, apiPut, apiGet } from '@/lib/api';
import { useSetCaseCategory, useArchiveCase } from '@/hooks/useArchive';
import { displayCaseNumber, formatDateShort } from '@/lib/formatters';
import { useCasesPaginated, useCasesStats, useCaseSavedFilters } from '@/hooks/useCases';
import type { CaseRecord } from '@/hooks/useCases';
import { useClients } from '@/hooks/useClients';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import CreateCaseDialog from '@/components/cases/CreateCaseDialog';
import ImportCaseDialog from '@/components/cases/ImportCaseDialog';
import AssignPartiesDialog from '@/components/cases/AssignPartiesDialog';
import PageHeader from '@/components/PageHeader';
import { cn } from '@/lib/utils';
import { CaseStatusBadge } from '@/components/shared';
import { useQueryClient } from '@tanstack/react-query';

const PAGE_SIZE = 20;

interface TeamMember {
  user_id: string;
  full_name: string;
  role: string | null;
}

const StatusBadge = ({ status }: { status: string }) => <CaseStatusBadge status={status} />;

type SortField = 'created_at' | 'title' | 'case_number' | 'court' | 'status';
type GroupByField = '' | 'status' | 'court' | 'case_type' | 'case_category';

const Cases = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const fromUrl = (key: string, def = '') => searchParams.get(key) || def;

  const [page, setPage] = useState(() => parseInt(fromUrl('page', '1'), 10) || 1);
  const [searchInput, setSearchInput] = useState(() => fromUrl('search'));
  const [debouncedSearch, setDebouncedSearch] = useState(() => fromUrl('search'));
  const [filterStatus, setFilterStatus] = useState(() => fromUrl('status'));
  const [filterClientId, setFilterClientId] = useState(() => fromUrl('client_id'));
  const [filterCaseType, setFilterCaseType] = useState(() => fromUrl('case_type'));
  const [filterCourt, setFilterCourt] = useState(() => fromUrl('court'));
  const [filterCategory, setFilterCategory] = useState(() => fromUrl('category'));
  const [filterDateFrom, setFilterDateFrom] = useState(() => fromUrl('date_from'));
  const [filterDateTo, setFilterDateTo] = useState(() => fromUrl('date_to'));
  const [filterLawyer, setFilterLawyer] = useState(() => fromUrl('lawyer'));
  const [sortBy, setSortBy] = useState<SortField>(() => (fromUrl('sort_by', 'created_at') as SortField));
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>(() => (fromUrl('sort_order', 'desc') as 'asc' | 'desc'));
  const [groupBy, setGroupBy] = useState<GroupByField>(() => (fromUrl('group_by', '') as GroupByField));
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [saveFilterDialogOpen, setSaveFilterDialogOpen] = useState(false);
  const [saveFilterName, setSaveFilterName] = useState('');
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkAction, setBulkAction] = useState<'archive' | 'status' | 'assign_lawyer' | ''>('');
  const [bulkStatusTarget, setBulkStatusTarget] = useState('');
  const [bulkLawyerTarget, setBulkLawyerTarget] = useState('');

  const preselectedClientId = searchParams.get('client_id_preset');
  useEffect(() => {
    if (preselectedClientId) setFilterClientId(preselectedClientId);
  }, [preselectedClientId]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), 300);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, filterStatus, filterClientId, filterCaseType, filterCourt, filterCategory, filterDateFrom, filterDateTo, filterLawyer]);

  useEffect(() => {
    const p = new URLSearchParams();
    if (page > 1) p.set('page', String(page));
    if (debouncedSearch) p.set('search', debouncedSearch);
    if (filterStatus) p.set('status', filterStatus);
    if (filterClientId) p.set('client_id', filterClientId);
    if (filterCaseType) p.set('case_type', filterCaseType);
    if (filterCourt) p.set('court', filterCourt);
    if (filterCategory) p.set('category', filterCategory);
    if (filterDateFrom) p.set('date_from', filterDateFrom);
    if (filterDateTo) p.set('date_to', filterDateTo);
    if (filterLawyer) p.set('lawyer', filterLawyer);
    if (sortBy !== 'created_at') p.set('sort_by', sortBy);
    if (sortOrder !== 'desc') p.set('sort_order', sortOrder);
    if (groupBy) p.set('group_by', groupBy);
    setSearchParams(p, { replace: true });
  }, [page, debouncedSearch, filterStatus, filterClientId, filterCaseType, filterCourt, filterCategory, filterDateFrom, filterDateTo, filterLawyer, sortBy, sortOrder, groupBy, setSearchParams]);

  const { cases, totalCount, pageCount, loading: casesLoading, refetch: refetchCases } = useCasesPaginated({
    page,
    pageSize: PAGE_SIZE,
    search: debouncedSearch,
    statusFilter: filterStatus,
    clientId: filterClientId,
    caseType: filterCaseType,
    court: filterCourt,
    category: filterCategory,
    dateFrom: filterDateFrom,
    dateTo: filterDateTo,
    sortBy,
    sortOrder,
    assignedLawyerId: filterLawyer,
  });

  const { data: stats } = useCasesStats();
  const { clients, loading: clientsLoading } = useClients();
  const { savedFilters, createFilter, deleteFilter } = useCaseSavedFilters();

  const { data: teamData } = useQuery<{ members: TeamMember[] }>({
    queryKey: ['team_members', user?.id],
    queryFn: () => apiGet<{ members: TeamMember[] }>('/api/tasks/team-members'),
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
  });
  const teamMembers = teamData?.members ?? [];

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
      toast.success('تم حذف الملف والمستندات بنجاح');
    } catch {
      toast.error('خطأ في عملية الحذف');
    }
    setDeleteDialogOpen(false);
    setDeletingCase(null);
  };

  const handleCaseCreated = useCallback(() => {
    refetchCases();
    queryClient.invalidateQueries({ queryKey: ['cases_stats'] });
  }, [refetchCases, queryClient]);

  const handleDialogClose = (open: boolean) => {
    setDialogOpen(open);
    if (!open) setEditingCase(null);
  };

  const hasActiveFilters = !!(filterStatus || filterClientId || filterCaseType || filterCourt || filterCategory || filterDateFrom || filterDateTo || debouncedSearch || filterLawyer);

  const clearAllFilters = () => {
    setSearchInput('');
    setDebouncedSearch('');
    setFilterStatus('');
    setFilterClientId('');
    setFilterCaseType('');
    setFilterCourt('');
    setFilterCategory('');
    setFilterDateFrom('');
    setFilterDateTo('');
    setFilterLawyer('');
    setPage(1);
  };

  const applySort = (field: SortField) => {
    if (sortBy === field) {
      setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(field);
      setSortOrder('desc');
    }
    setPage(1);
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortBy !== field) return null;
    return sortOrder === 'asc'
      ? <SortAsc className="h-3 w-3 inline ml-1 text-primary" />
      : <SortDesc className="h-3 w-3 inline ml-1 text-primary" />;
  };

  const SortableHead = ({ field, children }: { field: SortField; children: React.ReactNode }) => (
    <TableHead
      className="cursor-pointer select-none hover:text-foreground transition-colors"
      onClick={() => applySort(field)}
    >
      <span className="flex items-center gap-1">
        {children}
        <SortIcon field={field} />
      </span>
    </TableHead>
  );

  const groupedCases = useMemo(() => {
    if (!groupBy) return null;
    const groups: Record<string, CaseRecord[]> = {};
    for (const c of cases) {
      let key: string;
      if (groupBy === 'status') key = c.status || 'unknown';
      else if (groupBy === 'court') key = c.court || 'غير محدد';
      else if (groupBy === 'case_type') key = c.case_type || 'غير محدد';
      else if (groupBy === 'case_category') key = c.case_category || 'غير مصنف';
      else key = 'unknown';
      if (!groups[key]) groups[key] = [];
      groups[key].push(c);
    }
    return groups;
  }, [cases, groupBy]);

  const toggleGroup = (key: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectCase = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    if (selectedIds.size === cases.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(cases.map(c => c.id)));
    }
  };

  const handleBulkConfirm = async () => {
    try {
      if (bulkAction === 'archive') {
        await Promise.all([...selectedIds].map(id => archiveMut.mutateAsync(id)));
        toast.success(`تمت أرشفة ${selectedIds.size} ملف`);
      } else if (bulkAction === 'status' && bulkStatusTarget) {
        await Promise.all(
          [...selectedIds].map(id => apiPut(`/api/crud/cases/${id}`, { status: bulkStatusTarget }))
        );
        await refetchCases();
        queryClient.invalidateQueries({ queryKey: ['cases_stats'] });
        toast.success(`تم تحديث حالة ${selectedIds.size} ملف`);
      } else if (bulkAction === 'assign_lawyer' && bulkLawyerTarget) {
        await Promise.all(
          [...selectedIds].map(id => apiPut(`/api/crud/cases/${id}`, { assigned_to: bulkLawyerTarget }))
        );
        await refetchCases();
        toast.success(`تم تعيين المحامي لـ ${selectedIds.size} ملف`);
      }
      setSelectedIds(new Set());
    } catch {
      toast.error('خطأ في تنفيذ الإجراء الجماعي');
    }
    setBulkConfirmOpen(false);
    setBulkAction('');
    setBulkStatusTarget('');
    setBulkLawyerTarget('');
  };

  const getCurrentFiltersMap = (): Record<string, string> => ({
    status: filterStatus,
    caseType: filterCaseType,
    court: filterCourt,
    clientId: filterClientId,
    category: filterCategory,
    dateFrom: filterDateFrom,
    dateTo: filterDateTo,
    lawyer: filterLawyer,
  });

  const saveCurrentFilter = async () => {
    if (!saveFilterName.trim()) return;
    try {
      await createFilter({ name: saveFilterName.trim(), filters: getCurrentFiltersMap() });
      toast.success(`تم حفظ الفلتر "${saveFilterName.trim()}"`);
      setSaveFilterDialogOpen(false);
      setSaveFilterName('');
    } catch {
      toast.error('خطأ في حفظ الفلتر');
    }
  };

  const applySavedFilter = (f: Record<string, string>) => {
    setFilterStatus(f.status || '');
    setFilterCaseType(f.caseType || '');
    setFilterCourt(f.court || '');
    setFilterClientId(f.clientId || '');
    setFilterCategory(f.category || '');
    setFilterDateFrom(f.dateFrom || '');
    setFilterDateTo(f.dateTo || '');
    setFilterLawyer(f.lawyer || '');
    setPage(1);
  };

  const statusStats = [
    { key: 'active', label: 'نشط', color: 'text-emerald-600 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-400' },
    { key: 'pending', label: 'معلق', color: 'text-amber-600 bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800 dark:text-amber-400' },
    { key: 'appealed', label: 'استئناف', color: 'text-blue-600 bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-800 dark:text-blue-400' },
    { key: 'closed', label: 'مغلق', color: 'text-slate-500 bg-slate-50 border-slate-200 dark:bg-slate-800/40 dark:border-slate-700 dark:text-slate-400' },
  ];

  const groupByOptions: { value: GroupByField; label: string }[] = [
    { value: '', label: 'بدون تجميع' },
    { value: 'status', label: 'حسب الحالة' },
    { value: 'court', label: 'حسب المحكمة' },
    { value: 'case_type', label: 'حسب نوع القضية' },
    { value: 'case_category', label: 'حسب التصنيف' },
  ];

  const groupLabel = (key: string, field: GroupByField): string => {
    if (field === 'status') {
      const map: Record<string, string> = { active: 'نشط', pending: 'معلق', appealed: 'استئناف', closed: 'مغلق', archived: 'مؤرشف' };
      return map[key] || key;
    }
    return key;
  };

  const caseTypeOptions = [
    'مدني', 'تجاري', 'إداري', 'جنائي', 'عائلي', 'عقاري', 'عمالي', 'أحوال شخصية',
  ];

  const categoryOptions = [
    { value: 'primary', label: 'أول درجة' },
    { value: 'notification', label: 'تبليغ' },
    { value: 'execution', label: 'تنفيذ' },
  ];

  const bulkActionLabel = () => {
    if (bulkAction === 'archive') return `أرشفة ${selectedIds.size} ملف`;
    if (bulkAction === 'status') {
      const labels: Record<string, string> = { active: 'نشط', pending: 'معلق', appealed: 'استئناف', closed: 'مغلق' };
      return `تغيير حالة ${selectedIds.size} ملف إلى "${labels[bulkStatusTarget] || bulkStatusTarget}"`;
    }
    if (bulkAction === 'assign_lawyer') {
      const m = teamMembers.find(t => t.user_id === bulkLawyerTarget);
      return `تعيين ${m?.full_name || 'محامٍ'} لـ ${selectedIds.size} ملف`;
    }
    return '';
  };

  return (
    <div className="space-y-4 md:space-y-5">

      <PageHeader
        title="الملفات النشطة"
        subtitle={`${totalCount} ملف`}
        icon={<Gavel className="h-4 w-4" />}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setImportDialogOpen(true)} className="gap-1.5 h-8 text-xs">
              <Download className="h-3.5 w-3.5" /> استيراد
            </Button>
            <Button size="sm" onClick={openNew} className="gap-1.5 h-8 text-xs shadow-sm shadow-primary/20">
              <Plus className="h-3.5 w-3.5" /> ملف جديد
            </Button>
          </>
        }
      />

      {/* شريط الإحصائيات */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {statusStats.map(({ key, label, color }) => (
          <button
            key={key}
            onClick={() => setFilterStatus(filterStatus === key ? '' : key)}
            className={cn(
              'flex flex-col items-center justify-center p-3 rounded-xl border text-center transition-all duration-150 cursor-pointer',
              color,
              filterStatus === key ? 'ring-2 ring-offset-1 ring-current scale-[1.02]' : 'hover:scale-[1.01] hover:shadow-sm'
            )}
          >
            <span className="text-xl font-bold tabular-nums">
              {stats ? stats[key as keyof typeof stats] : <Loader2 className="h-4 w-4 animate-spin mx-auto" />}
            </span>
            <span className="text-[11px] font-medium mt-0.5">{label}</span>
          </button>
        ))}
      </div>

      {/* شريط البحث والفلاتر الأساسية */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="بحث بالعنوان أو رقم الملف أو الموكل..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9 h-9 text-sm"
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
            searchPlaceholder="بحث بالاسم..."
            triggerClassName="w-full sm:w-[180px] h-9 text-sm"
          />
          <Button
            variant={advancedOpen ? 'default' : 'outline'}
            size="sm"
            className="h-9 gap-1.5 text-xs shrink-0"
            onClick={() => setAdvancedOpen(v => !v)}
          >
            <Filter className="h-3.5 w-3.5" />
            فلاتر متقدمة
            {hasActiveFilters && <span className="h-1.5 w-1.5 rounded-full bg-current shrink-0" />}
          </Button>
        </div>

        {/* لوحة الفلاتر المتقدمة القابلة للطي */}
        <Collapsible open={advancedOpen} onOpenChange={setAdvancedOpen}>
          <CollapsibleContent>
            <div className="border rounded-xl p-3 bg-muted/20 space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">الحالة</Label>
                  <Select value={filterStatus || 'all'} onValueChange={v => setFilterStatus(v === 'all' ? '' : v)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="كل الحالات" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">كل الحالات</SelectItem>
                      <SelectItem value="active">نشط</SelectItem>
                      <SelectItem value="pending">معلق</SelectItem>
                      <SelectItem value="appealed">استئناف</SelectItem>
                      <SelectItem value="closed">مغلق</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">نوع القضية</Label>
                  <Select value={filterCaseType || 'all'} onValueChange={v => setFilterCaseType(v === 'all' ? '' : v)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="كل الأنواع" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">كل الأنواع</SelectItem>
                      {caseTypeOptions.map(t => (
                        <SelectItem key={t} value={t}>{t}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">التصنيف</Label>
                  <Select value={filterCategory || 'all'} onValueChange={v => setFilterCategory(v === 'all' ? '' : v)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="كل التصنيفات" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">كل التصنيفات</SelectItem>
                      {categoryOptions.map(o => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">المحامي المكلف</Label>
                  <Select value={filterLawyer || 'all'} onValueChange={v => setFilterLawyer(v === 'all' ? '' : v)}>
                    <SelectTrigger className="h-8 text-xs">
                      <SelectValue placeholder="كل المحامين" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">كل المحامين</SelectItem>
                      {teamMembers.map(m => (
                        <SelectItem key={m.user_id} value={m.user_id}>{m.full_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">المحكمة</Label>
                  <Input
                    className="h-8 text-xs"
                    placeholder="اسم المحكمة..."
                    value={filterCourt}
                    onChange={e => setFilterCourt(e.target.value)}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">من تاريخ</Label>
                  <Input
                    type="date"
                    className="h-8 text-xs"
                    value={filterDateFrom}
                    onChange={e => setFilterDateFrom(e.target.value)}
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">إلى تاريخ</Label>
                  <Input
                    type="date"
                    className="h-8 text-xs"
                    value={filterDateTo}
                    onChange={e => setFilterDateTo(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  {hasActiveFilters && (
                    <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs text-muted-foreground" onClick={clearAllFilters}>
                      <RotateCcw className="h-3 w-3" /> مسح الكل
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" onClick={() => setSaveFilterDialogOpen(true)}>
                    <BookmarkPlus className="h-3 w-3" /> حفظ الفلتر
                  </Button>
                </div>

                {savedFilters.length > 0 && (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="sm" className="h-7 gap-1 text-xs">
                        <Bookmark className="h-3 w-3" /> الفلاتر المحفوظة
                        <Badge variant="secondary" className="h-4 px-1 text-[10px]">{savedFilters.length}</Badge>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      {savedFilters.map(sf => (
                        <div key={sf.id} className="flex items-center gap-1 px-1">
                          <DropdownMenuItem className="flex-1 text-xs" onClick={() => applySavedFilter(sf.filters)}>
                            {sf.name}
                          </DropdownMenuItem>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
                            onClick={(e) => { e.stopPropagation(); deleteFilter(sf.id).catch(() => toast.error('خطأ في حذف الفلتر')); }}
                          >
                            <X className="h-3 w-3" />
                          </Button>
                        </div>
                      ))}
                    </DropdownMenuContent>
                  </DropdownMenu>
                )}
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>

        {/* شريط التجميع والإجراءات الجماعية */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">تجميع حسب:</span>
            <Select value={groupBy || 'none'} onValueChange={v => setGroupBy(v === 'none' ? '' : v as GroupByField)}>
              <SelectTrigger className="h-7 text-xs w-[140px] border-dashed">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">بدون تجميع</SelectItem>
                {groupByOptions.filter(o => o.value !== '').map(o => (
                  <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {selectedIds.size > 0 && (
            <div className="flex items-center gap-1.5 ms-auto">
              <Badge variant="secondary" className="h-6 px-2 text-xs">
                {selectedIds.size} محدد
              </Badge>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-7 text-xs gap-1">
                    <CheckSquare className="h-3.5 w-3.5" /> إجراءات جماعية
                    <ChevronDown className="h-3 w-3" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger className="text-xs gap-2">
                      <Scale className="h-3.5 w-3.5" /> تغيير الحالة
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent>
                      {[
                        { value: 'active', label: 'نشط' },
                        { value: 'pending', label: 'معلق' },
                        { value: 'appealed', label: 'استئناف' },
                        { value: 'closed', label: 'مغلق' },
                      ].map(s => (
                        <DropdownMenuItem
                          key={s.value}
                          className="text-xs"
                          onClick={() => { setBulkStatusTarget(s.value); setBulkAction('status'); setBulkConfirmOpen(true); }}
                        >
                          {s.label}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                  {teamMembers.length > 0 && (
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger className="text-xs gap-2">
                        <Users className="h-3.5 w-3.5" /> تعيين محامٍ
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        {teamMembers.map(m => (
                          <DropdownMenuItem
                            key={m.user_id}
                            className="text-xs"
                            onClick={() => { setBulkLawyerTarget(m.user_id); setBulkAction('assign_lawyer'); setBulkConfirmOpen(true); }}
                          >
                            {m.full_name}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-xs gap-2"
                    onClick={() => { setBulkAction('archive'); setBulkConfirmOpen(true); }}
                  >
                    <Archive className="h-3.5 w-3.5" /> أرشفة المحددة
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-xs gap-2 text-muted-foreground" onClick={() => setSelectedIds(new Set())}>
                    <X className="h-3.5 w-3.5" /> إلغاء التحديد
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          )}
        </div>
      </div>

      {/* Mobile cards */}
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
              <p className="text-xs text-muted-foreground/60 mt-1">أنشئ ملفك الأول أو غير الفلاتر</p>
            </div>
            <Button size="sm" variant="outline" onClick={openNew} className="gap-1.5 h-8 text-xs">
              <Plus className="h-3.5 w-3.5" /> إنشاء ملف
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
              const isSelected = selectedIds.has(c.id);

              return (
                <div
                  key={c.id}
                  dir="ltr"
                  className={cn(
                    "group relative rounded-xl border bg-card shadow-sm overflow-hidden cursor-pointer",
                    "border-l-4 transition-all duration-200",
                    "hover:shadow-md hover:-translate-y-[1px] active:translate-y-0",
                    accentClass,
                    isSelected && 'ring-2 ring-primary/30'
                  )}
                  onClick={() => navigate(`/dashboard/cases/${c.id}`)}
                >
                  <div className="flex items-center justify-between px-3 pt-2.5 pb-2 border-b border-border/40 bg-muted/20">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div onClick={e => { e.stopPropagation(); toggleSelectCase(c.id); }}>
                        <Checkbox checked={isSelected} className="h-3.5 w-3.5" />
                      </div>
                      <Scale className="h-3 w-3 text-muted-foreground shrink-0" />
                      {caseNum ? (
                        <span className="text-xs font-mono font-semibold text-foreground tracking-wider case-number-ltr">{caseNum}</span>
                      ) : (
                        <span className="text-xs text-muted-foreground italic">بدون رقم</span>
                      )}
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0" onClick={e => e.stopPropagation()}>
                      {needsPartyAssign(c) && (
                        <Button size="sm" variant="ghost" className="h-7 w-7 p-0 rounded-lg text-primary hover:bg-primary/10" onClick={(e) => openAssignParties(e, c)}>
                          <UserPlus className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 rounded-lg hover:bg-muted" onClick={(e) => { e.stopPropagation(); openEdit(c); }}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button size="sm" variant="ghost" className="h-7 w-7 p-0 rounded-lg text-destructive hover:bg-destructive/10" onClick={(e) => { e.stopPropagation(); openDelete(c); }}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                      <ChevronLeft className="h-4 w-4 text-muted-foreground/40 group-hover:text-muted-foreground transition-colors mr-0.5" />
                    </div>
                  </div>

                  <div className="px-3 py-2.5 space-y-1.5">
                    <div className="flex items-start gap-1.5">
                      <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 rounded px-1 py-0.5 shrink-0 mt-0.5 leading-tight">للـ</span>
                      <p className="text-sm font-bold text-foreground leading-snug">{clientName}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 h-px bg-border/60" />
                      <span className="text-[9px] font-bold text-rose-500 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 rounded px-1.5 py-0.5 leading-tight shrink-0">ضد</span>
                      <div className="flex-1 h-px bg-border/60" />
                    </div>
                    <p className="text-xs text-muted-foreground leading-snug truncate pl-1">{opposing}</p>
                  </div>

                  <div className="flex items-center gap-2 px-3 pb-2.5 flex-wrap">
                    <StatusBadge status={c.status} />
                    {c.case_type && <Badge variant="secondary" className="text-[10px] h-5 px-1.5">{c.case_type}</Badge>}
                    {isPendingScrape(c) && (
                      <Badge variant="outline" className="text-[10px] h-5 px-1.5 gap-1 border-amber-300 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20">
                        <Loader2 className="h-2.5 w-2.5 animate-spin" /> مزامنة
                      </Badge>
                    )}
                    {isSyncFailed(c) && (
                      <Badge variant="outline" className="text-[10px] h-5 px-1.5 gap-1 border-red-300 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20">
                        <AlertCircle className="h-2.5 w-2.5" /> فشل المزامنة
                      </Badge>
                    )}
                    {c.court && (
                      <div className="flex items-center gap-1 text-[10px] text-muted-foreground ms-auto">
                        <MapPin className="h-2.5 w-2.5 shrink-0" />
                        <span className="truncate max-w-[130px]">{c.court}</span>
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

      {/* Desktop table */}
      <Card className="hidden md:block">
        <CardContent className="p-0">
          <div className="overflow-x-auto touch-pan-x">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-8">
                    <Checkbox
                      checked={cases.length > 0 && selectedIds.size === cases.length}
                      onCheckedChange={selectAll}
                      className="h-3.5 w-3.5"
                    />
                  </TableHead>
                  <SortableHead field="title">العنوان</SortableHead>
                  <TableHead>الموكل</TableHead>
                  <TableHead>الخصم</TableHead>
                  <TableHead>النوع</TableHead>
                  <SortableHead field="court">المحكمة</SortableHead>
                  <SortableHead field="case_number">رقم الملف</SortableHead>
                  <SortableHead field="status">الحالة</SortableHead>
                  <SortableHead field="created_at">التاريخ</SortableHead>
                  <TableHead className="w-24">الإجراءات</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  [...Array(5)].map((_, i) => (
                    <TableRow key={i}>
                      {[...Array(10)].map((_, j) => (
                        <TableCell key={j}><Skeleton className="h-4 w-full rounded" /></TableCell>
                      ))}
                    </TableRow>
                  ))
                ) : cases.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="text-center py-8 text-muted-foreground">
                      لا توجد ملفات
                    </TableCell>
                  </TableRow>
                ) : groupedCases ? (
                  Object.entries(groupedCases).map(([groupKey, groupCases]) => (
                    <>
                      <TableRow
                        key={`group-${groupKey}`}
                        className="bg-muted/40 cursor-pointer hover:bg-muted/60"
                        onClick={() => toggleGroup(groupKey)}
                      >
                        <TableCell colSpan={10} className="py-2 font-medium text-sm">
                          <div className="flex items-center gap-2">
                            {expandedGroups.has(groupKey) ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                            <span>{groupLabel(groupKey, groupBy)}</span>
                            <Badge variant="secondary" className="text-[10px] h-4 px-1.5">{groupCases.length}</Badge>
                          </div>
                        </TableCell>
                      </TableRow>
                      {expandedGroups.has(groupKey) && groupCases.map(c => renderCaseRow(c))}
                    </>
                  ))
                ) : (
                  cases.map(c => renderCaseRow(c))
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

      {/* Dialogs */}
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
            <AlertDialogTitle>حذف الملف</AlertDialogTitle>
            <AlertDialogDescription>سيتم حذف هذا الملف وجميع مستنداته نهائياً. هل أنت متأكد؟</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">حذف</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={bulkConfirmOpen} onOpenChange={setBulkConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>تأكيد الإجراء الجماعي</AlertDialogTitle>
            <AlertDialogDescription>{bulkActionLabel()}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkConfirm}>تأكيد</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={saveFilterDialogOpen} onOpenChange={setSaveFilterDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>حفظ الفلتر الحالي</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <Input
              placeholder="مثال: ملفاتي هذا الشهر..."
              value={saveFilterName}
              onChange={e => setSaveFilterName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && saveCurrentFilter()}
            />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setSaveFilterDialogOpen(false)}>إلغاء</Button>
            <Button onClick={saveCurrentFilter} disabled={!saveFilterName.trim()}>
              <BookmarkPlus className="h-3.5 w-3.5 mr-1.5" /> حفظ
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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

  function renderCaseRow(c: CaseRecord) {
    const isSelected = selectedIds.has(c.id);
    return (
      <TableRow
        key={c.id}
        className={cn('cursor-pointer hover:bg-muted/50', isSelected && 'bg-primary/5')}
        onClick={() => navigate(`/dashboard/cases/${c.id}`)}
      >
        <TableCell onClick={e => e.stopPropagation()}>
          <Checkbox
            checked={isSelected}
            onCheckedChange={() => toggleSelectCase(c.id)}
            className="h-3.5 w-3.5"
          />
        </TableCell>
        <TableCell className="font-medium max-w-[200px] truncate">{c.title}</TableCell>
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
                <Loader2 className="h-2.5 w-2.5 animate-spin" /> مزامنة
              </Badge>
            )}
            {isSyncFailed(c) && (
              <Badge variant="outline" className="text-[10px] px-1.5 gap-1 border-red-300 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20">
                <AlertCircle className="h-2.5 w-2.5" /> فشل المزامنة
              </Badge>
            )}
          </div>
        </TableCell>
        <TableCell>{formatDateShort(c.created_at)}</TableCell>
        <TableCell>
          <div className="flex gap-1" onClick={e => e.stopPropagation()}>
            {needsPartyAssign(c) && (
              <Button variant="ghost" size="icon" className="h-8 w-8 text-primary hover:bg-primary/10" title="تعيين الأطراف" onClick={(e) => openAssignParties(e, c)}>
                <UserPlus className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => openEdit(c)}>
              <Pencil className="h-4 w-4" />
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="gap-2">
                    <Gavel className="h-3.5 w-3.5" /> تصنيف الملف
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuItem onClick={() => setCategoryMut.mutate({ caseId: c.id, category: 'primary' })}>أول درجة</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setCategoryMut.mutate({ caseId: c.id, category: 'notification' })}>تبليغ</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setCategoryMut.mutate({ caseId: c.id, category: 'execution' })}>تنفيذ</DropdownMenuItem>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
                <DropdownMenuItem className="gap-2" onClick={() => archiveMut.mutate(c.id)}>
                  <Archive className="h-3.5 w-3.5" /> أرشفة الملف
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="gap-2 text-destructive focus:text-destructive" onClick={() => openDelete(c)}>
                  <Trash2 className="h-3.5 w-3.5" /> حذف الملف
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </TableCell>
      </TableRow>
    );
  }
};

export default Cases;
