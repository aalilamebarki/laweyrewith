import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiPut } from '@/lib/api';
import { toast } from 'sonner';

export type CaseCategory = 'primary' | 'notification' | 'execution';

interface ArchiveCase {
  id: string;
  title: string;
  case_number: string | null;
  case_type: string | null;
  court: string | null;
  court_level: string;
  status: string;
  case_category: string | null;
  is_archived: boolean;
  archived_at: string | null;
  archive_ref: string | null;
  opposing_party: string | null;
  mahakim_judge: string | null;
  mahakim_registration_date: string | null;
  last_synced_at: string | null;
  created_at: string | null;
  clients: { full_name: string; phone: string | null } | null;
}

interface PaginatedResult {
  data: ArchiveCase[];
  totalCount: number;
}

export function useArchiveCases({
  category,
  search,
  page,
  pageSize = 25,
}: {
  category: CaseCategory;
  search: string;
  page: number;
  pageSize?: number;
}) {
  const { data, isLoading, refetch } = useQuery<PaginatedResult>({
    queryKey: ['archive_cases', category, search, page, pageSize],
    queryFn: () =>
      apiGet<PaginatedResult>(
        `/api/archive/cases?category=${category}&search=${encodeURIComponent(search)}&page=${page}&pageSize=${pageSize}`
      ),
    staleTime: 60_000,
  });

  return {
    cases: data?.data ?? [],
    totalCount: data?.totalCount ?? 0,
    pageCount: Math.ceil((data?.totalCount ?? 0) / pageSize),
    loading: isLoading,
    refetch,
  };
}

export function useCentralArchive({
  year,
  category,
  search,
  page,
  pageSize = 25,
}: {
  year: string;
  category: string;
  search: string;
  page: number;
  pageSize?: number;
}) {
  const params = new URLSearchParams();
  if (year) params.set('year', year);
  if (category) params.set('category', category);
  if (search) params.set('search', search);
  params.set('page', String(page));
  params.set('pageSize', String(pageSize));

  const { data, isLoading, refetch } = useQuery<PaginatedResult>({
    queryKey: ['central_archive', year, category, search, page, pageSize],
    queryFn: () => apiGet<PaginatedResult>(`/api/archive/central?${params.toString()}`),
    staleTime: 60_000,
  });

  return {
    cases: data?.data ?? [],
    totalCount: data?.totalCount ?? 0,
    pageCount: Math.ceil((data?.totalCount ?? 0) / pageSize),
    loading: isLoading,
    refetch,
  };
}

export function useArchiveYears() {
  return useQuery<number[]>({
    queryKey: ['archive_years'],
    queryFn: async () => {
      const res = await apiGet<{ years: number[] }>('/api/archive/years');
      return res.years ?? [];
    },
    staleTime: 5 * 60_000,
  });
}

export function useArchiveStats() {
  return useQuery<{
    primary_count: number;
    notification_count: number;
    execution_count: number;
    archived_count: number;
    uncategorized_count: number;
  }>({
    queryKey: ['archive_stats'],
    queryFn: () => apiGet('/api/archive/stats'),
    staleTime: 2 * 60_000,
  });
}

export function useArchiveCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (caseId: string) => {
      const res = await apiPost<{ archiveRef: string }>(`/api/archive/cases/${caseId}/archive`, {});
      return res;
    },
    onSuccess: (data) => {
      toast.success(`تمت الأرشفة — المرجع: ${data.archiveRef}`);
      qc.invalidateQueries({ queryKey: ['archive_cases'] });
      qc.invalidateQueries({ queryKey: ['central_archive'] });
      qc.invalidateQueries({ queryKey: ['archive_stats'] });
      qc.invalidateQueries({ queryKey: ['archive_years'] });
      qc.invalidateQueries({ queryKey: ['cases_paginated'] });
    },
    onError: () => toast.error('خطأ في عملية الأرشفة'),
  });
}

export function useUnarchiveCase() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (caseId: string) => {
      await apiPost(`/api/archive/cases/${caseId}/unarchive`, {});
    },
    onSuccess: () => {
      toast.success('تم إلغاء الأرشفة');
      qc.invalidateQueries({ queryKey: ['archive_cases'] });
      qc.invalidateQueries({ queryKey: ['central_archive'] });
      qc.invalidateQueries({ queryKey: ['archive_stats'] });
      qc.invalidateQueries({ queryKey: ['archive_years'] });
      qc.invalidateQueries({ queryKey: ['cases_paginated'] });
    },
    onError: () => toast.error('خطأ في إلغاء الأرشفة'),
  });
}

export function useSetCaseCategory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ caseId, category }: { caseId: string; category: CaseCategory }) => {
      await apiPut(`/api/archive/cases/${caseId}/category`, { category });
    },
    onSuccess: () => {
      toast.success('تم تحديث التصنيف');
      qc.invalidateQueries({ queryKey: ['archive_cases'] });
      qc.invalidateQueries({ queryKey: ['archive_stats'] });
    },
    onError: () => toast.error('خطأ في تحديث التصنيف'),
  });
}

export async function downloadArchiveExport(year?: string, category?: string) {
  const { getAuthToken } = await import('@/lib/authClient');
  const token = getAuthToken();
  const params = new URLSearchParams();
  if (year) params.set('year', year);
  if (category) params.set('category', category);

  const res = await fetch(`/api/archive/export?${params.toString()}`, {
    headers: { Authorization: `Bearer ${token ?? ''}` },
  });

  if (!res.ok) throw new Error('Export failed');

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `تقرير-الأرشيف${year ? `-${year}` : ''}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}
