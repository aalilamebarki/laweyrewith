import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { Scale, Quote, ChevronLeft, ChevronRight } from 'lucide-react';
import AnimatedSection from './AnimatedSection';
import { useLanguage } from '@/context/LanguageContext';

const QuotesCarousel = () => {
  const [active, setActive] = useState(0);
  const { t, lang } = useLanguage();

  const famousQuotes = [
    { text: t('الظلم في أي مكان يهدد العدالة في كل مكان.', 'L\'injustice où qu\'elle soit menace la justice partout.'), author: t('مارتن لوثر كينغ', 'Martin Luther King'), role: t('ناشط حقوقي أمريكي', 'Militant des droits civiques américain'), initials: lang === 'ar' ? 'م' : 'M', gradient: 'from-blue-600 to-indigo-700' },
    { text: t('القانون يجب أن يكون كالموت الذي لا يستثني أحداً.', 'La loi doit être comme la mort, qui n\'épargne personne.'), author: t('مونتسكيو', 'Montesquieu'), role: t('فيلسوف وفقيه قانوني فرنسي', 'Philosophe et juriste français'), initials: lang === 'ar' ? 'م' : 'M', gradient: 'from-amber-600 to-orange-700' },
    { text: t('حيثما يوجد حق يوجد واجب، وحيثما يوجد واجب يوجد حق.', 'Là où il y a un droit, il y a un devoir, et là où il y a un devoir, il y a un droit.'), author: t('المهاتما غاندي', 'Mahatma Gandhi'), role: t('محامٍ وزعيم حركة الاستقلال الهندية', 'Avocat et leader de l\'indépendance indienne'), initials: lang === 'ar' ? 'غ' : 'G', gradient: 'from-emerald-600 to-teal-700' },
    { text: t('العدل أساس المُلك.', 'La justice est le fondement du pouvoir.'), author: t('عمر بن الخطاب', 'Omar ibn al-Khattab'), role: t('ثاني الخلفاء الراشدين', 'Deuxième calife bien guidé'), initials: lang === 'ar' ? 'ع' : 'O', gradient: 'from-green-700 to-emerald-800' },
    { text: t('لا حرية بدون قانون، ولا قانون بدون حرية.', 'Pas de liberté sans loi, et pas de loi sans liberté.'), author: t('جون لوك', 'John Locke'), role: t('فيلسوف إنجليزي، أبو الليبرالية', 'Philosophe anglais, père du libéralisme'), initials: lang === 'ar' ? 'ل' : 'L', gradient: 'from-violet-600 to-purple-700' },
    { text: t('الحرية لا تُعطى بل تُؤخذ.', 'La liberté ne se donne pas, elle se prend.'), author: t('جمال عبد الناصر', 'Gamal Abdel Nasser'), role: t('رئيس مصر الأسبق', 'Ancien président de l\'Égypte'), initials: lang === 'ar' ? 'ن' : 'N', gradient: 'from-red-600 to-rose-700' },
    { text: t('القانون الذي لا يتساوى أمامه الجميع ليس قانوناً.', 'Une loi devant laquelle tous ne sont pas égaux n\'est pas une loi.'), author: t('نيلسون مانديلا', 'Nelson Mandela'), role: t('رئيس جنوب أفريقيا ومناضل ضد التمييز', 'Président d\'Afrique du Sud et militant anti-apartheid'), initials: lang === 'ar' ? 'م' : 'M', gradient: 'from-yellow-600 to-amber-700' },
    { text: t('إن أردت السلام فاعمل من أجل العدالة.', 'Si tu veux la paix, œuvre pour la justice.'), author: t('البابا بولس السادس', 'Pape Paul VI'), role: t('رئيس الكنيسة الكاثوليكية', 'Chef de l\'Église catholique'), initials: lang === 'ar' ? 'ب' : 'P', gradient: 'from-sky-600 to-blue-700' },
  ];

  useEffect(() => {
    const timer = setInterval(() => setActive(prev => (prev + 1) % famousQuotes.length), 6000);
    return () => clearInterval(timer);
  }, [famousQuotes.length]);

  const q = famousQuotes[active];

  return (
    <AnimatedSection className="py-16 md:py-24 bg-muted/30 overflow-hidden">
      <div className="container mx-auto px-4">
        <div className="text-center mb-8 space-y-3">
          <Badge variant="outline" className="rounded-full px-4 py-1 text-xs gap-1.5">
            <Scale className="h-3 w-3" /> {t('أقوال خالدة', 'Citations immortelles')}
          </Badge>
          <h2 className="text-2xl md:text-3xl font-bold text-foreground">
            {t('كلمات صنعت', 'Des mots qui ont forgé')} <span className="text-primary">{t('العدالة', 'la justice')}</span>
          </h2>
        </div>

        <div className="max-w-2xl mx-auto relative min-h-[220px] flex items-center">
          <motion.div
            key={active}
            initial={{ opacity: 0, x: 30 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.4 }}
            className="text-center space-y-5 w-full"
          >
            <Quote className="h-8 w-8 text-legal-gold/25 mx-auto" />
            <blockquote className="text-lg sm:text-xl md:text-2xl text-foreground leading-relaxed font-semibold px-2">
              «{q.text}»
            </blockquote>
            <div className="flex items-center justify-center gap-3 pt-1">
              <div className={`h-11 w-11 rounded-full bg-gradient-to-br ${q.gradient} flex items-center justify-center text-white font-bold text-sm shadow-lg`}>
                {q.initials}
              </div>
              <div className="text-start">
                <div className="text-sm font-bold text-foreground">{q.author}</div>
                <div className="text-[11px] text-muted-foreground">{q.role}</div>
              </div>
            </div>
          </motion.div>
        </div>

        <div className="flex items-center justify-center gap-4 mt-6">
          <button onClick={() => setActive((active + (lang === 'ar' ? -1 : 1) + famousQuotes.length) % famousQuotes.length)}
            className="h-8 w-8 rounded-full border border-border/50 flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-border transition-all hover:bg-accent">
            {lang === 'ar' ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
          <div className="flex gap-1.5">
            {famousQuotes.map((_, i) => (
              <button key={i} onClick={() => setActive(i)}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === active ? 'w-5 bg-primary' : 'w-1.5 bg-border hover:bg-muted-foreground/30'
                }`} />
            ))}
          </div>
          <button onClick={() => setActive((active + (lang === 'ar' ? 1 : -1) + famousQuotes.length) % famousQuotes.length)}
            className="h-9 w-9 rounded-full border border-border/50 flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-border transition-all hover:bg-accent">
            {lang === 'ar' ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </button>
        </div>
      </div>
    </AnimatedSection>
  );
};

export default QuotesCarousel;
