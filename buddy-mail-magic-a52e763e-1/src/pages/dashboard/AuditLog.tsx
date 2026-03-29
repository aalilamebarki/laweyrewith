import { useEffect, useState, useMemo } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { fmtMoney } from '@/lib/formatters';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ScrollText, Search, Download, ShieldCheck, ExternalLink,
  Copy, ChevronDown, ChevronUp, FileText, TrendingUp, Users, Banknote,
  AlertTriangle, CheckCircle2,
} from 'lucide-react';
import { toast } from '@/hooks/use-toast';

interface AuditRow {
  id: string;
  invoice_id: string | null;
  invoice_number: string;
  signature_uuid: string | null;
  security_seal: string | null;
  amount: number;
  client_name_ar: string | null;
  client_name_fr: string | null;
  client_cin: string | null;
  lawyer_name: string | null;
  payment_method: string | null;
  case_number: string | null;
  pdf_path: string | null;
  issued_at: string;
  user_agent: string | null;
}

const PAY_AR: Record<string, string> = {
  cash: 'نقداً', check: 'شيك', transfer: 'تحويل بنكي', card: 'بطاقة',
};

function fmtAmount(n: number) {
  return fmtMoney(n) + ' د.م';
}

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString('ar-MA', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return iso; }
}

function ExpandedRow({ row }: { row: AuditRow }) {
  const verifyUrl = `${window.location.origin}/verify/${row.signature_uuid}`;
  return (
    <div className="bg-muted/30 border border-border rounded-lg p-4 mt-1 space-y-3 text-sm" dir="rtl">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-2">
          <p className="font-semibold text-xs text-muted-foreground uppercase tracking-wide">بيانات الوصل</p>
          <Detail label="رقم الوصل"    value={row.invoice_number} mono />
          <Detail label="المعرّف الفريد" value={row.signature_uuid ?? '—'} mono small />
          <Detail label="الموكل (ع)"   value={row.client_name_ar ?? '—'} />
          <Detail label="Nom (Fr)"      value={row.client_name_fr ?? '—'} />
          <Detail label="CIN"           value={row.client_cin ?? '—'} mono />
          <Detail label="رقم الملف"    value={row.case_number ?? '—'} />
        </div>
        <div className="space-y-2">
          <p className="font-semibold text-xs text-muted-foreground uppercase tracking-wide">التوثيق</p>
          <Detail label="المحامي"     value={row.lawyer_name ?? '—'} />
          <Detail label="طريقة الأداء" value={PAY_AR[row.payment_method ?? ''] ?? row.payment_method ?? '—'} />
          <Detail label="تاريخ الإصدار" value={fmtDate(row.issued_at)} />
          <Detail label="المتصفح"     value={row.user_agent?.slice(0, 60) + '…' ?? '—'} small />
          <Detail label="مسار PDF"    value={row.pdf_path ?? '—'} small />
        </div>
      </div>
      {/* Security seal */}
      <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
        <p className="text-xs text-muted-foreground mb-1 font-semibold">الختم الأمني (SHA-256)</p>
        <code className="text-xs font-mono text-primary break-all select-all">{row.security_seal ?? '—'}</code>
      </div>
      <div className="flex gap-2 flex-wrap">
        {row.security_seal && (
          <Button size="sm" variant="outline" className="gap-1 text-xs"
            onClick={() => { navigator.clipboard.writeText(row.security_seal!); toast({ title: 'تم نسخ الختم' }); }}>
            <Copy className="h-3 w-3" /> نسخ الختم
          </Button>
        )}
        {row.signature_uuid && (
          <Button size="sm" variant="outline" className="gap-1 text-xs"
            onClick={() => window.open(verifyUrl, '_blank')}>
            <ExternalLink className="h-3 w-3" /> فتح رابط التحقق
          </Button>
        )}
        {row.pdf_path && (
          <Button size="sm" variant="outline" className="gap-1 text-xs"
            onClick={() => window.open(`/api/invoice-pdf/${row.signature_uuid}`, '_blank')}>
            <FileText className="h-3 w-3" /> عرض PDF
          </Button>
        )}
      </div>
    </div>
  );
}

function Detail({ label, value, mono, small }: { label: string; value: string; mono?: boolean; small?: boolean }) {
  return (
    <div className="flex gap-2 items-start">
      <span className="text-muted-foreground shrink-0 w-28">{label}:</span>
      <span className={`${mono ? 'font-mono' : ''} ${small ? 'text-xs' : ''} text-foreground break-all`}>{value}</span>
    </div>
  );
}

