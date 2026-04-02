import { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';
import {
  Plus, Search, Eye, Pencil, Trash2, RefreshCw,
  ExternalLink, Globe, Tag, Clock, FileText,
  CheckCircle2, AlertCircle, Info, X,
} from 'lucide-react';
import { apiPublicGet, apiPost, apiPut, apiDelete } from '@/lib/api';

const BLOG_URL = import.meta.env.VITE_BLOG_URL || 'http://localhost:3002';

const CATEGORIES = [
  'قضايا الأسرة', 'قضايا الكراء', 'قضايا الشغل',
  'قضايا عقارية', 'قضايا تجارية', 'قضايا جنائية',
  'قضايا إدارية', 'قضايا مدنية', 'إجراءات قانونية',
];

const SCHEMA_TYPES = ['Article', 'NewsArticle', 'BlogPosting', 'HowTo', 'FAQPage'];

interface Article {
  id: string;
  slug: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  tags: string[];
  cover_image: string;
  status: 'published' | 'draft';
  reading_time: number;
  seo_title: string;
  seo_description: string;
  schema_type: string;
  faq: { question: string; answer: string }[];
  published_at: string;
  created_at: string;
  updated_at: string;
}

const EMPTY_ARTICLE: Omit<Article, 'id' | 'created_at' | 'updated_at' | 'published_at'> = {
  slug: '', title: '', excerpt: '', content: '', category: CATEGORIES[0],
  tags: [], cover_image: '', status: 'draft', reading_time: 5,
  seo_title: '', seo_description: '', schema_type: 'Article', faq: [],
};

/* ── SEO Score ── */
function seoScore(a: Partial<Article>): { score: number; issues: string[] } {
  const issues: string[] = [];
  let score = 0;

  const title = a.seo_title || a.title || '';
  if (title.length >= 30 && title.length <= 60) score += 20;
  else issues.push(`العنوان SEO: ${title.length} حرف (المثالي 30-60)`);

  const desc = a.seo_description || a.excerpt || '';
  if (desc.length >= 120 && desc.length <= 160) score += 20;
  else issues.push(`الوصف SEO: ${desc.length} حرف (المثالي 120-160)`);

  if (a.slug && a.slug.length > 0) score += 15;
  else issues.push('الـ Slug مطلوب');

  if (a.cover_image) score += 15;
  else issues.push('صورة الغلاف تحسّن الظهور');

  if ((a.tags?.length || 0) >= 3) score += 10;
  else issues.push('أضف 3 وسوم على الأقل');

  if (a.category) score += 10;
  else issues.push('التصنيف مطلوب');

  if ((a.faq?.length || 0) >= 2) score += 10;
  else issues.push('أضف FAQ لمحتوى أغني (اختياري)');

  if (a.reading_time && a.reading_time > 0) score += 10;

  return { score: Math.min(score, 100), issues };
}

function ScoreBar({ score }: { score: number }) {
  const color = score >= 80 ? 'bg-green-500' : score >= 50 ? 'bg-yellow-500' : 'bg-red-500';
  const label = score >= 80 ? 'ممتاز' : score >= 50 ? 'متوسط' : 'يحتاج تحسين';
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-muted-foreground">
        <span>نقاط SEO</span>
        <span className="font-bold">{score}/100 — {label}</span>
      </div>
      <div className="h-2 rounded-full bg-muted overflow-hidden">
        <div className={`h-full rounded-full transition-all duration-500 ${color}`} style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}

function GooglePreview({ title, slug, desc }: { title: string; slug: string; desc: string }) {
  const displayTitle = (title || 'عنوان المقال').slice(0, 60);
  const displayDesc  = (desc  || 'وصف المقال...').slice(0, 160);
  const url = `${BLOG_URL}/blog/${slug || 'slug-المقال'}`;
  return (
    <div className="rounded-xl border bg-card p-4 text-sm" dir="ltr">
      <p className="text-[11px] text-muted-foreground mb-0.5 truncate">{url}</p>
      <p className="text-blue-600 dark:text-blue-400 font-medium text-base leading-tight truncate">{displayTitle}</p>
      <p className="text-muted-foreground text-[13px] leading-relaxed mt-1 line-clamp-2">{displayDesc}</p>
    </div>
  );
}

const Articles = () => {
  const [articles, setArticles] = useState<Article[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch]   = useState('');
  const [filter, setFilter]   = useState<'all' | 'published' | 'draft'>('all');

  const [isEditorOpen, setEditorOpen]         = useState(false);
  const [editingArticle, setEditingArticle]   = useState<Partial<Article>>(EMPTY_ARTICLE);
  const [isNew, setIsNew]                     = useState(true);
  const [saving, setSaving]                   = useState(false);
  const [revalidating, setRevalidating]       = useState<string | null>(null);

  const [faqInput, setFaqInput] = useState({ question: '', answer: '' });
  const [tagsInput, setTagsInput] = useState('');

  const fetchArticles = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiPublicGet<{ data: Article[] }>('/api/crud/articles?status=all&limit=500');
      if (res.data) setArticles(res.data);
    } catch { }
    setLoading(false);
  }, []);

  useEffect(() => { fetchArticles(); }, [fetchArticles]);

  const filtered = articles.filter(a => {
    if (filter === 'published' && a.status !== 'published') return false;
    if (filter === 'draft'     && a.status !== 'draft')     return false;
    return a.title?.includes(search) || a.slug?.includes(search) || a.category?.includes(search);
  });

  function openNew() {
    setEditingArticle({ ...EMPTY_ARTICLE, faq: [] });
    setTagsInput('');
    setIsNew(true);
    setEditorOpen(true);
  }

  function openEdit(a: Article) {
    setEditingArticle({ ...a });
    setTagsInput((a.tags || []).join('، '));
    setIsNew(false);
    setEditorOpen(true);
  }

  function slugify(str: string) {
    return str
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\u0600-\u06FF-]/g, '')
      .replace(/-+/g, '-')
      .slice(0, 80);
  }

  function handleField(field: string, value: unknown) {
    setEditingArticle(prev => {
      const next = { ...prev, [field]: value };
      if (field === 'title' && isNew) next.slug = slugify(value as string);
      if (field === 'title' && !next.seo_title) next.seo_title = value as string;
      if (field === 'excerpt' && !next.seo_description) next.seo_description = value as string;
      return next;
    });
  }

  async function handleSave(publishNow = false) {
    if (!editingArticle.title || !editingArticle.slug) {
      toast.error('العنوان والـ Slug مطلوبان');
      return;
    }
    setSaving(true);
    try {
      const tagsArr = tagsInput.split(/[،,]/).map(t => t.trim()).filter(Boolean);
      const payload = {
        ...editingArticle,
        tags: tagsArr,
        status: publishNow ? 'published' : (editingArticle.status || 'draft'),
        seo_title:       editingArticle.seo_title || editingArticle.title,
        seo_description: editingArticle.seo_description || editingArticle.excerpt,
      };

      if (isNew) {
        await apiPost('/api/crud/articles', payload);
        toast.success(publishNow ? 'تم النشر وتحديث المدونة ✅' : 'تم حفظ المسودة');
      } else {
        await apiPut(`/api/crud/articles/${editingArticle.id}`, payload);
        toast.success(publishNow ? 'تم التعديل والنشر وتحديث المدونة ✅' : 'تم الحفظ');
      }
      setEditorOpen(false);
      fetchArticles();
    } catch (err: any) {
      toast.error(err.message || 'حدث خطأ');
    }
    setSaving(false);
  }

  async function handleDelete(a: Article) {
    if (!confirm(`حذف "${a.title}"؟`)) return;
    try {
      await apiDelete(`/api/crud/articles/${a.id}`);
      toast.success('تم الحذف');
      fetchArticles();
    } catch {
      toast.error('فشل الحذف');
    }
  }

  async function handleRevalidate(a: Article) {
    setRevalidating(a.id);
    try {
      await apiPost(`/api/crud/articles/${a.id}/revalidate`, {});
      toast.success('تم تحديث صفحة المدونة فوراً ✅');
    } catch {
      toast.error('فشل التحديث الفوري');
    }
    setRevalidating(null);
  }

  function addFaq() {
    if (!faqInput.question || !faqInput.answer) return;
    setEditingArticle(prev => ({
      ...prev,
      faq: [...(prev.faq || []), { ...faqInput }],
    }));
    setFaqInput({ question: '', answer: '' });
  }

  function removeFaq(i: number) {
    setEditingArticle(prev => ({
      ...prev,
      faq: (prev.faq || []).filter((_, idx) => idx !== i),
    }));
  }

  const { score, issues } = seoScore(editingArticle);
  const publishedCount = articles.filter(a => a.status === 'published').length;
  const draftCount     = articles.filter(a => a.status === 'draft').length;

  return (
    <div className="space-y-6">

      {/* ── Header ── */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">إدارة المقالات</h1>
          <div className="flex items-center gap-3 mt-1">
            <span className="text-xs text-muted-foreground">
              {publishedCount} منشور · {draftCount} مسودة
            </span>
            <a href={`${BLOG_URL}/blog`} target="_blank" rel="noopener noreferrer"
              className="flex items-center gap-1 text-xs text-blue-600 hover:underline">
              <Globe className="h-3 w-3" />
              فتح المدونة
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          </div>
        </div>
        <Button onClick={openNew} className="gap-2">
          <Plus className="h-4 w-4" /> مقال جديد
        </Button>
      </div>

      {/* ── Filters ── */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-52">
          <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="بحث بالعنوان أو الـ Slug..." value={search}
            onChange={e => setSearch(e.target.value)} className="pr-9" />
        </div>
        <div className="flex gap-1">
          {(['all', 'published', 'draft'] as const).map(f => (
            <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'}
              onClick={() => setFilter(f)} className="text-xs">
              {f === 'all' ? 'الكل' : f === 'published' ? '✅ منشور' : '📝 مسودة'}
            </Button>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={fetchArticles} className="gap-1">
          <RefreshCw className="h-3.5 w-3.5" /> تحديث
        </Button>
      </div>

      {/* ── Table ── */}
      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[35%]">المقال</TableHead>
                <TableHead>التصنيف</TableHead>
                <TableHead>SEO</TableHead>
                <TableHead>الحالة</TableHead>
                <TableHead>التاريخ</TableHead>
                <TableHead className="text-center">إجراءات</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow><TableCell colSpan={6} className="text-center py-12 text-muted-foreground">جاري التحميل...</TableCell></TableRow>
              ) : filtered.length === 0 ? (
                <TableRow><TableCell colSpan={6} className="text-center py-12 text-muted-foreground">لا توجد مقالات</TableCell></TableRow>
              ) : filtered.map(a => {
                const { score: s } = seoScore(a);
                return (
                  <TableRow key={a.id} className="group">
                    <TableCell>
                      <div className="space-y-0.5">
                        <p className="font-medium text-sm leading-snug">{a.title}</p>
                        <p className="text-[11px] text-muted-foreground font-mono">{a.slug}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="text-[10px]">{a.category}</Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <div className="w-12 h-1.5 rounded-full bg-muted overflow-hidden">
                          <div className={`h-full rounded-full ${s >= 80 ? 'bg-green-500' : s >= 50 ? 'bg-yellow-500' : 'bg-red-400'}`}
                            style={{ width: `${s}%` }} />
                        </div>
                        <span className={`text-[10px] font-bold ${s >= 80 ? 'text-green-600' : s >= 50 ? 'text-yellow-600' : 'text-red-500'}`}>
                          {s}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={a.status === 'published' ? 'default' : 'secondary'} className="text-[10px]">
                        {a.status === 'published' ? '✅ منشور' : '📝 مسودة'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-[11px] text-muted-foreground">
                      {new Date(a.created_at).toLocaleDateString('ar-MA')}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center justify-center gap-1">
                        {a.status === 'published' && (
                          <a href={`${BLOG_URL}/blog/${a.slug}`} target="_blank" rel="noopener noreferrer">
                            <Button variant="ghost" size="icon" className="h-7 w-7" title="عرض في المدونة">
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          </a>
                        )}
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEdit(a)} title="تعديل">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        {a.status === 'published' && (
                          <Button variant="ghost" size="icon" className="h-7 w-7" title="تحديث المدونة فوراً"
                            onClick={() => handleRevalidate(a)} disabled={revalidating === a.id}>
                            <RefreshCw className={`h-3.5 w-3.5 ${revalidating === a.id ? 'animate-spin' : ''}`} />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive"
                          onClick={() => handleDelete(a)} title="حذف">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* ── Article Editor Dialog ── */}
      <Dialog open={isEditorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              {isNew ? 'مقال جديد' : 'تعديل المقال'}
            </DialogTitle>
          </DialogHeader>

          <Tabs defaultValue="content">
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger value="content">✍️ المحتوى</TabsTrigger>
              <TabsTrigger value="seo">🔍 SEO</TabsTrigger>
              <TabsTrigger value="faq">❓ FAQ</TabsTrigger>
            </TabsList>

            {/* ── TAB: Content ── */}
            <TabsContent value="content" className="space-y-4 pt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label>العنوان <span className="text-destructive">*</span></Label>
                  <Input value={editingArticle.title || ''} onChange={e => handleField('title', e.target.value)}
                    placeholder="عنوان المقال القانوني..." />
                </div>
                <div className="space-y-1.5">
                  <Label>الـ Slug (URL) <span className="text-destructive">*</span></Label>
                  <Input value={editingArticle.slug || ''} onChange={e => handleField('slug', e.target.value)}
                    placeholder="article-slug-here" dir="ltr" className="font-mono text-sm" />
                  {editingArticle.slug && (
                    <p className="text-[10px] text-muted-foreground truncate">
                      {BLOG_URL}/blog/<span className="text-blue-600">{editingArticle.slug}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label>التصنيف</Label>
                  <Select value={editingArticle.category || ''} onValueChange={v => handleField('category', v)}>
                    <SelectTrigger><SelectValue placeholder="اختر تصنيفاً..." /></SelectTrigger>
                    <SelectContent>
                      {CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>وقت القراءة (دقيقة)</Label>
                  <Input type="number" min={1} max={60} value={editingArticle.reading_time || 5}
                    onChange={e => handleField('reading_time', parseInt(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label>نوع Schema</Label>
                  <Select value={editingArticle.schema_type || 'Article'} onValueChange={v => handleField('schema_type', v)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {SCHEMA_TYPES.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label>صورة الغلاف (URL)</Label>
                <Input value={editingArticle.cover_image || ''} onChange={e => handleField('cover_image', e.target.value)}
                  placeholder="https://images.unsplash.com/..." dir="ltr" />
              </div>

              <div className="space-y-1.5">
                <Label>الملخص (Excerpt)</Label>
                <Textarea rows={3} value={editingArticle.excerpt || ''}
                  onChange={e => handleField('excerpt', e.target.value)}
                  placeholder="ملخص قصير للمقال يظهر في قوائم المدونة..." />
              </div>

              <div className="space-y-1.5">
                <Label>المحتوى الكامل (HTML أو نص)</Label>
                <Textarea rows={10} value={editingArticle.content || ''}
                  onChange={e => handleField('content', e.target.value)}
                  placeholder="<h2>مقدمة</h2><p>محتوى المقال...</p>" dir="ltr"
                  className="font-mono text-sm" />
              </div>

              <div className="space-y-1.5">
                <Label className="flex items-center gap-1.5"><Tag className="h-3.5 w-3.5" /> الوسوم (مفصولة بفاصلة)</Label>
                <Input value={tagsInput} onChange={e => setTagsInput(e.target.value)}
                  placeholder="قانون مغربي، مدونة الأسرة، محاماة..." />
                {tagsInput && (
                  <div className="flex flex-wrap gap-1 pt-1">
                    {tagsInput.split(/[،,]/).map(t => t.trim()).filter(Boolean).map(t => (
                      <Badge key={t} variant="secondary" className="text-[10px]">{t}</Badge>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* ── TAB: SEO ── */}
            <TabsContent value="seo" className="space-y-5 pt-4">
              <ScoreBar score={score} />

              {issues.length > 0 && (
                <div className="rounded-xl border border-yellow-200 dark:border-yellow-800 bg-yellow-50 dark:bg-yellow-900/10 p-4 space-y-2">
                  <p className="text-sm font-semibold text-yellow-800 dark:text-yellow-300 flex items-center gap-2">
                    <AlertCircle className="h-4 w-4" /> توصيات SEO
                  </p>
                  <ul className="space-y-1">
                    {issues.map((iss, i) => (
                      <li key={i} className="text-xs text-yellow-700 dark:text-yellow-400 flex items-center gap-1.5">
                        <span className="w-1 h-1 rounded-full bg-yellow-500 shrink-0" />
                        {iss}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <Separator />

              <div className="space-y-1.5">
                <Label className="flex items-center justify-between">
                  <span>عنوان SEO (seo_title)</span>
                  <span className={`text-[10px] ${(editingArticle.seo_title?.length || 0) > 60 ? 'text-red-500' : 'text-muted-foreground'}`}>
                    {editingArticle.seo_title?.length || 0}/60
                  </span>
                </Label>
                <Input value={editingArticle.seo_title || ''} onChange={e => handleField('seo_title', e.target.value)}
                  placeholder="عنوان محسّن للبحث (30-60 حرف)..." maxLength={70} />
              </div>

              <div className="space-y-1.5">
                <Label className="flex items-center justify-between">
                  <span>وصف SEO (meta description)</span>
                  <span className={`text-[10px] ${(editingArticle.seo_description?.length || 0) > 160 ? 'text-red-500' : 'text-muted-foreground'}`}>
                    {editingArticle.seo_description?.length || 0}/160
                  </span>
                </Label>
                <Textarea rows={3} value={editingArticle.seo_description || ''}
                  onChange={e => handleField('seo_description', e.target.value)}
                  placeholder="وصف يظهر في نتائج Google (120-160 حرف)..." maxLength={170} />
              </div>

              <Separator />

              <div className="space-y-2">
                <p className="text-sm font-medium flex items-center gap-2">
                  <Globe className="h-4 w-4" /> معاينة Google
                </p>
                <GooglePreview
                  title={editingArticle.seo_title || editingArticle.title || ''}
                  slug={editingArticle.slug || ''}
                  desc={editingArticle.seo_description || editingArticle.excerpt || ''}
                />
              </div>

              <Separator />

              <div className="rounded-xl border bg-card p-4 space-y-2">
                <p className="text-sm font-medium flex items-center gap-2"><Info className="h-4 w-4" /> معلومات Schema</p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">النوع:</span>
                    <span className="font-mono">{editingArticle.schema_type || 'Article'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">FAQ:</span>
                    <span>{editingArticle.faq?.length || 0} سؤال</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">الوسوم:</span>
                    <span>{tagsInput.split(/[،,]/).filter(Boolean).length} وسم</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">وقت القراءة:</span>
                    <span>{editingArticle.reading_time || 5} دقائق</span>
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* ── TAB: FAQ ── */}
            <TabsContent value="faq" className="space-y-4 pt-4">
              <div className="rounded-xl border bg-muted/30 p-4 space-y-3">
                <p className="text-sm font-medium">إضافة سؤال وجواب</p>
                <Input value={faqInput.question} onChange={e => setFaqInput(p => ({ ...p, question: e.target.value }))}
                  placeholder="السؤال..." />
                <Textarea rows={3} value={faqInput.answer} onChange={e => setFaqInput(p => ({ ...p, answer: e.target.value }))}
                  placeholder="الجواب..." />
                <Button size="sm" onClick={addFaq} disabled={!faqInput.question || !faqInput.answer}>
                  <Plus className="h-3.5 w-3.5 ml-1" /> إضافة
                </Button>
              </div>

              <div className="space-y-2">
                {(editingArticle.faq || []).length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">لا توجد أسئلة بعد</p>
                ) : (editingArticle.faq || []).map((item, i) => (
                  <div key={i} className="rounded-xl border bg-card p-4 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-medium text-sm">{item.question}</p>
                      <Button variant="ghost" size="icon" className="h-6 w-6 shrink-0 text-destructive" onClick={() => removeFaq(i)}>
                        <X className="h-3 w-3" />
                      </Button>
                    </div>
                    <p className="text-sm text-muted-foreground leading-relaxed">{item.answer}</p>
                  </div>
                ))}
              </div>

              {(editingArticle.faq?.length || 0) > 0 && (
                <div className="rounded-xl bg-green-50 dark:bg-green-900/10 border border-green-200 dark:border-green-800 p-3">
                  <p className="text-xs text-green-700 dark:text-green-300 flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    سيتم إنشاء FAQPage Schema تلقائياً — هذا يحسّن الظهور في Google بشكل كبير
                  </p>
                </div>
              )}
            </TabsContent>
          </Tabs>

          <DialogFooter className="flex-col sm:flex-row gap-2 pt-4 border-t">
            <div className="flex gap-2 flex-1">
              <Button variant="outline" onClick={() => setEditorOpen(false)}>إلغاء</Button>
              <Button variant="secondary" onClick={() => handleSave(false)} disabled={saving}>
                {saving ? '...' : '💾 حفظ كمسودة'}
              </Button>
            </div>
            <Button onClick={() => handleSave(true)} disabled={saving} className="gap-2">
              <Globe className="h-4 w-4" />
              {saving ? 'جاري النشر...' : isNew ? '🚀 نشر الآن' : '🚀 تعديل ونشر'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Articles;
