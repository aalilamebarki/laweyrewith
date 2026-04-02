import { useState, useEffect, useRef, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Archive, Eye, Trash2, Upload, FileText, FileImage, Loader2, Plus, X } from 'lucide-react';
import { apiGet, apiPost, apiDelete } from '@/lib/api';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { ar } from 'date-fns/locale';

type ArchiveDoc = {
  id: string;
  case_id: string;
  user_id: string;
  title: string;
  doc_type: 'مقال' | 'مذكرة' | 'أخرى';
  file_path: string;
  original_name: string;
  mime_type?: string;
  created_at: string;
};

const DOC_TYPES = ['مقال', 'مذكرة', 'أخرى'] as const;

const TYPE_COLOR: Record<string, string> = {
  'مقال':  'bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300',
  'مذكرة': 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300',
  'أخرى':  'bg-muted text-muted-foreground',
};

const isImage = (mime?: string, name?: string) => {
  if (mime?.startsWith('image/')) return true;
  const ext = (name || '').split('.').pop()?.toLowerCase();
  return ['jpg','jpeg','png','gif','webp','bmp','svg'].includes(ext || '');
};
const isWord = (mime?: string, name?: string) => {
  if (mime?.includes('wordprocessingml') || mime?.includes('msword')) return true;
  const ext = (name || '').split('.').pop()?.toLowerCase();
  return ['doc','docx'].includes(ext || '');
};
const isPdf = (mime?: string, name?: string) => {
  if (mime === 'application/pdf') return true;
  return (name || '').toLowerCase().endsWith('.pdf');
};

function FileIcon({ mime, name }: { mime?: string; name?: string }) {
  if (isImage(mime, name)) return <FileImage className="h-4 w-4 text-violet-500" />;
  if (isPdf(mime, name))   return <FileText className="h-4 w-4 text-red-500" />;
  if (isWord(mime, name))  return <FileText className="h-4 w-4 text-blue-500" />;
  return <FileText className="h-4 w-4 text-muted-foreground" />;
}

