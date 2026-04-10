import { motion } from 'framer-motion';
import { Badge } from '@/components/ui/badge';
import { Target, Shield, Eye, Handshake } from 'lucide-react';
import AnimatedSection from './AnimatedSection';

const reasons = [
  { icon: Target, title: 'Précision des informations', description: 'Chaque article est fondé sur des textes juridiques officiels et une jurisprudence à jour' },
  { icon: Shield, title: 'Protection des droits', description: 'Nous vous aidons à connaître vos droits et à les défendre de manière juridiquement correcte' },
  { icon: Eye, title: 'Transparence des sources', description: 'Nous citons toujours les références et les sources pour que vous puissiez vérifier chaque information' },
  { icon: Handshake, title: 'Style clair', description: 'Nous écrivons dans un langage simple et direct, loin de la complexité et des termes obscurs' },
];

const TrustSection = () => (
  <AnimatedSection className="py-20 md:py-28">
    <div className="container mx-auto px-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center max-w-6xl mx-auto">
        <div className="space-y-6">
          <Badge variant="outline" className="rounded-full px-4 py-1 text-xs">Pourquoi nous choisir</Badge>
          <h2 className="text-3xl md:text-4xl font-bold text-foreground leading-tight">
            Un contenu différent de tout autre site
            <span className="text-primary"> juridique</span>
          </h2>
          <p className="text-muted-foreground leading-relaxed">
            Nous n'écrivons pas pour remplir des pages. Chaque article est une réponse réelle
            à une question réelle que les gens se posent chaque jour.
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

export default TrustSection;
