import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Brain, CheckCircle2, XCircle, AlertTriangle, Loader2, Key,
  RefreshCw, Eye, EyeOff, Trash2, Shield, Zap, Server, ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { getAuthToken } from '@/lib/authClient';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import { useLanguage } from '@/context/LanguageContext';

interface ProviderOption {
  id: string;
  label: string;
  chatModel: string;
  embeddingModel: string;
}

interface AIStatus {
  provider: string;
  providerLabel: string;
  chatModel: string;
  embeddingModel: string;
  hasKey: boolean;
  maskedKey: string;
  connectionStatus: 'connected' | 'error' | 'no_key';
  errorMessage: string;
  availableProviders: ProviderOption[];
}

const PROVIDER_HELP: Record<string, { url: string; label: string; keyHint: string }> = {
  gemini: {
    url: 'https://aistudio.google.com/apikey',
    label: 'Google AI Studio',
    keyHint: 'AIza...',
  },
  openai: {
    url: 'https://platform.openai.com/api-keys',
    label: 'OpenAI Platform',
    keyHint: 'sk-...',
  },
};

export default function AISettings() {
  const { t, lang } = useLanguage();
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<string>('gemini');
  const [testResult, setTestResult] = useState<{ valid: boolean; message: string } | null>(null);

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    try {
      const token = getAuthToken();
      const resp = await fetch('/api/ai-settings/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (resp.ok) {
        const data = await resp.json();
        setStatus(data);
        setSelectedProvider(data.provider || 'gemini');
      } else if (resp.status === 403) {
        toast.error(t('ليس لديك صلاحية الوصول لهذه الصفحة', 'Vous n\'avez pas accès à cette page'));
      }
    } catch {
      toast.error(t('فشل تحميل حالة الذكاء الاصطناعي', 'Échec du chargement du statut IA'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchStatus(); }, [fetchStatus]);

  const handleTestKey = async () => {
    if (!newKey.trim()) { toast.error(t('يرجى إدخال مفتاح API أولاً', 'Veuillez d\'abord saisir une clé API')); return; }
    setTesting(true);
    setTestResult(null);
    try {
      const token = getAuthToken();
      const resp = await fetch('/api/ai-settings/test-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ apiKey: newKey.trim(), provider: selectedProvider }),
      });
      const result = await resp.json();
      setTestResult(result);
      if (result.valid) toast.success(result.message);
      else toast.error(result.message);
    } catch {
      toast.error(t('فشل اختبار المفتاح', 'Échec du test de la clé'));
    } finally {
      setTesting(false);
    }
  };

  const handleSaveKey = async () => {
    if (!newKey.trim()) { toast.error(t('يرجى إدخال مفتاح API أولاً', 'Veuillez d\'abord saisir une clé API')); return; }
    setSaving(true);
    try {
      const token = getAuthToken();
      const resp = await fetch('/api/ai-settings/update-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ apiKey: newKey.trim(), provider: selectedProvider }),
      });
      const result = await resp.json();
      if (result.success) {
        toast.success(result.message);
        setNewKey('');
        setTestResult(null);
        await fetchStatus();
      } else {
        toast.error(result.error || t('فشل حفظ المفتاح', 'Échec de l\'enregistrement de la clé'));
      }
    } catch {
      toast.error(t('فشل حفظ المفتاح', 'Échec de l\'enregistrement de la clé'));
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveKey = async () => {
    if (!confirm(t('هل تريد حذف مفتاح API؟ سيتوقف الذكاء الاصطناعي عن العمل.', 'Voulez-vous supprimer la clé API ? L\'IA cessera de fonctionner.'))) return;
    setRemoving(true);
    try {
      const token = getAuthToken();
      const resp = await fetch('/api/ai-settings/remove-key', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const result = await resp.json();
      if (result.success) {
        toast.success(result.message);
        await fetchStatus();
      }
    } catch {
      toast.error(t('فشل حذف المفتاح', 'Échec de la suppression de la clé'));
    } finally {
      setRemoving(false);
    }
  };

  const statusConfig = {
    connected: {
      icon: CheckCircle2,
      label: t('متصل', 'Connecté'),
      color: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/30',
      badgeColor: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400',
    },
    error: {
      icon: XCircle,
      label: t('خطأ', 'Erreur'),
      color: 'bg-red-500/10 text-red-600 border-red-500/30',
      badgeColor: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400',
    },
    no_key: {
      icon: AlertTriangle,
      label: t('غير مُعدّ', 'Non configuré'),
      color: 'bg-amber-500/10 text-amber-600 border-amber-500/30',
      badgeColor: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400',
    },
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const cs = status ? statusConfig[status.connectionStatus] : statusConfig.no_key;
  const StatusIcon = cs.icon;
  const providerHelp = PROVIDER_HELP[selectedProvider] || PROVIDER_HELP.gemini;
  const selectedProviderInfo = status?.availableProviders?.find(p => p.id === selectedProvider);

  return (
    <div className="space-y-6 max-w-3xl mx-auto">
      <AutoBreadcrumb />

      <div className="flex items-center gap-3">
        <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
          <Brain className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 className="text-xl font-bold">{t('إعدادات الذكاء الاصطناعي', 'Paramètres IA')}</h1>
          <p className="text-sm text-muted-foreground">{t('اختر المزوّد وأدخل مفتاح API', 'Choisissez le fournisseur et entrez votre clé API')}</p>
        </div>
      </div>

      {status && status.connectionStatus !== 'connected' && (
        <Alert variant={status.connectionStatus === 'error' ? 'destructive' : 'default'}
               className={status.connectionStatus === 'no_key' ? 'border-amber-500/50 bg-amber-50/50 dark:bg-amber-950/20' : ''}>
          <StatusIcon className="h-4 w-4" />
          <AlertTitle>
            {status.connectionStatus === 'no_key' ? t('الذكاء الاصطناعي غير مفعّل', 'IA non activée') : t('فشل اتصال الذكاء الاصطناعي', 'Échec de la connexion IA')}
          </AlertTitle>
          <AlertDescription className="mt-1">
            {status.errorMessage}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base flex items-center gap-2">
                <Server className="h-4 w-4" />
                {t('حالة الاتصال', 'État de la connexion')}
              </CardTitle>
              <CardDescription>{t('معلومات الاتصال بنموذج الذكاء الاصطناعي', 'Informations de connexion au modèle IA')}</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={fetchStatus} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 me-1.5 ${loading ? 'animate-spin' : ''}`} />
              {t('تحديث', 'Actualiser')}
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center gap-3 p-3 rounded-lg border">
              <StatusIcon className={`h-5 w-5 ${
                status?.connectionStatus === 'connected' ? 'text-emerald-500' :
                status?.connectionStatus === 'error' ? 'text-red-500' : 'text-amber-500'
              }`} />
              <div>
                <p className="text-xs text-muted-foreground">{t('الحالة', 'Statut')}</p>
                <Badge className={cs.badgeColor}>{cs.label}</Badge>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-lg border">
              <Shield className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-xs text-muted-foreground">{t('المزوّد', 'Fournisseur')}</p>
                <p className="text-sm font-medium">{status?.providerLabel || t('غير محدد', 'Non défini')}</p>
              </div>
            </div>

            <div className="flex items-center gap-3 p-3 rounded-lg border">
              <Key className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-xs text-muted-foreground">{t('مفتاح API', 'Clé API')}</p>
                <p className="text-sm font-mono" dir="ltr">
                  {status?.hasKey ? status.maskedKey : t('— غير محدد —', '— Non définie —')}
                </p>
              </div>
            </div>

            {status?.connectionStatus === 'connected' && (
              <div className="flex items-center gap-3 p-3 rounded-lg border">
                <Zap className="h-5 w-5 text-primary" />
                <div>
                  <p className="text-xs text-muted-foreground">{t('النماذج', 'Modèles')}</p>
                  <p className="text-sm">{status.chatModel} + {status.embeddingModel}</p>
                </div>
              </div>
            )}
          </div>

          {status?.connectionStatus === 'error' && status.errorMessage && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800">
              <p className="text-sm text-red-700 dark:text-red-400 flex items-start gap-2">
                <XCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span><strong>{t('سبب الخطأ:', 'Cause de l\'erreur :')}</strong> {status.errorMessage}</span>
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base flex items-center gap-2">
            <Key className="h-4 w-4" />
            {status?.hasKey ? t('تحديث إعدادات الذكاء الاصطناعي', 'Mettre à jour les paramètres IA') : t('إعداد الذكاء الاصطناعي', 'Configurer l\'IA')}
          </CardTitle>
          <CardDescription>
            {t('اختر المزوّد وأدخل مفتاح API لتفعيل الاستشارة القانونية والبحث الدلالي وإنشاء المستندات', 'Choisissez le fournisseur et entrez la clé API pour activer la consultation juridique, la recherche sémantique et la rédaction de documents')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label>{t('مزوّد خدمة الذكاء الاصطناعي', 'Fournisseur de service IA')}</Label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(status?.availableProviders || [
                { id: 'gemini', label: 'Google Gemini', chatModel: 'gemini-2.5-pro', embeddingModel: 'text-embedding-004' },
                { id: 'openai', label: 'OpenAI', chatModel: 'gpt-4o', embeddingModel: 'text-embedding-3-small' },
              ]).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => { setSelectedProvider(p.id); setTestResult(null); }}
                  className={`p-4 rounded-lg border-2 text-start transition-all ${
                    selectedProvider === p.id
                      ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                      : 'border-muted hover:border-primary/40'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className={`h-3 w-3 rounded-full border-2 ${
                      selectedProvider === p.id ? 'border-primary bg-primary' : 'border-muted-foreground'
                    }`} />
                    <span className="font-semibold text-sm">{p.label}</span>
                  </div>
                  <div className="space-y-1 text-xs text-muted-foreground">
                    <p>Chat : <span className="font-mono text-foreground/80">{p.chatModel}</span></p>
                    <p>Embedding : <span className="font-mono text-foreground/80">{p.embeddingModel}</span></p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="api-key">{t('مفتاح API', 'Clé API')} — {PROVIDER_HELP[selectedProvider]?.label || selectedProvider}</Label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Input
                  id="api-key"
                  type={showKey ? 'text' : 'password'}
                  placeholder={t(`أدخل المفتاح (${providerHelp.keyHint})`, `Entrez la clé (${providerHelp.keyHint})`)}
                  value={newKey}
                  onChange={(e) => { setNewKey(e.target.value); setTestResult(null); }}
                  dir="ltr"
                  className="font-mono pe-10"
                />
                <button
                  type="button"
                  onClick={() => setShowKey(!showKey)}
                  className="absolute start-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('احصل على مفتاح من', 'Obtenez une clé depuis')}{' '}
              <a href={providerHelp.url} target="_blank" rel="noopener noreferrer" className="text-primary underline hover:no-underline inline-flex items-center gap-0.5">
                {providerHelp.label}
                <ExternalLink className="h-3 w-3" />
              </a>
            </p>
          </div>

          {testResult && (
            <div className={`p-3 rounded-lg border flex items-start gap-2 ${
              testResult.valid
                ? 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-800'
                : 'bg-red-50 dark:bg-red-950/20 border-red-200 dark:border-red-800'
            }`}>
              {testResult.valid
                ? <CheckCircle2 className="h-4 w-4 text-emerald-600 mt-0.5 shrink-0" />
                : <XCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
              }
              <p className={`text-sm ${testResult.valid ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                {testResult.message}
              </p>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={handleTestKey} disabled={testing || !newKey.trim()}>
              {testing ? <Loader2 className="h-4 w-4 me-1.5 animate-spin" /> : <RefreshCw className="h-4 w-4 me-1.5" />}
              {t('اختبار المفتاح', 'Tester la clé')}
            </Button>

            <Button onClick={handleSaveKey} disabled={saving || !newKey.trim()}>
              {saving ? <Loader2 className="h-4 w-4 me-1.5 animate-spin" /> : <Key className="h-4 w-4 me-1.5" />}
              {t('حفظ وتفعيل', 'Enregistrer et activer')}
            </Button>

            {status?.hasKey && (
              <Button variant="destructive" size="sm" onClick={handleRemoveKey} disabled={removing} className="ms-auto">
                {removing ? <Loader2 className="h-4 w-4 me-1.5 animate-spin" /> : <Trash2 className="h-4 w-4 me-1.5" />}
                {t('حذف المفتاح', 'Supprimer la clé')}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-4">
          <CardTitle className="text-base flex items-center gap-2">
            <Brain className="h-4 w-4" />
            {t('الخدمات المعنية', 'Services concernés')}
          </CardTitle>
          <CardDescription>
            {t('قائمة الوظائف المعتمدة على مفتاح API', 'Liste des fonctionnalités dépendant de la clé API')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {[
              { name: t('الاستشارة القانونية بالذكاء الاصطناعي', 'Consultation juridique IA'), path: '/ai-consultation', desc: t('محادثة مع مساعد قانوني ذكي', 'Conversation avec un assistant juridique intelligent') },
              { name: t('البحث الدلالي في قرارات النقض', 'Recherche sémantique des arrêts de cassation'), path: '/dashboard/ruling-search', desc: t('بحث متقدم بالفهم اللغوي', 'Recherche avancée par compréhension linguistique') },
              { name: t('إنشاء المستندات القانونية', 'Rédaction de documents juridiques'), path: '/dashboard/document-generator', desc: t('إنشاء المذكرات والمستندات بالذكاء الاصطناعي', 'Création de mémoires et documents par IA') },
              { name: t('تحليل وتصنيف القرارات القضائية', 'Analyse et classification des décisions judiciaires'), path: '/dashboard/cassation', desc: t('معالجة وتحليل نصوص القرارات', 'Traitement et analyse des textes de décisions') },
            ].map((service) => (
              <div key={service.path} className="flex items-center gap-3 p-3 rounded-lg border hover:bg-accent/50 transition-colors">
                <div className={`h-2 w-2 rounded-full shrink-0 ${
                  status?.connectionStatus === 'connected' ? 'bg-emerald-500' : 'bg-red-400'
                }`} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium">{service.name}</p>
                  <p className="text-xs text-muted-foreground">{service.desc}</p>
                </div>
                <Badge variant={status?.connectionStatus === 'connected' ? 'secondary' : 'destructive'} className="text-[10px] shrink-0">
                  {status?.connectionStatus === 'connected' ? t('متاح', 'Disponible') : t('معطّل', 'Désactivé')}
                </Badge>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
