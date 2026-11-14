import { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Eye, EyeOff, ShieldCheck, Lock, ArrowLeft, ArrowRight } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { useLanguage } from '@/context/LanguageContext';

const Auth = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, signUp, user } = useAuth();
  const { t, lang, setLang } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [tab, setTab] = useState<'login' | 'signup'>('login');

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [signupName, setSignupName] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirm, setSignupConfirm] = useState('');

  useEffect(() => {
    if (!user) return;
    const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
    navigate(from || '/dashboard', { replace: true });
  }, [user, navigate, location.state]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await signIn(loginEmail, loginPassword);
    setLoading(false);

    if (error) {
      toast.error((lang === 'ar' ? 'خطأ في تسجيل الدخول: ' : 'Erreur de connexion : ') + error.message);
      return;
    }

    toast.success(lang === 'ar' ? 'تم تسجيل الدخول بنجاح' : 'Connexion réussie');
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signupPassword !== signupConfirm) {
      toast.error(lang === 'ar' ? 'كلمتا المرور غير متطابقتين' : 'Les mots de passe ne correspondent pas');
      return;
    }
    if (signupPassword.length < 6) {
      toast.error(lang === 'ar' ? 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل' : 'Le mot de passe doit comporter au moins 6 caractères');
      return;
    }
    setLoading(true);
    const { error } = await signUp(signupEmail, signupPassword, signupName);
    setLoading(false);
    if (error) {
      toast.error((lang === 'ar' ? 'خطأ في إنشاء الحساب: ' : 'Erreur lors de la création du compte : ') + error.message);
    } else {
      toast.success(lang === 'ar' ? 'تم إنشاء الحساب بنجاح! تفقد بريدك الإلكتروني للتفعيل.' : 'Compte créé avec succès ! Vérifiez vos e-mails.');
    }
  };

  return (
    <>
      <Helmet>
        <title>{lang === 'ar' ? 'دخول هيئة المحامين وبوابة المكاتب — نبراس' : 'Connexion Cabinet — NIBRAS'}</title>
      </Helmet>

      <div className="min-h-screen w-full flex bg-[#F6F4EF] dark:bg-[#121416] text-[#16191D] dark:text-[#ECEEF3]">
        
        {/* Left/Right Form Container */}
        <div className="w-full lg:w-[580px] shrink-0 min-h-screen flex flex-col justify-between p-6 sm:p-10 md:p-14 bg-white dark:bg-[#1A1D20] border-e border-[#E3DFD6] dark:border-[#2A2E33] overflow-y-auto">
          
          {/* Top Brand & Security Status */}
          <div>
            <div className="flex items-center justify-between pb-6 border-b border-[#E3DFD6] dark:border-[#2A2E33]">
              <Link to="/" className="flex items-center gap-3 group">
                <div className="w-9 h-9 rounded-[6px] bg-[#1F5A4E] flex items-center justify-center text-white shadow-sm shrink-0">
                  <svg className="w-5 h-5 text-[#A47E35]" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M12 2c.5 1.5 1.5 2.5 1.5 4 0 1.5-.7 2.7-1.5 3.3C11.2 8.7 10.5 7.5 10.5 6c0-1.5 1-2.5 1.5-4z"/>
                    <path fillRule="evenodd" d="M19 12c0-2-1.5-3.5-3.5-3.5H9C6 8.5 4 10.5 4 13.5c0 2.2 1.5 4.2 3.7 4.8-.4 1.2-1.4 2.2-2.7 2.7h14c-1.8-.7-3-2.1-3-4 1.8-.6 3-2.2 3-5zm-5 1.5a1.5 1.5 0 11-3 0 1.5 1.5 0 013 0z" clipRule="evenodd"/>
                  </svg>
                </div>
                <div>
                  <span className="font-naskh text-2xl font-bold tracking-tight text-[#16191D] dark:text-white block leading-none">
                    {t('نبراس', 'NIBRAS')}
                  </span>
                  <span className="text-[10px] text-[#5B6169] dark:text-[#8A929B] tracking-widest font-mono mt-0.5 block uppercase">
                    {t('بوابة المكاتب والاستشارة', 'Cabinet & Conseil Juridique')}
                  </span>
                </div>
              </Link>

              {/* Language Switch */}
              <div className="flex items-center bg-[#F6F4EF] dark:bg-[#24282D] px-2 py-1 rounded-[4px] border border-[#E3DFD6] dark:border-[#2A2E33] text-[11px] font-tabular">
                <button
                  type="button"
                  onClick={() => setLang('ar')}
                  className={`px-1.5 py-0.5 rounded-[3px] ${lang === 'ar' ? 'bg-[#1F5A4E] text-white font-bold' : 'text-[#5B6169]'}`}
                >
                  عربي
                </button>
                <span className="text-[#E3DFD6] mx-1">/</span>
                <button
                  type="button"
                  onClick={() => setLang('fr')}
                  className={`px-1.5 py-0.5 rounded-[3px] ${lang === 'fr' ? 'bg-[#1F5A4E] text-white font-bold' : 'text-[#5B6169]'}`}
                >
                  FR
                </button>
              </div>
            </div>

            {/* Intro */}
            <div className="mt-8 mb-6">
              <div className="inline-flex items-center gap-1.5 mb-2.5 px-2.5 py-1 rounded-[4px] bg-[#F0F6F2] dark:bg-[#1F5A4E]/20 text-[#1F5A4E] dark:text-[#98D2C3] text-[11px] font-semibold border border-[#3D7A55]/20 font-tabular">
                <Lock className="w-3 h-3 text-[#3D7A55]" />
                <span>{t('قناة دخول مهنية مشفرة ومؤمنة', 'Canal Professionnel Chiffré')}</span>
              </div>
              <h1 className="font-naskh text-2xl sm:text-3xl font-bold text-[#16191D] dark:text-white tracking-tight">
                {tab === 'login' ? t('بوابة دخول المحامين', 'Espace Avocats') : t('تسجيل مكتب جديد', 'Nouveau Cabinet')}
              </h1>
              <p className="text-[13px] text-[#5B6169] dark:text-[#8A929B] mt-1 font-tabular">
                {t(
                  'إدارة الملفات القضائية، الجلسات، التصفية، وحساب الرسوم والأتعاب.',
                  'Portail Sécurisé des Avocats, Juristes et Auxiliaires de Justice.'
                )}
              </p>
            </div>

            {/* Tab switch */}
            <div className="grid grid-cols-2 p-1 mb-6 rounded-[6px] bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] text-xs font-semibold font-tabular">
              <button
                type="button"
                onClick={() => setTab('login')}
                className={`py-2 rounded-[4px] transition-all ${
                  tab === 'login'
                    ? 'bg-white dark:bg-[#1A1D20] text-[#1F5A4E] dark:text-[#98D2C3] shadow-sm'
                    : 'text-[#5B6169] dark:text-[#8A929B] hover:text-[#16191D]'
                }`}
              >
                {t('تسجيل الدخول', 'Connexion')}
              </button>
              <button
                type="button"
                onClick={() => setTab('signup')}
                className={`py-2 rounded-[4px] transition-all ${
                  tab === 'signup'
                    ? 'bg-white dark:bg-[#1A1D20] text-[#1F5A4E] dark:text-[#98D2C3] shadow-sm'
                    : 'text-[#5B6169] dark:text-[#8A929B] hover:text-[#16191D]'
                }`}
              >
                {t('إنشاء حساب مكتب', 'Créer un compte')}
              </button>
            </div>

            {/* Login Form */}
            {tab === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#16191D] dark:text-white font-tabular">
                    {t('البريد الإلكتروني المهني أو الهيئة', 'E-mail professionnel')}
                  </label>
                  <input
                    type="text"
                    inputMode="email"
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    required
                    dir="ltr"
                    style={{ direction: 'ltr', textAlign: 'left' }}
                    placeholder="admin / contact@cabinet-avocat.ma"
                    className="w-full bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[6px] h-11 px-3.5 text-sm text-[#16191D] dark:text-white placeholder:text-[#5B6169]/60 focus:outline-none focus:border-[#1F5A4E] text-left"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-tabular">
                    <label className="font-semibold text-[#16191D] dark:text-white">
                      {t('كلمة المرور', 'Mot de passe')}
                    </label>
                    <Link to="/forgot-password" className="text-[#1F5A4E] dark:text-[#98D2C3] hover:underline">
                      {t('نسيت كلمة المرور؟', 'Mot de passe oublié ?')}
                    </Link>
                  </div>
                  <div className="relative" dir="ltr">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      required
                      dir="ltr"
                      style={{ direction: 'ltr', textAlign: 'left' }}
                      placeholder="••••••••••••"
                      className="w-full bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[6px] h-11 pl-3.5 pr-11 text-sm text-[#16191D] dark:text-white placeholder:text-[#5B6169]/60 focus:outline-none focus:border-[#1F5A4E] text-left"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3.5 text-[#5B6169] hover:text-[#16191D] z-10"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#1F5A4E] hover:bg-[#17473D] text-white font-medium text-sm rounded-[6px] transition-colors shadow-sm flex items-center justify-center gap-2 font-tabular mt-2"
                >
                  <span>{loading ? t('جاري التحقق...', 'Vérification...') : t('دخول إلى فضاء المكتب', 'Se connecter au cabinet')}</span>
                  {lang === 'ar' ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                </button>
              </form>
            )}

            {/* Signup Form */}
            {tab === 'signup' && (
              <form onSubmit={handleSignup} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#16191D] dark:text-white font-tabular">
                    {t('اسم المحامي أو اسم المكتب', 'Nom de l\'Avocat ou Cabinet')}
                  </label>
                  <input
                    type="text"
                    value={signupName}
                    onChange={(e) => setSignupName(e.target.value)}
                    required
                    dir="ltr"
                    style={{ direction: 'ltr', textAlign: 'left' }}
                    placeholder="الأستاذ فلان الفلاني"
                    className="w-full bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[6px] h-11 px-3.5 text-sm text-[#16191D] dark:text-white focus:outline-none focus:border-[#1F5A4E] text-left"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-[#16191D] dark:text-white font-tabular">
                    {t('البريد الإلكتروني المهني', 'E-mail professionnel')}
                  </label>
                  <input
                    type="email"
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    required
                    dir="ltr"
                    style={{ direction: 'ltr', textAlign: 'left' }}
                    placeholder="contact@cabinet.ma"
                    className="w-full bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[6px] h-11 px-3.5 text-sm text-[#16191D] dark:text-white focus:outline-none focus:border-[#1F5A4E] text-left"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#16191D] dark:text-white font-tabular">
                      {t('كلمة المرور', 'Mot de passe')}
                    </label>
                    <input
                      type="password"
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      required
                      dir="ltr"
                      style={{ direction: 'ltr', textAlign: 'left' }}
                      placeholder="••••••••"
                      className="w-full bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[6px] h-11 px-3.5 text-sm text-[#16191D] dark:text-white focus:outline-none focus:border-[#1F5A4E] text-left"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-[#16191D] dark:text-white font-tabular">
                      {t('تأكيد كلمة المرور', 'Confirmer')}
                    </label>
                    <input
                      type="password"
                      value={signupConfirm}
                      onChange={(e) => setSignupConfirm(e.target.value)}
                      required
                      dir="ltr"
                      style={{ direction: 'ltr', textAlign: 'left' }}
                      placeholder="••••••••"
                      className="w-full bg-[#F6F4EF] dark:bg-[#24282D] border border-[#E3DFD6] dark:border-[#2A2E33] rounded-[6px] h-11 px-3.5 text-sm text-[#16191D] dark:text-white focus:outline-none focus:border-[#1F5A4E] text-left"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#1F5A4E] hover:bg-[#17473D] text-white font-medium text-sm rounded-[6px] transition-colors shadow-sm flex items-center justify-center gap-2 font-tabular mt-2"
                >
                  <span>{loading ? t('جاري إنشاء الحساب...', 'Création...') : t('تأكيد وتسجيل الحساب', 'Créer le compte')}</span>
                  {lang === 'ar' ? <ArrowLeft className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
                </button>
              </form>
            )}

          </div>

          {/* Bottom Security Footer */}
          <div className="pt-6 border-t border-[#E3DFD6] dark:border-[#2A2E33] text-[11px] text-[#5B6169] dark:text-[#8A929B] font-tabular flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#3D7A55]" />
              <span>{t('حماية البيانات طبقا لقانون 09-08 والـ CNDP', 'Conforme loi 09-08 & CNDP')}</span>
            </span>
            <span className="font-mono text-[#A47E35]">SECURE-TLS</span>
          </div>

        </div>

        {/* Right/Left Large Documentary Archival Artwork Canvas (Hidden on small screens) */}
        <div className="hidden lg:flex flex-1 relative overflow-hidden bg-[#16191D] items-center justify-center p-12">
          {/* Subtle Zellige overlay */}
          <div
            className="absolute inset-0 opacity-10 pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(#A47E35 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />

          <div className="relative z-10 max-w-xl text-white space-y-8">
            <div className="relative rounded-[10px] border border-white/15 overflow-hidden shadow-2xl">
              <img
                src="/images/legal-books.png"
                alt="المصادر الفقهية وقرارات محكمة النقض"
                className="w-full h-[400px] object-cover"
                style={{ filter: 'contrast(1.05) saturate(0.9)' }}
              />
              <div className="absolute bottom-0 inset-x-0 bg-gradient-to-t from-[#16191D] via-[#16191D]/70 to-transparent p-6">
                <span className="text-[11px] font-mono text-[#A47E35] bg-black/40 px-2 py-0.5 rounded border border-white/10 uppercase tracking-widest block w-fit mb-2">
                  DOCTRINE & JURISPRUDENCE
                </span>
                <p className="font-naskh text-xl font-bold text-white leading-relaxed">
                  « العدل أساس الملك، والقانون مرآة الأمة وسياج أمنها القضائي. »
                </p>
                <span className="text-xs text-[#E3DFD6]/70 mt-1 block font-tabular">
                  المملكة المغربية • المنظومة القضائية الموحدة
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4 border-t border-white/10 pt-6 text-xs text-white/80 font-tabular">
              <div>
                <div className="text-base font-bold text-white font-mono">+200</div>
                <div className="text-[11px] text-[#E3DFD6]/60">مقال قانوني مدقق</div>
              </div>
              <div>
                <div className="text-base font-bold text-white font-mono">92</div>
                <div className="text-[11px] text-[#E3DFD6]/60">محكمة مفهرسة</div>
              </div>
              <div>
                <div className="text-base font-bold text-white font-mono">100%</div>
                <div className="text-[11px] text-[#E3DFD6]/60">مطابقة للجريدة الرسمية</div>
              </div>
            </div>
          </div>

        </div>

      </div>
    </>
  );
};

export default Auth;
