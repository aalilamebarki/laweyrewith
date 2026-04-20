import { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { apiFetch, apiGet, apiPost } from '@/lib/api';
import { toast } from 'sonner';
import { Hash, Loader2, Pencil, Plus, Search } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

type Category = 'civil' | 'commercial' | 'administrative' | '';
type Level = 'ابتدائية' | 'استئناف' | 'نقض' | '';

interface CodeRow {
  code: string;
  label_ar: string;
  label_fr: string | null;
  category: Category | null;
  level: Level | null;
  is_active: boolean;
}

const PAGE_SIZE = 50;

const emptyDraft: CodeRow = {
  code: '',
  label_ar: '',
  label_fr: '',
  category: '',
  level: '',
  is_active: true,
};

const CaseTypeCodesSection = () => {
  const { t } = useLanguage();
  const [rows, setRows] = useState<CodeRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [showInactive, setShowInactive] = useState(true);
  const [page, setPage] = useState(0);

  const [editing, setEditing] = useState<CodeRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState<CodeRow>(emptyDraft);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const { data } = await apiGet<{ data: CodeRow[] }>(
        `/api/crud/case-type-codes?active=false`,
      );
      setRows(data || []);
    } catch (err: any) {
      toast.error(err?.body?.error || t('تعذّر تحميل رموز الملفات', 'Impossible de charger les codes'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter(r => {
      if (!showInactive && !r.is_active) return false;
      if (levelFilter !== 'all' && (r.level || '') !== levelFilter) return false;
      if (categoryFilter !== 'all' && (r.category || '') !== categoryFilter) return false;
      if (q) {
        const hay = `${r.code} ${r.label_ar} ${r.label_fr || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rows, search, levelFilter, categoryFilter, showInactive]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  useEffect(() => { setPage(0); }, [search, levelFilter, categoryFilter, showInactive]);

  const openEdit = (row: CodeRow) => {
    setEditing(row);
    setDraft({ ...row, label_fr: row.label_fr || '', category: (row.category || '') as Category, level: (row.level || '') as Level });
    setCreating(false);
  };

  const openCreate = () => {
    setEditing(null);
    setDraft(emptyDraft);
    setCreating(true);
  };

  const closeDialog = () => {
    setEditing(null);
    setCreating(false);
    setDraft(emptyDraft);
  };

  const upsertLocal = (row: CodeRow) => {
    setRows(prev => {
      const idx = prev.findIndex(r => r.code === row.code);
      if (idx >= 0) {
        const next = prev.slice();
        next[idx] = row;
        return next;
      }
      return [...prev, row].sort((a, b) => a.code.localeCompare(b.code));
    });
  };

  const handleSave = async () => {
    const code = draft.code.trim();
    if (creating && !/^\d{4}$/.test(code)) {
      toast.error(t('الرمز يجب أن يتكون من 4 أرقام', 'Le code doit contenir 4 chiffres'));
      return;
    }
    if (!draft.label_ar.trim()) {
      toast.error(t('التسمية بالعربية مطلوبة', 'Le libellé en arabe est requis'));
      return;
    }
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        label_ar: draft.label_ar.trim(),
        label_fr: draft.label_fr?.trim() || null,
        category: draft.category || null,
        level: draft.level || null,
        is_active: draft.is_active,
      };
      let saved: CodeRow;
      if (creating) {
        const res = await apiPost<{ data: CodeRow }>('/api/crud/case-type-codes', { code, ...payload });
        saved = res.data;
      } else if (editing) {
        const res = await apiFetch<{ data: CodeRow }>(`/api/crud/case-type-codes/${encodeURIComponent(editing.code)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        saved = res.data;
      } else {
        return;
      }
      upsertLocal(saved);
      toast.success(t('تم الحفظ', 'Enregistré'));
      closeDialog();
    } catch (err: any) {
      toast.error(err?.body?.error || err?.message || t('تعذّر الحفظ', 'Échec de l\'enregistrement'));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: CodeRow, next: boolean) => {
    try {
      const res = await apiFetch<{ data: CodeRow }>(`/api/crud/case-type-codes/${encodeURIComponent(row.code)}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: next }),
      });
      upsertLocal(res.data);
    } catch (err: any) {
      toast.error(err?.body?.error || t('تعذّر تعديل الحالة', 'Impossible de modifier le statut'));
    }
  };

  const categoryLabel = (c: Category | null | undefined) => {
    switch (c) {
      case 'civil': return t('مدني / جنائي / أسري', 'Civil / Pénal / Familial');
      case 'commercial': return t('تجاري', 'Commercial');
      case 'administrative': return t('إداري', 'Administratif');
      default: return '—';
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          <Hash className="h-5 w-5 text-muted-foreground" />
          {t('رموز الملفات (الكتالوج الرسمي)', 'Codes des dossiers (catalogue officiel)')}
        </CardTitle>
        <CardDescription>
          {t(
            'إدارة الكتالوج الموحّد للرموز الرسمية. يُستخدم في إنشاء الملفات وفي تطبيق الجوّال.',
            'Gérez le catalogue unifié des codes officiels. Utilisé lors de la création de dossiers et dans l\'application mobile.'
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-3 items-end">
          <div className="space-y-1 flex-1 min-w-[200px]">
            <Label className="text-xs">{t('بحث', 'Rechercher')}</Label>
            <div className="relative">
              <Search className="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder={t('الرمز أو التسمية...', 'Code ou libellé...')}
                className="pr-8"
              />
            </div>
          </div>
          <div className="space-y-1 min-w-[160px]">
            <Label className="text-xs">{t('درجة المحكمة', 'Niveau de juridiction')}</Label>
            <Select value={levelFilter} onValueChange={setLevelFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('الكل', 'Tous')}</SelectItem>
                <SelectItem value="ابتدائية">{t('ابتدائية', 'Première instance')}</SelectItem>
                <SelectItem value="استئناف">{t('استئناف', 'Appel')}</SelectItem>
                <SelectItem value="نقض">{t('نقض', 'Cassation')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1 min-w-[180px]">
            <Label className="text-xs">{t('نوع القضية', 'Type d\'affaire')}</Label>
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t('الكل', 'Toutes')}</SelectItem>
                <SelectItem value="civil">{t('مدني / جنائي / أسري', 'Civil / Pénal / Familial')}</SelectItem>
                <SelectItem value="commercial">{t('تجاري', 'Commercial')}</SelectItem>
                <SelectItem value="administrative">{t('إداري', 'Administratif')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 pb-1">
            <Switch checked={showInactive} onCheckedChange={setShowInactive} id="show-inactive" />
            <Label htmlFor="show-inactive" className="text-xs cursor-pointer">
              {t('عرض غير المفعّلة', 'Afficher les inactifs')}
            </Label>
          </div>
          <Button onClick={openCreate} className="gap-2">
            <Plus className="h-4 w-4" />
            {t('رمز جديد', 'Nouveau code')}
          </Button>
        </div>

        <div className="text-xs text-muted-foreground">
          {loading
            ? t('جارٍ التحميل...', 'Chargement...')
            : t(`عدد النتائج: ${filtered.length} من أصل ${rows.length}`, `${filtered.length} résultats sur ${rows.length}`)}
        </div>

        <div className="rounded-md border overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-20">{t('الرمز', 'Code')}</TableHead>
                <TableHead>{t('التسمية بالعربية', 'Libellé (AR)')}</TableHead>
                <TableHead>{t('التسمية بالفرنسية', 'Libellé (FR)')}</TableHead>
                <TableHead className="w-32">{t('الدرجة', 'Niveau')}</TableHead>
                <TableHead className="w-40">{t('النوع', 'Type')}</TableHead>
                <TableHead className="w-24 text-center">{t('مفعّل', 'Actif')}</TableHead>
                <TableHead className="w-20"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {!loading && pageRows.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                    {t('لا توجد رموز مطابقة', 'Aucun code correspondant')}
                  </TableCell>
                </TableRow>
              )}
              {pageRows.map(row => (
                <TableRow key={row.code} className={row.is_active ? '' : 'opacity-60'}>
                  <TableCell className="font-mono">{row.code}</TableCell>
                  <TableCell>{row.label_ar}</TableCell>
                  <TableCell className="text-muted-foreground">{row.label_fr || '—'}</TableCell>
                  <TableCell>
                    {row.level
                      ? <Badge variant="outline">{row.level}</Badge>
                      : <span className="text-muted-foreground">—</span>}
                  </TableCell>
                  <TableCell className="text-xs">{categoryLabel(row.category)}</TableCell>
                  <TableCell className="text-center">
                    <Switch
                      checked={row.is_active}
                      onCheckedChange={(v) => toggleActive(row, v)}
                    />
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon" onClick={() => openEdit(row)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between text-xs">
            <Button variant="outline" size="sm" disabled={safePage === 0} onClick={() => setPage(p => Math.max(0, p - 1))}>
              {t('السابق', 'Précédent')}
            </Button>
            <span>
              {t(`صفحة ${safePage + 1} من ${totalPages}`, `Page ${safePage + 1} / ${totalPages}`)}
            </span>
            <Button variant="outline" size="sm" disabled={safePage >= totalPages - 1} onClick={() => setPage(p => p + 1)}>
              {t('التالي', 'Suivant')}
            </Button>
          </div>
        )}
      </CardContent>

      <Dialog open={creating || editing !== null} onOpenChange={(o) => { if (!o) closeDialog(); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {creating ? t('إضافة رمز جديد', 'Ajouter un nouveau code') : t('تعديل الرمز', 'Modifier le code')}
            </DialogTitle>
            <DialogDescription>
              {creating
                ? t('أدخل رمزاً مكوّناً من 4 أرقام مع تسميته الرسمية', 'Saisissez un code à 4 chiffres avec son libellé officiel')
                : t('عدّل بيانات الرمز', 'Modifiez les informations du code')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t('الرمز (4 أرقام)', 'Code (4 chiffres)')}</Label>
              <Input
                dir="ltr"
                maxLength={4}
                value={draft.code}
                disabled={!creating}
                onChange={e => setDraft(d => ({ ...d, code: e.target.value.replace(/\D/g, '').slice(0, 4) }))}
                placeholder="1101"
              />
            </div>
            <div className="space-y-2">
              <Label>{t('التسمية بالعربية', 'Libellé en arabe')}</Label>
              <Input
                value={draft.label_ar}
                onChange={e => setDraft(d => ({ ...d, label_ar: e.target.value }))}
                placeholder={t('مثال: نزاع عقاري', 'Ex: نزاع عقاري')}
              />
            </div>
            <div className="space-y-2">
              <Label>{t('التسمية بالفرنسية (اختياري)', 'Libellé en français (optionnel)')}</Label>
              <Input
                value={draft.label_fr || ''}
                onChange={e => setDraft(d => ({ ...d, label_fr: e.target.value }))}
                placeholder="Litige immobilier"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>{t('درجة المحكمة', 'Niveau')}</Label>
                <Select
                  value={draft.level || 'none'}
                  onValueChange={(v) => setDraft(d => ({ ...d, level: (v === 'none' ? '' : v) as Level }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t('غير محدد', 'Non défini')}</SelectItem>
                    <SelectItem value="ابتدائية">{t('ابتدائية', 'Première instance')}</SelectItem>
                    <SelectItem value="استئناف">{t('استئناف', 'Appel')}</SelectItem>
                    <SelectItem value="نقض">{t('نقض', 'Cassation')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>{t('النوع', 'Type')}</Label>
                <Select
                  value={draft.category || 'none'}
                  onValueChange={(v) => setDraft(d => ({ ...d, category: (v === 'none' ? '' : v) as Category }))}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t('غير محدد', 'Non défini')}</SelectItem>
                    <SelectItem value="civil">{t('مدني / جنائي / أسري', 'Civil / Pénal / Familial')}</SelectItem>
                    <SelectItem value="commercial">{t('تجاري', 'Commercial')}</SelectItem>
                    <SelectItem value="administrative">{t('إداري', 'Administratif')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-md border p-3">
              <div>
                <Label className="text-sm">{t('مفعّل', 'Actif')}</Label>
                <p className="text-xs text-muted-foreground">
                  {t('عند التعطيل لن يظهر الرمز في اقتراحات إنشاء الملفات', 'Lorsqu\'il est désactivé, le code n\'apparaît pas dans les suggestions de création de dossier')}
                </p>
              </div>
              <Switch
                checked={draft.is_active}
                onCheckedChange={(v) => setDraft(d => ({ ...d, is_active: v }))}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} disabled={saving}>
              {t('إلغاء', 'Annuler')}
            </Button>
            <Button onClick={handleSave} disabled={saving} className="gap-2">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {t('حفظ', 'Enregistrer')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default CaseTypeCodesSection;
