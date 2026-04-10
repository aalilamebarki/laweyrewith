import { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { Loader2 } from 'lucide-react';
import { getAuthToken } from '@/lib/authClient';

const Profile = () => {
  const { user, role } = useAuth();
  const { t } = useLanguage();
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
      toast.success(t('profile.updateSuccess'));
    } catch (err: any) {
      toast.error(err.message || t('profile.updateError'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{t('profile.title')}</h1>
        <p className="text-muted-foreground">{t('profile.subtitle')}</p>
      </div>

      <Card>
        <CardHeader><CardTitle>{t('profile.generalInfo')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t('profile.email')}</Label>
            <Input value={user?.email || ''} disabled dir="ltr" />
          </div>
          <div className="space-y-2">
            <Label>{t('profile.role')}</Label>
            <div><Badge variant="secondary" className="capitalize">{role || t('profile.undefined')}</Badge></div>
          </div>
          <div className="space-y-2">
            <Label>{t('profile.fullName')}</Label>
            <Input
              placeholder={t('profile.fullNamePlaceholder')}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
            />
          </div>
          <Button onClick={handleUpdateProfile} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin me-2" />}
            {t('profile.update')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default Profile;
