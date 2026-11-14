import { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Plus, Search } from 'lucide-react';
import { apiPublicGet } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';

const Articles = () => {
  const { t, lang } = useLanguage();
  const [articles, setArticles] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => {
    const fetchArticles = async () => {
      try {
        const res = await apiPublicGet<{ data: unknown[] }>('/api/crud/articles');
        if (res.data) setArticles(res.data);
      } catch (e) {
        console.error('Failed to fetch articles:', e);
      }
      setLoading(false);
    };
    fetchArticles();
  }, []);

  const filtered = articles.filter(a => a.title?.includes(search));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{t('المقالات', 'Articles')}</h1>
          <p className="text-muted-foreground">{t('إدارة المقالات القانونية', 'Gestion des articles juridiques')}</p>
        </div>
        <Button className="gap-2"><Plus className="h-4 w-4" /> {t('مقال جديد', 'Nouvel article')}</Button>
      </div>

      <div className="relative max-w-sm">
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder={t('بحث...', 'Rechercher...')} value={search} onChange={(e) => setSearch(e.target.value)} className="ps-10" />
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('العنوان', 'Titre')}</TableHead>
                <TableHead>{t('الفئة', 'Catégorie')}</TableHead>
                <TableHead>{t('الحالة', 'Statut')}</TableHead>
                <TableHead>{t('التاريخ', 'Date')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={4} className="text-center py-8">{t('جاري التحميل...', 'Chargement...')}</TableCell></TableRow>
              ) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="text-center py-8 text-muted-foreground">{t('لا توجد مقالات', 'Aucun article')}</TableCell></TableRow>
              ) : (
                filtered.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>{a.title}</TableCell>
                    <TableCell>{a.category}</TableCell>
                    <TableCell>
                      <Badge variant={a.published ? 'default' : 'secondary'}>
                        {a.published ? t('منشور', 'Publié') : t('مسودة', 'Brouillon')}
                      </Badge>
                    </TableCell>
                    <TableCell>{new Date(a.created_at).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR')}</TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
};

export default Articles;
