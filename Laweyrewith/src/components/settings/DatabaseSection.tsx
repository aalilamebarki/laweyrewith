import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Database, CheckCircle2, XCircle, Loader2, Info } from 'lucide-react';
import { getAuthHeaders } from '@/lib/authClient';

export default function DatabaseSection() {
  const [dbUrl, setDbUrl] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message?: string; error?: string; database?: string; version?: string } | null>(null);

  const testConnection = async () => {
    if (!dbUrl.trim()) { toast.error('Entrez l\'URL de la base de données'); return; }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/license/test-db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({ database_url: dbUrl.trim() }),
      });
      const data = await res.json();
      setTestResult(data);
      if (data.success) toast.success('Connexion réussie !');
      else toast.error(data.error || 'Échec de la connexion');
    } catch {
      setTestResult({ success: false, error: 'Impossible de joindre le serveur' });
    } finally {
      setTesting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-3">
          <Database className="h-5 w-5 text-blue-500" />
          <div>
            <CardTitle className="text-base">Paramètres de la base de données</CardTitle>
            <CardDescription>Testez la connexion à votre base de données indépendante</CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg bg-blue-50 border border-blue-200 p-3 flex gap-2 text-sm text-blue-700">
          <Info className="h-4 w-4 mt-0.5 shrink-0" />
          <div>
            <p className="font-medium">Indépendance totale des données</p>
            <p className="text-xs text-blue-600 mt-0.5">
              Vos données sont stockées dans votre propre base de données. Lors d'une reconnexion, le système récupère automatiquement tous les clients, dossiers, audiences et documents sans aucune perte.
            </p>
          </div>
        </div>

        <div className="space-y-1">
          <Label htmlFor="db-url">URL Neon / PostgreSQL</Label>
          <Input
            id="db-url"
            type="password"
            placeholder="postgresql://user:pass@host/db?sslmode=require"
            value={dbUrl}
            onChange={e => setDbUrl(e.target.value)}
            dir="ltr"
            className="font-mono text-sm"
          />
          <p className="text-xs text-muted-foreground">
            Exemple Neon : <code className="bg-muted px-1 rounded">postgresql://neondb_owner:...@ep-xxx.neon.tech/neondb?sslmode=require</code>
          </p>
        </div>

        <Button onClick={testConnection} disabled={testing} variant="outline" size="sm" className="gap-2">
          {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
          Tester la connexion
        </Button>

        {testResult && (
          <div className={`rounded-lg border p-3 text-sm ${testResult.success ? 'bg-emerald-50 border-emerald-200 text-emerald-700' : 'bg-red-50 border-red-200 text-red-700'}`}>
            <div className="flex items-center gap-2 font-medium">
              {testResult.success
                ? <><CheckCircle2 className="h-4 w-4" /> Connexion réussie</>
                : <><XCircle className="h-4 w-4" /> Échec de la connexion</>
              }
            </div>
            {testResult.success && (
              <div className="mt-1 text-xs space-y-0.5">
                {testResult.database && <p>Base de données : <strong>{testResult.database}</strong></p>}
                {testResult.version && <p>Version : {testResult.version}</p>}
              </div>
            )}
            {!testResult.success && (
              <p className="mt-1 text-xs">{testResult.error}</p>
            )}
          </div>
        )}

        <div className="border rounded-lg p-3 space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Comment héberger soi-même :</p>
          <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
            <li>Créez une base de données Neon gratuite sur <strong>neon.tech</strong></li>
            <li>Copiez l'URL de connexion depuis le tableau de bord Neon</li>
            <li>Ajoutez-la dans la variable d'environnement <code className="bg-muted px-1 rounded">NEON_DATABASE_URL</code></li>
            <li>Lancez le système — toutes vos données apparaîtront immédiatement</li>
          </ol>
        </div>
      </CardContent>
    </Card>
  );
}
