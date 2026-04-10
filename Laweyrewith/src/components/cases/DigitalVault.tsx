import { useState, useRef, useCallback, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  QrCode, Lock, FolderOpen,
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { VaultDocument } from '@shared/schema';

const VAULT_CATEGORIES = [
  'Général',
  'Contrats',
  'Documents officiels',
  'Correspondances',
  'Jugements et décisions',
  'Pièces d\'identité',
  'Documents financiers',
  'Rapports d\'expertise',
  'Autres',
];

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
  const [documents, setDocuments] = useState<VaultDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<VaultDocument | null>(null);
  const [detailDoc, setDetailDoc] = useState<VaultDocument | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Général');
  const [ocrText, setOcrText] = useState('');
  const [ocrRunning, setOcrRunning] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/cases/${caseId}/vault`);
      if (!res.ok) throw new Error('Échec du chargement');
      const data = await res.json();
      setDocuments(data.data || []);
    } catch {
      toast.error('Erreur lors du chargement des documents');
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  useEffect(() => {
    fetchDocuments();
  }, [fetchDocuments]);

  const runOCR = async (selectedFile: File) => {
    if (!selectedFile.type.startsWith('image/')) return;
    setOcrRunning(true);
    try {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker(['ara', 'fra', 'eng']);
      const { data: { text } } = await worker.recognize(selectedFile);
      await worker.terminate();
      setOcrText(text.trim());
      if (text.trim()) {
        toast.success('Texte extrait de l\'image avec succès');
      }
    } catch {
      toast.error('Impossible d\'extraire le texte de l\'image');
    } finally {
      setOcrRunning(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;

    const allowed = ['image/jpeg', 'image/png', 'application/pdf'];
    if (!allowed.includes(f.type)) {
      toast.error('Type de fichier non supporté. Acceptés : PDF, JPG, PNG');
      return;
    }
    if (f.size > 50 * 1024 * 1024) {
      toast.error('La taille du fichier dépasse 50 Mo');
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
    if (!file) { toast.error('Veuillez sélectionner un fichier'); return; }
    if (!title.trim()) { toast.error('Veuillez saisir un titre pour le document'); return; }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      formData.append('title', title.trim());
      formData.append('category', category);
      formData.append('ocr_text', ocrText);

      const res = await authFetch(`/api/cases/${caseId}/vault`, {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || 'Erreur lors de l\'importation');
      }

      toast.success('Document importé avec succès');
      setUploadOpen(false);
      resetForm();
      fetchDocuments();
    } catch (err: any) {
      toast.error(err.message || 'Erreur lors de l\'importation du document');
    } finally {
      setUploading(false);
    }
  };

  const resetForm = () => {
    setFile(null);
    setTitle('');
    setCategory('Général');
    setOcrText('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handlePreview = async (doc: VaultDocument) => {
    try {
      const filename = doc.file_path.replace('vault/', '');
      const res = await authFetch(`/api/vault/preview/${filename}`);
      if (!res.ok) throw new Error('Échec du téléchargement');
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      window.open(blobUrl, '_blank');
      setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
    } catch (err: any) {
      toast.error(err.message || 'Erreur lors de l\'aperçu du document');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const res = await authFetch(`/api/vault/${deleteTarget.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Échec de la suppression');
      toast.success('Document supprimé');
      setDeleteTarget(null);
      fetchDocuments();
    } catch (err: any) {
      toast.error(err.message || 'Erreur lors de la suppression du document');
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

  return (
    <div className="space-y-4" dir="ltr">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Lock className="h-4 w-4 text-foreground" />
          <span className="text-sm font-medium">Coffre-fort numérique</span>
          <Badge variant="outline" className="text-xs">{documents.length} document(s)</Badge>
        </div>
        <Button size="sm" onClick={() => { resetForm(); setUploadOpen(true); }} className="gap-1.5 bg-foreground text-background hover:bg-foreground/90">
          <Upload className="h-3.5 w-3.5" />
          Importer un document
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : documents.length === 0 ? (
        <div className="border-2 border-dashed border-border rounded-xl py-14 flex flex-col items-center gap-3 text-muted-foreground">
          <FolderOpen className="h-10 w-10 opacity-30" />
          <p className="text-sm">Aucun document dans le coffre-fort</p>
          <Button variant="outline" size="sm" onClick={() => { resetForm(); setUploadOpen(true); }} className="gap-1.5">
            <Upload className="h-3.5 w-3.5" />
            Importez votre premier document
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
                        Recherchable
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-0.5">
                    <span className="text-[11px] text-muted-foreground font-mono">{doc.security_id}</span>
                    <span className="text-[11px] text-muted-foreground">·</span>
                    <span className="text-[11px] text-muted-foreground">{formatBytes(doc.file_size)}</span>
                    <span className="text-[11px] text-muted-foreground">·</span>
                    <span className="text-[11px] text-muted-foreground">
                      {doc.created_at ? format(new Date(doc.created_at), 'dd MMM yyyy', { locale: fr }) : '—'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    title="Détails et QR"
                    onClick={() => setDetailDoc(doc)}
                  >
                    <QrCode className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-foreground"
                    title="Aperçu du document"
                    onClick={() => handlePreview(doc)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground hover:text-destructive"
                    title="Supprimer le document"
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
        <DialogContent className="sm:max-w-lg" dir="ltr">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock className="h-4 w-4" />
              Importer un document dans le coffre-fort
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
                      Extraction du texte (OCR) en cours...
                    </div>
                  )}
                  {ocrText && !ocrRunning && (
                    <div className="flex items-center justify-center gap-1 text-xs text-emerald-600 mt-1">
                      <Eye className="h-3 w-3" />
                      Texte extrait avec succès ({ocrText.length} caractères)
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload className="h-8 w-8 text-muted-foreground mx-auto" />
                  <p className="text-sm text-muted-foreground">Cliquez pour sélectionner un fichier</p>
                  <p className="text-xs text-muted-foreground">PDF, JPG, PNG · Maximum 50 Mo</p>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label>Titre du document <span className="text-destructive">*</span></Label>
              <Input
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Ex : Procuration, requête introductive..."
                dir="ltr"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Catégorie</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger dir="ltr">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir="ltr">
                  {VAULT_CATEGORIES.map(cat => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {ocrText && (
              <div className="rounded-lg border border-border bg-muted/30 p-3">
                <p className="text-xs font-medium text-foreground mb-1.5 flex items-center gap-1.5">
                  <Eye className="h-3.5 w-3.5" />
                  Texte extrait (utilisé pour la recherche)
                </p>
                <p className="text-xs text-muted-foreground leading-relaxed line-clamp-4 font-mono whitespace-pre-wrap">
                  {ocrText}
                </p>
              </div>
            )}

            <div className="flex items-start gap-2 rounded-lg bg-muted/50 p-3 border border-border">
              <Shield className="h-4 w-4 text-foreground shrink-0 mt-0.5" />
              <p className="text-xs text-muted-foreground">
                Un <strong>identifiant de sécurité unique (Security ID)</strong> et un <strong>QR Code</strong> seront générés automatiquement pour garantir l'authenticité de ce document.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setUploadOpen(false)} disabled={uploading}>
              Annuler
            </Button>
            <Button
              onClick={handleUpload}
              disabled={uploading || !file || !title.trim() || ocrRunning}
              className="bg-foreground text-background hover:bg-foreground/90 gap-1.5"
            >
              {uploading ? (
                <><Loader2 className="h-3.5 w-3.5 animate-spin" />Importation en cours...</>
              ) : (
                <><Upload className="h-3.5 w-3.5" />Importer le document</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!detailDoc} onOpenChange={v => { if (!v) { setDetailDoc(null); setPreviewUrl(null); } }}>
        <DialogContent className="sm:max-w-md" dir="ltr">
          {detailDoc && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base">
                  <QrCode className="h-4 w-4" />
                  Données de sécurité du document
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4">
                <div className="rounded-lg border border-border p-4 bg-background">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Titre</p>
                        <p className="text-sm font-medium truncate">{detailDoc.title}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Catégorie</p>
                        <p className="text-sm">{detailDoc.category}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Numéro du dossier</p>
                        <p className="text-sm font-mono">{caseNumber || '—'}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-muted-foreground uppercase tracking-wide">Date d'importation</p>
                        <p className="text-sm">
                          {detailDoc.created_at
                            ? format(new Date(detailDoc.created_at), 'dd MMMM yyyy', { locale: fr })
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
                      <p className="text-[9px] text-muted-foreground text-center">QR Code</p>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-border">
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wide mb-1">Code de sécurité</p>
                    <div className="flex items-center gap-2">
                      <Shield className="h-3.5 w-3.5 text-foreground shrink-0" />
                      <code className="text-sm font-mono font-bold tracking-widest text-foreground">
                        {detailDoc.security_id}
                      </code>
                    </div>
                  </div>
                </div>

                {detailDoc.ocr_text && (
                  <div className="rounded-lg border border-border p-3 bg-muted/30">
                    <p className="text-xs font-medium mb-1.5 flex items-center gap-1">
                      <Eye className="h-3.5 w-3.5" />
                      Texte extrait
                    </p>
                    <p className="text-xs text-muted-foreground leading-relaxed line-clamp-6 whitespace-pre-wrap font-mono">
                      {detailDoc.ocr_text}
                    </p>
                  </div>
                )}
              </div>

              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setDetailDoc(null)}>Fermer</Button>
                <Button
                  className="bg-foreground text-background hover:bg-foreground/90 gap-1.5"
                  onClick={() => handlePreview(detailDoc)}
                >
                  <Eye className="h-3.5 w-3.5" />
                  Aperçu du document
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={v => { if (!v) setDeleteTarget(null); }}>
        <AlertDialogContent dir="ltr">
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer le document</AlertDialogTitle>
            <AlertDialogDescription>
              Êtes-vous sûr de vouloir supprimer « <strong>{deleteTarget?.title}</strong> » ? Cette action est irréversible.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
