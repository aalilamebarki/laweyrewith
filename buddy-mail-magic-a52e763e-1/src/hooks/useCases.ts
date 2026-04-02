import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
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
  category?: string;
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

  const { page, pageSize, search = '', statusFilter = '', clientId = '', category = '' } = options;

  const queryKey = ['cases_paginated', userId, page, pageSize, search, statusFilter, clientId, category] as const;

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
      if (category && category !== 'all') params.set('category', category);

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
