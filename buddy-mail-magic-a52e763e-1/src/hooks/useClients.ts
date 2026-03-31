import { useCallback } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

export interface ClientRecord {
  id: string;
  full_name: string;
  full_name_fr: string | null;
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
      const res = await apiGet<{ data: ClientRecord[] }>('/api/crud/clients');
      return res.data || [];
    },
    enabled: !!userId,
  });

  const setClients = useCallback((updater: ClientRecord[] | ((prev: ClientRecord[]) => ClientRecord[])) => {
    queryClient.setQueryData(['clients', userId], (prev: ClientRecord[] | undefined) => {
      if (typeof updater === 'function') return updater(prev || []);
      return updater;
    });
  }, [queryClient, userId]);

  return { clients, setClients, loading, refetch };
};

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
  const { user } = useAuth();
  const userId = user?.id;

  const { page, pageSize, search = '' } = options;

  const queryKey = ['clients_paginated', userId, page, pageSize, search] as const;

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!userId) return { clients: [] as ClientRecord[], totalCount: 0 };

      const params = new URLSearchParams();
      params.set('count', 'exact');
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));
      if (search) params.set('search', search);

      const res = await apiGet<{ data: ClientRecord[]; totalCount: number }>(
        `/api/crud/clients?${params.toString()}`
      );

      return {
        clients: res.data || [],
        totalCount: res.totalCount ?? 0,
      };
    },
    enabled: !!userId,
    placeholderData: (prev) => prev,
  });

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
