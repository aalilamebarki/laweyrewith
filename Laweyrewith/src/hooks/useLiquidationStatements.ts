import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

export interface LiquidationStatementRecord {
  id: string;
  user_id: string;
  client_id: string | null;
  case_id: string | null;
  letterhead_id: string | null;
  statement_number: string;
  signature_uuid: string;
  office_reference: string | null;
  execution_file_number: string | null;
  lawyer_fees: number;
  court_fees: number;
  travel_fees: number;
  tax_rate: number;
  tax_amount: number;
  total_amount: number;
  deposit_amount: number;
  balance_to_client: number;
  bank_account_special: string | null;
  bank_account_general: string | null;
  signatory_name: string | null;
  signatory_cin: string | null;
  pdf_path: string | null;
  status: string;
  notes: string | null;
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
}

export const useLiquidationStatements = () => {
  const { user } = useAuth();
  const userId = user?.id;

  const { data: statements = [], isLoading: loading, refetch } = useQuery({
    queryKey: ['liquidation_statements', userId],
    queryFn: async () => {
      if (!userId) return [];
      const res = await apiGet<{ data: LiquidationStatementRecord[] }>('/api/crud/liquidation-statements');
      return res.data || [];
    },
    enabled: !!userId,
  });

  return { statements, loading, refetch };
};
