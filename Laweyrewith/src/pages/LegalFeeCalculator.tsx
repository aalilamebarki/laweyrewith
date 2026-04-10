import { useState } from 'react';
import { Link } from 'react-router-dom';
import SEOHead from '@/components/SEOHead';
import AutoBreadcrumb from '@/components/AutoBreadcrumb';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Scale, Calculator, ArrowRight, Info, Sparkles, ArrowLeft, Menu, X, CheckCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

const courtTypes = [
  { value: 'ابتدائية', label: 'Tribunal de première instance' },
  { value: 'استئنافية', label: "Cour d'appel" },
  { value: 'نقض', label: 'Cour de cassation' },
  { value: 'تجارية', label: 'Tribunal de commerce' },
  { value: 'إدارية', label: 'Tribunal administratif' },
];

const caseTypes = [
  { value: 'مدني', label: 'Affaire civile', icon: '⚖️' },
  { value: 'جنائي', label: 'Affaire pénale', icon: '🔒' },
  { value: 'تجاري', label: 'Affaire commerciale', icon: '💼' },
  { value: 'أسرة', label: 'Affaire familiale', icon: '👨‍👩‍👧' },
  { value: 'عقاري', label: 'Affaire immobilière', icon: '🏠' },
  { value: 'إداري', label: 'Affaire administrative', icon: '🏛️' },
];