export default function AuditLog() {
  const { user } = useAuth();
  const [rows, setRows]       = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    supabase
      .from('invoice_receipts_audit')
      .select('*')
      .eq('issued_by_user_id', user.id)
      .order('issued_at', { ascending: false })
      .limit(500)
      .then(({ data, error }) => {
        if (error) {
          if (error.code === '42P01') {
            toast({ title: 'الجدول غير موجود بعد', description: 'يرجى تشغيل SQL الإعداد من لوحة Supabase', variant: 'destructive' });
          }
        } else {
          setRows((data ?? []) as AuditRow[]);
        }
        setLoading(false);
      });
  }, [user]);

  const filtered = useMemo(() => {
    if (!search.trim()) return rows;
    const q = search.toLowerCase();
    return rows.filter(r =>
      r.invoice_number.toLowerCase().includes(q) ||
      (r.client_name_ar ?? '').toLowerCase().includes(q) ||
      (r.client_name_fr ?? '').toLowerCase().includes(q) ||
      (r.client_cin    ?? '').toLowerCase().includes(q) ||
      (r.case_number   ?? '').toLowerCase().includes(q) ||
      (r.security_seal ?? '').toLowerCase().includes(q),
    );
  }, [rows, search]);

  const totalAmount = useMemo(() => rows.reduce((s, r) => s + Number(r.amount), 0), [rows]);
  const uniqueClients = useMemo(() => new Set(rows.map(r => r.client_name_ar).filter(Boolean)).size, [rows]);
  const withPdf = useMemo(() => rows.filter(r => r.pdf_path).length, [rows]);

  function exportCsv() {
    const header = ['رقم الوصل', 'الموكل', 'CIN', 'المبلغ', 'طريقة الأداء', 'رقم الملف', 'المحامي', 'تاريخ الإصدار', 'الختم الأمني', 'المعرّف الفريد'].join(',');
    const body = filtered.map(r => [
      r.invoice_number,
      r.client_name_ar ?? '',
      r.client_cin ?? '',
      r.amount,
      r.payment_method ?? '',
      r.case_number ?? '',
      r.lawyer_name ?? '',
      r.issued_at,
      r.security_seal ?? '',
      r.signature_uuid ?? '',
    ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + header + '\n' + body], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `ارشيف_الوصولات_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  return (
    <div className="space-y-6" dir="rtl">
      {/* ── Header ── */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            أرشيف الوصولات الموثّقة
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            سجل لا يُحذف ولا يُعدَّل — مرجع قانوني عند أي منازعة أو تزوير
          </p>
        </div>
        <Button onClick={exportCsv} variant="outline" className="gap-2">
          <Download className="h-4 w-4" /> تصدير CSV
        </Button>
      </div>

      {/* ── Stats ── */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard icon={<ScrollText className="h-5 w-5 text-primary" />}  label="إجمالي الوصولات" value={rows.length.toString()} />
        <StatCard icon={<Banknote    className="h-5 w-5 text-green-600" />} label="مجموع المبالغ"   value={fmtAmount(totalAmount)} />
        <StatCard icon={<Users       className="h-5 w-5 text-blue-600"  />} label="موكلون مختلفون" value={uniqueClients.toString()} />
        <StatCard icon={<TrendingUp  className="h-5 w-5 text-violet-600"/>} label="وصولات مع PDF"  value={withPdf.toString()} />
      </div>

      {/* ── Table card ── */}
      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ScrollText className="h-4 w-4" /> السجل الكامل
          </CardTitle>
          <div className="relative w-64">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="بحث بالاسم أو الرقم أو الختم…"
              className="pr-9 text-sm"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="text-center py-12 text-muted-foreground">جارٍ التحميل…</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <ScrollText className="h-10 w-10 mx-auto mb-3 opacity-30" />
              {rows.length === 0 ? 'لا توجد وصولات بعد — سيظهر الأرشيف عند إصدار أول وصل' : 'لا توجد نتائج مطابقة'}
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map(row => (
                <div key={row.id}>
                  <button
                    type="button"
                    className="w-full text-right px-4 py-3 hover:bg-muted/40 transition-colors flex items-center gap-3"
                    onClick={() => setExpanded(expanded === row.id ? null : row.id)}
                  >
                    {/* Integrity indicator */}
                    <span className="shrink-0">
                      {row.security_seal
                        ? <CheckCircle2 className="h-4 w-4 text-green-500" />
                        : <AlertTriangle className="h-4 w-4 text-amber-400" />}
                    </span>

                    {/* Invoice number */}
                    <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded shrink-0">
                      {row.invoice_number}
                    </span>

                    {/* Client */}
                    <span className="flex-1 text-sm font-medium truncate">
                      {row.client_name_ar ?? row.client_name_fr ?? '—'}
                    </span>

                    {/* Amount */}
                    <span className="text-sm font-bold text-primary shrink-0">
                      {fmtAmount(Number(row.amount))}
                    </span>

                    {/* Payment badge */}
                    <Badge variant="outline" className="shrink-0 text-xs">
                      {PAY_AR[row.payment_method ?? ''] ?? row.payment_method ?? '—'}
                    </Badge>

                    {/* PDF badge */}
                    {row.pdf_path
                      ? <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      : <span className="w-3.5" />}

                    {/* Date */}
                    <span className="text-xs text-muted-foreground shrink-0 hidden md:block">
                      {fmtDate(row.issued_at)}
                    </span>

                    {/* Expand toggle */}
                    {expanded === row.id
                      ? <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" />
                      : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />}
                  </button>

                  {expanded === row.id && (
                    <div className="px-4 pb-3">
                      <ExpandedRow row={row} />
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── Setup note ── */}
      <Card className="border-amber-200 bg-amber-50 dark:bg-amber-950/20">
        <CardContent className="pt-4 pb-3">
          <p className="text-xs text-amber-800 dark:text-amber-300 font-semibold mb-1 flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5" /> إعداد مطلوب (مرة واحدة فقط)
          </p>
          <p className="text-xs text-amber-700 dark:text-amber-400">
            قم بتشغيل ملف <code className="bg-amber-100 dark:bg-amber-900 px-1 rounded">supabase/invoice_audit_setup.sql</code> من لوحة تحكم Supabase → SQL Editor
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card>
      <CardContent className="pt-4 pb-3 flex items-center gap-3">
        {icon}
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-lg font-bold">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}
