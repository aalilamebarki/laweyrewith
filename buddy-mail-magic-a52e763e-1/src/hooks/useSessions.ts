/**
 * هوك جلب الجلسات مع التخزين المؤقت عبر react-query
 */

import { useCallback, useEffect, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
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

const SELECT_QUERY = '*, cases(title, case_number, court, opposing_party, clients(full_name))';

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
      const { data } = await supabase
        .from('court_sessions')
        .select(SELECT_QUERY)
        .order('session_date', { ascending: true });
      return (data || []) as SessionRecord[];
    },
    enabled: !!userId && enabled,
  });

  // Realtime — patch cache instantly so the table updates without page refresh
  useEffect(() => {
    if (!userId) return;

    const upsertSession = async (sessionId: string) => {
      const { data } = await supabase
        .from('court_sessions')
        .select(SELECT_QUERY)
        .eq('id', sessionId)
        .eq('user_id', userId)
        .maybeSingle();

      if (!data) return;

      queryClient.setQueryData(['court_sessions', userId], (prev: SessionRecord[] | undefined) => {
        const next = (prev || []).filter(session => session.id !== sessionId);
        next.push(data as SessionRecord);
        return next.sort((a, b) => {
          const dateCompare = a.session_date.localeCompare(b.session_date);
          if (dateCompare !== 0) return dateCompare;
          return (a.session_time || '').localeCompare(b.session_time || '');
        });
      });
    };

    const removeSession = (sessionId: string) => {
      queryClient.setQueryData(['court_sessions', userId], (prev: SessionRecord[] | undefined) =>
        (prev || []).filter(session => session.id !== sessionId)
      );
    };

    const channel = supabase
      .channel(`court_sessions_realtime_${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'court_sessions', filter: `user_id=eq.${userId}` }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const deletedId = (payload.old as { id?: string } | null)?.id;
          if (deletedId) removeSession(deletedId);
          return;
        }

        const changedId = (payload.new as { id?: string } | null)?.id;
        if (changedId) void upsertSession(changedId);
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [queryClient, userId]);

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

/* ─────────────────────────────────────────
   Paginated variant — server-side search
   ───────────────────────────────────────── */

export interface UseSessionsPaginatedOptions {
  page: number;
  pageSize: number;
  search?: string;
  dateFilter?: string;
}

export interface SessionsPaginatedResult {
  sessions: SessionRecord[];
  totalCount: number;
  pageCount: number;
  loading: boolean;
  refetch: () => void;
}

export const useSessionsPaginated = (options: UseSessionsPaginatedOptions): SessionsPaginatedResult => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  const { page, pageSize, search = '', dateFilter = '' } = options;
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const queryKey = ['sessions_paginated', userId, page, pageSize, search, dateFilter] as const;

  const { data, isLoading: loading, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      if (!userId) return { sessions: [] as SessionRecord[], totalCount: 0 };

      let query = supabase
        .from('court_sessions')
        .select(SELECT_QUERY, { count: 'exact' })
        .eq('user_id', userId);

      if (search) {
        // Step 1: find case IDs whose title or court matches the search term — scoped to current user
        const { data: matchingCases } = await supabase
          .from('cases')
          .select('id')
          .eq('assigned_to', userId)
          .or(`title.ilike.%${search}%,court.ilike.%${search}%`);

        const caseIds = (matchingCases || []).map((c: { id: string }) => c.id);

        // Step 2: OR across base-table columns + matched case IDs
        let orParts = `required_action.ilike.%${search}%,court_room.ilike.%${search}%`;
        if (caseIds.length > 0) {
          orParts += `,case_id.in.(${caseIds.join(',')})`;
        }
        query = query.or(orParts);
      }
      if (dateFilter) {
        query = query.eq('session_date', dateFilter);
      }

      const { data: rows, count, error } = await query
        .order('session_date', { ascending: true })
        .order('session_time', { ascending: true, nullsFirst: true })
        .range(from, to);

      if (error) throw error;

      return {
        sessions: (rows || []) as SessionRecord[],
        totalCount: count ?? 0,
      };
    },
    enabled: !!userId,
    placeholderData: (prev) => prev,
  });

  // Realtime — invalidate all paginated session queries on change
  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`sessions_paginated_rt_${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'court_sessions', filter: `user_id=eq.${userId}` }, () => {
        queryClient.invalidateQueries({ queryKey: ['sessions_paginated', userId] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [queryClient, userId]);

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
