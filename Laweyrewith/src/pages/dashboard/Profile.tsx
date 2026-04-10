import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { getAuthToken } from '@/lib/authClient';

const Profile = () => {
  const { user, role } = useAuth();
  const [fullName, setFullName] = useState(user?.user_metadata?.full_name || '');
  const [saving, setSaving] = useState(false);

  const handleUpdateProfile = async () => {
    setSaving(true);
    try {
      const { error } = await (async () => {
      const r = await fetch('/api/auth/update-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken()}` },
        body: JSON.stringify({ full_name: fullName }),
      });
      const d = await r.json();
      return { error: r.ok ? null : new Error(d.error || 'Failed') };
    })();
      if (error) throw error;
      toast.success('Profil mis à jour avec succès');
    } catch (err: any) {
      toast.error(err.message || 'Échec de la mise à jour du profil');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Profil</h1>
        <p className="text-muted-foreground">Informations de votre compte</p>
      </div>

      <Card>
        <CardHeader><CardTitle>Informations générales</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>E-mail</Label>
            <Input value={user?.email || ''} disabled dir="ltr" />
          </div>
          <div className="space-y-2">
            <Label>Rôle</Label>
            <div><Badge variant="secondary" className="capitalize">{role || 'Non défini'}</Badge></div>
          </div>
          <div className="space-y-2">
            <Label>Nom complet</Label>
            <Input
              placeholder="Nom complet"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <Button onClick={handleUpdateProfile} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Mettre à jour le profil
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default Profile;
