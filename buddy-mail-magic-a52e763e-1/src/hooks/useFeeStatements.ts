import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

export interface FeeStatementItemRecord {
  id: string;
  fee_statement_id: string;
  case_id: string | null;
  description: string;
  amount: number;
  sort_order: number;
}

export interface FeeStatementCaseRecord {
  id: string;
  fee_statement_id: string;
  case_id: string;
  lawyer_fees: number;
  tax_rate: number;
  tax_amount: number;
  subtotal: number;
  total_amount: number;
  cases?: { title: string; case_number: string | null; court: string | null; case_type?: string | null } | null;
}

export interface FeeStatementRecord {
  id: string;
  user_id: string;
  client_id: string | null;
  case_id: string | null;
  letterhead_id: string | null;
  statement_number: string;
  power_of_attorney_date: string | null;
  lawyer_fees: number;
  tax_rate: number;
  tax_amount: number;
  subtotal: number;
  total_amount: number;
  notes: string | null;
  status: string;
  signature_uuid: string;
  pdf_path: string | null;
  created_at: string;
  clients?: { full_name: string; cin: string | null; phone: string | null } | null;
  cases?: { title: string; case_number: string | null; court: string | null; case_type?: string | null } | null;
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
    header_data?: unknown | null;
    template_path?: string | null;
  } | null;
  fee_statement_items?: FeeStatementItemRecord[];
  fee_statement_cases?: FeeStatementCaseRecord[];
}

export const useFeeStatements = () => {
  const { user } = useAuth();
  const userId = user?.id;

  const { data: statements = [], isLoading: loading, refetch } = useQuery({
    queryKey: ['fee_statements', userId],
    queryFn: async () => {
      if (!userId) return [];
      const res = await apiGet<{ data: FeeStatementRecord[] }>('/api/crud/fee-statements');
      return res.data || [];
    },
    enabled: !!userId,
  });

  return { statements, loading, refetch };
};