const LegalFeeCalculator = () => {
  const [courtType, setCourtType] = useState('');
  const [caseType, setCaseType] = useState('');
  const [amount, setAmount] = useState('');
  const [result, setResult] = useState<{ fee: number; details: string } | null>(null);
  const [mobileNav, setMobileNav] = useState(false);

  const calculateFees = () => {
    if (!courtType || !caseType) return;
    const baseAmount = parseFloat(amount) || 0;
    let fee = 0;
    let details = '';

    switch (caseType) {
      case 'مدني': fee = baseAmount <= 20000 ? 100 : baseAmount * 0.01; details = 'Frais fixes ou 1% de la valeur du litige'; break;
      case 'تجاري': fee = baseAmount <= 50000 ? 200 : baseAmount * 0.015; details = 'Frais fixes ou 1,5% de la valeur du litige'; break;
      case 'عقاري': fee = baseAmount * 0.02 + 100; details = '2% de la valeur du bien + frais fixes'; break;
      case 'أسرة': fee = 50; details = 'Frais fixes pour les affaires familiales'; break;
      case 'جنائي': fee = 0; details = 'Affaires pénales — sans frais'; break;
      case 'إداري': fee = 150; details = 'Frais fixes pour les affaires administratives'; break;
      default: fee = 100; details = 'Frais standard';
    }

    if (courtType === 'استئنافية') fee *= 1.5;
    if (courtType === 'نقض') fee *= 2;

    setResult({ fee: Math.round(fee), details });
  };

  return (
    <>
      <SEOHead
        title="Calculateur de frais judiciaires"
        description="Calculez les frais judiciaires marocains selon le type d'affaire et le tribunal — outil gratuit et précis."
        path="/legal-fee-calculator"
      />

      <div className="min-h-screen bg-background relative overflow-hidden" dir="ltr">
        {/* Background */}
        <div className="absolute inset-0">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[600px] h-[600px] rounded-full bg-legal-emerald/[0.03] blur-[100px]" />
          <div className="absolute bottom-0 right-0 w-[400px] h-[400px] rounded-full bg-legal-gold/[0.04] blur-[80px]" />
        </div>

        {/* Nav */}
        <nav className="sticky top-0 z-50 bg-background/80 backdrop-blur-2xl border-b border-border/30 relative">
          <div className="container mx-auto px-4 flex items-center justify-between h-16">
            <Link to="/" className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-legal-navy to-primary flex items-center justify-center">
                <Scale className="h-4 w-4 text-primary-foreground" />
              </div>
              <span className="text-sm font-bold text-foreground">NIBRAS - Elite Juris</span>
            </Link>
            <div className="hidden md:flex items-center gap-1">
              <Link to="/blog" className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground rounded-lg hover:bg-accent transition-colors">Articles</Link>
              <Link to="/ai-consultation" className="px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground rounded-lg hover:bg-accent transition-colors">Assistant IA</Link>
              <Link to="/" className="flex items-center gap-1 px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground">Accueil <ArrowRight className="h-3 w-3" /></Link>
            </div>
            <button className="md:hidden p-2 rounded-lg hover:bg-accent" onClick={() => setMobileNav(!mobileNav)}>
              {mobileNav ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </nav>

        <div className="container mx-auto px-4 pt-4 max-w-2xl">
          <AutoBreadcrumb />
        </div>

        <main className="container mx-auto px-4 py-12 md:py-16 max-w-2xl relative z-10">
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
            className="text-center mb-10 space-y-4">
            <div className="h-16 w-16 rounded-2xl bg-gradient-to-br from-legal-emerald to-legal-emerald/80 flex items-center justify-center mx-auto shadow-xl shadow-legal-emerald/20">
              <Calculator className="h-8 w-8 text-primary-foreground" />
            </div>
            <Badge className="bg-legal-emerald/10 text-legal-emerald border-legal-emerald/20 px-4 py-1 text-xs rounded-full">
              Outil gratuit
            </Badge>
            <h1 className="text-3xl md:text-4xl font-bold text-foreground">Calculateur de frais judiciaires</h1>
            <p className="text-muted-foreground text-sm sm:text-base">Calculez les frais judiciaires selon le type d'affaire et le tribunal marocain</p>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }}>
            <Card className="border-border/20 shadow-xl shadow-foreground/[0.03] rounded-2xl overflow-hidden">
              <div className="h-[3px] bg-gradient-to-r from-legal-emerald via-legal-gold to-legal-emerald" />
              <CardContent className="pt-7 pb-7 space-y-6">
                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Type de tribunal</Label>
                  <Select value={courtType} onValueChange={setCourtType}>
                    <SelectTrigger className="h-12 rounded-xl"><SelectValue placeholder="Choisir le tribunal" /></SelectTrigger>
                    <SelectContent>
                      {courtTypes.map((c) => (
                        <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Type d'affaire</Label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {caseTypes.map(ct => (
                      <button key={ct.value} onClick={() => setCaseType(ct.value)}
                        className={`flex items-center gap-2 p-3 rounded-xl border text-sm font-medium transition-all ${
                          caseType === ct.value
                            ? 'border-primary bg-primary/5 text-primary shadow-sm'
                            : 'border-border/30 text-muted-foreground hover:border-border hover:bg-muted/30'
                        }`}>
                        <span>{ct.icon}</span>
                        <span className="text-xs">{ct.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Valeur du litige (MAD) — optionnel</Label>
                  <Input type="number" placeholder="0" value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    dir="ltr" className="h-12 rounded-xl" />
                </div>

                <Button onClick={calculateFees} className="w-full h-12 rounded-xl font-semibold text-base shadow-lg shadow-primary/20"
                  disabled={!courtType || !caseType}>
                  <Calculator className="h-4 w-4 mr-2" />
                  Calculer les frais
                </Button>

                <AnimatePresence>
                  {result && (
                    <motion.div initial={{ opacity: 0, y: 15, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }}>
                      <div className="relative rounded-2xl overflow-hidden">
                        <div className="absolute inset-0 bg-gradient-to-br from-legal-emerald/10 to-legal-gold/5" />
                        <div className="relative p-6 text-center space-y-3">
                          <CheckCircle className="h-8 w-8 text-legal-emerald mx-auto" />
                          <p className="text-sm text-muted-foreground">Frais estimés</p>
                          <p className="text-4xl font-bold bg-gradient-to-r from-legal-emerald to-primary bg-clip-text text-transparent">
                            {result.fee.toLocaleString('fr-MA')} MAD
                          </p>
                          <p className="text-xs text-muted-foreground">{result.details}</p>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <div className="flex items-start gap-2.5 text-xs text-muted-foreground bg-muted/30 rounded-xl p-4 border border-border/10">
                  <Info className="h-4 w-4 mt-0.5 shrink-0 text-legal-gold" />
                  <p className="leading-relaxed">Ce calculateur fournit des estimations approximatives. Les frais réels peuvent varier selon les circonstances de chaque affaire. Veuillez consulter le greffe du tribunal pour les montants exacts.</p>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </main>
      </div>
    </>
  );
};

export default LegalFeeCalculator;
