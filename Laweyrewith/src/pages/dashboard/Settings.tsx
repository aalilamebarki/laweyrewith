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
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { useNotificationPreferences } from '@/hooks/useNotificationPreferences';
import { useSetupWizard } from '@/context/SetupWizardContext';

const SettingsPage = () => {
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

  // Email settings
  const [senderEmail, setSenderEmail] = useState('');
  const [senderName, setSenderName] = useState('');
  const [emailDomain, setEmailDomain] = useState('');
  const [domainVerified, setDomainVerified] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);
  const [testingEmail, setTestingEmail] = useState(false);

  // Notification preferences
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
      toast.error('لم يتم العثور على معرّف المكتب');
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
      toast.success('تم حفظ إعدادات المكتب');
    } catch {
      toast.error('حدث خطأ في الحفظ');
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
      toast.success('تم حفظ إعدادات البريد');
    } catch {
      toast.error('حدث خطأ في الحفظ');
    }
    setSavingEmail(false);
  };

  const sendTestEmail = async () => {
    if (!senderEmail && !officeEmail) {
      toast.error('يرجى إدخال بريد المرسل أولاً');
      return;
    }
    setTestingEmail(true);
    try {
      // Simulate test - in production this would call an edge function
      await new Promise(r => setTimeout(r, 1500));
      toast.info('لإرسال بريد تجريبي، يجب أولاً ربط نطاق بريد مخصص. اذهب إلى إعدادات النطاق أدناه.');
    } catch {
      toast.error('فشل إرسال البريد التجريبي');
    }
    setTestingEmail(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl md:text-2xl font-bold text-foreground">الإعدادات</h1>
          <p className="text-sm text-muted-foreground">إعدادات المكتب والبريد الإلكتروني</p>
        </div>
        {role === 'director' && (
          <Button variant="outline" size="sm" onClick={openWizard} className="gap-2 shrink-0">
            <Wand2 className="h-3.5 w-3.5" />
            معالج الإعداد
          </Button>
        )}
      </div>

      {/* License — System */}
      {role === 'director' && (
        <>
          <LicenseSection />
        </>
      )}

      {/* Office Info */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Settings2 className="h-5 w-5 text-muted-foreground" />
            معلومات المكتب
          </CardTitle>
          <CardDescription>
            بيانات المكتب الأساسية — يمكن للمدير العام والشركاء تعديلها
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>اسم المكتب</Label>
              <Input placeholder="مكتب المحاماة" value={officeName} onChange={e => setOfficeName(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
            </div>
            <div className="space-y-2">
              <Label>رقم الهاتف</Label>
              <Input placeholder="+212..." dir="ltr" value={officePhone} onChange={e => setOfficePhone(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
            </div>
          </div>
          <div className="space-y-2">
            <Label>العنوان</Label>
            <Input placeholder="العنوان الكامل" value={officeAddress} onChange={e => setOfficeAddress(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
          </div>
          <div className="space-y-2">
            <Label>البريد الإلكتروني للمكتب</Label>
            <Input placeholder="email@example.com" dir="ltr" value={officeEmail} onChange={e => setOfficeEmail(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
          </div>
          <div className="space-y-2">
            <Label>رابط شعار المكتب</Label>
            <Input placeholder="https://..." dir="ltr" value={officeLogo} onChange={e => setOfficeLogo(e.target.value)} disabled={!role || !['director', 'partner'].includes(role)} />
            {officeLogo && (
              <div className="mt-2">
                <img src={officeLogo} alt="شعار المكتب" className="h-16 w-auto rounded border object-contain" />
              </div>
            )}
          </div>
          {role && ['director', 'partner'].includes(role) && (
            <Button onClick={saveOfficeSettings} disabled={savingOffice}>
              {savingOffice ? 'جاري الحفظ...' : 'حفظ التغييرات'}
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Email Configuration */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Mail className="h-5 w-5 text-muted-foreground" />
            إعدادات البريد الإلكتروني
          </CardTitle>
          <CardDescription>
            تحكم في بريد المرسل الذي ستُرسل منه رسائل التحقق وإعادة التعيين
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Sender Info */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>اسم المرسل</Label>
                <Input
                  placeholder="مكتب محاماة ذكية"
                  value={senderName}
                  onChange={e => setSenderName(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">الاسم الذي يظهر في صندوق البريد</p>
              </div>
              <div className="space-y-2">
                <Label>بريد المرسل</Label>
                <Input
                  placeholder="noreply@yourdomain.com"
                  dir="ltr"
                  value={senderEmail}
                  onChange={e => setSenderEmail(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">البريد الذي سترسل منه الرسائل</p>
              </div>
            </div>
          </div>

          <Separator />

          {/* Domain Configuration */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Globe className="h-4 w-4 text-muted-foreground" />
                <Label className="text-base font-semibold">نطاق البريد</Label>
              </div>
              {domainVerified ? (
                <Badge className="bg-green-100 text-green-800 gap-1">
                  <CheckCircle2 className="h-3 w-3" /> مفعّل
                </Badge>
              ) : (
                <Badge variant="secondary" className="gap-1">
                  <AlertTriangle className="h-3 w-3" /> غير مربوط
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
                أدخل نطاقك هنا. عند ربط النطاق لاحقاً، ستُرسل جميع رسائل التحقق وإعادة التعيين من خلاله.
              </p>
            </div>

            {!domainVerified && emailDomain && (
              <div className="flex items-start gap-2 text-xs bg-amber-50 text-amber-800 rounded-lg p-3 border border-amber-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">النطاق غير مربوط بعد</p>
                  <p>لتفعيل إرسال البريد من نطاقك، تحتاج لربط النطاق أولاً. حالياً يتم الإرسال من البريد الافتراضي للنظام.</p>
                </div>
              </div>
            )}
          </div>

          <Separator />

          {/* Notification Preferences */}
          <div className="space-y-4">
            <Label className="text-base font-semibold flex items-center gap-2">
              <Shield className="h-4 w-4 text-muted-foreground" />
              رسائل التنبيه
            </Label>
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">إعادة تعيين كلمة المرور</p>
                  <p className="text-xs text-muted-foreground">إرسال رابط إعادة التعيين عبر البريد</p>
                </div>
                <Switch checked={notifyReset} onCheckedChange={setNotifyReset} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">تأكيد الحساب الجديد</p>
                  <p className="text-xs text-muted-foreground">رسالة تحقق عند إنشاء حساب جديد</p>
                </div>
                <Switch checked={notifySignup} onCheckedChange={setNotifySignup} />
              </div>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-foreground">تحديثات القضايا</p>
                  <p className="text-xs text-muted-foreground">إشعار الموكلين بتحديثات قضاياهم</p>
                </div>
                <Switch checked={notifyCase} onCheckedChange={setNotifyCase} />
              </div>
            </div>
          </div>

          <Separator />

          <div className="flex flex-col sm:flex-row gap-3">
            <Button onClick={saveEmailSettings} disabled={savingEmail}>
              {savingEmail ? 'جاري الحفظ...' : 'حفظ إعدادات البريد'}
            </Button>
            <Button variant="outline" onClick={sendTestEmail} disabled={testingEmail} className="gap-2">
              <Send className="h-4 w-4" />
              {testingEmail ? 'جاري الإرسال...' : 'إرسال بريد تجريبي'}
            </Button>
          </div>
        </CardContent>
      </Card>
      {/* Push Notifications */}
      {push.supported && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Bell className="h-5 w-5 text-muted-foreground" />
              الإشعارات الفورية (Push)
            </CardTitle>
            <CardDescription>
              استلم تنبيهات بالجلسات والقضايا حتى لو كان المتصفح مغلقاً
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium">حالة الإشعارات:</span>
                {push.isSubscribed ? (
                  <Badge className="bg-green-100 text-green-800 gap-1">
                    <CheckCircle2 className="h-3 w-3" /> مفعّلة
                  </Badge>
                ) : push.permission === 'denied' ? (
                  <Badge variant="destructive" className="gap-1">
                    <BellOff className="h-3 w-3" /> محظورة
                  </Badge>
                ) : (
                  <Badge variant="secondary">غير مفعّلة</Badge>
                )}
              </div>
            </div>

            {push.permission === 'denied' && (
              <div className="flex items-start gap-2 text-xs bg-red-50 text-red-800 rounded-lg p-3 border border-red-200">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">تم رفض إذن الإشعارات</p>
                  <p>لتفعيلها، اذهب إلى إعدادات المتصفح وأعد السماح بالإشعارات لهذا الموقع.</p>
                </div>
              </div>
            )}

            {push.isSubscribed ? (
              <Button
                variant="outline"
                onClick={async () => {
                  await push.unsubscribe();
                  toast.success('تم تعطيل الإشعارات الفورية');
                }}
                disabled={push.loading}
                className="gap-2 text-destructive hover:text-destructive"
              >
                <BellOff className="h-4 w-4" />
                {push.loading ? 'جاري التعطيل...' : 'تعطيل الإشعارات الفورية'}
              </Button>
            ) : push.permission !== 'denied' ? (
              <div className="space-y-3">
                <p className="text-sm text-muted-foreground">
                  فعّل الإشعارات الفورية لتستلم تذكيرات بالجلسات (قبل 24 ساعة وقبل ساعة) وتحديثات القضايا من بوابة محاكم.
                </p>
                <Button
                  onClick={async () => {
                    const ok = await push.subscribe();
                    if (ok) toast.success('تم تفعيل الإشعارات الفورية بنجاح');
                  }}
                  disabled={push.loading}
                  className="gap-2"
                >
                  <Bell className="h-4 w-4" />
                  {push.loading ? 'جاري التفعيل...' : 'تفعيل الإشعارات الفورية'}
                </Button>
              </div>
            ) : null}

            <Separator />

            <div className="space-y-4">
              <Label className="text-sm font-semibold">أنواع التنبيهات:</Label>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm">تذكير قبل 24 ساعة من الجلسة</span>
                  <Switch
                    checked={notifPrefs.prefs.session_reminder_24h}
                    onCheckedChange={(v) => notifPrefs.update({ session_reminder_24h: v })}
                    disabled={notifPrefs.saving}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm">تذكير عاجل قبل ساعة من الجلسة</span>
                  <Switch
                    checked={notifPrefs.prefs.session_reminder_1h}
                    onCheckedChange={(v) => notifPrefs.update({ session_reminder_1h: v })}
                    disabled={notifPrefs.saving}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm">تحديثات حالة القضايا من بوابة محاكم</span>
                  <Switch
                    checked={notifPrefs.prefs.case_status_updates}
                    onCheckedChange={(v) => notifPrefs.update({ case_status_updates: v })}
                    disabled={notifPrefs.saving}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm">إجراءات جديدة وأحكام</span>
                  <Switch
                    checked={notifPrefs.prefs.new_procedures}
                    onCheckedChange={(v) => notifPrefs.update({ new_procedures: v })}
                    disabled={notifPrefs.saving}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm">مزامنة تلقائية مع Google Calendar</span>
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

      {/* Google Calendar */}
      <GoogleCalendarSection />
      {/* Sync Stats */}
      <SyncStatsSection />

    </div>
  );
};

export default SettingsPage;
