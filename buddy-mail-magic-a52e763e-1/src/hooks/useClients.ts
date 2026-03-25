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
        .or(`user_id.eq.${userId},user_id.is.null`)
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
