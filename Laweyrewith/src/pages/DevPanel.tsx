import { useState, useEffect, lazy, Suspense } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import {
  Terminal, Shield, Key, Rocket, GitBranch, Package, RefreshCw,
  CloudUpload, Play, Loader2, ScrollText, CheckCircle2, AlertTriangle,
  Plus, Trash2, Brain, Eye, EyeOff, Copy, Lock, LogOut, Server,
  ChevronRight, Home, Settings2,
} from 'lucide-react';
import { getAuthToken } from '@/lib/authClient';
import { useLanguage } from '@/context/LanguageContext';

/** /api/admin/* requires a director's login (the developer key alone is no longer enough). */
function adminFetch(url: string, init: RequestInit = {}) {
  const token = getAuthToken();
  const headers = new Headers(init.headers || {});
  if (token) headers.set('Authorization', `Bearer ${token}`);
  return fetch(url, { ...init, headers });
}

const SESSION_KEY = 'x_dev_auth';

// ─── Auth Gate ────────────────────────────────────────────────────────────────
function DevAuthGate({ onAuth }: { onAuth: () => void }) {
  const [key, setKey] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const verify = async () => {
    if (!key.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await adminFetch('/api/admin/deploy/status', {
        headers: { 'x-dev-key': key.trim() },
      });
      if (res.ok) {
        sessionStorage.setItem(SESSION_KEY, key.trim());
        onAuth();
      } else {
        setError('المفتاح غير صحيح');
      }
    } catch {
      const res2 = await adminFetch('/api/admin/change-dev-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_key: key.trim(), new_key: key.trim() }),
      });
      const d = await res2.json();
      if (d.success || d.message?.includes('بنجاح')) {
        sessionStorage.setItem(SESSION_KEY, key.trim());
        onAuth();
      } else {
        setError('المفتاح غير صحيح');
      }
    }
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4" dir="rtl">
      <Card className="w-full max-w-sm bg-zinc-900 border-zinc-700 shadow-2xl">
        <CardHeader className="text-center pb-4">
          <div className="mx-auto mb-3 h-14 w-14 rounded-2xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center">
            <Terminal className="h-7 w-7 text-indigo-400" />
          </div>
          <CardTitle className="text-white text-xl">لوحة تحكم المطور</CardTitle>
          <CardDescription className="text-zinc-400 text-sm">
            أدخل مفتاح المطور للمتابعة
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Input
              type="password"
              dir="ltr"
              placeholder="DEV KEY"
              value={key}
              onChange={e => setKey(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && verify()}
              className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500 font-mono"
            />
            {error && (
              <p className="text-xs text-red-400 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3" /> {error}
              </p>
            )}
          </div>
          <Button
            onClick={verify}
            disabled={loading || !key.trim()}
            className="w-full bg-indigo-600 hover:bg-indigo-700 text-white gap-2"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Key className="h-4 w-4" />}
            دخول
          </Button>
          <Link to="/" className="block text-center text-xs text-zinc-500 hover:text-zinc-300 transition-colors">
            العودة للموقع
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}

