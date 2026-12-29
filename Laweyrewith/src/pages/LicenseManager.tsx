import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  ShieldCheck, Plus, Trash2, RefreshCw, XCircle, Copy,
  CheckCircle2, Clock, AlertCircle, Loader2, Key, Users, Calendar,
  Download, Eye, EyeOff
} from 'lucide-react';
import UpdateChecker from '@/components/UpdateChecker';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { getAuthHeaders } from '@/lib/authClient';
import { useLanguage } from '@/context/LanguageContext';

interface License {
  id: string;
  key: string;
  status: 'active' | 'pending' | 'revoked' | 'expired';
  plan: string;
  holder_name: string;
  fingerprint: string | null;
  domain: string | null;
  expires_at: string;
  activated_at: string;
  validation_failures: number;
  days_left: number;
}

const STATUS_LABELS: Record<string, { label: string; color: string }> = {
  active:  { label: 'نشط',    color: 'bg-emerald-100 text-emerald-700' },
  pending: { label: 'معلق', color: 'bg-yellow-100 text-yellow-700' },
  revoked: { label: 'ملغى',   color: 'bg-red-100 text-red-700' },
  expired: { label: 'منتهي',  color: 'bg-gray-100 text-gray-600' },
};

const PLAN_LABELS: Record<string, string> = {
  starter:      'مبتدئ',
  professional: 'احترافي',
  enterprise:   'مؤسسي',
};

