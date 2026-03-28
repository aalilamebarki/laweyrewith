import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { AlertCircle, ChevronLeft, Wallet, TrendingUp, Receipt } from 'lucide-react';
import { cn } from '@/lib/utils';

interface InvoiceRow { amount: string; status: string }
interface InvoiceUnpaidRow { amount: string }
interface FeeStmtRow { total_amount: string }

interface FinancialData {
  totalAmount: number;
  unpaidAmount: number;
  overdueCount: number;
  feeCount: number;
}

const formatAmount = (amount: number) =>
  new Intl.NumberFormat('ar-MA', { style: 'decimal', minimumFractionDigits: 2 }).format(amount);

const FinancialSummaryWidget = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data, isLoading } = useQuery<FinancialData | null>({
    queryKey: ['financial_summary_widget', user?.id],
    queryFn: async (): Promise<FinancialData | null> => {
      if (!user?.id) return null;
      const [allInvoices, unpaidInvoices, feeStmts] = await Promise.all([
        supabase.from('invoices').select('amount, status'),
        supabase.from('invoices').select('amount').in('status', ['draft', 'sent']),
        supabase.from('fee_statements').select('total_amount', { count: 'exact' }),
      ]);

      const totalAmount = (allInvoices.data as InvoiceRow[] | null ?? []).reduce(
        (sum, inv) => sum + parseFloat(inv.amount || '0'), 0,
      );
      const unpaidAmount = (unpaidInvoices.data as InvoiceUnpaidRow[] | null ?? []).reduce(
        (sum, inv) => sum + parseFloat(inv.amount || '0'), 0,
      );
      const overdueCount = (allInvoices.data as InvoiceRow[] | null ?? []).filter(
        i => i.status === 'overdue',
      ).length;
      return {
        totalAmount,
        unpaidAmount,
        overdueCount,
        feeCount: feeStmts.count ?? 0,
      };
    },
    staleTime: 3 * 60 * 1000,
  });

  const cards: Array<{
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    value: string | null;
    iconCls: string;
    bgCls: string;
    borderCls: string;
    alert: boolean;
  }> = [
    {
      icon: Wallet,
      label: 'إجمالي الفواتير',
      value: isLoading ? null : `${formatAmount(data?.totalAmount ?? 0)} د.م`,
      iconCls: 'text-green-600 dark:text-green-400',
      bgCls: 'bg-green-50 dark:bg-green-950/50',
      borderCls: 'border-green-100 dark:border-green-900/50',
      alert: false,
    },
    {
      icon: AlertCircle,
      label: 'غير محصّل',
      value: isLoading ? null : `${formatAmount(data?.unpaidAmount ?? 0)} د.م`,
      iconCls: (data?.unpaidAmount ?? 0) > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground',
      bgCls: (data?.unpaidAmount ?? 0) > 0 ? 'bg-amber-50 dark:bg-amber-950/50' : 'bg-muted/30',
      borderCls: (data?.unpaidAmount ?? 0) > 0 ? 'border-amber-100 dark:border-amber-900/50' : 'border-border',
      alert: (data?.unpaidAmount ?? 0) > 0,
    },
    {
      icon: TrendingUp,
      label: 'بيانات الأتعاب',
      value: isLoading ? null : `${data?.feeCount ?? 0} بيان`,
      iconCls: 'text-purple-600 dark:text-purple-400',
      bgCls: 'bg-purple-50 dark:bg-purple-950/50',
      borderCls: 'border-purple-100 dark:border-purple-900/50',
      alert: false,
    },
  ];

  return (
    <Card className="border-border/60 shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
        <CardTitle className="text-sm font-semibold flex items-center gap-2 text-foreground">
          <div className="h-5 w-5 rounded-md bg-green-100 dark:bg-green-900/40 flex items-center justify-center">
            <Receipt className="h-3 w-3 text-green-600 dark:text-green-400" />
          </div>
          الملخص المالي
        </CardTitle>
        <Button
          variant="ghost"
          size="sm"
          className="text-xs text-muted-foreground h-7 px-2 gap-1 hover:text-foreground"
          onClick={() => navigate('/dashboard/billing')}
        >
          عرض التفاصيل <ChevronLeft className="h-3 w-3" />
        </Button>
      </CardHeader>
      <CardContent className="px-5 pb-4">
        <div className="grid grid-cols-3 gap-2">
          {cards.map((card, i) => (
            <button
              key={i}
              className={cn(
                'text-right p-3 rounded-xl border transition-all hover:shadow-sm hover:-translate-y-0.5 active:scale-[0.99] cursor-pointer',
                card.bgCls, card.borderCls,
                card.alert && 'ring-2 ring-amber-400/30',
              )}
              onClick={() => navigate('/dashboard/billing')}
            >
              <card.icon className={cn('h-4 w-4 mb-1', card.iconCls)} />
              {isLoading ? (
                <Skeleton className="h-5 w-20 my-1" />
              ) : (
                <p className="text-sm font-black text-foreground leading-tight">{card.value}</p>
              )}
              <p className="text-[10px] text-muted-foreground mt-0.5">{card.label}</p>
            </button>
          ))}
        </div>
      </CardContent>
    </Card>
  );
};

export default FinancialSummaryWidget;