// ─── Server Section ───────────────────────────────────────────────────────────
function ServerSection({ devKey }: { devKey: string }) {
  const [serverInfo, setServerInfo] = useState<any>(null);
  const [deploying, setDeploying] = useState(false);
  const [deployLog, setDeployLog] = useState<string[]>([]);
  const [deployResult, setDeployResult] = useState<{ status: 'success' | 'error'; message: string } | null>(null);
  const [showLog, setShowLog] = useState(false);

  const fetchStatus = async () => {
    try {
      const res = await adminFetch('/api/admin/deploy/status');
      if (res.ok) setServerInfo(await res.json());
    } catch {}
  };

  useEffect(() => { fetchStatus(); }, []);

  const deploy = async () => {
    setDeploying(true); setDeployLog([]); setDeployResult(null); setShowLog(true);
    try {
      const res = await adminFetch('/api/admin/deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dev_key: devKey }),
      });
      const d = await res.json();
      if (res.ok) {
        setDeployResult({ status: 'success', message: d.message });
        setDeployLog(d.log || [d.message]);
        toast.success(d.message);
        fetchStatus();
      } else {
        setDeployResult({ status: 'error', message: d.error });
        setDeployLog(d.log || [d.error]);
        toast.error(d.error);
      }
    } catch { toast.error('خطأ في الاتصال'); }
    setDeploying(false);
  };

  return (
    <div className="space-y-4">
      {serverInfo && (
        <div className="flex flex-wrap gap-2 p-3 rounded-lg bg-zinc-800/50 border border-zinc-700">
          <Badge variant="outline" className="font-mono text-xs border-zinc-600 text-zinc-300 gap-1">
            <GitBranch className="h-3 w-3" />{serverInfo.branch}
          </Badge>
          <Badge variant="outline" className="font-mono text-xs border-zinc-600 text-zinc-300">
            #{serverInfo.commit}
          </Badge>
          {serverInfo.installed_version && (
            <Badge className="text-xs bg-emerald-900/50 text-emerald-300 border border-emerald-700 gap-1">
              <Package className="h-3 w-3" />v{serverInfo.installed_version}
            </Badge>
          )}
          {serverInfo.has_pending_update && (
            <Badge className="text-xs bg-amber-900/50 text-amber-300 border border-amber-700 gap-1">
              <AlertTriangle className="h-3 w-3" />تحديث معلق: v{serverInfo.latest_release}
            </Badge>
          )}
          <span className="text-zinc-500 text-xs flex-1 truncate">{serverInfo.last_commit}</span>
          <Button variant="ghost" size="icon" onClick={fetchStatus} className="h-6 w-6 text-zinc-400 hover:text-zinc-200">
            <RefreshCw className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <Button onClick={deploy} disabled={deploying} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white">
          {deploying
            ? <><Loader2 className="h-4 w-4 animate-spin" />جاري التحديث...</>
            : <><Play className="h-4 w-4" />سحب وتحديث الكود</>}
        </Button>
        {deployLog.length > 0 && (
          <Button variant="outline" size="sm" onClick={() => setShowLog(v => !v)}
            className="gap-1.5 border-zinc-600 text-zinc-300 hover:bg-zinc-700">
            <ScrollText className="h-3.5 w-3.5" />{showLog ? 'إخفاء السجل' : 'عرض السجل'}
          </Button>
        )}
      </div>

      {deployResult && (
        <div className={`rounded-lg border p-3 text-sm flex items-center gap-2 ${
          deployResult.status === 'success'
            ? 'bg-emerald-900/20 border-emerald-700 text-emerald-300'
            : 'bg-red-900/20 border-red-700 text-red-300'
        }`}>
          {deployResult.status === 'success'
            ? <CheckCircle2 className="h-4 w-4 shrink-0" />
            : <AlertTriangle className="h-4 w-4 shrink-0" />}
          {deployResult.message}
        </div>
      )}

      {showLog && deployLog.length > 0 && (
        <div className="rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-xs font-mono text-zinc-200 max-h-52 overflow-y-auto space-y-1" dir="ltr">
          {deployLog.map((line, i) => (
            <div key={i} className="whitespace-pre-wrap leading-relaxed">
              {line.startsWith('✓') || line.startsWith('✅')
                ? <span className="text-emerald-400">{line}</span>
                : line.startsWith('❌') || /error|خطأ/i.test(line)
                ? <span className="text-red-400">{line}</span>
                : line.startsWith('⬆') || /^(git|npm|vite|pip)/i.test(line)
                ? <span className="text-sky-400">{line}</span>
                : <span>{line}</span>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Release Section ──────────────────────────────────────────────────────────
function ReleaseSection({ devKey }: { devKey: string }) {
  const { t } = useLanguage();
  const [version, setVersion] = useState('');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [changelog, setChangelog] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [releases, setReleases] = useState<any[]>([]);

  const fetchReleases = async () => {
    try {
      const res = await adminFetch('/api/admin/releases');
      if (res.ok) { const d = await res.json(); setReleases(d.releases || []); }
    } catch {}
  };

  useEffect(() => { fetchReleases(); }, []);

  const publish = async () => {
    if (!version.trim() || !title.trim()) { toast.error('الإصدار والعنوان مطلوبان'); return; }
    setPublishing(true);
    try {
      const res = await adminFetch('/api/admin/publish-release', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dev_key: devKey, version: version.trim(), title: title.trim(), description: desc.trim(), changelog: changelog.split('\n').map(l => l.trim()).filter(Boolean) }),
      });
      const d = await res.json();
      if (res.ok) { toast.success(d.message); setVersion(''); setTitle(''); setDesc(''); setChangelog(''); fetchReleases(); }
      else toast.error(d.error || 'فشل النشر');
    } catch { toast.error('خطأ في الاتصال'); }
    setPublishing(false);
  };

  const del = async (v: string) => {
    await adminFetch(`/api/admin/releases/${encodeURIComponent(v)}`, { method: 'DELETE' });
    toast.success(`تم حذف v${v}`);
    fetchReleases();
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label className="text-xs text-zinc-400">رقم الإصدار</Label>
            <Input dir="ltr" placeholder="2.1.0" value={version} onChange={e => setVersion(e.target.value)}
              className="bg-zinc-800 border-zinc-600 text-white font-mono placeholder:text-zinc-500" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-zinc-400">عنوان الإصدار</Label>
            <Input placeholder={t("تحسينات وإصلاحات", "Améliorations et corrections")} value={title} onChange={e => setTitle(e.target.value)}
              className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500" />
          </div>
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-zinc-400">وصف مختصر</Label>
          <Input placeholder={t("ما الجديد في هذا الإصدار...", "Nouveautés de cette version...")} value={desc} onChange={e => setDesc(e.target.value)}
            className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-zinc-400">سجل التغييرات (سطر لكل تغيير)</Label>
          <Textarea placeholder={t("إضافة ميزة جديدة\nإصلاح مشكلة X\nتحسين الأداء", "Nouvelle fonctionnalité\nCorrection du problème X\nAmélioration des performances")} value={changelog} onChange={e => setChangelog(e.target.value)} rows={3}
            className="bg-zinc-800 border-zinc-600 text-white placeholder:text-zinc-500 resize-none" />
          <p className="text-[10px] text-amber-400/80 flex items-start gap-1 mt-1">
            <AlertTriangle className="h-3 w-3 shrink-0 mt-0.5" />
            اذكر فقط ميزات إدارة المكتب القانوني (ملفات، جلسات، موكلون، فواتير، مستندات...) — لا تدرج روابط لوحة المطور أو الاستشارة الذكية في سجل التغييرات
          </p>
        </div>
        <Button onClick={publish} disabled={publishing || !version.trim() || !title.trim()}
          className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white">
          {publishing ? <><Loader2 className="h-4 w-4 animate-spin" />نشر...</> : <><Rocket className="h-4 w-4" />نشر الإصدار</>}
        </Button>
      </div>

      {releases.length > 0 && (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {[...releases].reverse().map(r => (
            <div key={r.version} className="flex items-center gap-3 rounded-lg border border-zinc-700 p-3 bg-zinc-800/30">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono text-xs border-zinc-600 text-zinc-300 shrink-0">v{r.version}</Badge>
                  <span className="text-sm text-white truncate">{r.title}</span>
                </div>
                <p className="text-xs text-zinc-500 mt-0.5">{new Date(r.published_at).toLocaleDateString('ar-MA')}</p>
              </div>
              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400 hover:text-red-300 hover:bg-red-900/20 shrink-0" onClick={() => del(r.version)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── Dev Key Section ──────────────────────────────────────────────────────────
function DevKeySection({ devKey, onKeyChanged }: { devKey: string; onKeyChanged: (k: string) => void }) {
  const { t } = useLanguage();
  const [newKey, setNewKey] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (newKey.length < 8) { toast.error('المفتاح يجب أن يكون 8 أحرف على الأقل'); return; }
    if (newKey !== confirm) { toast.error('المفتاحان غير متطابقين'); return; }
    setSaving(true);
    try {
      const res = await adminFetch('/api/admin/change-dev-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current_key: devKey, new_key: newKey.trim() }),
      });
      const d = await res.json();
      if (res.ok) {
        toast.success(d.message);
        sessionStorage.setItem(SESSION_KEY, newKey.trim());
        onKeyChanged(newKey.trim());
        setNewKey(''); setConfirm('');
      } else toast.error(d.error || 'فشل التغيير');
    } catch { toast.error('خطأ في الاتصال'); }
    setSaving(false);
  };

  return (
    <div className="space-y-3">
      <div className="p-3 rounded-lg bg-amber-900/20 border border-amber-700/50 text-xs text-amber-300">
        <p className="font-semibold mb-1">المفتاح الحالي مخفي لأسباب أمنية.</p>
        <p>أدخل المفتاح الجديد وتأكيده. بعد الحفظ ستحتاج لاستخدام المفتاح الجديد في المرة القادمة.</p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1">
          <Label className="text-xs text-zinc-400">المفتاح الجديد</Label>
          <Input type="password" dir="ltr" placeholder={t("الحد الأدنى 8 أحرف", "8 caractères minimum")} value={newKey} onChange={e => setNewKey(e.target.value)}
            className="bg-zinc-800 border-zinc-600 text-white font-mono placeholder:text-zinc-500" />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-zinc-400">تأكيد المفتاح</Label>
          <Input type="password" dir="ltr" placeholder={t("أعد كتابة المفتاح", "Retapez la clé")} value={confirm} onChange={e => setConfirm(e.target.value)}
            className={`bg-zinc-800 border-zinc-600 text-white font-mono placeholder:text-zinc-500 ${confirm && newKey !== confirm ? 'border-red-500' : confirm && newKey === confirm ? 'border-emerald-500' : ''}`} />
          {confirm && newKey !== confirm && <p className="text-xs text-red-400">المفتاحان غير متطابقين</p>}
          {confirm && newKey === confirm && newKey.length >= 8 && <p className="text-xs text-emerald-400">✓ متطابقان</p>}
        </div>
      </div>
      <Button onClick={save} disabled={saving || !newKey || !confirm || newKey !== confirm}
        className="gap-2 bg-amber-600 hover:bg-amber-700 text-white">
        {saving ? <><Loader2 className="h-4 w-4 animate-spin" />جاري الحفظ...</> : <><Shield className="h-4 w-4" />حفظ المفتاح الجديد</>}
      </Button>
    </div>
  );
}

// ─── License Section ──────────────────────────────────────────────────────────
function LicenseSection() {
  const { t } = useLanguage();
  const [licenses, setLicenses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showGen, setShowGen] = useState(false);
  const [holder, setHolder] = useState('');
  const [plan, setPlan] = useState('professional');
  const [days, setDays] = useState('365');
  const [domain, setDomain] = useState('');
  const [generating, setGenerating] = useState(false);
  const [revealKey, setRevealKey] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await adminFetch('/api/admin/licenses');
      if (res.ok) { const d = await res.json(); setLicenses(d.licenses || []); }
    } catch {} finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const generate = async () => {
    if (!holder.trim()) { toast.error('اسم الحامل مطلوب'); return; }
    setGenerating(true);
    try {
      const res = await adminFetch('/api/admin/licenses/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ holder_name: holder.trim(), plan, days_valid: parseInt(days), domain: domain.trim() }),
      });
      const d = await res.json();
      if (res.ok) {
        toast.success(`تم إنشاء المفتاح: ${d.key}`);
        navigator.clipboard.writeText(d.key).catch(() => {});
        setHolder(''); setDomain(''); setShowGen(false); load();
      } else toast.error(d.error || 'فشل الإنشاء');
    } catch { toast.error('خطأ'); }
    setGenerating(false);
  };

  const revoke = async (key: string) => {
    await adminFetch(`/api/admin/licenses/${encodeURIComponent(key)}/revoke`, { method: 'POST' });
    toast.success('تم إلغاء الترخيص'); load();
  };

  const del = async (key: string) => {
    await adminFetch(`/api/admin/licenses/${encodeURIComponent(key)}`, { method: 'DELETE' });
    toast.success('تم الحذف'); load();
  };

  const STATUS: Record<string, { label: string; color: string }> = {
    active: { label: 'نشط', color: 'bg-emerald-900/40 text-emerald-300 border-emerald-700' },
    pending: { label: 'معلق', color: 'bg-yellow-900/40 text-yellow-300 border-yellow-700' },
    revoked: { label: 'ملغى', color: 'bg-red-900/40 text-red-300 border-red-700' },
    expired: { label: 'منتهي', color: 'bg-zinc-800 text-zinc-400 border-zinc-600' },
  };
  const PLANS: Record<string, string> = { starter: 'مبتدئ', professional: 'احترافي', enterprise: 'مؤسسي', developer: 'مطور' };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-sm text-zinc-400">{licenses.length} ترخيص مسجل</span>
        <Button size="sm" onClick={() => setShowGen(v => !v)}
          className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs">
          <Plus className="h-3.5 w-3.5" />{showGen ? 'إلغاء' : 'إنشاء ترخيص'}
        </Button>
      </div>

      {showGen && (
        <div className="rounded-lg border border-zinc-700 bg-zinc-800/50 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-zinc-400">اسم الحامل</Label>
              <Input placeholder={t("مكتب المحامي...", "Cabinet de l'avocat...")} value={holder} onChange={e => setHolder(e.target.value)}
                className="bg-zinc-900 border-zinc-600 text-white placeholder:text-zinc-500" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-zinc-400">الخطة</Label>
              <select value={plan} onChange={e => setPlan(e.target.value)}
                className="w-full h-9 rounded-md border border-zinc-600 bg-zinc-900 text-white text-sm px-3">
                <option value="starter">مبتدئ — Starter</option>
                <option value="professional">احترافي — Professional</option>
                <option value="enterprise">مؤسسي — Enterprise</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-zinc-400">المدة (أيام)</Label>
              <Input type="number" dir="ltr" value={days} onChange={e => setDays(e.target.value)}
                className="bg-zinc-900 border-zinc-600 text-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-zinc-400">النطاق (اختياري)</Label>
              <Input dir="ltr" placeholder="example.com" value={domain} onChange={e => setDomain(e.target.value)}
                className="bg-zinc-900 border-zinc-600 text-white placeholder:text-zinc-500" />
            </div>
          </div>

          {/* Plan Features Preview */}
          <div className="rounded-md border border-zinc-700 bg-zinc-900/60 p-3 space-y-2">
            <p className="text-xs font-semibold text-zinc-400 uppercase tracking-wide">الميزات المضمنة في هذه الخطة</p>
            {plan === 'starter' && (
              <div className="space-y-1">
                <div className="flex flex-wrap gap-1.5">
                  {['الملفات', 'الجلسات', 'الموكلون', 'الفواتير', 'المستندات', 'المهام', 'المواعيد القانونية', 'الترويسات', 'المستخدمون'].map(f => (
                    <span key={f} className="text-[11px] bg-zinc-700 text-zinc-300 px-2 py-0.5 rounded-full">✓ {f}</span>
                  ))}
                </div>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {['التقارير', 'التحليلات', 'الذكاء الاصطناعي', 'المقالات', 'النشرة', 'محكمة النقض'].map(f => (
                    <span key={f} className="text-[11px] bg-zinc-800 text-zinc-600 px-2 py-0.5 rounded-full line-through">✗ {f}</span>
                  ))}
                </div>
              </div>
            )}
            {(plan === 'professional' || plan === 'enterprise') && (
              <div className="flex flex-wrap gap-1.5">
                {['الملفات', 'الجلسات', 'الموكلون', 'الفواتير', 'المستندات', 'المهام', 'المواعيد القانونية', 'الترويسات', 'المستخدمون', 'التقارير', 'التحليلات', 'الذكاء الاصطناعي', 'المقالات', 'النشرة', 'محكمة النقض', 'السيو', 'سجل العمليات'].map(f => (
                  <span key={f} className="text-[11px] bg-emerald-900/40 text-emerald-300 border border-emerald-800 px-2 py-0.5 rounded-full">✓ {f}</span>
                ))}
              </div>
            )}
          </div>

          <Button onClick={generate} disabled={generating} className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm">
            {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Key className="h-3.5 w-3.5" />}
            إنشاء وتنزيل المفتاح
          </Button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-zinc-500" />
        </div>
      ) : licenses.length === 0 ? (
        <p className="text-center text-zinc-500 text-sm py-6">لا توجد تراخيص بعد</p>
      ) : (
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {licenses.map((l: any) => (
            <div key={l.key} className="rounded-lg border border-zinc-700 bg-zinc-800/30 p-3">
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-white">{l.holder_name}</span>
                    <Badge className={`text-[10px] border ${STATUS[l.status]?.color || 'bg-zinc-800 text-zinc-400 border-zinc-600'}`}>
                      {STATUS[l.status]?.label || l.status}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] border-zinc-600 text-zinc-400">
                      {PLANS[l.plan] || l.plan}
                    </Badge>
                    {l.days_left !== null && (
                      <span className="text-[10px] text-zinc-500">{l.days_left} يوم متبقي</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="text-[11px] font-mono text-zinc-400 bg-zinc-900 px-2 py-0.5 rounded">
                      {revealKey === l.key ? l.key : l.key_preview || '••••••••••••'}
                    </code>
                    <button onClick={() => setRevealKey(revealKey === l.key ? null : l.key)}
                      className="text-zinc-500 hover:text-zinc-300 transition-colors">
                      {revealKey === l.key ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </button>
                    {revealKey === l.key && (
                      <button onClick={() => { navigator.clipboard.writeText(l.key); toast.success('تم النسخ'); }}
                        className="text-zinc-500 hover:text-zinc-300 transition-colors">
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {l.domain && <p className="text-[10px] text-zinc-500">{l.domain}</p>}
                </div>
                <div className="flex gap-1 shrink-0">
                  {l.status === 'active' && (
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-amber-400 hover:text-amber-300 hover:bg-amber-900/20"
                      title="إلغاء" onClick={() => revoke(l.key)}>
                      <AlertTriangle className="h-3.5 w-3.5" />
                    </Button>
                  )}
                  <Button variant="ghost" size="icon" className="h-7 w-7 text-red-400 hover:text-red-300 hover:bg-red-900/20"
                    title="حذف" onClick={() => del(l.key)}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ─── AI Quick Section ─────────────────────────────────────────────────────────
function AIQuickSection() {
  return (
    <div className="space-y-3">
      <p className="text-sm text-zinc-400">
        إعدادات الذكاء الاصطناعي (مزود API، مفاتيح، النماذج) متاحة في الصفحة المخصصة لها.
      </p>
      <Link to="/dashboard/ai-settings" target="_blank">
        <Button variant="outline" className="gap-2 border-zinc-600 text-zinc-300 hover:bg-zinc-700">
          <Brain className="h-4 w-4 text-indigo-400" />
          فتح إعدادات الذكاء الاصطناعي
          <ChevronRight className="h-3.5 w-3.5" />
        </Button>
      </Link>
    </div>
  );
}

// ─── Main DevPanel ─────────────────────────────────────────────────────────────
type Tab = 'server' | 'releases' | 'devkey' | 'licenses' | 'ai';

const TABS: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'server',   label: 'السيرفر',     icon: Server },
  { id: 'releases', label: 'الإصدارات',   icon: Rocket },
  { id: 'devkey',   label: 'مفتاح المطور', icon: Key },
  { id: 'licenses', label: 'التراخيص',    icon: Shield },
  { id: 'ai',       label: 'الذكاء',      icon: Brain },
];

function DevPanelContent({ devKey, onLogout }: { devKey: string; onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('server');
  const [currentDevKey, setCurrentDevKey] = useState(devKey);

  const SECTION_TITLES: Record<Tab, string> = {
    server:   'السيرفر والنشر',
    releases: 'إدارة الإصدارات',
    devkey:   'تغيير مفتاح المطور',
    licenses: 'إدارة التراخيص',
    ai:       'الذكاء الاصطناعي',
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white" dir="rtl">
      {/* Top Bar */}
      <div className="h-14 border-b border-zinc-800 bg-zinc-900/80 backdrop-blur-sm flex items-center px-6 gap-4 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          <div className="h-8 w-8 rounded-lg bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center shrink-0">
            <Terminal className="h-4 w-4 text-indigo-400" />
          </div>
          <div>
            <p className="text-sm font-bold text-white leading-tight">لوحة المطور</p>
            <p className="text-[10px] text-zinc-500 leading-tight">Developer Console</p>
          </div>
        </div>
        <div className="flex-1" />
        <Link to="/dashboard" target="_blank">
          <Button variant="ghost" size="sm" className="gap-2 text-zinc-400 hover:text-zinc-200 text-xs">
            <Home className="h-3.5 w-3.5" />لوحة العملاء
          </Button>
        </Link>
        <Button variant="ghost" size="sm" onClick={onLogout}
          className="gap-2 text-red-400 hover:text-red-300 hover:bg-red-900/20 text-xs">
          <LogOut className="h-3.5 w-3.5" />خروج
        </Button>
      </div>

      <div className="flex min-h-[calc(100vh-56px)]">
        {/* Sidebar */}
        <div className="w-52 shrink-0 border-l border-zinc-800 bg-zinc-900/50 p-3 flex flex-col gap-1 hidden md:flex">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all ${
                tab === t.id
                  ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
              }`}
            >
              <t.icon className={`h-4 w-4 shrink-0 ${tab === t.id ? 'text-indigo-400' : ''}`} />
              {t.label}
            </button>
          ))}
        </div>

        {/* Mobile Tabs */}
        <div className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-zinc-900 border-t border-zinc-800 flex">
          {TABS.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`flex-1 flex flex-col items-center gap-1 py-2 text-[10px] transition-colors ${tab === t.id ? 'text-indigo-400' : 'text-zinc-500'}`}>
              <t.icon className="h-4 w-4" />
              {t.label}
            </button>
          ))}
        </div>

        {/* Content */}
        <div className="flex-1 p-6 pb-20 md:pb-6 overflow-auto">
          <div className="max-w-3xl mx-auto">
            <div className="mb-6">
              <h2 className="text-lg font-bold text-white">{SECTION_TITLES[tab]}</h2>
              <div className="h-0.5 w-12 bg-indigo-500 mt-1 rounded-full" />
            </div>

            {tab === 'server'   && <ServerSection devKey={currentDevKey} />}
            {tab === 'releases' && <ReleaseSection devKey={currentDevKey} />}
            {tab === 'devkey'   && <DevKeySection devKey={currentDevKey} onKeyChanged={k => { setCurrentDevKey(k); }} />}
            {tab === 'licenses' && <LicenseSection />}
            {tab === 'ai'       && <AIQuickSection />}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Entry Point ──────────────────────────────────────────────────────────────
export default function DevPanel() {
  const [authed, setAuthed] = useState(false);
  const [devKey, setDevKey] = useState('');

  useEffect(() => {
    const stored = sessionStorage.getItem(SESSION_KEY);
    if (stored) { setDevKey(stored); setAuthed(true); }
  }, []);

  const logout = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setAuthed(false);
    setDevKey('');
  };

  if (!authed) return <DevAuthGate onAuth={() => { setDevKey(sessionStorage.getItem(SESSION_KEY) || ''); setAuthed(true); }} />;
  return <DevPanelContent devKey={devKey} onLogout={logout} />;
}
