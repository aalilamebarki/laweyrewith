import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { DollarSign, FileText, ChevronLeft, Receipt, TrendingUp, Wallet, Calculator, Plus, CreditCard, ClipboardList } from 'lucide-react';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import FinancialSummaryWidget from '@/components/dashboard/widgets/FinancialSummaryWidget';

interface InvoiceRow {
  id: string;
  invoice_number: string;
  amount: string;
  status: string;
  created_at: string;
  clients: { full_name: string } | null;
}

interface AccountingEntryRow {
  id: string;
  entry_number: string;
  entry_type: string;
  entry_date: string;
  amount_ttc: string;
  description: string | null;
  clients: { full_name: string } | null;
}

const AccountantDashboard = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const { data: invoiceStats, isLoading: invoiceStatsLoading } = useQuery({
    queryKey: ['accountant_invoice_stats', user?.id],
    queryFn: async () => {
      if (!user?.id) return { total: 0, draft: 0, paid: 0, totalAmount: 0 };
      const [allRes, draftRes, paidRes] = await Promise.all([
        supabase.from('invoices').select('id, amount', { count: 'exact' }),
        supabase.from('invoices').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
        supabase.from('invoices').select('id, amount').eq('status', 'paid'),
      ]);
      const totalAmount = (allRes.data || []).reduce((sum, inv) => sum + parseFloat(inv.amount || '0'), 0);
      const paidAmount = (paidRes.data || []).reduce((sum, inv) => sum + parseFloat(inv.amount || '0'), 0);
      return {
        total: allRes.count ?? 0,
        draft: draftRes.count ?? 0,
        paid: paidRes.data?.length ?? 0,
        totalAmount,
        paidAmount,
      };
    },
    enabled: !!user?.id,
  });

  const { data: recentInvoices = [], isLoading: invoicesLoading } = useQuery({
    queryKey: ['accountant_recent_invoices', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('invoices')
        .select('id, invoice_number, amount, status, created_at, clients(full_name)')
        .order('created_at', { ascending: false })
        .limit(8);
      return data || [];
    },
    enabled: !!user?.id,
  });

  const { data: recentEntries = [], isLoading: entriesLoading } = useQuery({
    queryKey: ['accountant_recent_entries', user?.id],
    queryFn: async () => {
      if (!user?.id) return [];
      const { data } = await supabase
        .from('accounting_entries')
        .select('id, entry_number, entry_type, entry_date, amount_ttc, description, clients(full_name)')
        .order('created_at', { ascending: false })
        .limit(8);
      return data || [];
    },
    enabled: !!user?.id,
  });

  const { data: feeStats } = useQuery({
    queryKey: ['accountant_fee_stats', user?.id],
    queryFn: async () => {
      if (!user?.id) return { count: 0, totalAmount: 0 };
      const { data, count } = await supabase
        .from('fee_statements')
        .select('id, total_amount', { count: 'exact' });
      const totalAmount = (data || []).reduce((sum, fs) => sum + parseFloat(fs.total_amount || '0'), 0);
      return { count: count ?? 0, totalAmount };
    },
    enabled: !!user?.id,
  });

  const statusMap: Record<string, { label: string; cls: string }> = {
    draft: { label: 'مسودة', cls: 'bg-amber-100 text-amber-700' },
    sent: { label: 'مرسلة', cls: 'bg-blue-100 text-blue-700' },
    paid: { label: 'مدفوعة', cls: 'bg-emerald-100 text-emerald-700' },
    overdue: { label: 'متأخرة', cls: 'bg-red-100 text-red-700' },
  };

  const formatAmount = (amount: number) => {
    return new Intl.NumberFormat('ar-MA', { style: 'decimal', minimumFractionDigits: 2 }).format(amount);
  };

  const accountantQuickActions = [
    { icon: Plus,         label: 'فاتورة جديدة',   desc: 'إنشاء فاتورة',       cls: 'text-green-600',   onClick: () => navigate('/dashboard/billing?tab=invoices') },
    { icon: CreditCard,   label: 'تسجيل دفعة',      desc: 'تسجيل مدفوعات',     cls: 'text-blue-600',    onClick: () => navigate('/dashboard/billing?tab=entries') },
    { icon: ClipboardList,label: 'بيان أتعاب',       desc: 'إنشاء بيان أتعاب',  cls: 'text-purple-600',  onClick: () => navigate('/dashboard/billing?tab=fees') },
    { icon: Receipt,      label: 'الفواتير',          desc: 'عرض الفواتير',       cls: 'text-amber-600',   onClick: () => navigate('/dashboard/billing') },
  ];

  return (
    <div className="space-y-6">
      {/* ── Financial Summary Widget ── */}
      <FinancialSummaryWidget />

      {/* ── Quick Actions ── */}
      <div>
        <p className="text-[11px] font-bold text-muted-foreground/60 uppercase tracking-widest mb-2">إجراءات سريعة</p>
        <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
          {accountantQuickActions.map((action, i) => (
            <button
              key={i}
              onClick={action.onClick}
              className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl border border-border bg-card hover:bg-accent hover:border-border/80 transition-all shrink-0 group"
            >
              <div className="h-7 w-7 rounded-lg bg-muted group-hover:bg-background flex items-center justify-center transition-colors shrink-0">
                <action.icon className={cn('h-3.5 w-3.5', action.cls)} />
              </div>
              <div className="text-right">
                <p className="text-xs font-semibold text-foreground leading-none">{action.label}</p>
                <p className="text-[10px] text-muted-foreground mt-0.5 leading-none">{action.desc}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl border bg-green-50 dark:bg-green-950/50 border-green-100 dark:border-green-900/50">
          <DollarSign className="h-5 w-5 text-green-500 mb-1" />
          {invoiceStatsLoading ? <Skeleton className="h-8 w-20" /> : (
            <p className="text-2xl font-black text-foreground">{formatAmount(invoiceStats?.totalAmount ?? 0)}</p>
          )}
          <p className="text-[10px] text-muted-foreground">إجمالي الفواتير (د.م)</p>
        </div>
        <div className="p-4 rounded-xl border bg-emerald-50 dark:bg-emerald-950/50 border-emerald-100 dark:border-emerald-900/50">
          <TrendingUp className="h-5 w-5 text-emerald-500 mb-1" />
          {invoiceStatsLoading ? <Skeleton className="h-8 w-20" /> : (
            <p className="text-2xl font-black text-foreground">{formatAmount(invoiceStats?.paidAmount ?? 0)}</p>
          )}
          <p className="text-[10px] text-muted-foreground">المدفوع (د.م)</p>
        </div>
        <div className="p-4 rounded-xl border bg-blue-50 dark:bg-blue-950/50 border-blue-100 dark:border-blue-900/50">
          <Receipt className="h-5 w-5 text-blue-500 mb-1" />
          <p className="text-2xl font-black text-foreground">{invoiceStats?.total ?? 0}</p>
          <p className="text-[10px] text-muted-foreground">فاتورة</p>
        </div>
        <div className="p-4 rounded-xl border bg-purple-50 dark:bg-purple-950/50 border-purple-100 dark:border-purple-900/50">
          <Wallet className="h-5 w-5 text-purple-500 mb-1" />
          <p className="text-2xl font-black text-foreground">{feeStats?.count ?? 0}</p>
          <p className="text-[10px] text-muted-foreground">بيان أتعاب</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <Receipt className="h-4 w-4 text-green-500" />
              آخر الفواتير
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs h-7 px-2 gap-1" onClick={() => navigate('/dashboard/billing')}>
              عرض الكل <ChevronLeft className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {invoicesLoading ? (
              <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
            ) : recentInvoices.length === 0 ? (
              <p className="text-center text-muted-foreground py-8 text-sm">لا توجد فواتير بعد</p>
            ) : (
              <div className="space-y-1.5">
                {recentInvoices.map((inv: InvoiceRow) => {
                  const st = statusMap[inv.status] || { label: inv.status, cls: 'bg-muted text-muted-foreground' };
                  return (
                    <div key={inv.id} className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 transition-all cursor-pointer" onClick={() => navigate('/dashboard/billing')}>
                      <div className="h-9 w-9 rounded-xl bg-green-50 dark:bg-green-950/40 flex items-center justify-center shrink-0 border border-green-100 dark:border-green-900/40">
                        <Receipt className="h-3.5 w-3.5 text-green-500" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-semibold text-foreground truncate">{inv.clients?.full_name || inv.invoice_number}</p>
                        <p className="text-[10px] text-muted-foreground" dir="ltr">{inv.invoice_number} · {formatAmount(parseFloat(inv.amount || '0'))} د.م</p>
                      </div>
                      <Badge variant="secondary" className={cn('text-[10px] shrink-0', st.cls)}>{st.label}</Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between pb-2 pt-4 px-5">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <FileText className="h-4 w-4 text-blue-500" />
              آخر القيود المحاسبية
            </CardTitle>
            <Button variant="ghost" size="sm" className="text-xs h-7 px-2 gap-1" onClick={() => navigate('/dashboard/billing')}>
              عرض الكل <ChevronLeft className="h-3 w-3" />
            </Button>
          </CardHeader>
          <CardContent className="px-5 pb-4">
            {entriesLoading ? (
              <div className="space-y-2">{[...Array(4)].map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}</div>
            ) : recentEntries.length === 0 ? (
              <p className="text-center text-muted-foreground py-8 text-sm">لا توجد قيود محاسبية بعد</p>
            ) : (
              <div className="space-y-1.5">
                {recentEntries.map((entry: AccountingEntryRow) => (
                  <div key={entry.id} className="flex items-center gap-2.5 p-2.5 rounded-xl hover:bg-accent/40 transition-all">
                    <div className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950/40 flex items-center justify-center shrink-0 border border-blue-100 dark:border-blue-900/40">
                      <FileText className="h-3.5 w-3.5 text-blue-500" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-foreground truncate">{entry.description || entry.entry_number}</p>
                      <p className="text-[10px] text-muted-foreground" dir="ltr">{entry.entry_number} · {entry.entry_date} · {formatAmount(parseFloat(entry.amount_ttc || '0'))} د.م</p>
                    </div>
                    <Badge variant="outline" className="text-[10px] shrink-0">{entry.entry_type}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Button size="sm" variant="outline" className="gap-1.5" onClick={() => navigate('/dashboard/billing')}>
        <DollarSign className="h-3.5 w-3.5" />
        الفوترة والمالية
      </Button>
    </div>
  );
};

export default AccountantDashboard;
