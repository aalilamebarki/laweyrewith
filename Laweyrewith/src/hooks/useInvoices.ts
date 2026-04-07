import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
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

export const useInvoices = () => {
  const { user } = useAuth();
  const userId = user?.id;

  const { data: invoices = [], isLoading: loading, refetch } = useQuery({
    queryKey: ['invoices', userId],
    queryFn: async () => {
      if (!userId) return [];
      const res = await apiGet<{ data: InvoiceRecord[] }>('/api/crud/invoices');
      return res.data || [];
    },
    enabled: !!userId,
  });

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
      const res = await apiGet<{ data: LetterheadOption[] }>('/api/crud/letterheads');
      return res.data || [];
    },
    enabled: !!userId,
  });

  return letterheads;
};
