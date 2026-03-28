/**
 * هوك جلب الملفات (القضايا) مع التخزين المؤقت عبر react-query
 * Uses react-query for instant cache-based navigation
 */

import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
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
  const selectQuery = options.withClients !== false ? '*, clients(full_name)' : '*';
  const queryKey = ['cases', options.status || 'all', options.withClients !== false, userId];

  const { data: cases = [], isLoading: loading, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!userId) return [];
      let query = supabase.from('cases').select(selectQuery);
      if (options.status) query = query.eq('status', options.status);
      query = query.order('created_at', { ascending: false });
      const { data } = await query;
      return (data || []) as unknown as CaseRecord[];
    },
    enabled: !!userId,
  });

  // Realtime — update cache directly
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`cases_realtime_${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cases', filter: `assigned_to=eq.${userId}` }, () => {
        queryClient.invalidateQueries({ queryKey: ['cases'] });
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [queryClient, userId]);

  const setCases = useCallback((updater: CaseRecord[] | ((prev: CaseRecord[]) => CaseRecord[])) => {
    queryClient.setQueryData(queryKey, (prev: CaseRecord[] | undefined) => {
      if (typeof updater === 'function') return updater(prev || []);
      return updater;
    });
  }, [queryClient, queryKey]);

  return { cases, setCases, loading, refetch };
};

/* ─────────────────────────────────────────
   Paginated variant — server-side search
   ───────────────────────────────────────── */

export interface UseCasesPaginatedOptions {
  page: number;
  pageSize: number;
  search?: string;
  statusFilter?: string;
  clientId?: string;
}

export interface CasesPaginatedResult {
  cases: CaseRecord[];
  totalCount: number;
  pageCount: number;
  loading: boolean;
  refetch: () => void;
}

export const useCasesPaginated = (options: UseCasesPaginatedOptions): CasesPaginatedResult => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  const { page, pageSize, search = '', statusFilter = '', clientId = '' } = options;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const queryKey = ['cases_paginated', userId, page, pageSize, search, statusFilter, clientId] as const;

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!userId) return { cases: [] as CaseRecord[], totalCount: 0 };

      let query = supabase
        .from('cases')
        .select('*, clients(full_name)', { count: 'exact' });

      if (search) {
        query = query.or(`title.ilike.%${search}%,case_number.ilike.%${search}%`);
      }
      if (statusFilter) query = query.eq('status', statusFilter);
      if (clientId) query = query.eq('client_id', clientId);

      const { data: rows, count, error } = await query
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) throw error;

      return {
        cases: (rows || []) as unknown as CaseRecord[],
        totalCount: count ?? 0,
      };
    },
    enabled: !!userId,
    placeholderData: (prev) => prev,
  });

  // Realtime — invalidate all paginated pages on any case change
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`cases_paginated_rt_${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'cases', filter: `assigned_to=eq.${userId}` }, () => {
        queryClient.invalidateQueries({ queryKey: ['cases_paginated', userId] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient, userId]);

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
