import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

const Newsletter = () => (
  <div className="space-y-6">
    <div>
      <h1 className="text-2xl font-bold text-foreground">Newsletter</h1>
      <p className="text-muted-foreground">Gestion des abonnés et des campagnes</p>
    </div>
    <Card>
      <CardHeader><CardTitle>Abonnés</CardTitle></CardHeader>
      <CardContent>
        <p className="text-center text-muted-foreground py-8">La liste des abonnés sera affichée après la configuration de la base de données</p>
      </CardContent>
    </Card>
  </div>
);

export default Newsletter;
