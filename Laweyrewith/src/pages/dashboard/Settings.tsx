import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { useAuth } from '@/hooks/useAuth';
import { apiGet, apiPut } from '@/lib/api';
import { toast } from 'sonner';
import { Mail, Globe, Shield, Send, AlertTriangle, CheckCircle2, Settings2, Bell, BellOff, Wand2, Loader2 } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import GoogleCalendarSection from '@/components/settings/GoogleCalendarSection';
import SyncStatsSection from '@/components/settings/SyncStatsSection';
import LicenseSection from '@/components/settings/LicenseSection';
import CaseTypeCodesSection from '@/components/settings/CaseTypeCodesSection';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useNotificationPreferences } from '@/hooks/useNotificationPreferences';
import { useSetupWizard } from '@/context/SetupWizardContext';
import { useLanguage } from '@/context/LanguageContext';

const SettingsPage = () => {
  const { t, lang } = useLanguage();
  const { role, officeId } = useAuth();
  const { openWizard } = useSetupWizard();
  const push = usePushNotifications();
  const notifPrefs = useNotificationPreferences();
  const [officeName, setOfficeName] = useState('');
  const [officeAddress, setOfficeAddress] = useState('');
  const [officePhone, setOfficePhone] = useState('');
  const [officeEmail, setOfficeEmail] = useState('');
  const [officeLogo, setOfficeLogo] = useState('');
  const [savingOffice, setSavingOffice] = useState(false);

  const [senderEmail, setSenderEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [emailDomain, setEmailDomain] = useState('');
  const [domainVerified, setDomainVerified] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);

  const [notifyReset, setNotifyReset] = useState(true);
  const [notifySignup, setNotifySignup] = useState(true);
  const [notifyCase, setNotifyCase] = useState(true);

  useEffect(() => {
    loadSettings();
    if (officeId) loadOfficeSettings();
  }, [role, officeId]);

  const loadOfficeSettings = async () => {
    if (!officeId) return;
    try {
      const { data } = await apiGet('/api/crud/offices/me');
      if (data) {
        setOfficeName(data.name || '');
        setOfficeAddress(data.address || '');
        setOfficePhone(data.phone || '');
        setOfficeEmail(data.email || '');
        setOfficeLogo(data.logo_url || '');
      }
    } catch (err) {
      console.log('Could not load office settings');
    }
  };

  const loadSettings = async () => {
    try {
      const { data } = await apiGet('/api/crud/site-settings');
      if (data) {
        setSenderEmail(data.sender_email || '');
        setSenderName(data.sender_name || '');
        setEmailDomain(data.email_domain || '');
        setDomainVerified(data.domain_verified || false);
        setNotifyReset(data.notify_reset ?? true);
        setNotifySignup(data.notify_signup ?? true);
        setNotifyCase(data.notify_case ?? true);
      }
    } catch (err) {
      console.log('Settings table not yet created');
    }
  };

  const saveOfficeSettings = async () => {
    if (!officeId) {
      toast.error(t('معرّف المكتب غير موجود', 'Identifiant du cabinet introuvable'));
      return;
    }
    setSavingOffice(true);
    try {
      await apiPut('/api/crud/offices/me', {
        name: officeName,
        address: officeAddress,
        phone: officePhone,
        email: officeEmail,
        logo_url: officeLogo || null,
      });
      toast.success(t('تم حفظ إعدادات المكتب', 'Paramètres du cabinet enregistrés'));
    } catch {
      toast.error(t('خطأ أثناء الحفظ', 'Erreur lors de l\'enregistrement'));
    }
    setSavingOffice(false);
  };

  const saveEmailSettings = async () => {
    setSavingEmail(true);
    try {
      await apiPut('/api/crud/site-settings', {
        sender_email: senderEmail,
        sender_name: senderName,
        email_domain: emailDomain,
        notify_reset: notifyReset,
        notify_signup: notifySignup,
        notify_case: notifyCase,
      });
      toast.success(t('تم حفظ إعدادات البريد الإلكتروني', 'Paramètres e-mail enregistrés'));
    } catch {
      toast.error(t('خطأ أثناء الحفظ', 'Erreur lors de l\'enregistrement'));
    }
    setSavingEmail(false);
  };

  const sendTestEmail = async () => {
    if (!senderEmail && !officeEmail) {
      toast.error(t('يرجى إدخال بريد المرسل أولاً', 'Veuillez d\'abord saisir l\'e-mail de l\'expéditeur'));
      return;
    }
    setTestingEmail(true);
    try {
      await new Promise(r => setTimeout(r, 1500));
      toast.info(t('لإرسال بريد تجريبي، يجب أولاً ربط نطاق مخصص. انتقل إلى إعدادات النطاق أدناه.', 'Pour envoyer un e-mail de test, vous devez d\'abord connecter un domaine personnalisé. Allez dans les paramètres de domaine ci-dessous.'));
    } catch {
      toast.error(t('فشل إرسال البريد التجريبي', 'Échec de l\'envoi de l\'e-mail de test'));
    }
    setTestingEmail(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">{t('الإعدادات', 'Paramètres')}</h1>
          <p className="text-sm text-muted-foreground">{t('إعدادات المكتب والبريد الإلكتروني', 'Paramètres du cabinet et de l\'e-mail')}</p>
        </div>
        {role === 'director' && (
          <Button variant="outline" size="sm" onClick={openWizard} className="gap-2 shrink-0">
            <Wand2 className="h-3.5 w-3.5" />
            {t('مساعد الإعداد', 'Assistant de configuration')}
          </Button>
        )}
      </div>

      {role === 'director' && (
        <>
          <LicenseSection />
        </>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Settings2 className="h-5 w-5 text-muted-foreground" />
            {t('معلومات المكتب', 'Informations du cabinet')}
          </CardTitle>
          <CardDescription>
            {t('البيانات الأساسية للمكتب — قابلة للتعديل من طرف المدير والشركاء', 'Données de base du cabinet — modifiables par le directeur et les associés')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>{t('اسم المكتب', 'Nom du cabinet')}</Label>
              <Input placeholder={t('مكتب المحاماة', 'Cabinet d\'avocats')} value={officeName} onChange={e => setOfficeName(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
            </div>
            <div className="space-y-2">
              <Label>{t('رقم الهاتف', 'Numéro de téléphone')}</Label>
              <Input placeholder="+212..." dir="ltr" value={officePhone} onChange={e => setOfficePhone(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>{t('العنوان', 'Adresse')}</Label>
            <Input placeholder={t('العنوان الكامل', 'Adresse complète')} value={officeAddress} onChange={e => setOfficeAddress(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
          </div>
          <div className="space-y-2">
            <Label>{t('البريد الإلكتروني للمكتب', 'E-mail du cabinet')}</Label>
            <Input placeholder="email@example.com" dir="ltr" value={officeEmail} onChange={e => setOfficeEmail(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
          </div>
          <div className="space-y-2">
            <Label>{t('رابط شعار المكتب', 'Lien du logo du cabinet')}</Label>
            <Input placeholder="https://..." dir="ltr" value={officeLogo} onChange={e => setOfficeLogo(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
            {officeLogo && (
              <div className="mt-2">
                <img src={officeLogo} alt={t('شعار المكتب', 'Logo du cabinet')} className="h-16 w-auto rounded border object-contain" />
              </div>
            )}
          </div>
          {role && ['director', 'partner'].includes(role) && (
            <Button onClick={saveOfficeSettings} disabled={savingOffice}>
              {savingOffice ? t('جارٍ الحفظ...', 'Enregistrement...') : t('حفظ التعديلات', 'Enregistrer les modifications')}
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Mail className="h-5 w-5 text-muted-foreground" />
            {t('إعدادات البريد الإلكتروني', 'Paramètres e-mail')}
          </CardTitle>
          <CardDescription>
            {t('إعداد بريد الإرسال لرسائل التحقق وإعادة تعيين كلمة المرور', 'Configurez l\'e-mail d\'expédition pour les messages de vérification et de réinitialisation')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>{t('اسم المرسل', 'Nom de l\'expéditeur')}</Label>
                <Input
                  placeholder={t('المكتب القانوني الذكي', 'Cabinet juridique intelligent')}
                  value={senderName}
                  onChange={e => setSenderName(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">{t('الاسم الذي يظهر في صندوق الوارد', 'Le nom qui apparaît dans la boîte de réception')}</p>
              </div>
              <div className="space-y-2">
                <Label>{t('بريد المرسل', 'E-mail de l\'expéditeur')}</Label>
                <Input
                  placeholder="noreply@yourdomain.com"
                  dir="ltr"
                  value={senderEmail}
                  onChange={e => setSenderEmail(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">{t('عنوان إرسال الرسائل', 'L\'adresse d\'expédition des messages')}</p>
              </div>
            </div>
          </div>

          <Separator />

          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-muted-foreground" />
                <Label className="text-base font-semibold">{t('نطاق البريد الإلكتروني', 'Domaine e-mail')}</Label>
              </div>
              {domainVerified ? (
                <Badge className="bg-green-100 text-green-800 gap-1">
                  <CheckCircle2 className="h-3 w-3" /> {t('مفعّل', 'Activé')}
                </Badge>
              ) : (
                <Badge variant="secondary" className="gap-1">
                  <AlertTriangle className="h-3 w-3" /> {t('غير متصل', 'Non connecté')}
                </Badge>
              )}
            </div>

            <div className="space-y-2">
              <Input
                placeholder="yourdomain.com"
                dir="ltr"
                value={emailDomain}
                onChange={e => setEmailDomain(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {t('أدخل نطاقك هنا. بمجرد الاتصال، سيتم إرسال جميع رسائل التحقق وإعادة التعيين منه.', 'Entrez votre domaine ici. Une fois connecté, tous les e-mails de vérification et de réinitialisation seront envoyés depuis celui-ci.')}
              </p>
            </div>

            {!domainVerified && emailDomain && (
              <div className="flex items-start gap-2 text-xs bg-amber-50 text-amber-800 rounded-lg p-3 border border-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">{t('النطاق غير متصل بعد', 'Domaine non encore connecté')}</p>
                  <p>{t('لتفعيل الإرسال من نطاقك، يجب أولاً ربطه. حالياً يتم الإرسال من البريد الافتراضي للنظام.', 'Pour activer l\'envoi depuis votre domaine, vous devez d\'abord le connecter. Actuellement, les envois se font depuis l\'e-mail par défaut du système.')}</p>
                </div>
              </div>
            )}
          </div>

          <Separator />

          <div className="space-y-4">
            <Label className="text-base font-semibold flex items-center gap-2">
              <Shield className="h-4 w-4 text-muted-foreground" />
              {t('رسائل التنبيه', 'Messages d\'alerte')}
            </Label>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">{t('إعادة تعيين كلمة المرور', 'Réinitialisation du mot de passe')}</p>
                  <p className="text-xs text-muted-foreground">{t('إرسال رابط إعادة التعيين عبر البريد', 'Envoyer un lien de réinitialisation par e-mail')}</p>
                </div>
                <Switch checked={notifyReset} onCheckedChange={setNotifyReset} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">{t('تأكيد الحساب الجديد', 'Confirmation de nouveau compte')}</p>
                  <p className="text-xs text-muted-foreground">{t('رسالة تحقق عند إنشاء حساب جديد', 'Message de vérification lors de la création d\'un nouveau compte')}</p>
                </div>
                <Switch checked={notifySignup} onCheckedChange={setNotifySignup} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">{t('تحديثات القضايا', 'Mises à jour des affaires')}</p>
                  <p className="text-xs text-muted-foreground">{t('إشعار الموكلين بتحديثات قضاياهم', 'Notifier les clients des mises à jour de leurs affaires')}</p>
                </div>
                <Switch checked={notifyCase} onCheckedChange={setNotifyCase} />
              </div>
            </div>
          </div>

          <Separator />

          <div className="flex flex-col sm:flex-row gap-3">
            <Button onClick={saveEmailSettings} disabled={savingEmail}>
              {savingEmail ? t('جارٍ الحفظ...', 'Enregistrement...') : t('حفظ إعدادات البريد', 'Enregistrer les paramètres e-mail')}
            </Button>
            <Button variant="outline" onClick={sendTestEmail} disabled={testingEmail} className="gap-2">
              <Send className="h-4 w-4" />
              {testingEmail ? t('جارٍ الإرسال...', 'Envoi en cours...') : t('إرسال بريد تجريبي', 'Envoyer un e-mail de test')}
            </Button>
          </div>
        </CardContent>
      </Card>
      {push.supported && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Bell className="h-5 w-5 text-muted-foreground" />
              {t('الإشعارات الفورية', 'Notifications push')}
            </CardTitle>
            <CardDescription>
              {t('استلم تنبيهات الجلسات والقضايا حتى عند إغلاق المتصفح', 'Recevez des alertes d\'audiences et d\'affaires même lorsque le navigateur est fermé')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">{t('حالة الإشعارات:', 'État des notifications :')}</span>
                {push.isSubscribed ? (
                  <Badge className="bg-green-100 text-green-800 gap-1">
                    <CheckCircle2 className="h-3 w-3" /> {t('مفعّلة', 'Activées')}
                  </Badge>
                ) : push.permission === 'denied' ? (
                  <Badge variant="destructive" className="gap-1">
                    <BellOff className="h-3 w-3" /> {t('محظورة', 'Bloquées')}
                  </Badge>
                ) : (
                  <Badge variant="secondary">{t('غير مفعّلة', 'Non activées')}</Badge>
                )}
              </div>
            </div>

            {push.permission === 'denied' && (
              <div className="flex items-start gap-2 text-xs bg-red-50 text-red-800 rounded-lg p-3 border border-red-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">{t('تم رفض إذن الإشعارات', 'Permission de notification refusée')}</p>
                  <p>{t('لتفعيلها، انتقل إلى إعدادات المتصفح وأعد السماح بالإشعارات لهذا الموقع.', 'Pour les activer, allez dans les paramètres du navigateur et autorisez à nouveau les notifications pour ce site.')}</p>
                </div>
              </div>
            )}

            {push.isSubscribed ? (
              <Button
                variant="outline"
                onClick={async () => {
                  await push.unsubscribe();
                  toast.success(t('تم تعطيل الإشعارات الفورية', 'Notifications push désactivées'));
                }}
                disabled={push.loading}
                className="gap-2 text-destructive hover:text-destructive"
              >
                <BellOff className="h-4 w-4" />
                {push.loading ? t('جارٍ التعطيل...', 'Désactivation...') : t('تعطيل الإشعارات الفورية', 'Désactiver les notifications push')}
              </Button>
            ) : push.permission !== 'denied' ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  {t('فعّل الإشعارات الفورية لاستلام تذكيرات الجلسات (24 ساعة وساعة واحدة قبل) وتحديثات القضايا من بوابة المحاكم.', 'Activez les notifications push pour recevoir des rappels d\'audiences (24h et 1h avant) et les mises à jour des affaires depuis le portail des tribunaux.')}
                </p>
                <Button
                  onClick={async () => {
                    const ok = await push.subscribe();
                    if (ok) toast.success(t('تم تفعيل الإشعارات الفورية بنجاح', 'Notifications push activées avec succès'));
                  }}
                  disabled={push.loading}
                  className="gap-2"
                >
                  <Bell className="h-4 w-4" />
                  {push.loading ? t('جارٍ التفعيل...', 'Activation...') : t('تفعيل الإشعارات الفورية', 'Activer les notifications push')}
                </Button>
              </div>
            ) : null}

            <Separator />

            <div className="space-y-4">
              <Label className="text-sm font-semibold">{t('أنواع التنبيهات:', 'Types d\'alertes :')}</Label>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm">{t('تذكير قبل 24 ساعة من الجلسة', 'Rappel 24h avant l\'audience')}</span>
                  <Switch
                    checked={notifPrefs.prefs.session_reminder_24h}
                    onCheckedChange={(v) => notifPrefs.update({ session_reminder_24h: v })}
                    disabled={notifPrefs.saving}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm">{t('تذكير عاجل قبل ساعة من الجلسة', 'Rappel urgent 1h avant l\'audience')}</span>
                  <Switch
                    checked={notifPrefs.prefs.session_reminder_1h}
                    onCheckedChange={(v) => notifPrefs.update({ session_reminder_1h: v })}
                    disabled={notifPrefs.saving}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm">{t('تحديثات حالة القضايا من بوابة المحاكم', 'Mises à jour du statut des affaires depuis le portail des tribunaux')}</span>
                  <Switch
                    checked={notifPrefs.prefs.case_status_updates}
                    onCheckedChange={(v) => notifPrefs.update({ case_status_updates: v })}
                    disabled={notifPrefs.saving}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm">{t('إجراءات وأحكام جديدة', 'Nouvelles procédures et jugements')}</span>
                  <Switch
                    checked={notifPrefs.prefs.new_procedures}
                    onCheckedChange={(v) => notifPrefs.update({ new_procedures: v })}
                    disabled={notifPrefs.saving}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm">{t('المزامنة التلقائية مع تقويم Google', 'Synchronisation automatique avec Google Calendar')}</span>
                  <Switch
                    checked={notifPrefs.prefs.gcal_auto_sync}
                    onCheckedChange={(v) => notifPrefs.update({ gcal_auto_sync: v })}
                    disabled={notifPrefs.saving}
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {role && ['director', 'partner', 'admin', 'owner', 'superadmin'].includes(role) && (
        <CaseTypeCodesSection />
      )}

      <GoogleCalendarSection />
      <SyncStatsSection />

    </div>
  );
};

export default SettingsPage;
