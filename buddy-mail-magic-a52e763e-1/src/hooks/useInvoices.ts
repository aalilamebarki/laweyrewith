/**
 * هوك جلب الفواتير مع التخزين المؤقت عبر react-query
 */

import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

export interface InvoiceRecord {
  id: string;
  user_id: string;
  client_id: string | null;
  case_id: string | null;
  letterhead_id: string | null;
  fee_statement_id: string | null;
  invoice_number: string;
  amount: number;
  description: string | null;
  payment_method: string;
  signature_uuid: string;
  pdf_path: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  clients?: { full_name: string; full_name_fr?: string | null; cin?: string | null; phone?: string | null } | null;
  cases?: { title: string; case_number: string | null; case_type?: string | null } | null;
  letterheads?: {
    lawyer_name: string;
    name_fr?: string | null;
    title_ar?: string | null;
    title_fr?: string | null;
    bar_name_ar?: string | null;
    bar_name_fr?: string | null;
    address?: string | null;
    city?: string | null;
    phone?: string | null;
    email?: string | null;
    header_data?: unknown;
    template_path?: string | null;
  } | null;
  fee_statements?: { statement_number: string; total_amount: number; lawyer_fees: number } | null;
}

const SELECT_QUERY         = '*, clients(full_name, full_name_fr, cin, phone), cases(title, case_number, case_type), letterheads(lawyer_name, name_fr, title_ar, title_fr, bar_name_ar, bar_name_fr, address, city, phone, email, header_data, template_path), fee_statements(statement_number, total_amount, lawyer_fees)';
const SELECT_QUERY_COMPAT  = '*, clients(full_name, cin, phone), cases(title, case_number, case_type), letterheads(lawyer_name, name_fr, title_ar, title_fr, bar_name_ar, bar_name_fr, address, city, phone, email, header_data, template_path), fee_statements(statement_number, total_amount, lawyer_fees)';

export const useInvoices = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id;

  const { data: invoices = [], isLoading: loading, refetch } = useQuery({
    queryKey: ['invoices', userId],
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from('invoices')
        .select(SELECT_QUERY)
        .order('created_at', { ascending: false });
      if (error) {
        // full_name_fr column may not exist yet — retry without it
        const { data: fallback } = await supabase
          .from('invoices')
          .select(SELECT_QUERY_COMPAT)
          .order('created_at', { ascending: false });
        return (fallback || []) as unknown as InvoiceRecord[];
      }
      return (data || []) as unknown as InvoiceRecord[];
    },
    enabled: !!userId,
  });

  useEffect(() => {
    if (!userId) return;
    const channel = supabase
      .channel(`invoices_realtime_${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'invoices', filter: `user_id=eq.${userId}` }, () => {
        queryClient.invalidateQueries({ queryKey: ['invoices'] });
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [queryClient, userId]);

  return { invoices, loading, refetch };
};

export interface LetterheadOption {
  id: string;
  lawyer_name: string;
  name_fr?: string | null;
  title_ar?: string | null;
  title_fr?: string | null;
  bar_name_ar?: string | null;
  bar_name_fr?: string | null;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  email?: string | null;
  header_data?: unknown;
  template_path?: string | null;
}

export const useLetterheadOptions = () => {
  const { user } = useAuth();
  const userId = user?.id;

  const { data: letterheads = [] } = useQuery({
    queryKey: ['letterhead_options', userId],
    queryFn: async () => {
      if (!userId) return [];
      const { data } = await supabase
        .from('letterheads')
        .select('id, lawyer_name, name_fr, title_ar, title_fr, bar_name_ar, bar_name_fr, address, city, phone, email, header_data, template_path')
        .order('created_at', { ascending: false });
      return (data || []) as LetterheadOption[];
    },
    enabled: !!userId,
  });

  return letterheads;
};
