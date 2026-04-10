import { Link } from 'react-router-dom';
import SEOHead from '@/components/SEOHead';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { motion, useInView } from 'framer-motion';
import { useRef } from 'react';
import {
  Scale, ArrowRight, Shield, Target, Eye, BookOpen, Users, Gavel,
  Landmark, ScrollText, Award, Globe, Menu, X,
} from 'lucide-react';
import { useState, useEffect } from 'react';
import ThemeToggle from '@/components/ThemeToggle';
import TeamSection from '@/components/TeamSection';
import { useLanguage } from '@/context/LanguageContext';

const AnimatedSection = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => {
  const ref = useRef(null);
  const isInView = useInView(ref, { once: true, margin: '-60px' });
  return (
    <motion.section ref={ref} initial={{ opacity: 0, y: 40 }} animate={isInView ? { opacity: 1, y: 0 } : {}} transition={{ duration: 0.6 }} className={className}>
      {children}
    </motion.section>
  );
};


const About = () => {
  const [mobileNav, setMobileNav] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { t, lang } = useLanguage();

  const timeline = [
    { year: '2024', title: t('انطلاق المشروع', 'Lancement du projet'), desc: t('بدأت فكرة نِبراس - الخبير القانوني كمدونة صغيرة لتبسيط القانون المغربي.', "L'idée d'NIBRAS - Elite Juris a débuté comme un petit blog pour simplifier le droit marocain."), icon: Landmark },
    { year: '2025', title: t('توسيع المحتوى', 'Expansion du contenu'), desc: t('أكثر من 200 مقال قانوني متخصص يغطي جميع فروع القانون المغربي.', 'Plus de 200 articles juridiques spécialisés couvrant toutes les branches du droit marocain.'), icon: BookOpen },
    { year: '2025', title: t('المستشار الذكي', "L'assistant intelligent"), desc: t('إطلاق نظام الاستشارة القانونية بالذكاء الاصطناعي المدعوم بمراجع رسمية.', "Lancement du système de consultation juridique par intelligence artificielle appuyé par des références officielles."), icon: Scale },
    { year: '2026', title: t('منصة متكاملة', 'Plateforme intégrée'), desc: t('أدوات ذكية، مركز وثائق ونظام متابعة القضايا على منصة شاملة.', 'Outils intelligents, centre de documents et système de suivi des affaires sur une plateforme complète.'), icon: Globe },
  ];

  const values = [
    { icon: Target, title: t('الدقة', 'Précision'), desc: t('كل معلومة مبنية على نصوص قانونية رسمية واجتهادات قضائية محدّثة.', 'Chaque information est basée sur des textes juridiques officiels et une jurisprudence à jour.') },
    { icon: Shield, title: t('المصداقية', 'Crédibilité'), desc: t('نلتزم بالحياد والموضوعية في تقديم المعلومات القانونية.', "Nous nous engageons à la neutralité et à l'objectivité dans la présentation des informations juridiques.") },
    { icon: Eye, title: t('الشفافية', 'Transparence'), desc: t('نذكر دائماً مصادرنا ومراجعنا حتى تتمكن من التحقق من كل معلومة.', 'Nous citons toujours nos sources et références pour que vous puissiez vérifier chaque information.') },
    { icon: Users, title: t('التبسيط', 'Simplification'), desc: t('نكتب بلغة واضحة ومباشرة، بعيداً عن التعقيد والمصطلحات الغامضة.', 'Nous écrivons dans un langage clair et direct, loin de la complexité et des termes obscurs.') },
  ];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 20);
    window.addEventListener('scroll', onScroll);
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <>
      <SEOHead
        title={lang === 'ar' ? 'من نحن - نِبراس - الخبير القانوني' : 'À propos - NIBRAS - Elite Juris'}
        description={lang === 'ar' ? 'تعرّف على فريق نِبراس - الخبير القانوني ومهمتنا في تبسيط القانون المغربي وجعل المعرفة القانونية في متناول الجميع.' : "Découvrez l'équipe d'NIBRAS - Elite Juris et notre mission de simplifier le droit marocain et de rendre le savoir juridique accessible à tous."}
        path="/about"
        jsonLd={{
          '@context': 'https://schema.org',
          '@type': 'LegalService',
          name: 'NIBRAS - Elite Juris',
          description: 'Plateforme juridique marocaine pionnière visant à simplifier le savoir juridique et le rendre accessible à tous.',
          url: typeof window !== 'undefined' ? `${window.location.origin}/about` : '',
          areaServed: { '@type': 'Country', name: 'Maroc' },
          serviceType: 'Legal Information',
          availableLanguage: ['French', 'Arabic'],
        }}
      />

      <div className="min-h-screen bg-background" dir={lang === 'ar' ? 'rtl' : 'ltr'}>
        {/* Nav */}
        <nav className={`fixed top-0 start-0 end-0 z-50 transition-all duration-500 ${scrolled ? 'bg-background/90 backdrop-blur-xl border-b border-border shadow-sm' : 'bg-transparent'}`}>
          <div className="container mx-auto px-4 flex items-center justify-between h-16 md:h-20">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center">
                <Scale className="h-5 w-5 text-primary-foreground" />
              </div>
              <span className="text-lg font-bold text-foreground">{t('نِـبـراس - الخبير القانوني', 'NIBRAS - Elite Juris')}</span>
            </Link>
            <div className="hidden md:flex items-center gap-1">
              <Link to="/blog" className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-accent">{t('المقالات', 'Articles')}</Link>
              <Link to="/ai-consultation" className="px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors rounded-lg hover:bg-accent">{t('المستشار الذكي', 'Assistant IA')}</Link>
              <ThemeToggle />
              <div className="w-px h-6 bg-border mx-2" />
              <Link to="/auth"><Button size="sm" className="rounded-full px-5 gap-2">{t('ابدأ الآن', 'Commencer')} <ArrowRight className="h-3.5 w-3.5" /></Button></Link>
            </div>
            <button className="md:hidden p-2 rounded-lg hover:bg-accent" onClick={() => setMobileNav(!mobileNav)}>
              {mobileNav ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </nav>

        <div className="container mx-auto px-4 pt-24 md:pt-28">
          <AutoBreadcrumb />
        </div>

        {/* Hero */}
        <section className="relative pt-8 pb-20 md:pt-12 md:pb-28 overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-b from-legal-navy/[0.04] via-background to-background" />
          <div className="absolute top-20 right-1/4 w-[500px] h-[500px] rounded-full bg-primary/[0.04] blur-[120px]" />
          <div className="absolute bottom-0 left-1/3 w-[400px] h-[400px] rounded-full bg-legal-gold/[0.05] blur-[100px]" />
          <div className="container mx-auto px-4 relative z-10">
            <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}
              className="max-w-3xl mx-auto text-center space-y-6">
              <Badge className="bg-legal-gold/10 text-legal-gold border-legal-gold/20 px-4 py-1.5 text-xs rounded-full">
                <Award className="h-3 w-3 me-1.5" /> {t('مهمتنا ورؤيتنا', 'Notre mission et notre vision')}
              </Badge>
              <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-foreground leading-[1.15]">
                {t('نبسّط القانون ليصبح', 'Nous simplifions le droit pour le rendre')}
                <br />
                <span className="bg-gradient-to-r from-primary via-legal-gold to-legal-emerald bg-clip-text text-transparent">{t('في متناول الجميع', 'accessible à tous')}</span>
              </h1>
              <p className="text-muted-foreground max-w-xl mx-auto text-sm sm:text-base leading-relaxed">
                {t('نِبراس - الخبير القانوني منصة قانونية مغربية تهدف لمساعدة المواطنين على فهم حقوقهم والدفاع عنها من خلال محتوى معمّق وأدوات ذكية.', 'NIBRAS - Elite Juris est une plateforme juridique marocaine qui vise à aider les citoyens à comprendre leurs droits et à les défendre grâce à un contenu approfondi et des outils intelligents.')}
              </p>
            </motion.div>
          </div>
        </section>

        {/* Timeline */}
        <AnimatedSection className="py-20 md:py-28 bg-muted/30">
          <div className="container mx-auto px-4">
            <div className="text-center mb-14 space-y-3">
              <Badge variant="outline" className="rounded-full px-4 py-1 text-xs">{t('مسيرتنا', 'Notre parcours')}</Badge>
              <h2 className="text-2xl md:text-3xl font-bold text-foreground">{t('مسار', 'Le chemin de la')} <span className="text-primary">{t('التأسيس', 'fondation')}</span></h2>
            </div>
            <div className="max-w-3xl mx-auto relative">
              <div className="absolute start-6 md:start-1/2 top-0 bottom-0 w-[2px] bg-gradient-to-b from-primary/30 via-legal-gold/30 to-legal-emerald/30 md:-translate-x-1/2" />
              {timeline.map((item, i) => (
                <motion.div key={i}
                  initial={{ opacity: 0, x: i % 2 === 0 ? -30 : 30 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.15 }}
                  className={`relative flex items-start gap-6 mb-12 ${i % 2 === 0 ? 'md:flex-row-reverse md:text-right' : 'md:text-left'}`}
                >
                  <div className="absolute start-[18px] md:start-1/2 md:-translate-x-1/2 w-5 h-5 rounded-full bg-card border-[3px] border-primary shadow-lg shadow-primary/20 z-10" />
                  <div className="ms-14 md:ms-0 md:w-[calc(50%-2rem)] bg-card rounded-2xl border border-border/30 p-6 shadow-sm hover:shadow-md transition-shadow">
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center">
                        <item.icon className="h-5 w-5 text-primary" />
                      </div>
                      <Badge variant="secondary" className="text-[10px] rounded-full">{item.year}</Badge>
                    </div>
                    <h3 className="font-bold text-foreground mb-1">{item.title}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed">{item.desc}</p>
                  </div>
                </motion.div>
              ))}
            </div>
          </div>
        </AnimatedSection>

        {/* Values */}
        <AnimatedSection className="py-20 md:py-28">
          <div className="container mx-auto px-4">
            <div className="text-center mb-14 space-y-3">
              <Badge variant="outline" className="rounded-full px-4 py-1 text-xs">{t('قيمنا', 'Nos valeurs')}</Badge>
              <h2 className="text-2xl md:text-3xl font-bold text-foreground">{t('مبادئ نلتزم بها', 'Principes')} <span className="text-primary">{t('', 'auxquels nous adhérons')}</span></h2>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 max-w-5xl mx-auto">
              {values.map((v, i) => (
                <motion.div key={i} whileHover={{ y: -4 }}
                  className="rounded-2xl border border-border/30 bg-card p-6 text-center space-y-4 hover:shadow-lg hover:border-primary/15 transition-all">
                  <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto">
                    <v.icon className="h-6 w-6 text-primary" />
                  </div>
                  <h3 className="font-bold text-foreground">{v.title}</h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">{v.desc}</p>
                </motion.div>
              ))}
            </div>
          </div>
        </AnimatedSection>

        {/* Verified Experts / Team */}
        <TeamSection variant="full" />

        {/* CTA */}
        <AnimatedSection className="py-20 md:py-28">
          <div className="container mx-auto px-4">
            <div className="max-w-3xl mx-auto relative rounded-3xl overflow-hidden">
              <div className="absolute inset-0 bg-gradient-to-br from-legal-navy via-primary to-legal-navy" />
              <div className="absolute inset-0 opacity-10" style={{ backgroundImage: `radial-gradient(circle at 1px 1px, white 1px, transparent 0)`, backgroundSize: '24px 24px' }} />
              <div className="relative p-8 md:p-14 text-center space-y-6">
                <Gavel className="h-10 w-10 text-primary-foreground/80 mx-auto" />
                <h2 className="text-2xl md:text-3xl font-bold text-primary-foreground">{t('ابدأ رحلتك القانونية الآن', 'Commencez votre parcours juridique maintenant')}</h2>
                <p className="text-primary-foreground/70 max-w-lg mx-auto">{t('اكتشف مقالاتنا أو اطرح سؤالك على المستشار الذكي', "Découvrez nos articles ou posez votre question à l'assistant intelligent")}</p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <Link to="/blog"><Button size="lg" className="bg-primary-foreground text-primary hover:bg-primary-foreground/90 rounded-full px-8 gap-2">{t('تصفّح المقالات', 'Parcourir les articles')} <ArrowRight className="h-4 w-4" /></Button></Link>
                  <Link to="/ai-consultation"><Button size="lg" variant="outline" className="border-primary-foreground/30 text-primary-foreground hover:bg-primary-foreground/10 rounded-full px-8 gap-2">{t('المستشار الذكي', 'Assistant IA')} <Scale className="h-4 w-4" /></Button></Link>
                </div>
              </div>
            </div>
          </div>
        </AnimatedSection>

        {/* Footer */}
        <footer className="border-t border-border/20 py-8">
          <div className="container mx-auto px-4 text-center space-y-3">
            <div className="flex items-center justify-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center">
                <Scale className="h-3.5 w-3.5 text-primary-foreground" />
              </div>
              <span className="font-bold text-foreground text-sm">{t('نِـبـراس - الخبير القانوني', 'NIBRAS - Elite Juris')}</span>
            </div>
            <p className="text-[11px] text-muted-foreground/50">© {new Date().getFullYear()} NIBRAS - Elite Juris. {t('جميع الحقوق محفوظة', 'Tous droits réservés')}.</p>
          </div>
        </footer>
      </div>
    </>
  );
};

export default About;
