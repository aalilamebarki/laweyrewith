import { useState } from 'react';
import { Mail, ShieldCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/context/LanguageContext';

const CTASection = () => {
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { t, lang } = useLanguage();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/crud/newsletter-subscribers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!res.ok) throw new Error('failed');
      toast.success(lang === 'ar' ? 'تم تسجيل بريدك في النشرة التشريعية بنجاح' : 'Inscription à la veille juridique réussie !');
      setEmail('');
    } catch {
      toast.error(lang === 'ar' ? 'حدث خطأ، يرجى المحاولة لاحقا' : 'Une erreur est survenue, réessayez');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="py-16 md:py-24 bg-[#F6F4EF] dark:bg-[#121416]">
      <div className="max-w-7xl mx-auto px-4 md:px-8">
        <div className="relative rounded-[10px] border border-[#E3DFD6] dark:border-[#2A2E33] bg-[#16191D] text-white p-8 md:p-14 overflow-hidden shadow-sm">
          
          {/* Zellige Subtle Motif Watermark */}
          <div
            className="absolute inset-0 pointer-events-none opacity-5"
            style={{
              backgroundImage: 'radial-gradient(#A47E35 1px, transparent 1px)',
              backgroundSize: '24px 24px',
            }}
          />

          <div className="relative z-10 max-w-2xl mx-auto text-center space-y-6">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-[4px] bg-white/10 border border-white/15 text-xs text-[#A47E35] font-tabular">
              <ShieldCheck className="w-3.5 h-3.5 text-[#A47E35]" />
              <span>{t('نشرة الرصد القانوني والجريدة الرسمية', 'Veille Législative & Gazette Officielle')}</span>
            </div>

            <h2 className="font-naskh text-2xl sm:text-3xl md:text-4xl font-bold text-white tracking-tight">
              {t('واكب مستجدات التشريع والاجتهاد المغربي', 'Suivez l\'Actualité Législative et Judiciaire')}
            </h2>

            <p className="text-[14px] text-[#E3DFD6]/80 leading-relaxed font-tabular">
              {t(
                'ملخص دوري بأهم القوانين المصادق عليها، تفسيرات المواد الجديدة، ومستجدات العمل القضائي مباشرة إلى بريدك الإلكتروني.',
                'Synthèse périodique des lois promulguées, analyses doctrinales et arrêts remarqués directement dans votre boîte de réception.'
              )}
            </p>

            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 max-w-md mx-auto pt-2">
              <input
                type="email"
                placeholder={t('أدخل بريدك المهني أو الشخصي', 'Votre adresse e-mail professionnelle')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="flex-1 bg-white/10 border border-white/20 text-white placeholder:text-white/40 rounded-[6px] h-11 px-4 text-sm focus:outline-none focus:border-[#1F5A4E]"
              />
              <button
                type="submit"
                disabled={submitting}
                className="bg-[#1F5A4E] hover:bg-[#17473D] text-white font-medium rounded-[6px] h-11 px-6 text-sm transition-colors shrink-0 font-tabular"
              >
                {submitting
                  ? t('جاري التسجيل...', 'En cours...')
                  : t('انضمام للنشرة', 'S\'inscrire')}
              </button>
            </form>

            <div className="text-[11px] text-[#E3DFD6]/60 font-tabular pt-1">
              {t('احترام تام لخصوصية البيانات • إمكانية إلغاء الاشتراك في أي وقت', 'Données protégées • Désabonnement en un clic')}
            </div>
          </div>

        </div>
      </div>
    </section>
  );
};

export default CTASection;
