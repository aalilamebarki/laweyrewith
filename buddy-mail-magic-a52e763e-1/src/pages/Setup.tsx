import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Scale, Database, ShieldCheck, UserPlus, CheckCircle2, ChevronLeft, ChevronRight, Loader2, Eye, EyeOff, Copy, Info, AlertCircle, Globe } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';

/* ─── أنواع ─── */
type Step = 0 | 1 | 2 | 3; // 0=welcome, 1=db, 2=license, 3=admin

interface StepMeta { title: string; titleFr: string; icon: React.ReactNode; color: string; }

const STEPS: StepMeta[] = [
  { title: 'مرحباً بك',       titleFr: 'Bienvenue',          icon: <Scale className="h-5 w-5" />,       color: 'text-primary' },
  { title: 'قاعدة البيانات',  titleFr: 'Base de données',    icon: <Database className="h-5 w-5" />,    color: 'text-blue-500' },
  { title: 'الترخيص',         titleFr: 'Licence',            icon: <ShieldCheck className="h-5 w-5" />, color: 'text-emerald-500' },
  { title: 'الحساب',          titleFr: 'Compte admin',       icon: <UserPlus className="h-5 w-5" />,    color: 'text-purple-500' },
];

/* ══════════════════ المكوّن الرئيسي ══════════════════ */
export default function Setup() {
  const navigate = useNavigate();
  const [step, setStep] = useState<Step>(0);
  const [lang, setLang] = useState<'ar' | 'fr'>('ar');

  // DB state
  const [dbStatus, setDbStatus] = useState<'idle' | 'testing' | 'ok' | 'fail'>('idle');
  const [dbMsg, setDbMsg] = useState('');

  // License state
  const [fingerprint, setFingerprint] = useState('');
  const [licenseKey, setLicenseKey] = useState('');
  const [holderName, setHolderName] = useState('');
  const [licActivating, setLicActivating] = useState(false);
  const [licStatus, setLicStatus] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [licMsg, setLicMsg] = useState('');

  // Admin state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [fullName, setFullName] = useState('');
  const [officeName, setOfficeName] = useState('');
  const [creating, setCreating] = useState(false);

  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const t = (ar: string, fr: string) => lang === 'ar' ? ar : fr;

  /* ── تحقق من الحالة عند التحميل ── */
  useEffect(() => {
    fetch('/api/setup/status')
      .then(r => r.json())
      .then(d => {
        if (d.setup_complete) navigate('/auth', { replace: true });
        if (d.has_license) setLicStatus('ok');
        if (d.fingerprint_preview) fetchFingerprint();
      })
      .catch(() => {});
  }, []);

  const fetchFingerprint = async () => {
    try {
      const r = await fetch('/api/setup/fingerprint');
      const d = await r.json();
      setFingerprint(d.fingerprint || '');
    } catch {}
  };

  useEffect(() => { if (step === 2) fetchFingerprint(); }, [step]);

  /* ══ الخطوة 1: DB ══ */
  const testDb = async () => {
    setDbStatus('testing');
    setDbMsg('');
    try {
      const r = await fetch('/api/setup/init-db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const d = await r.json();
      if (d.success) { setDbStatus('ok'); setDbMsg(d.message); }
      else { setDbStatus('fail'); setDbMsg(d.error || 'فشل'); }
    } catch { setDbStatus('fail'); setDbMsg('تعذّر الاتصال بالخادم'); }
  };

  /* ══ الخطوة 2: License ══ */
  const activateLicense = async () => {
    if (!licenseKey.trim()) { toast.error(t('أدخل كود الترخيص', 'Entrez le code de licence')); return; }
    setLicActivating(true); setLicStatus('idle'); setLicMsg('');
    try {
      const r = await fetch('/api/setup/activate-license', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ license_key: licenseKey.trim(), holder_name: holderName.trim() }),
      });
      const d = await r.json();
      if (d.success) { setLicStatus('ok'); setLicMsg(t('تم التفعيل بنجاح!', 'Licence activée avec succès!')); }
      else { setLicStatus('fail'); setLicMsg(d.error || t('كود غير صالح', 'Code invalide')); }
    } catch { setLicStatus('fail'); setLicMsg(t('خطأ في الاتصال', 'Erreur de connexion')); }
    finally { setLicActivating(false); }
  };

  /* ══ الخطوة 3: Admin ══ */
  const createAdmin = async () => {
    if (!email || !password || !fullName || !officeName) {
      toast.error(t('جميع الحقول مطلوبة', 'Tous les champs sont requis')); return;
    }
    if (password.length < 8) {
      toast.error(t('كلمة المرور قصيرة جداً (8 أحرف على الأقل)', 'Mot de passe trop court (8 caractères minimum)')); return;
    }
    setCreating(true);
    try {
      const r = await fetch('/api/setup/create-admin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, full_name: fullName, office_name: officeName }),
      });
      const d = await r.json();
      if (!d.success) { toast.error(d.error || 'فشل'); setCreating(false); return; }

      // إتمام الإعداد
      const completeRes = await fetch('/api/setup/complete', { method: 'POST' });
      const completeData = await completeRes.json();
      if (completeData.success) {
        toast.success(t('🎉 تم إعداد النظام بنجاح!', '🎉 Système configuré avec succès!'));
        setTimeout(() => navigate('/auth', { replace: true }), 1500);
      }
    } catch { toast.error(t('خطأ في الاتصال', 'Erreur de connexion')); }
    finally { setCreating(false); }
  };

  /* ══ يمكن التخطي لخطوة الترخيص؟ ══ */
  const canSkipLicense = licStatus !== 'ok';

  /* ══ هل يمكن المتابعة؟ ══ */
  const canNext = () => {
    if (step === 0) return true;
    if (step === 1) return dbStatus === 'ok';
    if (step === 2) return licStatus === 'ok';
    if (step === 3) return true;
    return false;
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-indigo-50/30 flex flex-col items-center justify-center p-4" dir={dir}>
      {/* Header */}
      <div className="mb-8 text-center">
        <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl bg-primary shadow-lg shadow-primary/30 mb-4">
          <Scale className="h-7 w-7 text-white" />
        </div>
        <h1 className="text-2xl font-bold text-foreground">محاماة ذكية</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {t('معالج الإعداد والتثبيت', 'Assistant d\'installation')}
        </p>
      </div>

      {/* Language toggle */}
      <div className="absolute top-4 left-4">
        <Button variant="outline" size="sm" onClick={() => setLang(l => l === 'ar' ? 'fr' : 'ar')} className="gap-1.5 text-xs">
          <Globe className="h-3.5 w-3.5" />
          {lang === 'ar' ? 'Français' : 'العربية'}
        </Button>
      </div>

      {/* Stepper */}
      <div className="flex items-center gap-0 mb-8">
        {STEPS.map((s, i) => (
          <div key={i} className="flex items-center">
            <div className={`flex flex-col items-center gap-1`}>
              <div className={`h-9 w-9 rounded-full flex items-center justify-center border-2 transition-all ${
                i < step ? 'bg-primary border-primary text-white' :
                i === step ? 'border-primary bg-primary/10 text-primary' :
                'border-muted-foreground/30 text-muted-foreground/50 bg-background'
              }`}>
                {i < step ? <CheckCircle2 className="h-4 w-4" /> : s.icon}
              </div>
              <span className={`text-[10px] hidden sm:block ${i === step ? 'text-primary font-medium' : 'text-muted-foreground'}`}>
                {lang === 'ar' ? s.title : s.titleFr}
              </span>
            </div>
            {i < STEPS.length - 1 && (
              <div className={`w-12 sm:w-20 h-0.5 mx-1 mb-4 transition-all ${i < step ? 'bg-primary' : 'bg-muted-foreground/20'}`} />
            )}
          </div>
        ))}
      </div>

      {/* Card */}
      <div className="w-full max-w-lg">
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: lang === 'ar' ? -20 : 20 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: lang === 'ar' ? 20 : -20 }}
            transition={{ duration: 0.25 }}
            className="bg-white rounded-2xl shadow-xl border border-border/50 p-6 sm:p-8 space-y-5"
          >
            {/* ══ الخطوة 0: ترحيب ══ */}
            {step === 0 && (
              <>
                <div>
                  <h2 className="text-xl font-bold">{t('مرحباً بك في محاماة ذكية', 'Bienvenue dans Mohama Dhakiya')}</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t('سنُعدّ النظام معك خطوة بخطوة. تأكد من جاهزية قاعدة البيانات وكود الترخيص قبل البدء.', 'Nous allons configurer le système étape par étape.')}
                  </p>
                </div>
                <div className="space-y-3">
                  {[
                    { icon: <Database className="h-4 w-4 text-blue-500" />, ar: 'الاتصال بقاعدة بيانات Neon أو PostgreSQL', fr: 'Connexion à la base de données Neon/PostgreSQL' },
                    { icon: <ShieldCheck className="h-4 w-4 text-emerald-500" />, ar: 'تفعيل ترخيص النظام', fr: 'Activation de la licence' },
                    { icon: <UserPlus className="h-4 w-4 text-purple-500" />, ar: 'إنشاء حساب المدير الأول', fr: 'Création du compte administrateur' },
                  ].map((item, i) => (
                    <div key={i} className="flex items-center gap-3 p-3 rounded-xl bg-muted/40">
                      {item.icon}
                      <span className="text-sm">{t(item.ar, item.fr)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* ══ الخطوة 1: قاعدة البيانات ══ */}
            {step === 1 && (
              <>
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <Database className="h-5 w-5 text-blue-500" />
                    {t('فحص قاعدة البيانات', 'Vérification de la base de données')}
                  </h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t('سيتم فحص الاتصال بـ NEON_DATABASE_URL المُعيَّن في ملف .env', 'Vérification de la connexion à NEON_DATABASE_URL')}
                  </p>
                </div>

                <div className="rounded-xl border p-4 space-y-2 bg-blue-50/50">
                  <div className="flex items-center gap-2 text-sm font-medium text-blue-700">
                    <Info className="h-4 w-4" />
                    {t('كيف تحصل على Neon مجاناً؟', 'Comment obtenir Neon gratuitement?')}
                  </div>
                  <ol className="text-xs text-blue-600 space-y-1 list-decimal list-inside">
                    <li>{t('اذهب إلى neon.tech وأنشئ حساباً', 'Allez sur neon.tech et créez un compte')}</li>
                    <li>{t('أنشئ مشروعاً جديداً', 'Créez un nouveau projet')}</li>
                    <li>{t('انسخ Connection String وضعه في .env', 'Copiez la Connection String dans .env')}</li>
                  </ol>
                </div>

                <Button
                  onClick={testDb}
                  disabled={dbStatus === 'testing'}
                  className="w-full gap-2"
                  variant={dbStatus === 'ok' ? 'default' : 'outline'}
                >
                  {dbStatus === 'testing' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
                  {dbStatus === 'testing' ? t('جارٍ الفحص...', 'Vérification...') : t('فحص الاتصال', 'Tester la connexion')}
                </Button>

                {dbStatus === 'ok' && (
                  <div className="flex items-center gap-2 text-sm text-emerald-600 bg-emerald-50 rounded-xl p-3">
                    <CheckCircle2 className="h-4 w-4" />
                    {dbMsg || t('تم الاتصال بنجاح', 'Connexion réussie')}
                  </div>
                )}
                {dbStatus === 'fail' && (
                  <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 rounded-xl p-3">
                    <AlertCircle className="h-4 w-4" />
                    {dbMsg}
                  </div>
                )}
              </>
            )}

            {/* ══ الخطوة 2: الترخيص ══ */}
            {step === 2 && (
              <>
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-emerald-500" />
                    {t('تفعيل الترخيص', 'Activation de la licence')}
                  </h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t('أدخل كود الترخيص الذي حصلت عليه عند الشراء', 'Entrez le code de licence reçu lors de l\'achat')}
                  </p>
                </div>

                {/* بصمة السيرفر */}
                {fingerprint && (
                  <div className="rounded-xl border bg-slate-50 p-3 space-y-1">
                    <p className="text-xs text-muted-foreground font-medium">{t('بصمة السيرفر (أرسلها عند الشراء)', 'Empreinte serveur (à envoyer lors de l\'achat)')}</p>
                    <div className="flex items-center gap-2">
                      <code className="text-xs font-mono bg-muted px-2 py-1 rounded flex-1 truncate">{fingerprint}</code>
                      <Button size="icon" variant="ghost" className="h-7 w-7 shrink-0"
                        onClick={() => { navigator.clipboard.writeText(fingerprint); toast.success(t('تم النسخ', 'Copié!')); }}>
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <div className="space-y-1">
                    <Label>{t('اسم المكتب / الجهة (اختياري)', 'Nom du cabinet (optionnel)')}</Label>
                    <Input placeholder={t('مكتب...', 'Cabinet...')} value={holderName}
                      onChange={e => setHolderName(e.target.value)} dir={dir} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('كود الترخيص *', 'Code de licence *')}</Label>
                    <Input
                      placeholder="MHMT-XXXX-XXXX-XXXX"
                      value={licenseKey}
                      onChange={e => setLicenseKey(e.target.value.toUpperCase())}
                      className="font-mono tracking-widest text-center"
                      dir="ltr"
                    />
                    <p className="text-xs text-muted-foreground">{t('الصيغة: MHMT-XXXX-XXXX-XXXX', 'Format: MHMT-XXXX-XXXX-XXXX')}</p>
                  </div>
                </div>

                <Button onClick={activateLicense} disabled={licActivating || licStatus === 'ok'} className="w-full gap-2">
                  {licActivating ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                  {licStatus === 'ok' ? t('✅ الترخيص مفعَّل', '✅ Licence activée') : t('تفعيل الترخيص', 'Activer la licence')}
                </Button>

                {licStatus === 'ok' && (
                  <div className="flex items-center gap-2 text-sm text-emerald-600 bg-emerald-50 rounded-xl p-3">
                    <CheckCircle2 className="h-4 w-4" /> {licMsg}
                  </div>
                )}
                {licStatus === 'fail' && (
                  <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 rounded-xl p-3">
                    <AlertCircle className="h-4 w-4" /> {licMsg}
                  </div>
                )}
              </>
            )}

            {/* ══ الخطوة 3: المدير ══ */}
            {step === 3 && (
              <>
                <div>
                  <h2 className="text-xl font-bold flex items-center gap-2">
                    <UserPlus className="h-5 w-5 text-purple-500" />
                    {t('إنشاء حساب المدير', 'Créer le compte administrateur')}
                  </h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    {t('هذا الحساب سيكون له صلاحية كاملة على النظام', 'Ce compte aura un accès complet au système')}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>{t('الاسم الكامل *', 'Nom complet *')}</Label>
                    <Input placeholder={t('الأستاذ...', 'Maître...')} value={fullName}
                      onChange={e => setFullName(e.target.value)} dir={dir} />
                  </div>
                  <div className="space-y-1">
                    <Label>{t('اسم المكتب *', 'Nom du cabinet *')}</Label>
                    <Input placeholder={t('مكتب المحامي...', 'Cabinet...')} value={officeName}
                      onChange={e => setOfficeName(e.target.value)} dir={dir} />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label>{t('البريد الإلكتروني *', 'E-mail *')}</Label>
                    <Input type="email" placeholder="email@example.com" value={email}
                      onChange={e => setEmail(e.target.value)} dir="ltr" />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label>{t('كلمة المرور *', 'Mot de passe *')}</Label>
                    <div className="relative">
                      <Input type={showPw ? 'text' : 'password'} placeholder="••••••••"
                        value={password} onChange={e => setPassword(e.target.value)} dir="ltr"
                        className="pe-10" />
                      <button type="button" onClick={() => setShowPw(p => !p)}
                        className="absolute inset-y-0 end-3 flex items-center text-muted-foreground hover:text-foreground">
                        {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                    </div>
                    <p className="text-xs text-muted-foreground">{t('8 أحرف على الأقل', '8 caractères minimum')}</p>
                  </div>
                </div>

                <Button onClick={createAdmin} disabled={creating} className="w-full gap-2">
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  {t('إنهاء الإعداد والدخول', 'Terminer la configuration')}
                </Button>
              </>
            )}

            {/* أزرار التنقل */}
            <div className={`flex items-center pt-2 ${step === 0 ? 'justify-end' : 'justify-between'}`}>
              {step > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setStep(s => (s - 1) as Step)} className="gap-1">
                  {lang === 'ar' ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
                  {t('السابق', 'Précédent')}
                </Button>
              )}
              {step < 3 && (
                <Button
                  size="sm"
                  onClick={() => setStep(s => (s + 1) as Step)}
                  disabled={!canNext() && !(step === 2 && canSkipLicense)}
                  className="gap-1 ms-auto"
                >
                  {step === 2 && licStatus !== 'ok'
                    ? t('تخطي (تفعيل لاحقاً)', 'Passer (activer plus tard)')
                    : t('التالي', 'Suivant')
                  }
                  {lang === 'ar' ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </Button>
              )}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>

      <p className="mt-6 text-xs text-muted-foreground text-center">
        {t('محاماة ذكية — نظام إدارة مكاتب المحاماة', 'Mohama Dhakiya — Système de gestion de cabinet')}
      </p>
    </div>
  );
}
