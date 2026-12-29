import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { getAuthToken } from '@/lib/authClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useLanguage } from '@/context/LanguageContext';
import {
  ArrowDownCircle,
  CheckCircle2,
  Loader2,
  X,
  Sparkles,
  ShieldAlert,
  Terminal,
  ChevronDown,
  KeyRound,
  Package,
} from 'lucide-react';
import { toast } from 'sonner';

interface UpdateInfo {
  hasUpdate: boolean;
  installedVersion: string;
  latestVersion?: string;
  title?: string;
  description?: string;
  changelog?: string[];
  publishedAt?: string;
  deployEnabled: boolean;
}

type DeployState = 'idle' | 'deploying' | 'success' | 'error';

const CHECK_INTERVAL = 5 * 60 * 1000;

const UpdateNotifier = () => {
  const { role } = useAuth();
  const { t, lang } = useLanguage();
  const [update, setUpdate] = useState<UpdateInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [deployState, setDeployState] = useState<DeployState>('idle');
  const [licenseKey, setLicenseKey] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [deployLog, setDeployLog] = useState<string[]>([]);
  const [showLog, setShowLog] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);

  const isDirector = role === 'director';

  const checkForUpdates = useCallback(async () => {
    // director only (the route needs a director's token); other roles never see the banner
    const token = getAuthToken();
    if (!isDirector || !token) return;
    try {
      const res = await fetch('/api/admin/update-check', { headers: { Authorization: `Bearer ${token}` } });
      if (res.ok) {
        const data: UpdateInfo = await res.json();
        setUpdate(data);
        if (!data.hasUpdate) {
          setDismissed(false);
        }
      }
    } catch {}
  }, [isDirector]);

  useEffect(() => {
    checkForUpdates();
    const interval = setInterval(checkForUpdates, CHECK_INTERVAL);
    return () => clearInterval(interval);
  }, [checkForUpdates]);

  const runUpdate = async () => {
    if (!licenseKey.trim()) {
      toast.error(t('يرجى إدخال مفتاح الترخيص', 'Veuillez entrer la clé de licence'));
      return;
    }
    setDeployState('deploying');
    setDeployLog([]);
    setShowLog(false);
    try {
      const res = await fetch('/api/admin/deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_key: licenseKey.trim().toUpperCase() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setDeployState('error');
        setDeployLog(data.log || [data.error || t('فشل التحديث', 'Échec de la mise à jour')]);
        setShowLog(true);
        toast.error(data.error || t('فشل التحديث', 'Échec de la mise à jour'));
      } else {
        setDeployState('success');
        setDeployLog(data.log || []);
        toast.success(data.message || t('تم التحديث بنجاح', 'Mise à jour réussie'));
        setLicenseKey('');
        setShowKeyInput(false);
        setTimeout(() => {
          window.location.reload();
        }, 8000);
      }
    } catch {
      setDeployState('error');
      toast.error(t('خطأ في الاتصال بالخادم', 'Erreur de connexion au serveur'));
    }
  };

  if (!update?.hasUpdate || dismissed) return null;

  const timeAgo = update.publishedAt
    ? (() => {
        const diff = Date.now() - new Date(update.publishedAt).getTime();
        const mins = Math.floor(diff / 60000);
        if (mins < 1) return t('الآن', 'À l\'instant');
        if (mins < 60) return t(`منذ ${mins} دقيقة`, `Il y a ${mins} minute(s)`);
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return t(`منذ ${hrs} ساعة`, `Il y a ${hrs} heure(s)`);
        const days = Math.floor(hrs / 24);
        return t(`منذ ${days} يوم`, `Il y a ${days} jour(s)`);
      })()
    : '';

  return (
    <div className="w-full border-b border-blue-200 dark:border-blue-800 bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-50 dark:from-blue-950/40 dark:via-indigo-950/40 dark:to-blue-950/40 animate-in slide-in-from-top duration-300">
      <div className="max-w-screen-xl mx-auto px-5 md:px-8 py-3">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="h-8 w-8 rounded-lg bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center">
              <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <div>
              <p className="text-sm font-bold text-blue-900 dark:text-blue-100">
                {update.title || t('تحديث جديد متاح', 'Nouvelle mise à jour disponible')}
              </p>
              <div className="flex items-center gap-2 text-xs text-blue-700/80 dark:text-blue-300/70">
                <span className="flex items-center gap-1">
                  <Package className="h-3 w-3" />
                  v{update.latestVersion}
                </span>
                {timeAgo && <span>· {timeAgo}</span>}
              </div>
            </div>
          </div>

          <p className="text-sm text-blue-800/70 dark:text-blue-200/60 truncate flex-1 min-w-0 hidden sm:block">
            {update.description}
          </p>

          <div className="flex items-center gap-2 shrink-0 ms-auto sm:ms-0">
            {update.changelog && update.changelog.length > 0 && (
              <button
                onClick={() => setShowChangelog((v) => !v)}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer hidden sm:inline"
              >
                {t('ما الجديد؟', 'Quoi de neuf ?')}
              </button>
            )}

            {isDirector ? (
              <>
                {deployState === 'success' ? (
                  <div className="flex items-center gap-2 text-sm text-green-700 dark:text-green-400 font-medium">
                    <CheckCircle2 className="h-4 w-4" />
                    {t('تم التحديث بنجاح', 'Mise à jour réussie')}
                  </div>
                ) : deployState === 'deploying' ? (
                  <div className="flex items-center gap-2 text-sm text-blue-700 dark:text-blue-300 font-medium">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t('جاري التحديث...', 'Mise à jour en cours...')}
                  </div>
                ) : showKeyInput ? (
                  <div className="flex items-center gap-2">
                    <div className="relative">
                      <KeyRound className="absolute start-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-blue-400" />
                      <Input
                        type="text"
                        dir="ltr"
                        placeholder="MHMT-XXXX-XXXX-XXXX"
                        value={licenseKey}
                        onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                        onKeyDown={(e) => e.key === 'Enter' && runUpdate()}
                        className="h-8 w-52 text-sm font-mono tracking-wider bg-white/80 dark:bg-gray-900/80 border-blue-200 dark:border-blue-800 ps-8 text-center"
                        autoFocus
                      />
                    </div>
                    <Button
                      size="sm"
                      onClick={runUpdate}
                      disabled={!licenseKey.trim()}
                      className="h-8 gap-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                    >
                      <ArrowDownCircle className="h-3.5 w-3.5" />
                      {t('تحديث', 'Mettre à jour')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setShowKeyInput(false)}
                      className="h-8 w-8 p-0 text-blue-600/60"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    onClick={() => {
                      if (!update.deployEnabled) {
                        toast.error(
                          t(
                            'لا يوجد ترخيص نشط — يرجى تفعيل مفتاح الترخيص في الإعدادات أولا',
                            "Aucune licence active — veuillez d'abord activer la clé de licence dans les paramètres"
                          )
                        );
                        return;
                      }
                      setShowKeyInput(true);
                    }}
                    className="h-8 gap-1.5 text-sm bg-blue-600 hover:bg-blue-700 text-white shadow-sm"
                  >
                    <ArrowDownCircle className="h-3.5 w-3.5" />
                    {t('تحديث الآن', 'Mettre à jour maintenant')}
                  </Button>
                )}
              </>
            ) : (
              <div className="flex items-center gap-2 text-xs text-blue-700/70 dark:text-blue-300/60 bg-blue-100/50 dark:bg-blue-900/30 px-3 py-1.5 rounded-lg">
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>{t('تواصل مع المدير لتفعيل التحديث', 'Contactez le directeur pour activer la mise à jour')}</span>
              </div>
            )}

            <Button
              size="sm"
              variant="ghost"
              onClick={() => setDismissed(true)}
              className="h-8 w-8 p-0 text-blue-600/40 hover:text-blue-600 dark:text-blue-400/40 dark:hover:text-blue-400"
              title={t('إخفاء', 'Masquer')}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {showChangelog && update.changelog && update.changelog.length > 0 && (
          <div className="mt-3 bg-blue-50/50 dark:bg-blue-950/30 border border-blue-100 dark:border-blue-900 rounded-lg p-3">
            <p className="text-xs font-bold text-blue-900 dark:text-blue-100 mb-2">{t(`ما الجديد في الإصدار v${update.latestVersion}:`, `Quoi de neuf dans v${update.latestVersion} :`)}</p>
            <ul className="space-y-1">
              {update.changelog.map((item, i) => (
                <li key={i} className="text-xs text-blue-800/80 dark:text-blue-200/70 flex items-start gap-2">
                  <span className="text-blue-500 mt-0.5">•</span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        {deployState === 'error' && deployLog.length > 0 && (
          <div className="mt-3">
            <button
              onClick={() => setShowLog((v) => !v)}
              className="flex items-center gap-1.5 text-xs text-red-600 dark:text-red-400 font-medium cursor-pointer hover:opacity-80"
            >
              <Terminal className="h-3 w-3" />
              {t('سجل التحديث', 'Journal de mise à jour')}
              <ChevronDown
                className={cn(
                  'h-3 w-3 transition-transform',
                  showLog && 'rotate-180'
                )}
              />
            </button>
            {showLog && (
              <pre
                dir="ltr"
                className="mt-2 text-xs bg-gray-900 text-green-400 p-3 rounded-lg overflow-x-auto max-h-48 font-mono leading-relaxed"
              >
                {deployLog.join('\n\n')}
              </pre>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default UpdateNotifier;
