import { useEffect, useMemo, useRef, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { Plus, Trash2, FileText, Loader2, Stamp, Edit2, Save, X, Upload, Eye, Phone, Mail, MapPin, Building2, User, RefreshCw, Scan, Type, Image as ImageIcon, Ruler, Palette } from 'lucide-react';
import { extractLetterheadInfo } from '@/lib/extract-letterhead-info';
import { parseLetterheadStructure, type LetterheadStructure } from '@/lib/parse-letterhead-structure';
import DocxPreview, { type DocxPreviewHandle } from '@/components/DocxPreview';
import { storageFrom } from '@/lib/storageClient';
import { useLanguage } from '@/context/LanguageContext';

interface Letterhead {
  id: string;
  lawyer_name: string;
  name_fr: string | null;
  title_ar: string | null;
  title_fr: string | null;
  bar_name_ar: string | null;
  bar_name_fr: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  template_path: string | null;
  header_data: unknown;
  created_at: string;
}

interface LetterheadFormFields {
  lawyerName: string;
  nameFr: string;
  titleAr: string;
  titleFr: string;
  barNameAr: string;
  barNameFr: string;
  address: string;
  city: string;
  phone: string;
  email: string;
}

const emptyFields: LetterheadFormFields = {
  lawyerName: '',
  nameFr: '',
  titleAr: '',
  titleFr: '',
  barNameAr: '',
  barNameFr: '',
  address: '',
  city: '',
  phone: '',
  email: '',
};

interface DraftState extends LetterheadFormFields {
  pendingTemplatePath: string | null;
  pendingTemplateName: string | null;
  showForm: boolean;
}

const DRAFT_STORAGE_KEY = 'letterhead-draft-v2';

const hasDraftData = (draft: DraftState) => Boolean(
  draft.showForm || draft.lawyerName || draft.pendingTemplatePath || draft.pendingTemplateName
);

const readStoredDraft = (): DraftState | null => {
  if (typeof window === 'undefined') return null;
  const rawDraft = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
  if (!rawDraft) return null;
  return JSON.parse(rawDraft) as DraftState;
};

const writeStoredDraft = (draft: DraftState | null) => {
  if (typeof window === 'undefined') return;
  if (!draft || !hasDraftData(draft)) {
    window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    return;
  }
  window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
};

const fallbackPreview = (fileName: string, message: string) => `
  <div style="text-align:center;color:gray;padding:20px;">
    <p style="font-size:14px;">📄 ${fileName}</p>
    <p style="font-size:12px;">${message}</p>
  </div>
`;

const getFileExtension = (fileName: string) => fileName.split('.').pop()?.toLowerCase();

const Letterheads = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const { t, lang } = useLanguage();

  const [letterheads, setLetterheads] = useState<Letterhead[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingTemplate, setUploadingTemplate] = useState(false);
  const [fields, setFields] = useState<LetterheadFormFields>(emptyFields);
  const [templateFile, setTemplateFile] = useState<File | null>(null);
  const [pendingTemplatePath, setPendingTemplatePath] = useState<string | null>(null);
  const [pendingTemplateName, setPendingTemplateName] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [parsedStructure, setParsedStructure] = useState<unknown>(null);
  const [draftRestored, setDraftRestored] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const FILE_INPUT_ID = 'letterhead-file-input';
  const previewRef = useRef<DocxPreviewHandle>(null);

  const setField = (key: keyof LetterheadFormFields, value: string) =>
    setFields(prev => ({ ...prev, [key]: value }));

  useEffect(() => {
    if (!user) return;
    loadLetterheads();
  }, [user]);

  useEffect(() => {
    if (draftRestored) return;
    try {
      const draft = readStoredDraft();
      if (!draft) { setDraftRestored(true); return; }
      setFields({
        lawyerName: draft.lawyerName || '',
        nameFr: draft.nameFr || '',
        titleAr: draft.titleAr || '',
        titleFr: draft.titleFr || '',
        barNameAr: draft.barNameAr || '',
        barNameFr: draft.barNameFr || '',
        address: draft.address || '',
        city: draft.city || '',
        phone: draft.phone || '',
        email: draft.email || '',
      });
      setPendingTemplatePath(draft.pendingTemplatePath || null);
      setPendingTemplateName(draft.pendingTemplateName || null);
      setShowForm(Boolean(draft.showForm));
    } catch (error) {
      console.error('Failed to restore draft:', error);
      writeStoredDraft(null);
    } finally {
      setDraftRestored(true);
    }
  }, [draftRestored]);

  useEffect(() => {
    if (!draftRestored) return;
    writeStoredDraft({
      ...fields,
      pendingTemplatePath,
      pendingTemplateName,
      showForm,
    });
  }, [draftRestored, fields, pendingTemplatePath, pendingTemplateName, showForm]);

  const loadLetterheads = async () => {
    if (!user?.id) return;
    try {
      const res = await apiGet<{ data: Letterhead[] }>('/api/crud/letterheads');
      if (res.data) setLetterheads(res.data);
    } catch (e) {
      console.error('Failed to load letterheads:', e);
    }
    setLoading(false);
  };

  const generatePreview = async (file: File) => {
    previewRef.current?.previewBlob(file);
  };

  const previewPendingTemplate = async () => {
    if (!pendingTemplatePath) return;
    previewRef.current?.previewFromStorage('letterhead-templates', pendingTemplatePath);
  };

  const previewExisting = async (lh: Letterhead) => {
    if (!lh.template_path) return;
    previewRef.current?.previewFromStorage('letterhead-templates', lh.template_path);
  };

  const cleanupPendingUpload = async (path: string | null) => {
    if (!path) return;
    await storageFrom('letterhead-templates').remove([path]);
  };

  const handleTemplateChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    event.preventDefault();
    event.stopPropagation();
    const nextFile = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = '';
    if (!nextFile || !user) return;

    const ext = getFileExtension(nextFile.name);
    if (ext !== 'docx') {
      toast({ title: t('صيغة غير مدعومة', 'Format non supporté'), description: t('يرجى اختيار ملف .docx فقط', 'Veuillez sélectionner un fichier .docx uniquement'), variant: 'destructive' });
      return;
    }

    const draftBeforeUpload: DraftState = { ...fields, pendingTemplatePath, pendingTemplateName, showForm: true };
    writeStoredDraft(draftBeforeUpload);
    setUploadingTemplate(true);
    setTemplateFile(nextFile);
    previewRef.current?.clear();
    setShowForm(true);

    try {
      const localPath = `${user.id}/${crypto.randomUUID()}.${ext}`;
      const { data: uploadData, error } = await storageFrom('letterhead-templates').upload(localPath, nextFile, { upsert: false });
      if (error) throw error;
      const actualPath = uploadData?.path || localPath;

      const oldPendingPath = pendingTemplatePath;
      writeStoredDraft({ ...fields, pendingTemplatePath: actualPath, pendingTemplateName: nextFile.name, showForm: true });
      setPendingTemplatePath(actualPath);
      setPendingTemplateName(nextFile.name);

      try {
        const [extracted, structure] = await Promise.all([
          extractLetterheadInfo(nextFile),
          parseLetterheadStructure(nextFile),
        ]);
        setParsedStructure(structure);

        const newFields = { ...fields };
        let filled = 0;
        if (extracted.lawyerName && !fields.lawyerName) { newFields.lawyerName = extracted.lawyerName; filled++; }
        if (extracted.nameFr && !fields.nameFr) { newFields.nameFr = extracted.nameFr; filled++; }
        if (extracted.titleAr && !fields.titleAr) { newFields.titleAr = extracted.titleAr; filled++; }
        if (extracted.titleFr && !fields.titleFr) { newFields.titleFr = extracted.titleFr; filled++; }
        if (extracted.barNameAr && !fields.barNameAr) { newFields.barNameAr = extracted.barNameAr; filled++; }
        if (extracted.barNameFr && !fields.barNameFr) { newFields.barNameFr = extracted.barNameFr; filled++; }
        if (extracted.address && !fields.address) { newFields.address = extracted.address; filled++; }
        if (extracted.city && !fields.city) { newFields.city = extracted.city; filled++; }
        if (extracted.phone && !fields.phone) { newFields.phone = extracted.phone; filled++; }
        if (extracted.email && !fields.email) { newFields.email = extracted.email; filled++; }
        setFields(newFields);

        const structInfo = structure.headerParagraphs.length > 0
          ? ` + ${structure.headerParagraphs.length} ${t('فقرات الترويسة', "paragraphes d'en-tête")}`
          : '';
        if (filled > 0) {
          toast({ title: `${filled} ${t('حقول مستخرجة', 'champs extraits')}${structInfo} ✅`, description: t('تحقق من البيانات وأكملها إن لزم', 'Vérifiez les données et complétez si nécessaire') });
        } else {
          toast({ title: `${t('ملف الترويسة جاهز', "Fichier d'en-tête préparé")}${structInfo}`, variant: 'success' });
        }
      } catch {
        toast({ title: t('ملف الترويسة جاهز', "Fichier d'en-tête préparé"), variant: 'success' });
      }

      if (oldPendingPath && oldPendingPath !== actualPath) cleanupPendingUpload(oldPendingPath);
    } catch (error: unknown) {
      writeStoredDraft(draftBeforeUpload);
      setTemplateFile(null);
      setPendingTemplatePath(draftBeforeUpload.pendingTemplatePath);
      setPendingTemplateName(draftBeforeUpload.pendingTemplateName);
      const msg = error instanceof Error ? error.message : t('حدث خطأ غير متوقع', 'Une erreur inattendue est survenue');
      toast({ title: t('خطأ أثناء الرفع', 'Erreur lors du téléversement'), description: msg, variant: 'destructive' });
    } finally {
      setUploadingTemplate(false);
    }
  };

  const save = async () => {
    if (!user || !fields.lawyerName.trim()) return;

    const finalTemplatePath = pendingTemplatePath;
    if (!editingId && !finalTemplatePath) {
      toast({ title: t('يرجى رفع ملف الترويسة', "Veuillez téléverser le fichier d'en-tête"), variant: 'destructive' });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        user_id: user.id,
        lawyer_name: fields.lawyerName.trim(),
        name_fr: fields.nameFr.trim() || null,
        title_ar: fields.titleAr.trim() || null,
        title_fr: fields.titleFr.trim() || null,
        bar_name_ar: fields.barNameAr.trim() || null,
        bar_name_fr: fields.barNameFr.trim() || null,
        address: fields.address.trim() || null,
        city: fields.city.trim() || null,
        phone: fields.phone.trim() || null,
        email: fields.email.trim() || null,
        ...(finalTemplatePath && { template_path: finalTemplatePath }),
        ...(parsedStructure && { header_data: parsedStructure }),
      };

      if (editingId) {
        await apiPut(`/api/crud/letterheads/${editingId}`, payload);
        toast({ title: t('تم تعديل الترويسة', 'En-tête modifié'), variant: 'success' });
      } else {
        await apiPost('/api/crud/letterheads', payload);
        toast({ title: t('تمت إضافة الترويسة', 'En-tête ajouté'), variant: 'success' });
      }

      writeStoredDraft(null);
      resetForm(false);
      loadLetterheads();
    } catch (e: unknown) {
      toast({ title: t('خطأ', 'Erreur'), description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (lh: Letterhead) => {
    setEditingId(lh.id);
    setFields({
      lawyerName: lh.lawyer_name,
      nameFr: lh.name_fr || '',
      titleAr: lh.title_ar || '',
      titleFr: lh.title_fr || '',
      barNameAr: lh.bar_name_ar || '',
      barNameFr: lh.bar_name_fr || '',
      address: lh.address || '',
      city: lh.city || '',
      phone: lh.phone || '',
      email: lh.email || '',
    });
    setTemplateFile(null);
    setPendingTemplatePath(lh.template_path);
    setPendingTemplateName(lh.template_path?.split('/').pop() || null);
    previewRef.current?.clear();
    setShowForm(true);
  };

  const [extracting, setExtracting] = useState(false);
  const [structurePreview, setStructurePreview] = useState<{ name: string; data: LetterheadStructure } | null>(null);

  const showStructure = (lh: Letterhead) => {
    const hd = lh.header_data as LetterheadStructure | null;
    if (!hd || !hd.version) {
      toast({ title: t('لا توجد بنية مستخرجة لهذه الترويسة', 'Aucune structure extraite pour cet en-tête'), description: t('انقر على تعديل ثم أعد الاستخراج', 'Cliquez sur modifier puis ré-extraire'), variant: 'destructive' });
      return;
    }
    setStructurePreview({ name: lh.lawyer_name, data: hd });
  };

  const reExtractFromTemplate = async () => {
    const path = pendingTemplatePath;
    if (!path) {
      toast({ title: t('لا يوجد ملف نموذج مرفق', 'Aucun fichier modèle joint'), variant: 'destructive' });
      return;
    }
    setExtracting(true);
    try {
      const { data, error } = await storageFrom('letterhead-templates').download(path);
      if (error || !data) throw error || new Error(t('تعذر تحميل النموذج', 'Impossible de télécharger le modèle'));

      const [extracted, structure] = await Promise.all([
        extractLetterheadInfo(data),
        parseLetterheadStructure(data),
      ]);
      setParsedStructure(structure);

      const newFields = { ...fields };
      let filled = 0;

      if (extracted.lawyerName && !fields.lawyerName) { newFields.lawyerName = extracted.lawyerName; filled++; }
      if (extracted.nameFr) { newFields.nameFr = extracted.nameFr; filled++; }
      if (extracted.titleAr) { newFields.titleAr = extracted.titleAr; filled++; }
      if (extracted.titleFr) { newFields.titleFr = extracted.titleFr; filled++; }
      if (extracted.barNameAr) { newFields.barNameAr = extracted.barNameAr; filled++; }
      if (extracted.barNameFr) { newFields.barNameFr = extracted.barNameFr; filled++; }
      if (extracted.address) { newFields.address = extracted.address; filled++; }
      if (extracted.city) { newFields.city = extracted.city; filled++; }
      if (extracted.phone) { newFields.phone = extracted.phone; filled++; }
      if (extracted.email) { newFields.email = extracted.email; filled++; }

      setFields(newFields);
      const structInfo = structure.headerParagraphs.length > 0
        ? ` + ${t('بنية الترويسة', "structure d'en-tête")} (${structure.headerParagraphs.length} ${t('فقرات', 'paragraphes')})`
        : '';
      if (filled > 0) {
        toast({ title: `${filled} ${t('حقول مستخرجة', 'champs extraits')}${structInfo} ✅`, description: t('تحقق من البيانات ثم انقر حفظ', 'Vérifiez les données puis cliquez sur Enregistrer') });
      } else {
        toast({ title: `${t('لم يتم العثور على بيانات إضافية', 'Aucune donnée supplémentaire trouvée')}${structInfo}`, variant: filled === 0 && !structInfo ? 'destructive' : 'default' });
      }
    } catch (e: unknown) {
      toast({ title: t('خطأ أثناء استخراج البيانات', "Erreur lors de l'extraction des données"), description: e.message, variant: 'destructive' });
    } finally {
      setExtracting(false);
    }
  };

  const deleteLetterhead = async (lh: Letterhead) => {
    try {
      if (lh.template_path) {
        await storageFrom('letterhead-templates').remove([lh.template_path]);
      }
      await apiDelete(`/api/crud/letterheads/${lh.id}`);
      setLetterheads((prev) => prev.filter((x) => x.id !== lh.id));
      toast({ title: t('تم حذف الترويسة', 'En-tête supprimé') });
    } catch (e: unknown) {
      toast({ title: t('خطأ', 'Erreur'), description: (e as Error).message, variant: 'destructive' });
    }
  };

  const resetForm = (removePending = true) => {
    const pathToCleanup = removePending ? pendingTemplatePath : null;
    setShowForm(false);
    setEditingId(null);
    setFields(emptyFields);
    setTemplateFile(null);
    setPendingTemplatePath(null);
    setPendingTemplateName(null);
    setParsedStructure(null);
    previewRef.current?.clear();
    setUploadingTemplate(false);
    writeStoredDraft(null);
    if (pathToCleanup) cleanupPendingUpload(pathToCleanup);
  };

  const selectedTemplateLabel = useMemo(() => {
    if (pendingTemplateName) return pendingTemplateName;
    if (templateFile) return templateFile.name;
    return null;
  }, [pendingTemplateName, templateFile]);

  if (loading) {
    return <div className="flex items-center justify-center h-[60vh]"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  const triggerFilePicker = () => fileInputRef.current?.click();

  return (
    <div className="space-y-6">
      <input
        id={FILE_INPUT_ID}
        ref={fileInputRef}
        type="file"
        accept=".docx"
        onChange={handleTemplateChange}
        className="sr-only"
        tabIndex={-1}
      />

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <Stamp className="h-5 w-5 text-primary" />
            {t("ترويسات المستندات", "En-têtes")}
          </h1>
          <p className="text-muted-foreground text-xs mt-1">{t("أدخل معلومات المحامي وارفع ملف Word كنموذج", "Saisissez les informations de l'avocat et téléversez un fichier Word comme modèle")}</p>
        </div>
        <Button type="button" onClick={() => { resetForm(); setShowForm(true); }} className="gap-1.5">
          <Plus className="h-4 w-4" /> {t("ترويسة جديدة", "Nouvel en-tête")}
        </Button>
      </div>

      {showForm && (
        <Card className="border-primary/20">
          <CardContent className="pt-5 space-y-4">
            <h3 className="text-sm font-bold text-foreground">{editingId ? t("تعديل الترويسة", "Modifier l'en-tête") : t("ترويسة جديدة", "Nouvel en-tête")}</h3>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <User className="h-3.5 w-3.5" /> {t("الاسم", "Nom")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  placeholder={t("اسم المحامي بالعربية *", "Nom de l'avocat en arabe *")}
                  value={fields.lawyerName}
                  onChange={(e) => setField('lawyerName', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                />
                <Input
                  placeholder={t("الاسم بالفرنسية (اختياري)", "Nom en français (optionnel)")}
                  value={fields.nameFr}
                  onChange={(e) => setField('nameFr', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5" /> {t("اللقب المهني والهيئة", "Titre professionnel et barreau")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  placeholder={t("اللقب بالعربية (مثال: محام)", "Titre en arabe (ex : محام)")}
                  value={fields.titleAr}
                  onChange={(e) => setField('titleAr', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                />
                <Input
                  placeholder={t("اللقب بالفرنسية (مثال: Avocat)", "Titre en français (ex: Avocat)")}
                  value={fields.titleFr}
                  onChange={(e) => setField('titleFr', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                />
                <Input
                  placeholder={t("اسم الهيئة بالعربية (مثال: هيئة المحامين بالرباط)", "Nom du barreau en arabe (ex : هيئة المحامين بالرباط)")}
                  value={fields.barNameAr}
                  onChange={(e) => setField('barNameAr', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                />
                <Input
                  placeholder={t("الهيئة (مثال: Barreau de Rabat)", "Barreau (ex: Barreau de Rabat)")}
                  value={fields.barNameFr}
                  onChange={(e) => setField('barNameFr', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5" /> {t("العنوان", "Adresse")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  placeholder={t("العنوان (الشارع، الرقم...)", "Adresse (rue, numéro ...)")}
                  value={fields.address}
                  onChange={(e) => setField('address', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                />
                <Input
                  placeholder={t("المدينة", "Ville")}
                  value={fields.city}
                  onChange={(e) => setField('city', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                />
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Phone className="h-3.5 w-3.5" /> {t("الاتصال", "Contact")}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  placeholder={t("رقم الهاتف", "Numéro de téléphone")}
                  value={fields.phone}
                  onChange={(e) => setField('phone', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                  type="tel"
                />
                <Input
                  placeholder={t("البريد الإلكتروني", "Adresse e-mail")}
                  value={fields.email}
                  onChange={(e) => setField('email', e.target.value)}
                  className="text-sm"
                  dir="ltr"
                  type="email"
                />
              </div>
            </div>

            <div className="space-y-3 rounded-lg border border-border p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Upload className="h-4 w-4" />
                <span>{t("اختر ملف الترويسة من جهازك", "Choisissez le fichier d'en-tête depuis votre appareil")}</span>
              </div>

              <Button
                variant="outline"
                disabled={uploadingTemplate}
                className="w-full gap-2 cursor-pointer"
                asChild
              >
                <label htmlFor={FILE_INPUT_ID}>
                  <Upload className="h-4 w-4" />
                  {uploadingTemplate ? t("جاري الرفع...", "Téléversement en cours...") : t("اختيار ملف (.docx)", "Choisir un fichier (.docx)")}
                </label>
              </Button>

              {uploadingTemplate && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin text-primary" />
                  <span>{t("جاري تحضير الملف...", "Préparation du fichier en cours...")}</span>
                </div>
              )}

              {selectedTemplateLabel ? (
                <div className="flex items-center justify-between gap-2 rounded-md bg-muted/50 px-3 py-2 text-sm text-foreground">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="h-4 w-4 text-primary shrink-0" />
                    <span className="truncate">{selectedTemplateLabel}</span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 w-7 p-0 shrink-0"
                    onClick={() => {
                      if (editingId) {
                        setTemplateFile(null);
                        setPendingTemplateName(null);
                        previewRef.current?.clear();
                        return;
                      }
                      resetForm();
                      setShowForm(true);
                    }}
                  >
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">{t("الصيغة المدعومة: .docx فقط", "Format supporté : .docx uniquement")}</p>
              )}
            </div>

            {pendingTemplatePath && (
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  variant="outline"
                  onClick={templateFile ? () => generatePreview(templateFile) : previewPendingTemplate}
                  disabled={uploadingTemplate}
                  className="gap-1.5"
                >
                  <Eye className="h-4 w-4" />
                  {t("معاينة الملف", "Aperçu du fichier")}
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={reExtractFromTemplate}
                  disabled={extracting || uploadingTemplate}
                  className="gap-1.5"
                >
                  {extracting ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                  {t("استخراج بيانات النموذج", "Extraire les données du modèle")}
                </Button>
                <span className="text-xs text-muted-foreground">{t("الملف محفوظ مؤقتاً حتى تنقر على حفظ", "Le fichier est sauvegardé temporairement jusqu'à ce que vous cliquiez sur Enregistrer")}</span>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <Button
                type="button"
                onClick={save}
                disabled={!fields.lawyerName.trim() || saving || uploadingTemplate || (!editingId && !pendingTemplatePath)}
                className="gap-1.5"
              >
                {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {editingId ? t("حفظ التعديلات", "Enregistrer les modifications") : t("حفظ الترويسة", "Enregistrer l'en-tête")}
              </Button>
              <Button type="button" variant="ghost" onClick={() => resetForm()}><X className="h-4 w-4 me-1" /> {t("إلغاء", "Annuler")}</Button>
            </div>
          </CardContent>
        </Card>
      )}

      <DocxPreview ref={previewRef} title={t("معاينة النموذج", "Aperçu du modèle")} />

      {letterheads.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground text-sm">
            <Stamp className="h-8 w-8 mx-auto mb-2 opacity-20" />
            {t("لا توجد ترويسات. ارفع ملف Word كنموذج ترويسة.", "Aucun en-tête. Téléversez un fichier Word comme modèle d'en-tête.")}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2">
          {letterheads.map((lh) => (
            <Card key={lh.id} className="hover:border-primary/30 transition-colors">
              <CardContent className="py-3 px-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                      <FileText className="h-5 w-5 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-bold text-foreground text-sm truncate">{lh.lawyer_name}</h3>
                      <p className="text-[10px] text-muted-foreground truncate">
                        {[lh.name_fr, lh.city, lh.phone].filter(Boolean).join(' · ') || (lh.template_path ? t('📎 ملف مرفق', '📎 Fichier joint') : t('بدون تفاصيل', 'Sans détails'))}
                        {' • '}{new Date(lh.created_at).toLocaleDateString(lang === 'ar' ? 'ar-MA' : 'fr-FR')}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {lh.header_data && (lh.header_data as unknown).version && (
                      <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => showStructure(lh)} title={t("عرض البنية المستخرجة", "Afficher la structure extraite")}>
                        <Scan className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    {lh.template_path && (
                      <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => previewExisting(lh)} title={t("معاينة", "Aperçu")}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={() => startEdit(lh)}>
                      <Edit2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button type="button" variant="ghost" size="sm" className="h-8 w-8 p-0 text-destructive" onClick={() => deleteLetterhead(lh)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!structurePreview} onOpenChange={(open) => { if (!open) setStructurePreview(null); }}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-hidden flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-sm font-bold">
              <Scan className="h-4 w-4 text-primary" />
              {t("البنية المستخرجة", "Structure extraite")} — {structurePreview?.name}
            </DialogTitle>
          </DialogHeader>
          {structurePreview && <StructureDetails data={structurePreview.data} />}
        </DialogContent>
      </Dialog>
    </div>
  );
};

function StructureDetails({ data }: { data: LetterheadStructure }) {
  const { t, lang } = useLanguage();
  const fonts = new Set<string>();
  const sizes = new Set<number>();
  const colors = new Set<string>();

  const collectFromParagraphs = (paras: typeof data.headerParagraphs) => {
    for (const para of paras) {
      for (const run of para.runs) {
        if (run.font) fonts.add(run.font);
        if (run.fontCs) fonts.add(run.fontCs);
        if (run.size) sizes.add(run.size);
        if (run.sizeCs) sizes.add(run.sizeCs);
        if (run.color && run.color !== '000000') colors.add(`#${run.color}`);
      }
    }
  };

  collectFromParagraphs(data.headerParagraphs);
  collectFromParagraphs(data.footerParagraphs);

  if (data.defaultFont) fonts.add(data.defaultFont);
  if (data.defaultFontCs) fonts.add(data.defaultFontCs);

  const headerImages = data.images.filter(i => i.section === 'header');
  const footerImages = data.images.filter(i => i.section === 'footer');

  return (
    <ScrollArea className="flex-1 min-h-0">
      <div className="space-y-4 p-1 text-sm">
        <div className="flex flex-wrap gap-2">
          <Badge variant="outline" className="gap-1">
            <Type className="h-3 w-3" />
            {data.headerParagraphs.length} {t("فقرات الترويسة", "paragraphes d'en-tête")}
          </Badge>
          <Badge variant="outline" className="gap-1">
            <Type className="h-3 w-3" />
            {data.footerParagraphs.length} {t("فقرات التذييل", "paragraphes de pied de page")}
          </Badge>
          <Badge variant="outline" className="gap-1">
            <ImageIcon className="h-3 w-3" />
            {data.images.length} {t("صور", "images")}
          </Badge>
          <Badge variant="outline" className="gap-1">
            <Palette className="h-3 w-3" />
            {fonts.size} {t("خطوط", "polices")}
          </Badge>
        </div>

        {fonts.size > 0 && (
          <div>
            <h4 className="text-xs font-bold text-muted-foreground mb-1.5 flex items-center gap-1">
              <Type className="h-3.5 w-3.5" /> {t("الخطوط المستخدمة", "Polices utilisées")}
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {[...fonts].map(f => (
                <Badge key={f} variant="secondary" className="text-xs">{f}</Badge>
              ))}
            </div>
          </div>
        )}

        {sizes.size > 0 && (
          <div>
            <h4 className="text-xs font-bold text-muted-foreground mb-1.5 flex items-center gap-1">
              <Ruler className="h-3.5 w-3.5" /> {t("أحجام الخطوط", "Tailles de police")} (half-points)
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {[...sizes].sort((a, b) => a - b).map(s => (
                <Badge key={s} variant="secondary" className="text-xs">{s} ({Math.round(s / 2)}pt)</Badge>
              ))}
            </div>
          </div>
        )}

        {colors.size > 0 && (
          <div>
            <h4 className="text-xs font-bold text-muted-foreground mb-1.5 flex items-center gap-1">
              <Palette className="h-3.5 w-3.5" /> {t("الألوان", "Couleurs")}
            </h4>
            <div className="flex flex-wrap gap-2">
              {[...colors].map(c => (
                <div key={c} className="flex items-center gap-1.5">
                  <div className="w-4 h-4 rounded-sm border border-border" style={{ backgroundColor: c }} />
                  <span className="text-xs text-muted-foreground font-mono">{c}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {data.images.length > 0 && (
          <div>
            <h4 className="text-xs font-bold text-muted-foreground mb-1.5 flex items-center gap-1">
              <ImageIcon className="h-3.5 w-3.5" /> {t("الصور", "Images")} ({headerImages.length} {t("ترويسة", "en-tête")}, {footerImages.length} {t("تذييل", "pied de page")})
            </h4>
            <div className="grid grid-cols-2 gap-2">
              {data.images.map((img, i) => {
                const wPx = img.widthEmu ? Math.round(img.widthEmu / 9525) : null;
                const hPx = img.heightEmu ? Math.round(img.heightEmu / 9525) : null;
                return (
                  <div key={i} className="border border-border rounded-lg p-2 bg-muted/30">
                    <img
                      src={`data:${img.contentType};base64,${img.data.slice(0, 5000)}`}
                      alt={`Image ${i + 1}`}
                      className="max-h-16 mx-auto object-contain mb-1"
                    />
                    <p className="text-[10px] text-muted-foreground text-center">
                      {img.section === 'header' ? t("ترويسة", "En-tête") : t("تذييل", "Pied de page")}
                      {wPx && hPx ? ` • ${wPx}×${hPx}px` : ''}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {data.margins && (
          <div>
            <h4 className="text-xs font-bold text-muted-foreground mb-1.5 flex items-center gap-1">
              <Ruler className="h-3.5 w-3.5" /> {t("الهوامش (twips)", "Marges (twips)")}
            </h4>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="bg-muted/40 rounded p-1.5 text-center">
                <span className="text-muted-foreground">{t("أعلى", "Haut")} : </span>
                <span className="font-bold">{data.margins.top}</span>
              </div>
              <div className="bg-muted/40 rounded p-1.5 text-center">
                <span className="text-muted-foreground">{t("أسفل", "Bas")} : </span>
                <span className="font-bold">{data.margins.bottom}</span>
              </div>
              <div className="bg-muted/40 rounded p-1.5 text-center">
                <span className="text-muted-foreground">{t("يمين", "Droite")} : </span>
                <span className="font-bold">{data.margins.right}</span>
              </div>
              <div className="bg-muted/40 rounded p-1.5 text-center">
                <span className="text-muted-foreground">{t("يسار", "Gauche")} : </span>
                <span className="font-bold">{data.margins.left}</span>
              </div>
              <div className="bg-muted/40 rounded p-1.5 text-center">
                <span className="text-muted-foreground">{t("ترويسة", "En-tête")} : </span>
                <span className="font-bold">{data.margins.header}</span>
              </div>
              <div className="bg-muted/40 rounded p-1.5 text-center">
                <span className="text-muted-foreground">{t("تذييل", "Pied")} : </span>
                <span className="font-bold">{data.margins.footer}</span>
              </div>
            </div>
          </div>
        )}

        {data.headerParagraphs.length > 0 && (
          <div>
            <h4 className="text-xs font-bold text-muted-foreground mb-1.5">{t("فقرات الترويسة", "Paragraphes d'en-tête")}</h4>
            <div className="space-y-1">
              {data.headerParagraphs.map((para, i) => {
                const text = para.runs.map(r => r.text).join('');
                if (!text.trim()) return null;
                return (
                  <div key={i} className="bg-muted/30 rounded px-2 py-1 text-xs flex items-start gap-2">
                    <Badge variant="outline" className="text-[9px] shrink-0 mt-0.5">{i + 1}</Badge>
                    <span className="text-foreground leading-relaxed" dir="auto">{text}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {data.footerParagraphs.length > 0 && (
          <div>
            <h4 className="text-xs font-bold text-muted-foreground mb-1.5">{t("فقرات التذييل", "Paragraphes de pied de page")}</h4>
            <div className="space-y-1">
              {data.footerParagraphs.map((para, i) => {
                const text = para.runs.map(r => r.text).join('');
                if (!text.trim()) return null;
                return (
                  <div key={i} className="bg-muted/30 rounded px-2 py-1 text-xs flex items-start gap-2">
                    <Badge variant="outline" className="text-[9px] shrink-0 mt-0.5">{i + 1}</Badge>
                    <span className="text-foreground leading-relaxed" dir="auto">{text}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </ScrollArea>
  );
}

export default Letterheads;
