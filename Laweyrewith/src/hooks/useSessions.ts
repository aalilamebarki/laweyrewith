import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { format } from 'date-fns';
import { useAuth } from '@/hooks/useAuth';

export interface SessionRecord {
  id: string;
  case_id: string;
  session_date: string;
  session_time: string | null;
  court_room: string | null;
  notes: string | null;
  required_action: string;
  status: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  cases?: {
    title: string;
    case_number: string | null;
    court: string | null;
    opposing_party: string | null;
    clients?: { full_name: string } | null;
  } | null;
}

interface UseSessionsOptions {
  enabled?: boolean;
}

export const useSessions = ({ enabled = true }: UseSessionsOptions = {}) => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  const { data: sessions = [], isLoading: loading, refetch } = useQuery({
    queryKey: ['court_sessions', userId],
    queryFn: async () => {
      if (!userId) return [];
      const res = await apiGet<{ data: SessionRecord[] }>('/api/crud/court-sessions');
      return res.data || [];
    },
    enabled: !!userId && enabled,
  });

  const setSessions = useCallback((updater: SessionRecord[] | ((prev: SessionRecord[]) => SessionRecord[])) => {
    queryClient.setQueryData(['court_sessions', userId], (prev: SessionRecord[] | undefined) => {
      if (typeof updater === 'function') return updater(prev || []);
      return updater;
    });
  }, [queryClient, userId]);

  const today = format(new Date(), 'yyyy-MM-dd');

  const upcomingSessions = useMemo(
    () => sessions.filter(s => s.session_date >= today),
    [sessions, today]
  );

  const pastSessions = useMemo(
    () => sessions.filter(s => s.session_date < today),
    [sessions, today]
  );

  const getNextSession = useCallback((caseId: string, afterDate: string): string | null => {
    const future = sessions
      .filter(s => s.case_id === caseId && s.session_date > afterDate)
      .sort((a, b) => a.session_date.localeCompare(b.session_date));
    return future.length > 0 ? future[0].session_date : null;
  }, [sessions]);

  return {
    sessions,
    setSessions,
    loading,
    upcomingSessions,
    pastSessions,
    getNextSession,
    refetch,
  };
};

export interface UseSessionsPaginatedOptions {
  page: number;
  pageSize: number;
  search?: string;
  dateFilter?: string;
  upcomingOnly?: boolean;
}

export interface SessionsPaginatedResult {
  sessions: SessionRecord[];
  totalCount: number;
  pageCount: number;
  loading: boolean;
  refetch: () => void;
}

export const useSessionsPaginated = (options: UseSessionsPaginatedOptions): SessionsPaginatedResult => {
  const { user } = useAuth();
  const userId = user?.id;

  const { page, pageSize, search = '', dateFilter = '', upcomingOnly = true } = options;

  const queryKey = ['sessions_paginated', userId, page, pageSize, search, dateFilter, upcomingOnly] as const;

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey,
    staleTime: 60 * 1000,
    refetchInterval: 2 * 60 * 1000,
    queryFn: async () => {
      if (!userId) return { sessions: [] as SessionRecord[], totalCount: 0 };

      const today = format(new Date(), 'yyyy-MM-dd');
      const params = new URLSearchParams();
      params.set('count', 'exact');
      params.set('page', String(page));
      params.set('pageSize', String(pageSize));
      if (search) params.set('search', search);
      if (dateFilter) {
        params.set('date', dateFilter);
      } else if (upcomingOnly) {
        params.set('from_date', today);
      }

      const res = await apiGet<{ data: SessionRecord[]; totalCount: number }>(
        `/api/crud/court-sessions?${params.toString()}`
      );

      return {
        sessions: res.data || [],
        totalCount: res.totalCount ?? 0,
      };
    },
    enabled: !!userId,
    placeholderData: (prev) => prev,
  });

  const totalCount = data?.totalCount ?? 0;
  const pageCount = Math.max(1, Math.ceil(totalCount / pageSize));

  return {
    sessions: data?.sessions ?? [],
    totalCount,
    pageCount,
    loading,
    refetch,
  };
};
