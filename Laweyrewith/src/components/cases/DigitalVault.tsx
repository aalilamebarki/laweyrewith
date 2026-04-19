import { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from '@/components/ui/dialog';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Upload, FileText, Image, Eye, Trash2, Shield, Loader2,
  QrCode, Lock, FolderOpen, RefreshCw, AlertCircle, CheckCircle2,
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { ar } from 'date-fns/locale';
import type { VaultDocument } from '@shared/schema';
import { useLanguage } from '@/context/LanguageContext';

function formatBytes(bytes: number | null): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getAuthToken(): string | null {
  return localStorage.getItem('auth_token');
}

async function authFetch(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getAuthToken();
  return fetch(url, {
    ...options,
    headers: {
      ...(options.headers as Record<string, string> || {}),
      Authorization: `Bearer ${token}`,
    },
  });
}

interface Props {
  caseId: string;
  caseNumber?: string | null;
}

export default function DigitalVault({ caseId, caseNumber }: Props) {
  const { t, lang } = useLanguage();

  const VAULT_CATEGORIES = [
    t('عام', 'Général'),
    t('عقود', 'Contrats'),
    t('وثائق رسمية', 'Documents officiels'),
    t('مراسلات', 'Correspondances'),
    t('أحكام وقرارات', 'Jugements et décisions'),
    t('وثائق الهوية', 'Pièces d\'identité'),
    t('وثائق مالية', 'Documents financiers'),
    t('تقارير خبرة', 'Rapports d\'expertise'),
    t('أخرى', 'Autres'),
  ];

  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VaultDocument | null>(null);
  const [detailDoc, setDetailDoc] = useState<VaultDocument | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(lang === 'ar' ? 'عام' : 'Général');
  const [ocrText, setOcrText] = useState('');
  const [ocrConfidence, setOcrConfidence] = useState<number | null>(null);
  const [ocrEngine, setOcrEngine] = useState<string | null>(null);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [reocrId, setReocrId] = useState<string | null>(null);
  const [editedOcr, setEditedOcr] = useState('');
  const [savingOcr, setSavingOcr] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/cases/${caseId}/vault`);
      if (!res.ok) throw new Error(lang === 'ar' ? 'فشل التحميل' : 'Échec du chargement');
      const data = await res.json();
      setDocuments(data.data || []);
    } catch {
      toast.error(lang === 'ar' ? 'خطأ أثناء تحميل الوثائق' : 'Erreur lors du chargement des documents');
    } finally {
      setLoading(false);
    }
  }, [caseId, lang]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const runOCR = async (selectedFile: File) => {
    if (!selectedFile.type.startsWith('image/')) return;
    setOcrRunning(true);
    setOcrConfidence(null);
    setOcrEngine(null);
    try {
      const fd = new FormData();
      fd.append('image', selectedFile);
      const res = await authFetch('/api/ocr/recognize', { method: 'POST', body: fd });
      if (!res.ok) throw new Error('ocr failed');
      const data = await res.json() as { text?: string; confidence?: number; engine?: string };
      const text = (data.text || '').trim();
      setOcrText(text);
      setOcrConfidence(typeof data.confidence === 'number' ? data.confidence : null);
      setOcrEngine(data.engine || null);
      if (text) {
        const pct = Math.round((data.confidence ?? 0) * 100);
        toast.success(
          lang === 'ar'
            ? `تم استخراج النص (دقة ~${pct}%)`
            : `Texte extrait (précision ~${pct}%)`
        );
      } else {
        toast.warning(lang === 'ar' ? 'لم يتم العثور على نص في الصورة' : 'Aucun texte détecté dans l\'image');
      }
    } catch {
      toast.error(lang === 'ar' ? 'تعذر استخراج النص من الصورة' : 'Impossible d\'extraire le texte de l\'image');
    } finally {
      setOcrRunning(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;

    // Reset OCR metadata for the previously selected file
    setOcrText('');
    setOcrConfidence(null);
    setOcrEngine(null);

    const allowed = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowed.includes(f.type)) {
      toast.error(lang === 'ar' ? 'نوع الملف غير مدعوم. المقبول: PDF, JPG, PNG' : 'Type de fichier non supporté. Acceptés : PDF, JPG, PNG');
      return;
    }
    if (f.size > 50 * 1024 * 1024) {
      toast.error(lang === 'ar' ? 'حجم الملف يتجاوز 50 ميغابايت' : 'La taille du fichier dépasse 50 Mo');
      return;
    }

    setFile(f);
    setOcrText('');
    if (!title) {
      setTitle(f.name.replace(/\.[^.]+$/, ''));
    }

    if (f.type.startsWith('image/')) {
      runOCR(f);
    }
  };

  const handleUpload = async () => {
    if (!file) { toast.error(lang === 'ar' ? 'يرجى اختيار ملف' : 'Veuillez sélectionner un fichier'); return; }
    if (!title.trim()) { toast.error(lang === 'ar' ? 'يرجى إدخال عنوان للوثيقة' : 'Veuillez saisir un titre pour le document'); return; }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title.trim());
      formData.append('category', category);
      formData.append('ocr_text', ocrText);
      if (ocrConfidence !== null) formData.append('ocr_confidence', String(ocrConfidence));
      if (ocrEngine) formData.append('ocr_engine', ocrEngine);
      formData.append('ocr_lang', 'ar+fr');
      formData.append('scanner_source', 'web_upload');

      const res = await authFetch(`/api/cases/${caseId}/vault`, {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || (lang === 'ar' ? 'خطأ أثناء الاستيراد' : 'Erreur lors de l\'importation'));
      }

      toast.success(lang === 'ar' ? 'تم استيراد الوثيقة بنجاح' : 'Document importé avec succès');
      setUploadOpen(false);
      resetForm();
      fetchDocuments();
    } catch (err: any) {
      toast.error(err.message || (lang === 'ar' ? 'خطأ أثناء استيراد الوثيقة' : 'Erreur lors de l\'importation du document'));
    } finally {
      setUploading(false);
    }
  };

  const resetForm = () => {
    setFile(null);
    setTitle('');
    setCategory(lang === 'ar' ? 'عام' : 'Général');
    setOcrText('');
    setOcrConfidence(null);
    setOcrEngine(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleReOcr = async (doc: VaultDocument) => {
    if (reocrId) return;
    setReocrId(doc.id);
    try {
      const res = await authFetch(`/api/vault/${doc.id}/reocr`, { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || (lang === 'ar' ? 'فشل إعادة الاستخراج' : 'Échec de la ré-extraction'));
      const pct = Math.round(((data.confidence as number) ?? 0) * 100);
      toast.success(lang === 'ar' ? `تم إعادة الاستخراج (دقة ~${pct}%)` : `Ré-extraction terminée (précision ~${pct}%)`);
      fetchDocuments();
    } catch (err: any) {
      toast.error(err.message || (lang === 'ar' ? 'خطأ' : 'Erreur'));
    } finally {
      setReocrId(null);
    }
  };

  const handleSaveOcr = async () => {
    if (!detailDoc) return;
    setSavingOcr(true);
    try {
      const res = await authFetch(`/api/vault/${detailDoc.id}/ocr`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ocr_text: editedOcr }),
      });
      if (!res.ok) throw new Error('save failed');
      toast.success(t('تم حفظ النص', 'Texte enregistré'));
      fetchDocuments();
      setDetailDoc({ ...detailDoc, ocr_text: editedOcr, ocr_engine: 'manual', ocr_confidence: 1 });
    } catch {
      toast.error(t('تعذّر حفظ النص', 'Impossible d\'enregistrer le texte'));
    } finally {
      setSavingOcr(false);
    }
  };

  useEffect(() => {
    setEditedOcr(detailDoc?.ocr_text || '');
  }, [detailDoc]);

  const confidenceBadge = (doc: VaultDocument) => {
    if (doc.ocr_confidence === null || doc.ocr_confidence === undefined) return null;
    const pct = Math.round(Number(doc.ocr_confidence) * 100);
    const color = pct >= 85
      ? 'bg-emerald-500/10 text-emerald-700 border-emerald-500/20'
      : pct >= 60
      ? 'bg-amber-500/10 text-amber-700 border-amber-500/20'
      : 'bg-red-500/10 text-red-700 border-red-500/20';
    const Icon = pct >= 85 ? CheckCircle2 : AlertCircle;
    return (
      <Badge variant="outline" className={`text-[10px] py-0 px-1.5 shrink-0 gap-0.5 ${color}`} title={doc.ocr_engine || ''}>
        <Icon className="h-2.5 w-2.5" />
        {pct}%
      </Badge>
    );
  };

  const handlePreview = async (doc: VaultDocument) => {
    try {
      const filename = doc.file_path.replace('vault/', '');
      const res = await authFetch(`/api/vault/preview/${filename}`);
      if (!res.ok) throw new Error(lang === 'ar' ? 'فشل التحميل' : 'Échec du téléchargement');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch (err: any) {
      toast.error(err.message || (lang === 'ar' ? 'خطأ أثناء معاينة الوثيقة' : 'Erreur lors de l\'aperçu du document'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/vault/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(lang === 'ar' ? 'فشل الحذف' : 'Échec de la suppression');
      toast.success(lang === 'ar' ? 'تم حذف الوثيقة' : 'Document supprimé');
      setDeleteTarget(null);
      fetchDocuments();
    } catch (err: any) {
      toast.error(err.message || (lang === 'ar' ? 'خطأ أثناء حذف الوثيقة' : 'Erreur lors de la suppression du document'));
    }
  };

  const generateQRDataUrl = (securityId: string): string => {
    const text = `VAULT:${securityId}|CASE:${caseNumber || caseId}`;
    const size = 80;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <rect width="${size}" height="${size}" fill="white"/>
      <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="7" font-family="monospace" fill="black">${text}</text>
    </svg>`;
    return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
  };

  const isPdf = (doc: VaultDocument) => doc.file_type === 'application/pdf';
  const isImage = (doc: VaultDocument) => doc.file_type.startsWith('image/');

  const dateLocale = lang === 'ar' ? ar : fr;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-foreground" />
          <span className="text-sm font-medium">{t('الخزنة الرقمية', 'Coffre-fort numérique')}</span>
          <Badge variant="outline" className="text-xs">{documents.length} {t('وثيقة', 'document(s)')}</Badge>
        </div>
        <Button size="sm" onClick={() => { resetForm(); setUploadOpen(true); }} className="gap-1.5 bg-foreground text-background hover:bg-foreground/90">
          <Upload className="h-3.5 w-3.5" />
          {t('استيراد وثيقة', 'Importer un document')}
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : documents.length === 0 ? (
        <div className="border-2 border-dashed border-border rounded-xl py-14 flex flex-col items-center gap-3 text-muted-foreground">
          <FolderOpen className="h-10 w-10 opacity-30" />
          <p className="text-sm">{t('لا توجد وثائق في الخزنة', 'Aucun document dans le coffre-fort')}</p>
          <Button variant="outline" size="sm" onClick={() => { resetForm(); setUploadOpen(true); }} className="gap-1.5">
            <Upload className="h-3.5 w-3.5" />
            {t('استورد أول وثيقة', 'Importez votre premier document')}
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {documents.map(doc => (
            <div
              key={doc.id}
              className="border border-border rounded-lg bg-card hover:bg-muted/30 transition-colors"
            >
              <div className="flex items-center gap-3 p-3">
                <div className="shrink-0 w-9 h-9 rounded-lg border border-border bg-background flex items-center justify-center">
                  {isPdf(doc) ? (
                    <FileText className="h-4 w-4 text-foreground" />
                  ) : (
                    <Image className="h-4 w-4 text-foreground" />
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-medium text-sm truncate">{doc.title}</span>
                    <Badge variant="secondary" className="text-[10px] py-0 px-1.5 shrink-0">{doc.category}</Badge>
                    {doc.ocr_text && (
                      <Badge variant="outline" className="text-[10px] py-0 px-1.5 shrink-0 gap-0.5">
                        <Eye className="h-2.5 w-2.5" />
                        {t('قابل للبحث', 'Recherchable')}
                      </Badge>
                    )}
                    {confidenceBadge(doc)}
                  </div>
                  <div className="flex items-center gap-3 mt-0.5">
                    <span className="text-[11px] text-muted-foreground font-mono">{doc.security_id}</span>
                    <span className="text-[11px] text-muted-foreground">·</span>
                    <span className="text-[11px] text-muted-foreground">{formatBytes(doc.file_size)}</span>
                    <span className="text-[11px] text-muted-foreground">·</span>
                    <span className="text-[11px] text-muted-foreground">
                      {doc.created_at ? format(new Date(doc.created_at), 'dd MMM yyyy', { locale: dateLocale }) : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {(isImage(doc) || doc.file_type === 'application/pdf') && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-muted-foreground hover:text-foreground"
                      title={t('إعادة استخراج النص', 'Ré-extraire le texte')}
                      onClick={() => handleReOcr(doc)}
                      disabled={reocrId === doc.id}
                    >
                      {reocrId === doc.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <RefreshCw className="h-3.5 w-3.5" />}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    title={t('التفاصيل ورمز QR', 'Détails et QR')}
                    onClick={() => setDetailDoc(doc)}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    title={t('معاينة الوثيقة', 'Aperçu du document')}
                    onClick={() => handlePreview(doc)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    title={t('حذف الوثيقة', 'Supprimer le document')}
                    onClick={() => setDeleteTarget(doc)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={uploadOpen} onOpenChange={v => { setUploadOpen(v); if (!v) resetForm(); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="h-4 w-4" />
              {t('استيراد وثيقة في الخزنة', 'Importer un document dans le coffre-fort')}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            <div
              className="border-2 border-dashed border-border rounded-lg p-6 text-center cursor-pointer hover:bg-muted/30 transition-colors"
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                className="hidden"
                onChange={handleFileChange}
              />
              {file ? (
                <div className="space-y-1">
                  <div className="flex items-center justify-center gap-2">
                    {file.type === 'application/pdf' ? (
                      <FileText className="h-8 w-8 text-foreground" />
                    ) : (
                      <Image className="h-8 w-8 text-foreground" />
                    )}
                  </div>
                  <p className="text-sm font-medium truncate">{file.name}</p>
                  <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
                  {ocrRunning && (
                    <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground mt-2">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      {t('جاري استخراج النص (OCR)...', 'Extraction du texte (OCR) en cours...')}
                    </div>
                  )}
                  {ocrText && !ocrRunning && (
                    <div className="flex items-center justify-center gap-1 text-xs text-emerald-600 mt-1">
                      <Eye className="h-3 w-3" />
                      {lang === 'ar'
                        ? `تم استخراج النص بنجاح (${ocrText.length} حرف)`
                        : `Texte extrait avec succès (${ocrText.length} caractères)`}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload className="h-8 w-8 text-muted-foreground mx-auto" />
                  <p className="text-sm text-muted-foreground">{t('انقر لاختيار ملف', 'Cliquez pour sélectionner un fichier')}</p>
                  <p className="text-xs text-muted-foreground">{t('PDF, JPG, PNG · الحد الأقصى 50 ميغابايت', 'PDF, JPG, PNG · Maximum 50 Mo')}</p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>{t('عنوان الوثيقة', 'Titre du document')} <span className="text-destructive">*</span></Label>
              <Input
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder={t('مثال: وكالة، مقال افتتاحي...', 'Ex : Procuration, requête introductive...')}
              />
            </div>

            <div className="space-y-1.5">
              <Label>{t('الفئة', 'Catégorie')}</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {VAULT_CATEGORIES.map(cat => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {ocrText && ocrConfidence !== null && ocrConfidence < 0.6 && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/5 p-3 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-red-700 mb-1">
                    {t('جودة OCR منخفضة — أعد المسح', 'Qualité OCR faible — refaites le scan')}
                  </p>
                  <p className="text-[11px] text-red-600/80 mb-2">
                    {t(
                      `الدقة المقدّرة ${Math.round((ocrConfidence ?? 0) * 100)}٪. ننصح بإعادة التقاط الصورة بإضاءة أفضل أو تحرير النص يدوياً قبل الحفظ.`,
                      `Précision estimée ${Math.round((ocrConfidence ?? 0) * 100)}%. Réessayez avec un meilleur éclairage ou modifiez le texte manuellement avant d'enregistrer.`,
                    )}
                  </p>
                  <div className="flex gap-2">
                    <Button
                      type="button" variant="outline" size="sm"
                      className="h-7 text-[11px] border-red-500/40 text-red-700 hover:bg-red-500/10"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {t('إعادة المسح', 'Refaire le scan')}
                    </Button>
                    <Button
                      type="button" variant="outline" size="sm"
                      className="h-7 text-[11px]"
                      onClick={() => {
                        const ta = document.getElementById('vault-ocr-textarea');
                        ta?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        (ta as HTMLTextAreaElement | null)?.focus();
                      }}
                    >
                      {t('تحرير النص يدوياً', 'Modifier le texte')}
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {ocrText && (
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-foreground mb-1.5 flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5" />
                  {t('النص المستخرج (قابل للتعديل قبل الحفظ)', 'Texte extrait (modifiable avant l\'enregistrement)')}
                </p>
                <Textarea
                  id="vault-ocr-textarea"
                  value={ocrText}
                  onChange={(e) => setOcrText(e.target.value)}
                  rows={6}
                  className="text-xs font-mono leading-relaxed bg-background"
                  dir="auto"
                />
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg bg-muted/50 p-3 border border-border">
              <Shield className="h-4 w-4 text-foreground shrink-0 mt-0.5" />
              <p className="text-xs text-muted-foreground">
                {lang === 'ar'
                  ? <>سيتم إنشاء <strong>معرّف أمان فريد (Security ID)</strong> و<strong>رمز QR</strong> تلقائياً لضمان أصالة هذه الوثيقة.</>
                  : <>Un <strong>identifiant de sécurité unique (Security ID)</strong> et un <strong>QR Code</strong> seront générés automatiquement pour garantir l'authenticité de ce document.</>
                }
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setUploadOpen(false)} disabled={uploading}>
              {t('إلغاء', 'Annuler')}
            </Button>
            <Button
              onClick={handleUpload}
              disabled={uploading || !file || !title.trim() || ocrRunning}
              className="bg-foreground text-background hover:bg-foreground/90 gap-1.5"
            >
              {uploading ? (
                <><Loader2 className="h-3.5 w-3.5 animate-spin" />{t('جاري الاستيراد...', 'Importation en cours...')}</>
              ) : (
                <><Upload className="h-3.5 w-3.5" />{t('استيراد الوثيقة', 'Importer le document')}</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!detailDoc} onOpenChange={v => { if (!v) { setDetailDoc(null); setPreviewUrl(null); } }}>
        <DialogContent className="sm:max-w-md">
          {detailDoc && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <QrCode className="h-4 w-4" />
                  {t('بيانات أمان الوثيقة', 'Données de sécurité du document')}
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4">
                <div className="rounded-lg border border-border p-4 bg-background">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{t('العنوان', 'Titre')}</p>
                        <p className="text-sm font-medium truncate">{detailDoc.title}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{t('الفئة', 'Catégorie')}</p>
                        <p className="text-sm">{detailDoc.category}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{t('رقم الملف', 'Numéro du dossier')}</p>
                        <p className="text-sm font-mono">{caseNumber || '—'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">{t('تاريخ الاستيراد', 'Date d\'importation')}</p>
                        <p className="text-sm">
                          {detailDoc.created_at
                            ? format(new Date(detailDoc.created_at), 'dd MMMM yyyy', { locale: dateLocale })
                            : '—'}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 flex flex-col items-center gap-1">
                      <img
                        src={generateQRDataUrl(detailDoc.security_id)}
                        alt="QR Code"
                        className="w-20 h-20 border border-border rounded"
                      />
                      <p className="text-[9px] text-muted-foreground text-center">{t('رمز QR', 'QR Code')}</p>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-border">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-1">{t('رمز الأمان', 'Code de sécurité')}</p>
                    <div className="flex items-center gap-2">
                      <Shield className="h-3.5 w-3.5 text-foreground shrink-0" />
                      <code className="text-sm font-mono font-bold tracking-widest text-foreground">
                        {detailDoc.security_id}
                      </code>
                    </div>
                  </div>
                </div>

                {(detailDoc.ocr_text || editedOcr) && (
                  <div className="rounded-lg border border-border p-3 bg-muted/30 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium flex items-center gap-1">
                        <Eye className="h-3.5 w-3.5" />
                        {t('النص المستخرج (قابل للتعديل)', 'Texte extrait (modifiable)')}
                      </p>
                      {confidenceBadge(detailDoc)}
                    </div>
                    {detailDoc.ocr_confidence !== null && Number(detailDoc.ocr_confidence) < 0.6 && (
                      <div className="flex items-start gap-2 rounded border border-red-500/30 bg-red-500/5 p-2">
                        <AlertCircle className="h-3.5 w-3.5 text-red-600 shrink-0 mt-0.5" />
                        <div className="flex-1 text-[11px] text-red-700">
                          <p className="font-medium mb-1">{t('جودة OCR منخفضة — أعد المسح', 'Qualité OCR faible — refaites le scan')}</p>
                          <div className="flex gap-2">
                            <Button
                              type="button" variant="outline" size="sm"
                              className="h-6 text-[10px] border-red-500/40 text-red-700 hover:bg-red-500/10"
                              onClick={() => handleReOcr(detailDoc)}
                              disabled={reocrId === detailDoc.id}
                            >
                              {reocrId === detailDoc.id
                                ? <Loader2 className="h-3 w-3 animate-spin" />
                                : <RefreshCw className="h-3 w-3" />}
                              {t('إعادة الاستخراج', 'Ré-extraire')}
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                    <Textarea
                      value={editedOcr}
                      onChange={(e) => setEditedOcr(e.target.value)}
                      rows={6}
                      className="text-xs font-mono leading-relaxed bg-background"
                      dir="auto"
                    />
                    <div className="flex justify-end">
                      <Button
                        size="sm"
                        className="h-7 text-xs"
                        onClick={handleSaveOcr}
                        disabled={savingOcr || editedOcr === (detailDoc.ocr_text || '')}
                      >
                        {savingOcr
                          ? <Loader2 className="h-3 w-3 animate-spin" />
                          : t('حفظ النص', 'Enregistrer le texte')}
                      </Button>
                    </div>
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setDetailDoc(null)}>{t('إغلاق', 'Fermer')}</Button>
                <Button
                  className="bg-foreground text-background hover:bg-foreground/90 gap-1.5"
                  onClick={() => handlePreview(detailDoc)}
                >
                  <Eye className="h-3.5 w-3.5" />
                  {t('معاينة الوثيقة', 'Aperçu du document')}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={v => { if (!v) setDeleteTarget(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('حذف الوثيقة', 'Supprimer le document')}</AlertDialogTitle>
            <AlertDialogDescription>
              {lang === 'ar'
                ? <>هل أنت متأكد من حذف « <strong>{deleteTarget?.title}</strong> »؟ هذا الإجراء لا يمكن التراجع عنه.</>
                : <>Êtes-vous sûr de vouloir supprimer « <strong>{deleteTarget?.title}</strong> » ? Cette action est irréversible.</>
              }
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>{t('إلغاء', 'Annuler')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              {t('حذف', 'Supprimer')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