export default function CaseArchiveSection({ caseId }: { caseId: string }) {
  const [docs, setDocs] = useState<ArchiveDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ArchiveDoc | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ArchiveDoc | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const prevUrlRef = useRef<string | null>(null);

  /* رفع الملف */
  const [uploading, setUploading] = useState(false);
  const [docType, setDocType] = useState<string>('مقال');
  const [docTitle, setDocTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<{ data: ArchiveDoc[] }>(
        `/api/crud/case-archive-docs?case_id=${caseId}`
      );
      setDocs(res.data ?? []);
    } catch { toast.error('تعذّر تحميل الأرشيف'); }
    finally { setLoading(false); }
  }, [caseId]);

  useEffect(() => { fetchDocs(); }, [fetchDocs]);

  /* عند تغيير نوع الوثيقة، يُعيَّن العنوان تلقائياً لـ مقال/مذكرة */
  useEffect(() => {
    if (docType === 'مقال' || docType === 'مذكرة') setDocTitle(docType);
    else setDocTitle('');
  }, [docType]);

  const handleUpload = async () => {
    if (!file) { toast.error('اختر ملفاً أولاً'); return; }
    const finalTitle = docType !== 'أخرى' ? docType : docTitle.trim();
    if (!finalTitle) { toast.error('أدخل عنوان الوثيقة'); return; }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const upRes = await fetch('/api/uploads/case-docs', {
        method: 'POST',
        body: formData,
        credentials: 'include',
      });
      if (!upRes.ok) throw new Error('فشل رفع الملف');
      const { path: filePath } = await upRes.json();

      await apiPost('/api/crud/case-archive-docs', {
        case_id: caseId,
        title: finalTitle,
        doc_type: docType,
        file_path: filePath,
        original_name: file.name,
        mime_type: file.type || undefined,
      });

      toast.success('تمت إضافة الوثيقة للأرشيف');
      setUploadOpen(false);
      setFile(null);
      setDocType('مقال');
      setDocTitle('مقال');
      await fetchDocs();
    } catch (e: any) {
      toast.error(e.message || 'حدث خطأ أثناء الرفع');
    } finally { setUploading(false); }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiDelete(`/api/crud/case-archive-docs/${deleteTarget.id}`);
      toast.success('تم حذف الوثيقة');
      setDeleteTarget(null);
      await fetchDocs();
    } catch { toast.error('فشل حذف الوثيقة'); }
  };

  /* المعاينة */
  const openPreview = async (doc: ArchiveDoc) => {
    setPreviewDoc(doc);
    if (prevUrlRef.current) { URL.revokeObjectURL(prevUrlRef.current); prevUrlRef.current = null; }
    setPreviewUrl(null);

    if (isImage(doc.mime_type, doc.original_name)) {
      setPreviewUrl(`/api/uploads/${doc.file_path}`);
      return;
    }

    setPreviewLoading(true);
    try {
      let url: string;
      if (isPdf(doc.mime_type, doc.original_name)) {
        url = `/api/uploads/${doc.file_path}`;
      } else {
        const res = await fetch(
          `/api/crud/case-archive-docs/preview?path=${encodeURIComponent(doc.file_path)}`,
          { credentials: 'include' }
        );
        if (!res.ok) throw new Error('فشل تحميل المعاينة');
        const blob = await res.blob();
        url = URL.createObjectURL(blob);
        prevUrlRef.current = url;
      }
      setPreviewUrl(url);
    } catch (e: any) {
      toast.error(e.message || 'تعذّر فتح الملف');
      setPreviewDoc(null);
    } finally { setPreviewLoading(false); }
  };

  const closePreview = () => {
    setPreviewDoc(null);
    if (prevUrlRef.current) { URL.revokeObjectURL(prevUrlRef.current); prevUrlRef.current = null; }
    setPreviewUrl(null);
  };

  return (
    <>
      <Card>
        <CardHeader className="pb-3 flex flex-row items-center justify-between" dir="rtl">
          <CardTitle className="text-base flex items-center gap-2">
            <Archive className="h-4 w-4" />
            أرشيف الوثائق
            {docs.length > 0 && (
              <Badge variant="secondary" className="mr-1 h-4 px-1.5 text-[10px]">
                {docs.length}
              </Badge>
            )}
          </CardTitle>
          <Button size="sm" onClick={() => { setDocType('مقال'); setDocTitle('مقال'); setFile(null); setUploadOpen(true); }}>
            <Plus className="h-3.5 w-3.5 ml-1" /> إضافة وثيقة
          </Button>
        </CardHeader>
        <CardContent dir="rtl">
          {loading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : docs.length === 0 ? (
            <div className="text-center py-8 space-y-2">
              <Archive className="h-10 w-10 text-muted-foreground/30 mx-auto" />
              <p className="text-sm text-muted-foreground">لا توجد وثائق في الأرشيف بعد</p>
              <Button variant="outline" size="sm" onClick={() => { setDocType('مقال'); setDocTitle('مقال'); setFile(null); setUploadOpen(true); }}>
                <Upload className="h-3.5 w-3.5 ml-1" /> رفع وثيقة
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-border">
              {docs.map(doc => (
                <div key={doc.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                  <FileIcon mime={doc.mime_type} name={doc.original_name} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <Badge
                        variant="outline"
                        className={`text-[10px] px-1.5 py-0 ${TYPE_COLOR[doc.doc_type] || TYPE_COLOR['أخرى']}`}
                      >
                        {doc.doc_type}
                      </Badge>
                      <span className="text-sm font-medium truncate">{doc.title}</span>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-0.5 truncate">
                      {doc.original_name} · {format(new Date(doc.created_at), 'dd/MM/yyyy', { locale: ar })}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      title="معاينة"
                      onClick={() => openPreview(doc)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive hover:text-destructive"
                      title="حذف"
                      onClick={() => setDeleteTarget(doc)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* ────────── نافذة الرفع ────────── */}
      <Dialog open={uploadOpen} onOpenChange={(o) => { if (!uploading) setUploadOpen(o); }}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Upload className="h-4 w-4" /> إضافة وثيقة للأرشيف
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            {/* نوع الوثيقة */}
            <div className="space-y-1.5">
              <Label>نوع الوثيقة</Label>
              <Select value={docType} onValueChange={setDocType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {DOC_TYPES.map(t => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* العنوان — مرئي دائماً، للـ 'أخرى' يُكتب يدوياً */}
            <div className="space-y-1.5">
              <Label>
                العنوان
                {docType !== 'أخرى' && (
                  <span className="text-muted-foreground text-xs mr-1">(يُعيَّن تلقائياً)</span>
                )}
              </Label>
              <Input
                value={docTitle}
                onChange={e => setDocTitle(e.target.value)}
                placeholder={docType === 'أخرى' ? 'مثال: عقد إيجار، استدعاء شاهد…' : docType}
                readOnly={docType !== 'أخرى'}
                className={docType !== 'أخرى' ? 'bg-muted/50 cursor-default' : ''}
              />
            </div>

            {/* اختيار الملف */}
            <div className="space-y-1.5">
              <Label>الملف (PDF · Word · صورة)</Label>
              <div
                className="border-2 border-dashed border-border rounded-lg p-4 text-center cursor-pointer hover:border-primary/50 transition-colors"
                onClick={() => fileRef.current?.click()}
              >
                {file ? (
                  <div className="flex items-center justify-center gap-2 text-sm">
                    <FileText className="h-4 w-4 text-primary" />
                    <span className="font-medium truncate max-w-[200px]">{file.name}</span>
                    <button
                      className="text-muted-foreground hover:text-destructive"
                      onClick={e => { e.stopPropagation(); setFile(null); if (fileRef.current) fileRef.current.value = ''; }}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Upload className="h-6 w-6 text-muted-foreground/50 mx-auto" />
                    <p className="text-xs text-muted-foreground">اضغط لاختيار ملف أو اسحبه هنا</p>
                    <p className="text-[10px] text-muted-foreground/60">PDF · DOC · DOCX · JPG · PNG · …</p>
                  </div>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                className="hidden"
                accept=".pdf,.doc,.docx,.jpg,.jpeg,.png,.gif,.webp,.bmp"
                onChange={e => setFile(e.target.files?.[0] || null)}
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setUploadOpen(false)} disabled={uploading}>
              إلغاء
            </Button>
            <Button onClick={handleUpload} disabled={uploading || !file}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin ml-1" /> : <Upload className="h-4 w-4 ml-1" />}
              {uploading ? 'جارٍ الرفع…' : 'رفع وحفظ'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ────────── نافذة المعاينة ────────── */}
      <Dialog open={!!previewDoc} onOpenChange={(o) => { if (!o) closePreview(); }}>
        <DialogContent className="max-w-4xl w-full h-[90vh] flex flex-col p-0 gap-0" dir="rtl">
          <DialogHeader className="px-4 py-3 border-b shrink-0">
            <DialogTitle className="flex items-center gap-2 text-sm">
              <Eye className="h-4 w-4" />
              {previewDoc?.title}
              <span className="text-muted-foreground font-normal">— {previewDoc?.original_name}</span>
            </DialogTitle>
          </DialogHeader>
          <div className="flex-1 overflow-hidden bg-muted/30">
            {previewLoading ? (
              <div className="flex items-center justify-center h-full">
                <div className="text-center space-y-2">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground mx-auto" />
                  <p className="text-sm text-muted-foreground">جارٍ تحميل المعاينة…</p>
                </div>
              </div>
            ) : previewUrl && previewDoc ? (
              isImage(previewDoc.mime_type, previewDoc.original_name) ? (
                <div className="flex items-center justify-center h-full p-4">
                  <img
                    src={previewUrl}
                    alt={previewDoc.title}
                    className="max-h-full max-w-full object-contain rounded shadow"
                  />
                </div>
              ) : (
                <iframe
                  src={previewUrl}
                  className="w-full h-full border-0"
                  title={previewDoc?.title}
                />
              )
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {/* ────────── تأكيد الحذف ────────── */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => { if (!o) setDeleteTarget(null); }}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle>حذف الوثيقة</AlertDialogTitle>
            <AlertDialogDescription>
              هل تريد حذف <strong>«{deleteTarget?.title}»</strong> نهائياً؟ لا يمكن التراجع عن هذا الإجراء.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              حذف
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