export default function LicenseManager() {
  const { t } = useLanguage();
  const [licenses, setLicenses] = useState<License[]>([]);
  const [loading, setLoading] = useState(true);
  const [showGenerate, setShowGenerate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [revealKey, setRevealKey] = useState<string | null>(null);
  const [adminSecret, setAdminSecret] = useState(localStorage.getItem('admin_secret') || '');

  // Generate form
  const [holderName, setHolderName] = useState('');
  const [plan, setPlan] = useState('professional');
  const [daysValid, setDaysValid] = useState('365');
  const [fingerprint, setFingerprint] = useState('');
  const [features, setFeatures] = useState(['cases', 'clients', 'billing', 'ai', 'reports', 'documents']);

  const fetchLicenses = async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/admin/licenses', {
        headers: {
          ...getAuthHeaders(),
          ...(adminSecret ? { 'x-admin-secret': adminSecret } : {}),
        },
      });
      const d = await r.json();
      setLicenses(d.licenses || []);
    } catch {
      toast.error('فشل تحميل التراخيص');
    }
    setLoading(false);
  };

  useEffect(() => { fetchLicenses(); }, []);

  const generateLicense = async () => {
    if (!holderName.trim()) { toast.error('أدخل اسم الجهة'); return; }
    setSubmitting(true);
    try {
      const r = await fetch('/api/admin/licenses/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
          ...(adminSecret ? { 'x-admin-secret': adminSecret } : {}),
        },
        body: JSON.stringify({
          holder_name: holderName,
          plan,
          days_valid: parseInt(daysValid),
          fingerprint: fingerprint.trim() || null,
          features,
        }),
      });
      const d = await r.json();
      if (d.success) {
        toast.success(`✅ تم إنشاء الكود: ${d.key}`);
        navigator.clipboard.writeText(d.key).catch(() => {});
        setShowGenerate(false);
        setHolderName('');
        setFingerprint('');
        fetchLicenses();
      } else {
        toast.error(d.error || 'فشل');
      }
    } catch { toast.error('خطأ في الاتصال'); }
    setSubmitting(false);
  };

  const revokeLicense = async (id: string, key: string) => {
    if (!confirm(`هل أنت متأكد من إلغاء الترخيص ${key.substring(0, 14)}...؟`)) return;
    try {
      const r = await fetch(`/api/admin/licenses/${id}/revoke`, {
        method: 'PATCH',
        headers: { ...getAuthHeaders(), ...(adminSecret ? { 'x-admin-secret': adminSecret } : {}) },
      });
      const d = await r.json();
      if (d.success) { toast.success('تم إلغاء الترخيص'); fetchLicenses(); }
      else toast.error(d.error);
    } catch { toast.error('خطأ'); }
  };

  const renewLicense = async (id: string) => {
    const days = prompt('عدد أيام التجديد (افتراضي: 365):', '365');
    if (!days) return;
    try {
      const r = await fetch(`/api/admin/licenses/${id}/renew`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeaders(),
          ...(adminSecret ? { 'x-admin-secret': adminSecret } : {}),
        },
        body: JSON.stringify({ days: parseInt(days) }),
      });
      const d = await r.json();
      if (d.success) { toast.success('تم التجديد بنجاح'); fetchLicenses(); }
      else toast.error(d.error);
    } catch { toast.error('خطأ'); }
  };

  const deleteLicense = async (id: string) => {
    if (!confirm('حذف نهائي؟ لا يمكن التراجع.')) return;
    try {
      await fetch(`/api/admin/licenses/${id}`, {
        method: 'DELETE',
        headers: { ...getAuthHeaders(), ...(adminSecret ? { 'x-admin-secret': adminSecret } : {}) },
      });
      toast.success('تم الحذف');
      fetchLicenses();
    } catch { toast.error('خطأ'); }
  };

  const copyKey = (key: string) => {
    navigator.clipboard.writeText(key);
    toast.success('تم نسخ الكود');
  };

  const stats = {
    total: licenses.length,
    active: licenses.filter(l => l.status === 'active').length,
    expiringSoon: licenses.filter(l => l.status === 'active' && l.days_left <= 30).length,
    revoked: licenses.filter(l => l.status === 'revoked').length,
  };

  return (
    <div className="space-y-6" dir="rtl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-primary" />
            إدارة التراخيص
          </h1>
          <p className="text-sm text-muted-foreground mt-0.5">إصدار وإدارة وإلغاء مفاتيح التفعيل</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={fetchLicenses} disabled={loading} className="gap-1.5">
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            تحديث
          </Button>
          <Button size="sm" onClick={() => setShowGenerate(s => !s)} className="gap-1.5">
            <Plus className="h-4 w-4" />
            إنشاء ترخيص جديد
          </Button>
        </div>
      </div>

      {/* Admin Secret (optional) */}
      <div className="flex items-center gap-2 p-3 rounded-xl border bg-amber-50/50 border-amber-200/60">
        <Key className="h-4 w-4 text-amber-600 shrink-0" />
        <Input
          placeholder={t("مفتاح ADMIN_SECRET (اتركه فارغا إذا لم يعين)", "Clé ADMIN_SECRET (laisser vide si non définie)")}
          value={adminSecret}
          onChange={e => { setAdminSecret(e.target.value); localStorage.setItem('admin_secret', e.target.value); }}
          className="h-8 text-xs border-amber-200 bg-white/60"
          dir="ltr"
          type="password"
        />
        <span className="text-xs text-amber-700 whitespace-nowrap">مفتاح الأمان</span>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'إجمالي', value: stats.total,       icon: <Key className="h-4 w-4" />,        color: 'text-primary' },
          { label: 'نشط',    value: stats.active,       icon: <CheckCircle2 className="h-4 w-4" />, color: 'text-emerald-600' },
          { label: 'ينتهي قريبا', value: stats.expiringSoon, icon: <Clock className="h-4 w-4" />, color: 'text-orange-500' },
          { label: 'ملغى',   value: stats.revoked,      icon: <XCircle className="h-4 w-4" />,     color: 'text-red-500' },
        ].map((s, i) => (
          <div key={i} className="rounded-xl border bg-white p-3 flex items-center gap-3 shadow-sm">
            <div className={`${s.color}`}>{s.icon}</div>
            <div>
              <p className="text-2xl font-bold">{s.value}</p>
              <p className="text-xs text-muted-foreground">{s.label}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Update Checker */}
      <UpdateChecker />

      {/* Generate Form */}
      {showGenerate && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border bg-white shadow-lg p-5 space-y-4"
        >
          <h3 className="font-semibold flex items-center gap-2">
            <Plus className="h-4 w-4 text-primary" />
            إنشاء ترخيص جديد
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>اسم الجهة / المكتب *</Label>
              <Input placeholder={t("مكتب الأستاذ...", "Cabinet de Maître...")} value={holderName} onChange={e => setHolderName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>الباقة</Label>
              <Select value={plan} onValueChange={setPlan}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="starter">مبتدئ (Starter)</SelectItem>
                  <SelectItem value="professional">احترافي (Professional)</SelectItem>
                  <SelectItem value="enterprise">مؤسسي (Enterprise)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>المدة (أيام)</Label>
              <Select value={daysValid} onValueChange={setDaysValid}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="30">30 يوم (تجريبي)</SelectItem>
                  <SelectItem value="90">90 يوم (3 أشهر)</SelectItem>
                  <SelectItem value="180">180 يوم (6 أشهر)</SelectItem>
                  <SelectItem value="365">365 يوم (سنة)</SelectItem>
                  <SelectItem value="730">730 يوم (سنتان)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>بصمة السيرفر (اختياري — للربط بجهاز محدد)</Label>
              <Input
                placeholder={t("اتركه فارغا لقبول أي جهاز", "Laisser vide pour accepter tout appareil")}
                value={fingerprint}
                onChange={e => setFingerprint(e.target.value)}
                dir="ltr"
                className="font-mono text-xs"
              />
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Button onClick={generateLicense} disabled={submitting} className="gap-2">
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              إصدار الكود
            </Button>
            <Button variant="ghost" onClick={() => setShowGenerate(false)}>إلغاء</Button>
          </div>
        </motion.div>
      )}

      {/* Licenses Table */}
      <div className="rounded-2xl border bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 border-b">
              <tr>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">الجهة</th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">الكود</th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">الباقة</th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">الحالة</th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">الانتهاء</th>
                <th className="px-4 py-3 text-right font-medium text-muted-foreground">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {loading ? (
                <tr><td colSpan={6} className="py-8 text-center text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mx-auto" />
                </td></tr>
              ) : licenses.length === 0 ? (
                <tr><td colSpan={6} className="py-8 text-center text-muted-foreground text-sm">
                  لا توجد تراخيص بعد. أنشئ أولا.
                </td></tr>
              ) : licenses.map(lic => (
                <tr key={lic.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-medium">{lic.holder_name || '—'}</div>
                    {lic.fingerprint && (
                      <div className="text-xs text-muted-foreground font-mono truncate max-w-[120px]">
                        🔒 {lic.fingerprint.substring(0, 12)}...
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <code className="text-xs bg-muted px-1.5 py-0.5 rounded font-mono">
                        {revealKey === lic.id ? lic.key : lic.key.substring(0, 9) + '...'}
                      </code>
                      <button onClick={() => setRevealKey(r => r === lic.id ? null : lic.id)}
                        className="text-muted-foreground hover:text-foreground">
                        {revealKey === lic.id ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                      </button>
                      <button onClick={() => copyKey(lic.key)} className="text-muted-foreground hover:text-primary">
                        <Copy className="h-3 w-3" />
                      </button>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="text-xs">{PLAN_LABELS[lic.plan] || lic.plan}</span>
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_LABELS[lic.status]?.color}`}>
                      {STATUS_LABELS[lic.status]?.label || lic.status}
                    </span>
                    {lic.validation_failures > 0 && (
                      <div className="text-xs text-red-500 mt-0.5">⚠ {lic.validation_failures} فشل</div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-xs">{new Date(lic.expires_at).toLocaleDateString('ar-MA')}</div>
                    {lic.status === 'active' && (
                      <div className={`text-xs mt-0.5 ${lic.days_left <= 30 ? 'text-orange-500' : 'text-muted-foreground'}`}>
                        {Math.round(lic.days_left)} يوم متبقي
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-500 hover:text-blue-700"
                        title="تجديد" onClick={() => renewLicense(lic.id)}>
                        <RefreshCw className="h-3.5 w-3.5" />
                      </Button>
                      {lic.status !== 'revoked' && (
                        <Button size="icon" variant="ghost" className="h-7 w-7 text-orange-500 hover:text-orange-700"
                          title="إلغاء" onClick={() => revokeLicense(lic.id, lic.key)}>
                          <XCircle className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button size="icon" variant="ghost" className="h-7 w-7 text-red-500 hover:text-red-700"
                        title="حذف" onClick={() => deleteLicense(lic.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
