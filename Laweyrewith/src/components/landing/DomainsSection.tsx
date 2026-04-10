import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, ArrowRight, HeartHandshake, Siren, ScrollText, Handshake, Landmark, Globe } from 'lucide-react';
import AnimatedSection from './AnimatedSection';
import { useLanguage } from '@/context/LanguageContext';

const DomainsSection = () => {
  const { t, lang } = useLanguage();

  const legalDomains = [
    { icon: HeartHandshake, title: t('قانون الأسرة', 'Droit de la famille'), description: t('الزواج، الطلاق، الحضانة، النفقة، والإرث وفق مدونة الأسرة', 'Mariage, divorce, garde, pension alimentaire et héritage selon le Code de la famille'), color: 'from-blue-500/10 to-blue-600/5', iconColor: 'text-blue-600', articles: 45 },
    { icon: Siren, title: t('القانون الجنائي', 'Droit pénal'), description: t('الجرائم والعقوبات، حقوق المتهم، الإجراءات القضائية', 'Infractions et peines, droits de l\'accusé, procédures judiciaires'), color: 'from-red-500/10 to-red-600/5', iconColor: 'text-red-600', articles: 38 },
    { icon: ScrollText, title: t('القانون المدني', 'Droit civil'), description: t('العقود، الالتزامات، المسؤولية المدنية، والتعويضات', 'Contrats, obligations, responsabilité civile et indemnisations'), color: 'from-emerald-500/10 to-emerald-600/5', iconColor: 'text-emerald-600', articles: 52 },
    { icon: Handshake, title: t('قانون الأعمال', 'Droit des affaires'), description: t('تأسيس الشركات، النزاعات التجارية، والملكية الفكرية', 'Création de sociétés, litiges commerciaux et propriété intellectuelle'), color: 'from-amber-500/10 to-amber-600/5', iconColor: 'text-amber-600', articles: 31 },
    { icon: Landmark, title: t('القانون العقاري', 'Droit immobilier'), description: t('الملكية، التحفيظ العقاري، وعقود البيع والشراء', 'Propriété, immatriculation foncière et contrats de vente et d\'achat'), color: 'from-violet-500/10 to-violet-600/5', iconColor: 'text-violet-600', articles: 28 },
    { icon: Globe, title: t('القانون الإداري', 'Droit administratif'), description: t('الصفقات العمومية، المنازعات الإدارية، وحقوق الموظف', 'Marchés publics, contentieux administratifs et droits des fonctionnaires'), color: 'from-cyan-500/10 to-cyan-600/5', iconColor: 'text-cyan-600', articles: 22 },
  ];

  return (
    <AnimatedSection className="py-20 md:py-28">
      <div className="container mx-auto px-4">
        <div className="text-center mb-14 space-y-4">
          <Badge variant="outline" className="rounded-full px-4 py-1 text-xs">{t('المواضيع', 'Domaines')}</Badge>
          <h2 className="text-3xl md:text-4xl font-bold text-foreground">
            {t('نكتب في كل ما يهمّك قانونياً', 'Nous couvrons tout ce qui vous intéresse juridiquement')}
          </h2>
          <p className="text-muted-foreground max-w-xl mx-auto">
            {t('محتوى مُحدّث باستمرار يغطي أهم فروع القانون المغربي بأسلوب واضح ومباشر', 'Contenu mis à jour en permanence couvrant les principales branches du droit marocain de manière claire et directe')}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-5">
          {legalDomains.map((domain, i) => (
            <motion.div key={i} whileHover={{ y: -4, scale: 1.01 }} transition={{ type: 'spring', stiffness: 300 }}>
              <Link to="/blog" className="block h-full">
                <div className={`relative h-full rounded-2xl border border-border/50 bg-gradient-to-br ${domain.color} p-6 md:p-7 hover:border-border transition-all group overflow-hidden`}>
                  <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-l from-transparent via-primary/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className={`h-11 w-11 rounded-xl bg-background/80 border border-border/50 flex items-center justify-center ${domain.iconColor}`}>
                        <domain.icon className="h-5 w-5" />
                      </div>
                      <span className="text-xs text-muted-foreground bg-background/60 px-2.5 py-1 rounded-full">{domain.articles} {t('مقال', 'article')}</span>
                    </div>
                    <div>
                      <h3 className="font-bold text-foreground text-base mb-1.5">{domain.title}</h3>
                      <p className="text-sm text-muted-foreground leading-relaxed">{domain.description}</p>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-primary font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                      <span>{t('تصفّح المقالات', 'Parcourir les articles')}</span>
                      {lang === 'ar' ? <ArrowLeft className="h-3 w-3" /> : <ArrowRight className="h-3 w-3" />}
                    </div>
                  </div>
                </div>
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </AnimatedSection>
  );
};

export default DomainsSection;
