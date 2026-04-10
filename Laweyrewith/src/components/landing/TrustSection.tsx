import { motion } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { Target, Shield, Eye, Handshake } from 'lucide-react';
import AnimatedSection from './AnimatedSection';
import { useLanguage } from '@/context/LanguageContext';

const TrustSection = () => {
  const { t, lang } = useLanguage();

  const reasons = [
    { icon: Target, title: t('دقة المعلومات', 'Précision des informations'), description: t('كل مقال مبني على نصوص قانونية رسمية واجتهادات قضائية محدّثة', 'Chaque article est fondé sur des textes juridiques officiels et une jurisprudence à jour') },
    { icon: Shield, title: t('حماية الحقوق', 'Protection des droits'), description: t('نساعدك على معرفة حقوقك والدفاع عنها بالطريقة القانونية الصحيحة', 'Nous vous aidons à connaître vos droits et à les défendre de manière juridiquement correcte') },
    { icon: Eye, title: t('شفافية المصادر', 'Transparence des sources'), description: t('نذكر دائماً المراجع والمصادر حتى تتمكن من التحقق من كل معلومة', 'Nous citons toujours les références et les sources pour que vous puissiez vérifier chaque information') },
    { icon: Handshake, title: t('أسلوب واضح', 'Style clair'), description: t('نكتب بلغة بسيطة ومباشرة، بعيداً عن التعقيد والمصطلحات الغامضة', 'Nous écrivons dans un langage simple et direct, loin de la complexité et des termes obscurs') },
  ];

  return (
    <AnimatedSection className="py-20 md:py-28">
      <div className="container mx-auto px-4">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center max-w-6xl mx-auto">
          <div className="space-y-6">
            <Badge variant="outline" className="rounded-full px-4 py-1 text-xs">{t('لماذا تختارنا', 'Pourquoi nous choisir')}</Badge>
            <h2 className="text-3xl md:text-4xl font-bold text-foreground leading-tight">
              {t('محتوى مختلف عن أي موقع آخر', 'Un contenu différent de tout autre site')}
              <span className="text-primary"> {t('قانوني', 'juridique')}</span>
            </h2>
            <p className="text-muted-foreground leading-relaxed">
              {t('لا نكتب لملء الصفحات. كل مقال هو إجابة حقيقية على سؤال حقيقي يطرحه الناس كل يوم.', 'Nous n\'écrivons pas pour remplir des pages. Chaque article est une réponse réelle à une question réelle que les gens se posent chaque jour.')}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {reasons.map((reason, i) => (
              <motion.div key={i} whileHover={{ scale: 1.02 }}
                className="rounded-2xl border border-border/50 bg-card p-5 space-y-3">
                <div className="h-9 w-9 rounded-lg bg-primary/10 flex items-center justify-center">
                  <reason.icon className="h-4 w-4 text-primary" />
                </div>
                <h3 className="font-bold text-foreground text-sm">{reason.title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{reason.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </div>
    </AnimatedSection>
  );
};

export default TrustSection;
