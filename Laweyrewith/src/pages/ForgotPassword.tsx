import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Helmet } from 'react-helmet-async';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Scale, ArrowLeft, Mail, CheckCircle } from 'lucide-react';
import { toast } from 'sonner';
import { motion } from 'framer-motion';
import { useLanguage } from '@/context/LanguageContext';

const ForgotPassword = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const { t, lang } = useLanguage();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    const { error } = await (async () => {
      const r = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const d = await r.json();
      return { error: r.ok ? null : new Error(d.error || 'Failed to send reset email') };
    })();
    setLoading(false);
    if (error) { toast.error((lang === 'ar' ? 'حدث خطأ: ' : 'Une erreur est survenue : ') + error.message); } else { setSent(true); }
  };

  return (
    <>
      <Helmet><title>{lang === 'ar' ? 'نسيت كلمة المرور - نِبراس' : 'Mot de passe oublié - NIBRAS - Elite Juris'}</title></Helmet>
      <div className="min-h-screen flex items-center justify-center relative overflow-hidden px-4" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        <div className="absolute inset-0 bg-gradient-to-br from-legal-navy/[0.03] via-background to-background" />
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full bg-primary/[0.04] blur-[120px]" />

        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="w-full max-w-md space-y-6 relative z-10">
          <div className="text-center">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center shadow-lg shadow-primary/20">
                <Scale className="h-5 w-5 text-primary-foreground" />
              </div>
              <span className="text-xl font-bold text-foreground">{t('نِـبـراس - الخبير القانوني', 'NIBRAS - Elite Juris')}</span>
            </Link>
          </div>

          <Card className="border-border/20 shadow-2xl shadow-foreground/[0.04] rounded-2xl overflow-hidden">
            <div className="h-[3px] bg-gradient-to-r from-legal-gold via-primary to-legal-emerald" />
            {sent ? (
              <CardContent className="pt-8 pb-8 text-center space-y-4">
                <div className="h-16 w-16 rounded-2xl bg-legal-emerald/10 flex items-center justify-center mx-auto">
                  <CheckCircle className="h-8 w-8 text-legal-emerald" />
                </div>
                <h2 className="text-xl font-bold text-foreground">{t('تم إرسال الرابط', 'Lien envoyé')}</h2>
                <p className="text-sm text-muted-foreground">
                  {t('تحقق من بريدك الإلكتروني', 'Vérifiez votre e-mail')} <strong dir="ltr">{email}</strong>
                </p>
                <p className="text-xs text-muted-foreground">{t('لم تستلمه؟ تحقق من مجلد البريد غير المرغوب.', "Vous ne l'avez pas reçu ? Vérifiez votre dossier de courrier indésirable.")}</p>
                <Link to="/auth">
                  <Button variant="outline" className="gap-2 mt-2 rounded-xl">
                    <ArrowLeft className="h-4 w-4" /> {t('العودة لتسجيل الدخول', 'Retour à la connexion')}
                  </Button>
                </Link>
              </CardContent>
            ) : (
              <>
                <CardHeader className="text-center pb-2">
                  <div className="h-14 w-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-3">
                    <Mail className="h-7 w-7 text-primary" />
                  </div>
                  <CardTitle>{t('نسيت كلمة المرور؟', 'Mot de passe oublié ?')}</CardTitle>
                  <CardDescription>{t('أدخل بريدك الإلكتروني وسنرسل لك رابط الاسترداد', 'Entrez votre e-mail et nous vous enverrons un lien de récupération')}</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="email" className="text-xs">{t('البريد الإلكتروني', 'E-mail')}</Label>
                      <Input id="email" type="email" placeholder="example@email.com"
                        value={email} onChange={(e) => setEmail(e.target.value)}
                        required dir="ltr" className="h-11 rounded-xl" />
                    </div>
                    <Button type="submit" className="w-full h-11 rounded-xl font-semibold shadow-md shadow-primary/20" disabled={loading}>
                      {loading ? t('جاري الإرسال...', 'Envoi en cours...') : t('إرسال رابط الاسترداد', 'Envoyer le lien de récupération')}
                    </Button>
                    <div className="text-center">
                      <Link to="/auth" className="text-xs text-primary hover:underline inline-flex items-center gap-1">
                        <ArrowLeft className="h-3 w-3" /> {t('العودة لتسجيل الدخول', 'Retour à la connexion')}
                      </Link>
                    </div>
                  </form>
                </CardContent>
              </>
            )}
          </Card>
        </motion.div>
      </div>
    </>
  );
};

export default ForgotPassword;
