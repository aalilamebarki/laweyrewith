import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { ShieldCheck, ShieldOff, Key, Loader2, CalendarClock, User, Zap, RefreshCw } from 'lucide-react';
import { getAuthHeaders } from '@/lib/authClient';
import { useLanguage } from '@/context/LanguageContext';

interface LicenseStatus {
  active: boolean;
  plan?: string;
  holder_name?: string;
  expires_at?: string;
  days_left?: number;
  key_preview?: string;
  features?: string[];
  message?: string;
}

export default function LicenseSection() {
  const { t, lang } = useLanguage();
  const [status, setStatus] = useState<LicenseStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState(false);
  const [licenseKey, setLicenseKey] = useState('');
  const [holderName, setHolderName] = useState('');
  const [showForm, setShowForm] = useState(false);

  const PLAN_LABELS: Record<string, { ar: string; fr: string }> = {
    professional: { ar: 'احترافي', fr: 'Professionnel' },
    enterprise: { ar: 'مؤسسات', fr: 'Entreprise' },
    starter: { ar: 'مبتدئ', fr: 'Débutant' },
  };

  useEffect(() => {
    fetchStatus();
  }, []);

  const fetchStatus = async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/license/status');
      const data = await res.json();
      setStatus(data);
    } catch {
      setStatus({ active: false, message: t('تعذر التحقق من الرخصة', 'Impossible de vérifier la licence') });
    } finally {
      setLoading(false);
    }
  };

  const activate = async () => {
    if (!licenseKey.trim()) { toast.error(t('أدخل رمز الرخصة', 'Entrez le code de licence')); return; }
    setActivating(true);
    try {
      const res = await fetch('/api/license/activate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ license_key: licenseKey.trim(), holder_name: holderName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) { toast.error(data.error || t('فشل التفعيل', "Échec de l'activation")); return; }
      toast.success(t('تم تفعيل الرخصة بنجاح!', 'Licence activée avec succès !'));
      setShowForm(false);
      setLicenseKey('');
      fetchStatus();
    } catch {
      toast.error(t('خطأ في الاتصال', 'Erreur de connexion'));
    } finally {
      setActivating(false);
    }
  };

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR', { year: 'numeric', month: 'long', day: 'numeric' });
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 py-6">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{t('جارٍ التحقق من الرخصة...', 'Vérification de la licence en cours...')}</span>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-2 border-dashed border-muted">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {status?.active ? (
              <ShieldCheck className="h-6 w-6 text-emerald-500" />
            ) : (
              <ShieldOff className="h-6 w-6 text-amber-500" />
            )}
            <div>
              <CardTitle className="text-base">{t('رخصة النظام', 'Licence du système')}</CardTitle>
              <CardDescription>{t('تفعيل وإدارة الاشتراك', "Activation et gestion de l'abonnement")}</CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="icon" onClick={fetchStatus} title={t('تحديث', 'Actualiser')}>
              <RefreshCw className="h-4 w-4" />
            </Button>
            {status?.active ? (
              <Badge className="bg-emerald-100 text-emerald-700 border-emerald-200">{t('نشط', 'Actif')}</Badge>
            ) : (
              <Badge variant="outline" className="text-amber-600 border-amber-300">{t('غير مفعّل', 'Non activé')}</Badge>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {status?.active ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex items-center gap-2 text-sm">
              <Zap className="h-4 w-4 text-emerald-500" />
              <span className="text-muted-foreground">{t('الباقة :', 'Forfait :')}</span>
              <span className="font-medium">{PLAN_LABELS[status.plan || '']?.[lang] || status.plan || '—'}</span>
            </div>
            {status.holder_name && (
              <div className="flex items-center gap-2 text-sm">
                <User className="h-4 w-4 text-blue-500" />
                <span className="text-muted-foreground">{t('صاحب الرخصة :', 'Titulaire :')}</span>
                <span className="font-medium">{status.holder_name}</span>
              </div>
            )}
            <div className="flex items-center gap-2 text-sm">
              <CalendarClock className="h-4 w-4 text-orange-500" />
              <span className="text-muted-foreground">{t('تنتهي في :', 'Expire le :')}</span>
              <span className="font-medium">{formatDate(status.expires_at)}</span>
            </div>
            {status.days_left !== undefined && (
              <div className="flex items-center gap-2 text-sm">
                <Key className="h-4 w-4 text-purple-500" />
                <span className="text-muted-foreground">{t('الرمز :', 'Code :')}</span>
                <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded">{status.key_preview}</span>
              </div>
            )}
            {status.days_left !== undefined && status.days_left < 30 && (
              <div className="col-span-2 rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-700">
                {t(
                  `متبقي ${status.days_left} يوم(أيام) قبل انتهاء صلاحية الرخصة. جدّد اشتراكك لمتابعة تلقي التحديثات.`,
                  `Il reste ${status.days_left} jour(s) avant l'expiration de la licence. Renouvelez votre abonnement pour continuer à recevoir les mises à jour.`
                )}
              </div>
            )}
            {status.features && status.features.length > 0 && (
              <div className="col-span-2">
                <p className="text-xs text-muted-foreground mb-2">{t('الميزات المفعّلة :', 'Fonctionnalités activées :')}</p>
                <div className="flex flex-wrap gap-1">
                  {(status.features as string[]).map((f) => (
                    <Badge key={f} variant="secondary" className="text-xs">{f}</Badge>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-lg bg-amber-50 border border-amber-200 p-4 text-sm text-amber-800">
            <p className="font-medium mb-1">{t('لا توجد رخصة نشطة', 'Aucune licence active')}</p>
            <p className="text-xs text-amber-600">
              {status?.message || t(
                'فعّل رخصتك للاستفادة من تحديثات الأمان والميزات الجديدة.',
                'Activez votre licence pour bénéficier des mises à jour de sécurité et des nouvelles fonctionnalités.'
              )}
            </p>
          </div>
        )}

        {!showForm ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowForm(true)}
            className="gap-2"
          >
            <Key className="h-4 w-4" />
            {status?.active ? t('تحديث الرخصة', 'Mettre à jour la licence') : t('تفعيل الرخصة', 'Activer la licence')}
          </Button>
        ) : (
          <div className="space-y-3 rounded-lg border p-4 bg-muted/30">
            <div className="space-y-1">
              <Label htmlFor="license-holder">{t('اسم صاحب الرخصة (اختياري)', 'Nom du titulaire (optionnel)')}</Label>
              <Input
                id="license-holder"
                placeholder={t('مثال: مكتب الأستاذ...', 'Ex : Cabinet Me Dupont...')}
                value={holderName}
                onChange={e => setHolderName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="license-key">{t('رمز الرخصة *', 'Code de licence *')}</Label>
              <Input
                id="license-key"
                placeholder="MHMT-XXXX-XXXX-XXXX"
                value={licenseKey}
                onChange={e => setLicenseKey(e.target.value.toUpperCase())}
                className="font-mono tracking-widest"
                dir="ltr"
              />
              <p className="text-xs text-muted-foreground">{t('الصيغة : MHMT-XXXX-XXXX-XXXX', 'Format : MHMT-XXXX-XXXX-XXXX')}</p>
            </div>
            <div className="flex gap-2">
              <Button onClick={activate} disabled={activating} size="sm" className="gap-2">
                {activating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {t('تفعيل', 'Activer')}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => { setShowForm(false); setLicenseKey(''); }}>
                {t('إلغاء', 'Annuler')}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
