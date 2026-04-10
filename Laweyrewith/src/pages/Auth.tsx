import { useEffect, useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Scale, Eye, EyeOff, ArrowLeft, Sparkles } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { useLanguage } from '@/context/LanguageContext';

const Auth = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn, signUp, user } = useAuth();
  const { t, lang } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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
    if (signupPassword !== signupConfirm) { toast.error(lang === 'ar' ? 'كلمتا المرور غير متطابقتين' : 'Les mots de passe ne correspondent pas'); return; }
    if (signupPassword.length < 6) { toast.error(lang === 'ar' ? 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل' : 'Le mot de passe doit comporter au moins 6 caractères'); return; }
    setLoading(true);
    const { error } = await signUp(signupEmail, signupPassword, signupName);
    setLoading(false);
    if (error) {
      toast.error((lang === 'ar' ? 'خطأ في إنشاء الحساب: ' : 'Erreur lors de la création du compte : ') + error.message);
    } else {
      toast.success(lang === 'ar' ? 'تم إنشاء الحساب بنجاح! تحقق من بريدك الإلكتروني.' : 'Compte créé avec succès ! Vérifiez votre e-mail.');
    }
  };

  return (
    <>
      <Helmet><title>{lang === 'ar' ? 'تسجيل الدخول - نِبراس' : 'Connexion - NIBRAS - Elite Juris'}</title></Helmet>
      <div className="min-h-screen flex items-center justify-center relative overflow-hidden px-4 py-12" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div className="absolute inset-0 bg-gradient-to-br from-legal-navy/[0.03] via-background to-background" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full bg-primary/[0.04] blur-[120px]" />
        <div className="absolute bottom-0 right-0 w-[400px] h-[400px] rounded-full bg-legal-gold/[0.04] blur-[80px]" />

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md space-y-6 relative z-10">
          <div className="text-center space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center shadow-lg shadow-primary/20">
                <Scale className="h-5 w-5 text-primary-foreground" />
              </div>
              <span className="text-xl font-bold text-foreground">{t('نِـبـراس - الخبير القانوني', 'NIBRAS - Elite Juris')}</span>
            </Link>
            <p className="text-xs text-muted-foreground flex items-center justify-center gap-1.5">
              <Sparkles className="h-3 w-3" />
              {t('خبرة قانونية ذكية', 'Expertise juridique intelligente')}
            </p>
          </div>

          <Card className="border-border/20 shadow-2xl shadow-foreground/[0.04] rounded-2xl overflow-hidden">
            <div className="h-[3px] bg-gradient-to-r from-legal-gold via-primary to-legal-emerald" />
            <Tabs defaultValue="login" dir="ltr">
              <CardHeader className="pb-3">
                <TabsList className="grid w-full grid-cols-2 rounded-xl h-11">
                  <TabsTrigger value="login" className="rounded-lg text-sm">{t('تسجيل الدخول', 'Connexion')}</TabsTrigger>
                  <TabsTrigger value="signup" className="rounded-lg text-sm">{t('حساب جديد', 'Nouveau compte')}</TabsTrigger>
                </TabsList>
              </CardHeader>

              <CardContent>
                <TabsContent value="login" className="space-y-4 mt-0">
                  <form onSubmit={handleLogin} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="login-email" className="text-xs">{t('البريد الإلكتروني', 'E-mail')}</Label>
                      <Input id="login-email" type="email" placeholder="example@email.com"
                        value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)}
                        required dir="ltr" className="h-11 rounded-xl" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="login-password" className="text-xs">{t('كلمة المرور', 'Mot de passe')}</Label>
                      <div className="relative">
                        <Input id="login-password" type={showPassword ? 'text' : 'password'}
                          value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)}
                          required dir="ltr" className="h-11 rounded-xl" />
                        <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                          onClick={() => setShowPassword(!showPassword)}>
                          {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>
                    <Button type="submit" className="w-full h-11 rounded-xl font-semibold shadow-md shadow-primary/20" disabled={loading}>
                      {loading ? t('جاري التسجيل...', 'Connexion en cours...') : t('تسجيل الدخول', 'Se connecter')}
                    </Button>
                    <div className="text-center">
                      <Link to="/forgot-password" className="text-xs text-primary hover:underline">{t('نسيت كلمة المرور؟', 'Mot de passe oublié ?')}</Link>
                    </div>
                  </form>
                </TabsContent>

                <TabsContent value="signup" className="space-y-4 mt-0">
                  <form onSubmit={handleSignup} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="signup-name" className="text-xs">{t('الاسم الكامل', 'Nom complet')}</Label>
                      <Input id="signup-name" value={signupName} onChange={(e) => setSignupName(e.target.value)}
                        required className="h-11 rounded-xl" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="signup-email" className="text-xs">{t('البريد الإلكتروني', 'E-mail')}</Label>
                      <Input id="signup-email" type="email" placeholder="example@email.com"
                        value={signupEmail} onChange={(e) => setSignupEmail(e.target.value)}
                        required dir="ltr" className="h-11 rounded-xl" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="signup-password" className="text-xs">{t('كلمة المرور', 'Mot de passe')}</Label>
                      <Input id="signup-password" type="password" value={signupPassword}
                        onChange={(e) => setSignupPassword(e.target.value)}
                        required dir="ltr" className="h-11 rounded-xl" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="signup-confirm" className="text-xs">{t('تأكيد كلمة المرور', 'Confirmer le mot de passe')}</Label>
                      <Input id="signup-confirm" type="password" value={signupConfirm}
                        onChange={(e) => setSignupConfirm(e.target.value)}
                        required dir="ltr" className="h-11 rounded-xl" />
                    </div>
                    <Button type="submit" className="w-full h-11 rounded-xl font-semibold shadow-md shadow-primary/20" disabled={loading}>
                      {loading ? t('جاري الإنشاء...', 'Création en cours...') : t('إنشاء حساب', 'Créer un compte')}
                    </Button>
                  </form>
                </TabsContent>
              </CardContent>
            </Tabs>
          </Card>

          <div className="text-center">
            <Link to="/" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="h-3 w-3" /> {t('العودة للرئيسية', "Retour à l'accueil")}
            </Link>
          </div>
        </motion.div>
      </div>
    </>
  );
};

export default Auth;
