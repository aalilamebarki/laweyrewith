import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';

const SeoSettings = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl font-bold text-foreground">Paramètres SEO</h1>
      <p className="text-muted-foreground">Optimisation pour les moteurs de recherche</p>
    </div>
    <Card>
      <CardHeader><CardTitle>Paramètres généraux</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label>Titre du site (Title)</Label>
          <Input placeholder="Cabinet juridique intelligent" />
        </div>
        <div className="space-y-2">
          <Label>Description (Meta Description)</Label>
          <Input placeholder="Système de gestion de cabinet d'avocats" />
        </div>
        <div className="space-y-2">
          <Label>Mots-clés</Label>
          <Input placeholder="avocat, droit, juridique" />
        </div>
        <Button>Enregistrer</Button>
      </CardContent>
    </Card>
  </div>
);

export default SeoSettings;
