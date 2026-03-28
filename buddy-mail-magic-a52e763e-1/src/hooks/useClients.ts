/**
 * هوك جلب الموكلين مع التخزين المؤقت عبر react-query
 */

import { useCallback, useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

export interface ClientRecord {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  cin: string | null;
  notes: string | null;
  user_id: string | null;
  created_at: string;
  updated_at: string;
}

export const useClients = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  const { data: clients = [], isLoading: loading, refetch } = useQuery({
    queryKey: ['clients', userId],
    queryFn: async () => {
      if (!userId) return [];
      const { data } = await supabase
        .from('clients')
        .select('*')
        .order('full_name');
      return (data || []) as ClientRecord[];
    },
    enabled: !!userId,
  });

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`clients_realtime_${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clients', filter: `user_id=eq.${userId}` }, () => {
        queryClient.invalidateQueries({ queryKey: ['clients'] });
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [queryClient, userId]);

  const setClients = useCallback((updater: ClientRecord[] | ((prev: ClientRecord[]) => ClientRecord[])) => {
    queryClient.setQueryData(['clients', userId], (prev: ClientRecord[] | undefined) => {
      if (typeof updater === 'function') return updater(prev || []);
      return updater;
    });
  }, [queryClient, userId]);

  return { clients, setClients, loading, refetch };
};

/* ─────────────────────────────────────────
   Paginated variant — server-side search
   ───────────────────────────────────────── */

export interface UseClientsPaginatedOptions {
  page: number;
  pageSize: number;
  search?: string;
}

export interface ClientsPaginatedResult {
  clients: ClientRecord[];
  totalCount: number;
  pageCount: number;
  loading: boolean;
  refetch: () => void;
}

export const useClientsPaginated = (options: UseClientsPaginatedOptions): ClientsPaginatedResult => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  const { page, pageSize, search = '' } = options;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const queryKey = ['clients_paginated', userId, page, pageSize, search] as const;

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!userId) return { clients: [] as ClientRecord[], totalCount: 0 };

      // Backfill orphan clients (rows with null user_id) so they show up in paginated views
      supabase
        .from('clients')
        .update({ user_id: userId })
        .is('user_id', null)
        .then(() => {/* best-effort backfill, silently ignored */});

      let query = supabase
        .from('clients')
        .select('*', { count: 'exact' })
        .eq('user_id', userId);

      if (search) {
        query = query.or(`full_name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`);
      }

      const { data: rows, count, error } = await query
        .order('created_at', { ascending: false })
        .range(from, to);

      if (error) throw error;

      return {
        clients: (rows || []) as ClientRecord[],
        totalCount: count ?? 0,
      };
    },
    enabled: !!userId,
    placeholderData: (prev) => prev,
  });

  // Realtime — invalidate all paginated client queries on change
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`clients_paginated_rt_${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'clients', filter: `user_id=eq.${userId}` }, () => {
        queryClient.invalidateQueries({ queryKey: ['clients_paginated', userId] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient, userId]);

  const totalCount = data?.totalCount ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    clients: data?.clients ?? [],
    totalCount,
    pageCount,
    loading,
    refetch,
  };
};
