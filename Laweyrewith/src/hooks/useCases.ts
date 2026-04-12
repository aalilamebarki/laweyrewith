import { useCallback } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost, apiDelete } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

export interface CaseRecord {
  id: string;
  title: string;
  case_number: string | null;
  case_type: string | null;
  court: string | null;
  court_level: string;
  status: string;
  description: string | null;
  client_id: string | null;
  assigned_to: string | null;
  opposing_party: string | null;
  opposing_party_address: string | null;
  opposing_party_phone: string | null;
  created_at: string;
  updated_at: string;
  last_synced_at: string | null;
  last_sync_result: Record<string, unknown> | null;
  mahakim_status: string | null;
  mahakim_judge: string | null;
  mahakim_department: string | null;
  mahakim_national_number: string | null;
  case_category: string | null;
  joined_to_case_id: string | null;
  joined_cases_count?: number;
  clients?: { full_name: string } | null;
}

interface UseCasesOptions {
  status?: string;
  withClients?: boolean;
}

export const useCases = (options: UseCasesOptions = {}) => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;
  const queryKey = ['cases', options.status || 'all', options.withClients !== false, userId];

  const { data: cases = [], isLoading: loading, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!userId) return [];
      let path = '/api/crud/cases';
      const params = new URLSearchParams();
      if (options.status) params.set('status', options.status);
      const qs = params.toString();
      if (qs) path += `?${qs}`;
      const res = await apiGet<{ data: CaseRecord[] }>(path);
      return res.data || [];
    },
    enabled: !!userId,
  });

  const setCases = useCallback((updater: CaseRecord[] | ((prev: CaseRecord[]) => CaseRecord[])) => {
    queryClient.setQueryData(queryKey, (prev: CaseRecord[] | undefined) => {
      if (typeof updater === 'function') return updater(prev || []);
      return updater;
    });
  }, [queryClient, queryKey]);

  return { cases, setCases, loading, refetch };
};

export interface UseCasesPaginatedOptions {
  page: number;
  pageSize: number;
  search?: string;
  statusFilter?: string;
  clientId?: string;
  caseType?: string;
  court?: string;
  courtIsNull?: boolean;
  category?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  assignedLawyerId?: string;
}

export interface CasesPaginatedResult {
  cases: CaseRecord[];
  totalCount: number;
  pageCount: number;
  loading: boolean;
  refetch: () => void;
}

export const useCasesPaginated = (options: UseCasesPaginatedOptions): CasesPaginatedResult => {
  const { user } = useAuth();
  const userId = user?.id;

  const {
    page, pageSize, search = '', statusFilter = '', clientId = '',
    caseType = '', court = '', courtIsNull = false, category = '',
    dateFrom = '', dateTo = '', sortBy = 'created_at', sortOrder = 'desc',
    assignedLawyerId = '',
  } = options;

  const queryKey = [
    'cases_paginated', userId, page, pageSize, search, statusFilter, clientId,
    caseType, court, courtIsNull, category, dateFrom, dateTo, sortBy, sortOrder, assignedLawyerId,
  ] as const;

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!userId) return { cases: [] as CaseRecord[], totalCount: 0 };

      const params = new URLSearchParams();
      params.set('count', 'exact');
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));
      if (search) params.set('search', search);
      if (statusFilter) params.set('status', statusFilter);
      if (clientId) params.set('client_id', clientId);
      if (caseType) params.set('case_type', caseType);
      if (courtIsNull) params.set('court_is_null', 'true');
      else if (court) params.set('court', court);
      if (category) params.set('category', category);
      if (dateFrom) params.set('date_from', dateFrom);
      if (dateTo) params.set('date_to', dateTo);
      if (sortBy) params.set('sort_by', sortBy);
      if (sortOrder) params.set('sort_order', sortOrder);
      if (assignedLawyerId) params.set('assigned_lawyer_id', assignedLawyerId);

      const res = await apiGet<{ data: CaseRecord[]; totalCount: number }>(
        `/api/crud/cases?${params.toString()}`
      );

      return {
        cases: res.data || [],
        totalCount: res.totalCount ?? 0,
      };
    },
    enabled: !!userId,
    placeholderData: (prev) => prev,
  });

  const totalCount = data?.totalCount ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    cases: data?.cases ?? [],
    totalCount,
    pageCount,
    loading,
    refetch,
  };
};

export interface CasesStats {
  active: number;
  pending: number;
  appealed: number;
  closed: number;
}

export const useCasesStats = () => {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery<CasesStats>({
    queryKey: ['cases_stats', userId],
    queryFn: async () => {
      if (!userId) return { active: 0, pending: 0, appealed: 0, closed: 0 };
      return apiGet<CasesStats>('/api/crud/cases/stats');
    },
    enabled: !!userId,
    staleTime: 30_000,
  });
};

export interface CourtTypeBreakdown {
  case_type: string;
  count: number;
}

export interface CourtSummary {
  court: string | null;
  case_count: number;
  next_session_date: string | null;
  type_breakdown: CourtTypeBreakdown[];
}

export interface CourtByCourtResult {
  courts: CourtSummary[];
  totalActive: number;
  showTypes: boolean;
}

export const useCasesByCourt = () => {
  const { user } = useAuth();
  const userId = user?.id;

  return useQuery<CourtByCourtResult>({
    queryKey: ['cases_by_court', userId],
    queryFn: async () => {
      if (!userId) return { courts: [], totalActive: 0, showTypes: false };
      const res = await apiGet<{ data: CourtSummary[]; total_active: number; show_types: boolean }>('/api/crud/cases/by-court');
      return {
        courts: res.data || [],
        totalActive: res.total_active || 0,
        showTypes: res.show_types || false,
      };
    },
    enabled: !!userId,
    staleTime: 30_000,
    retry: 2,
    retryDelay: 1000,
  });
};

export interface SavedFilterRecord {
  id: string;
  name: string;
  filters: Record<string, string>;
  created_at: string;
}

export const useCaseSavedFilters = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const qc = useQueryClient();

  const query = useQuery<SavedFilterRecord[]>({
    queryKey: ['case_saved_filters', userId],
    queryFn: async () => {
      if (!userId) return [];
      const res = await apiGet<{ data: SavedFilterRecord[] }>('/api/crud/cases/saved-filters');
      return res.data || [];
    },
    enabled: !!userId,
  });

  const createMut = useMutation({
    mutationFn: (payload: { name: string; filters: Record<string, string> }) =>
      apiPost<{ data: SavedFilterRecord }>('/api/crud/cases/saved-filters', payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['case_saved_filters'] }),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/crud/cases/saved-filters/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['case_saved_filters'] }),
  });

  return {
    savedFilters: query.data ?? [],
    loading: query.isLoading,
    createFilter: createMut.mutateAsync,
    deleteFilter: deleteMut.mutateAsync,
  };
};
