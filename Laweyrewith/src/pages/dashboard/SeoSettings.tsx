import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/context/LanguageContext';

const SeoSettings = () => {
  const { t } = useLanguage();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">{t('seo.title')}</h1>
        <p className="text-muted-foreground">{t('seo.subtitle')}</p>
      </div>
      <Card>
        <CardHeader><CardTitle>{t('seo.generalSettings')}</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>{t('seo.siteTitle')}</Label>
            <Input placeholder={t('seo.siteTitlePlaceholder')} />
          </div>
          <div className="space-y-2">
            <Label>{t('seo.siteDescription')}</Label>
            <Input placeholder={t('seo.siteDescriptionPlaceholder')} />
          </div>
          <div className="space-y-2">
            <Label>{t('seo.keywords')}</Label>
            <Input placeholder={t('seo.keywordsPlaceholder')} />
          </div>
          <Button>{t('common.save')}</Button>
        </CardContent>
      </Card>
    </div>
  );
};

export default SeoSettings;
