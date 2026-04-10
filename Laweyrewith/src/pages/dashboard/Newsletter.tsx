import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useLanguage } from '@/context/LanguageContext';

const Newsletter = () => {
  const { t } = useLanguage();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{t('newsletter.title')}</h1>
        <p className="text-muted-foreground">{t('newsletter.subtitle')}</p>
      </div>
      <Card>
        <CardHeader><CardTitle>{t('newsletter.subscribers')}</CardTitle></CardHeader>
        <CardContent>
          <p className="text-center text-muted-foreground py-8">{t('newsletter.emptyState')}</p>
        </CardContent>
      </Card>
    </div>
  );
};

export default Newsletter;
