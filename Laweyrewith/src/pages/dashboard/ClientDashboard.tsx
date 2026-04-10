import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/context/LanguageContext';
import { Gavel, FileText, Clock } from 'lucide-react';

const ClientDashboard = () => {
  const { user } = useAuth();
  const { t } = useLanguage();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{t('clientDashboard.welcome')}</h1>
        <p className="text-muted-foreground">{t('clientDashboard.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="pt-6 text-center space-y-2">
            <Gavel className="h-8 w-8 text-primary mx-auto" />
            <p className="font-semibold">{t('clientDashboard.myCases')}</p>
            <p className="text-2xl font-bold">—</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 text-center space-y-2">
            <Clock className="h-8 w-8 text-primary mx-auto" />
            <p className="font-semibold">{t('clientDashboard.upcomingSessions')}</p>
            <p className="text-2xl font-bold">—</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-6 text-center space-y-2">
            <FileText className="h-8 w-8 text-primary mx-auto" />
            <p className="font-semibold">{t('clientDashboard.documents')}</p>
            <p className="text-2xl font-bold">—</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default ClientDashboard;
