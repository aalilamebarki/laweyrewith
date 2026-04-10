import { useEffect, useState, useMemo } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { apiGet } from '@/lib/api';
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
import { useLanguage } from '@/context/LanguageContext';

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

function fmtAmount(n: number) {
  return fmtMoney(n) + ' MAD';
}

function fmtDate(iso: string, locale?: string) {
  try {
    return new Date(iso).toLocaleDateString(locale || 'fr-FR', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch { return iso; }
}

function ExpandedRow({ row }: { row: AuditRow }) {
  const { t, lang } = useLanguage();
  const verifyUrl = `${window.location.origin}/verify/${row.signature_uuid}`;

  const payLabel = (method: string | null): string => {
    const labels: Record<string, string> = {
      cash: t('نقداً', 'Espèces'),
      check: t('شيك', 'Chèque'),
      transfer: t('تحويل بنكي', 'Virement bancaire'),
      card: t('بطاقة', 'Carte'),
    };
    return labels[method ?? ''] ?? method ?? '—';
  };

  const dateLocale = lang === 'ar' ? 'ar-MA' : 'fr-FR';

  return (
    <div className="bg-muted/30 border border-border rounded-lg p-4 mt-1 space-y-3 text-sm">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="space-y-2">
          <p className="font-semibold text-xs text-muted-foreground uppercase tracking-wide">{t('بيانات الوصل', 'Données du reçu')}</p>
          <Detail label={t('رقم الوصل', 'N° du reçu')}      value={row.invoice_number} mono />
          <Detail label={t('المعرف الفريد', 'ID unique')}        value={row.signature_uuid ?? '—'} mono small />
          <Detail label={t('الموكل (عربي)', 'Client (AR)')}      value={row.client_name_ar ?? '—'} />
          <Detail label={t('الاسم (فرنسي)', 'Nom (FR)')}         value={row.client_name_fr ?? '—'} />
          <Detail label="CIN"              value={row.client_cin ?? '—'} mono />
          <Detail label={t('رقم الملف', 'N° de dossier')}    value={row.case_number ?? '—'} mono />
        </div>
        <div className="space-y-2">
          <p className="font-semibold text-xs text-muted-foreground uppercase tracking-wide">{t('التوثيق', 'Documentation')}</p>
          <Detail label={t('المحامي', 'Avocat')}           value={row.lawyer_name ?? '—'} />
          <Detail label={t('طريقة الدفع', 'Mode de paiement')} value={payLabel(row.payment_method)} />
          <Detail label={t('تاريخ الإصدار', "Date d'émission")}  value={fmtDate(row.issued_at, dateLocale)} />
          <Detail label={t('المتصفح', 'Navigateur')}       value={row.user_agent?.slice(0, 60) + '…' ?? '—'} small />
          <Detail label={t('مسار PDF', 'Chemin PDF')}       value={row.pdf_path ?? '—'} small />
        </div>
      </div>
      <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
        <p className="text-xs text-muted-foreground mb-1 font-semibold">{t('ختم الأمان (SHA-256)', 'Sceau de sécurité (SHA-256)')}</p>
        <code className="text-xs font-mono text-primary break-all select-all">{row.security_seal ?? '—'}</code>
      </div>
      <div className="flex gap-2 flex-wrap">
        {row.security_seal && (
          <Button size="sm" variant="outline" className="gap-1 text-xs"
            onClick={() => { navigator.clipboard.writeText(row.security_seal!); toast({ title: t('تم نسخ الختم', 'Sceau copié') }); }}>
            <Copy className="h-3 w-3" /> {t('نسخ الختم', 'Copier le sceau')}
          </Button>
        )}
        {row.signature_uuid && (
          <Button size="sm" variant="outline" className="gap-1 text-xs"
            onClick={() => window.open(verifyUrl, '_blank')}>
            <ExternalLink className="h-3 w-3" /> {t('فتح رابط التحقق', 'Ouvrir le lien de vérification')}
          </Button>
        )}
        {row.pdf_path && (
          <Button size="sm" variant="outline" className="gap-1 text-xs"
            onClick={() => window.open(`/api/invoice-pdf/${row.signature_uuid}`, '_blank')}>
            <FileText className="h-3 w-3" /> {t('عرض PDF', 'Voir PDF')}
          </Button>
        )}
      </div>
    </div>
  );
}

function Detail({ label, value, mono, small, rtl }: { label: string; value: string; mono?: boolean; small?: boolean; rtl?: boolean }) {
  return (
    <div className="flex gap-2 items-start">
      <span className="text-muted-foreground shrink-0 w-28">{label} :</span>
      <span className={`${mono ? 'font-mono' : ''} ${small ? 'text-xs' : ''} text-foreground break-all`}>{value}</span>
    </div>
  );
}

export default function AuditLog() {
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const [rows, setRows]       = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);

  const payLabel = (method: string | null): string => {
    const labels: Record<string, string> = {
      cash: t('نقداً', 'Espèces'),
      check: t('شيك', 'Chèque'),
      transfer: t('تحويل بنكي', 'Virement bancaire'),
      card: t('بطاقة', 'Carte'),
    };
    return labels[method ?? ''] ?? method ?? '—';
  };

  const dateLocale = lang === 'ar' ? 'ar-MA' : 'fr-FR';

  useEffect(() => {
    if (!user) return;
    setLoading(true);
    apiGet('/api/crud/invoice-receipts-audit')
      .then(({ data }) => {
        setRows((data ?? []) as AuditRow[]);
      })
      .catch((err) => {
        console.error('[audit-log]', err.message);
      })
      .finally(() => {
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
    const header = [
      t('رقم الوصل', 'N° du reçu'),
      t('الموكل', 'Client'),
      'CIN',
      t('المبلغ', 'Montant'),
      t('طريقة الدفع', 'Mode de paiement'),
      t('رقم الملف', 'N° de dossier'),
      t('المحامي', 'Avocat'),
      t('تاريخ الإصدار', "Date d'émission"),
      t('ختم الأمان', 'Sceau de sécurité'),
      t('المعرف الفريد', 'ID unique'),
    ].join(',');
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
    a.download = `archive_recus_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-foreground flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            {t('سجل الوصولات المعتمدة', 'Archive des reçus certifiés')}
          </h1>
          <p className="text-muted-foreground text-sm mt-1">
            {t('سجل ثابت — مرجع قانوني في حالة نزاع أو احتيال', 'Registre immuable — référence légale en cas de litige ou de fraude')}
          </p>
        </div>
        <Button onClick={exportCsv} variant="outline" className="gap-2">
          <Download className="h-4 w-4" /> {t('تصدير CSV', 'Exporter CSV')}
        </Button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <StatCard icon={<ScrollText className="h-5 w-5 text-primary" />}  label={t('إجمالي الوصولات', 'Total des reçus')} value={rows.length.toString()} />
        <StatCard icon={<Banknote    className="h-5 w-5 text-green-600" />} label={t('إجمالي المبالغ', 'Total des montants')}   value={fmtAmount(totalAmount)} />
        <StatCard icon={<Users       className="h-5 w-5 text-blue-600"  />} label={t('عملاء مختلفون', 'Clients distincts')} value={uniqueClients.toString()} />
        <StatCard icon={<TrendingUp  className="h-5 w-5 text-violet-600"/>} label={t('وصولات مع PDF', 'Reçus avec PDF')}  value={withPdf.toString()} />
      </div>

      <Card>
        <CardHeader className="pb-3 flex-row items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ScrollText className="h-4 w-4" /> {t('السجل الكامل', 'Registre complet')}
          </CardTitle>
          <div className="relative w-64">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={t('ابحث بالاسم أو الرقم أو الختم...', 'Rechercher par nom, numéro ou sceau...')}
              className="ps-9 text-sm"
            />
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="text-center py-12 text-muted-foreground">{t('جاري التحميل…', 'Chargement…')}</div>
          ) : filtered.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <ScrollText className="h-10 w-10 mx-auto mb-3 opacity-30" />
              {rows.length === 0
                ? t("لا توجد وصولات — سيظهر السجل عند إصدار أول وصل", "Aucun reçu — l'archive apparaîtra lors de l'émission du premier reçu")
                : t('لا توجد نتائج مطابقة', 'Aucun résultat correspondant')}
            </div>
          ) : (
            <div className="divide-y divide-border">
              {filtered.map(row => (
                <div key={row.id}>
                  <button
                    type="button"
                    className="w-full text-start px-4 py-3 hover:bg-muted/40 transition-colors flex items-center gap-3"
                    onClick={() => setExpanded(expanded === row.id ? null : row.id)}
                  >
                    <span className="shrink-0">
                      {row.security_seal
                        ? <CheckCircle2 className="h-4 w-4 text-green-500" />
                        : <AlertTriangle className="h-4 w-4 text-amber-400" />}
                    </span>

                    <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded shrink-0">
                      {row.invoice_number}
                    </span>

                    <span className="flex-1 text-sm font-medium truncate">
                      {row.client_name_ar ?? row.client_name_fr ?? '—'}
                    </span>

                    <span className="text-sm font-bold text-primary shrink-0">
                      {fmtAmount(Number(row.amount))}
                    </span>

                    <Badge variant="outline" className="shrink-0 text-xs">
                      {payLabel(row.payment_method)}
                    </Badge>

                    {row.pdf_path
                      ? <FileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      : <span className="w-3.5" />}

                    <span className="text-xs text-muted-foreground shrink-0 hidden md:block">
                      {fmtDate(row.issued_at, dateLocale)}
                    </span>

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

      <Card className="border-amber-200 bg-amber-50 dark:bg-amber-950/20">
        <CardContent className="pt-4 pb-3">
          <p className="text-xs text-amber-800 dark:text-amber-300 font-semibold mb-1 flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5" /> {t('إعداد مطلوب (مرة واحدة)', 'Configuration requise (une seule fois)')}
          </p>
          <p className="text-xs text-amber-700 dark:text-amber-400">
            {t(
              'قم بتشغيل ملف',
              'Exécutez le fichier'
            )} <code className="bg-amber-100 dark:bg-amber-900 px-1 rounded">scripts/neon-schema.sql</code> {t(
              'لإنشاء جدول التدقيق في قاعدة البيانات',
              'pour créer la table d\'audit dans la base de données'
            )}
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
