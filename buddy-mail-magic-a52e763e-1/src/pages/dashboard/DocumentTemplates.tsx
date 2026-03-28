import { useState, useEffect, useRef, useCallback } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import {
  FileText, Search, Download, Loader2, Save, Eye,
  Sparkles, ArrowRight, Plus, X, Stamp, BookOpen,
  Edit2, Trash2, Copy, FileDown, Check, Settings2,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import { BUILT_IN_TEMPLATES, TEMPLATE_CATEGORIES, type LegalTemplate } from '@/lib/legal-templates';
import { autofillTemplate, countFilledFields } from '@/lib/template-autofill';

interface ClientInfo {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  cin: string | null;
}

interface CaseFile {
  id: string;
  case_number: string;
  title: string;
  client_id: string | null;
  case_type: string | null;
  court: string | null;
  court_level: string;
  opposing_party: string | null;
  opposing_party_address: string | null;
  status: string;
  description: string | null;
  mahakim_judge: string | null;
}

interface Letterhead {
  id: string;
  lawyer_name: string;
  template_path: string | null;
  header_data: unknown;
}

interface CustomTemplate {
  id: string;
  name: string;
  category: string;
  description: string | null;
  content: string;
  court_required: boolean;
  case_number_required: boolean;
  is_builtin: boolean;
}

type ViewState = 'library' | 'select' | 'editor' | 'manage';

const DocumentTemplates = () => {
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [view, setView] = useState<ViewState>('library');
  const [loading, setLoading] = useState(true);

  const [clients, setClients] = useState<ClientInfo[]>([]);
  const [cases, setCases] = useState<CaseFile[]>([]);
  const [letterheads, setLetterheads] = useState<Letterhead[]>([]);
  const [customTemplates, setCustomTemplates] = useState<CustomTemplate[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('الكل');

  const [selectedTemplate, setSelectedTemplate] = useState<LegalTemplate | null>(null);
  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedCaseId, setSelectedCaseId] = useState('');
  const [selectedLetterheadId, setSelectedLetterheadId] = useState('');

  const [editorContent, setEditorContent] = useState('');
  const [editorTitle, setEditorTitle] = useState('');
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);

  const [manageDialogOpen, setManageDialogOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<CustomTemplate | null>(null);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [newTemplateCategory, setNewTemplateCategory] = useState('مذكرات');
  const [newTemplateDescription, setNewTemplateDescription] = useState('');
  const [newTemplateContent, setNewTemplateContent] = useState('');
  const [newTemplateCourtRequired, setNewTemplateCourtRequired] = useState(false);
  const [newTemplateCaseNumberRequired, setNewTemplateCaseNumberRequired] = useState(false);

  const editorRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      const [clientsRes, casesRes, lhRes] = await Promise.all([
        supabase.from('clients').select('id, full_name, email, phone, address, cin'),
        supabase.from('cases').select('id, case_number, title, client_id, case_type, court, court_level, opposing_party, opposing_party_address, status, description, mahakim_judge').order('created_at', { ascending: false }),
        (supabase.from('letterheads') as any).select('id, lawyer_name, template_path, header_data'),
      ]);
      if (clientsRes.data) setClients(clientsRes.data as ClientInfo[]);
      if (casesRes.data) setCases(casesRes.data as CaseFile[]);
      if (lhRes?.data) setLetterheads(lhRes.data as Letterhead[]);

      try {
        const ctRes = await (supabase.from('document_templates') as any).select('*').eq('user_id', user.id).order('created_at', { ascending: false });
        if (!ctRes.error && ctRes.data) setCustomTemplates(ctRes.data as CustomTemplate[]);
      } catch {
      }

      setLoading(false);
    };
    load();
  }, [user]);

  useEffect(() => {
    const caseId = searchParams.get('case');
    const clientId = searchParams.get('client');
    if (caseId) setSelectedCaseId(caseId);
    if (clientId) setSelectedClientId(clientId);
  }, [searchParams]);

  const selectedClient = clients.find(c => c.id === selectedClientId) || null;
  const selectedCase = cases.find(c => c.id === selectedCaseId) || null;
  const selectedLetterhead = letterheads.find(lh => lh.id === selectedLetterheadId) || null;

  const clientCases = selectedClientId ? cases.filter(c => c.client_id === selectedClientId) : cases;

  const allTemplates: LegalTemplate[] = [
    ...BUILT_IN_TEMPLATES,
    ...customTemplates.map(ct => ({
      id: ct.id,
      name: ct.name,
      category: ct.category as LegalTemplate['category'],
      icon: '📄',
      description: ct.description || '',
      placeholders: [],
      content: ct.content,
      courtRequired: ct.court_required,
      caseNumberRequired: ct.case_number_required,
    })),
  ];

  const filteredTemplates = allTemplates.filter(t => {
    const matchesCategory = activeCategory === 'الكل' || t.category === activeCategory;
    const matchesSearch = !searchQuery.trim() ||
      t.name.includes(searchQuery) ||
      t.description.includes(searchQuery);
    return matchesCategory && matchesSearch;
  });

  const selectTemplate = (template: LegalTemplate) => {
    setSelectedTemplate(template);
    setView('select');
  };

  const fillAndEdit = () => {
    if (!selectedTemplate) return;

    const data = {
      clientName: selectedClient?.full_name,
      clientAddress: selectedClient?.address || undefined,
      clientCin: selectedClient?.cin || undefined,
      clientPhone: selectedClient?.phone || undefined,
      clientEmail: selectedClient?.email || undefined,
      opposingParty: selectedCase?.opposing_party || undefined,
      opposingAddress: selectedCase?.opposing_party_address || undefined,
      court: selectedCase?.court || undefined,
      caseNumber: selectedCase?.case_number || undefined,
      caseType: selectedCase?.case_type || undefined,
      caseSubject: selectedCase?.description || undefined,
      judgeName: selectedCase?.mahakim_judge || undefined,
      lawyerName: selectedLetterhead?.lawyer_name || undefined,
    };

    const filled = autofillTemplate(selectedTemplate.content, data);
    setEditorContent(filled);
    setEditorTitle(`${selectedTemplate.name} - ${selectedClient?.full_name || 'مستند'}`);
    setView('editor');
  };

  const enhanceWithAI = useCallback(async () => {
    if (!editorContent.trim() || isEnhancing) return;
    setIsEnhancing(true);

    try {
      let resp: Response | null = null;

      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const token = sessionData.session?.access_token;
        if (token) {
          const ragResp = await fetch("/api/rag/generate-doc", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              messages: [
                {
                  role: 'user',
                  content: `أعد صياغة المستند القانوني التالي بأسلوب قانوني مغربي محترف واحترافي. حافظ على جميع البيانات والأسماء والأرقام كما هي. لا تغير المعلومات الفعلية. فقط حسّن الأسلوب واللغة القانونية. أعد النص المحسن فقط بدون أي شرح أو تعليق:\n\n${editorContent}`,
                },
              ],
              threadContext: {
                clientName: selectedClient?.full_name || '',
                opposingParty: selectedCase?.opposing_party || '',
                court: selectedCase?.court || '',
                caseNumber: selectedCase?.case_number || '',
              },
              query: 'تحسين المستند',
            }),
          });
          if (ragResp.ok) resp = ragResp;
        }
      } catch { }

      if (!resp) {
        resp = await fetch(
          `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-legal-doc`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY}`,
            },
            body: JSON.stringify({
              messages: [
                {
                  role: 'user',
                  content: `أعد صياغة المستند القانوني التالي بأسلوب قانوني مغربي محترف واحترافي. حافظ على جميع البيانات والأسماء والأرقام كما هي. لا تغير المعلومات الفعلية. فقط حسّن الأسلوب واللغة القانونية. أعد النص المحسن فقط بدون أي شرح أو تعليق:\n\n${editorContent}`,
                },
              ],
              threadContext: {
                clientName: selectedClient?.full_name || '',
                opposingParty: selectedCase?.opposing_party || '',
                court: selectedCase?.court || '',
                caseNumber: selectedCase?.case_number || '',
              },
            }),
          }
        );
      }

      if (!resp || !resp.ok) throw new Error('خطأ في خدمة الذكاء الاصطناعي');

      const reader = resp.body?.getReader();
      if (!reader) throw new Error('No stream');
      const decoder = new TextDecoder();
      let buffer = '';
      let enhancedText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let idx: number;
        while ((idx = buffer.indexOf('\n')) !== -1) {
          let line = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 1);
          if (line.endsWith('\r')) line = line.slice(0, -1);
          if (!line.startsWith('data: ')) continue;
          const json = line.slice(6).trim();
          if (json === '[DONE]') break;
          try {
            const parsed = JSON.parse(json);
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) enhancedText += content;
          } catch { }
        }
      }

      if (enhancedText.trim()) {
        setEditorContent(enhancedText.trim());
        toast({ title: 'تم تحسين المستند بالذكاء الاصطناعي', variant: 'success' });
      }
    } catch (e: unknown) {
      toast({ title: 'خطأ في التحسين', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setIsEnhancing(false);
    }
  }, [editorContent, isEnhancing, selectedClient, selectedCase, toast]);

  const saveDocument = async () => {
    if (!user || !editorContent.trim()) return;
    setIsSaving(true);
    try {
      const { data, error } = await supabase.from('generated_documents').insert({
        user_id: user.id,
        client_id: selectedClient?.id || null,
        case_id: selectedCase?.id || null,
        doc_type: selectedTemplate?.name || 'مستند قانوني',
        title: editorTitle || selectedTemplate?.name || 'مستند قانوني',
        content: editorContent,
        court: selectedCase?.court || null,
        case_number: selectedCase?.case_number || null,
        opposing_party: selectedCase?.opposing_party || null,
        client_name: selectedClient?.full_name || null,
        status: 'final',
        thread_id: selectedCase?.id || null,
        metadata: { source: 'template', template_id: selectedTemplate?.id },
      } as unknown).select().single();
      if (error) throw error;
      toast({ title: 'تم حفظ المستند بنجاح', variant: 'success' });
    } catch (e: unknown) {
      toast({ title: 'خطأ', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setIsSaving(false);
    }
  };

  const exportWord = async () => {
    if (!editorContent.trim()) return;
    setIsExporting(true);

    try {
      const lh = selectedLetterhead;

      if (lh?.template_path) {
        const { data: fileData, error: dlErr } = await supabase.storage
          .from('letterhead-templates')
          .download(lh.template_path);
        if (dlErr || !fileData) throw dlErr || new Error('تعذر تحميل القالب');

        const ext = lh.template_path.split('.').pop()?.toLowerCase();
        if (ext === 'docx') {
          const { injectIntoTemplate } = await import('@/lib/docx-template-engine');
          const blob = await injectIntoTemplate(fileData, {
            content: editorContent,
            clientName: selectedClient?.full_name || '',
            clientAddress: selectedClient?.address || '',
            caseName: editorTitle,
            court: selectedCase?.court || '',
            caseNumber: selectedCase?.case_number || '',
            lawyerName: lh.lawyer_name,
            opposingParty: selectedCase?.opposing_party || '',
            opposingPartyAddress: selectedCase?.opposing_party_address || '',
          });
          saveAs(blob, `${editorTitle}_${new Date().toISOString().slice(0, 10)}.docx`);
          toast({ title: 'تم تصدير المستند بصيغة Word', variant: 'success' });
          return;
        }
      }

      if (lh) {
        const headerData = lh.header_data as unknown;
        const hasStoredStructure = headerData && (headerData as Record<string, unknown>).version;
        if (hasStoredStructure) {
          const { buildHeader: buildLhHeader, buildFooter: buildLhFooter, getPageMargins: getLhMargins, getDefaultFont: getLhFont } = await import('@/lib/reconstruct-letterhead');
          const { Document, Packer, Paragraph, TextRun, AlignmentType } = await import('docx');
          const defaultFont = getLhFont(headerData);
          const contentParagraphs = editorContent.split('\n').filter(Boolean).map(line =>
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              bidirectional: true,
              spacing: { before: 80, after: 80, line: 360 },
              children: [
                new TextRun({
                  text: line.trim(),
                  font: defaultFont.font,
                  size: defaultFont.size,
                  rightToLeft: true,
                }),
              ],
            })
          );
          const margins = getLhMargins(headerData) || { top: 1134, bottom: 1134, left: 1134, right: 1134 };
          const sectionProps: Record<string, unknown> = {
            children: contentParagraphs,
            properties: { page: { margin: margins, size: { width: 11906, height: 16838 } } },
            headers: { default: buildLhHeader(headerData) },
          };
          const hd = headerData as Record<string, unknown>;
          if ((hd.footerParagraphs as unknown[])?.length > 0) {
            sectionProps.footers = { default: buildLhFooter(headerData) };
          }
          const doc = new Document({ sections: [sectionProps as unknown] });
          const blob = await Packer.toBlob(doc);
          saveAs(blob, `${editorTitle}_${new Date().toISOString().slice(0, 10)}.docx`);
          toast({ title: 'تم تصدير المستند بصيغة Word', variant: 'success' });
          return;
        }
      }

      const { Document, Packer, Paragraph, TextRun, AlignmentType } = await import('docx');
      const contentParagraphs = editorContent.split('\n').filter(Boolean).map(line =>
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          bidirectional: true,
          spacing: { before: 80, after: 80, line: 360 },
          children: [
            new TextRun({
              text: line.trim(),
              font: 'Traditional Arabic',
              size: 28,
              rightToLeft: true,
            }),
          ],
        })
      );
      const doc = new Document({
        sections: [{ children: contentParagraphs }],
      });
      const blob = await Packer.toBlob(doc);
      saveAs(blob, `${editorTitle}_${new Date().toISOString().slice(0, 10)}.docx`);
      toast({ title: 'تم تصدير المستند بصيغة Word', variant: 'success' });
    } catch (e: unknown) {
      toast({ title: 'خطأ في التصدير', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setIsExporting(false);
    }
  };

  const exportPDF = async () => {
    if (!editorContent.trim()) return;
    setIsExporting(true);
    try {
      const { generateLegalDocPDF } = await import('@/lib/generate-legal-pdf');
      const lh = selectedLetterhead;
      const lhData = lh ? {
        lawyerName: lh.lawyer_name,
        ...(lh.header_data as Record<string, unknown> || {}),
      } : undefined;

      const blob = await generateLegalDocPDF({
        title: editorTitle,
        content: editorContent,
        date: new Date().toLocaleDateString('ar-MA', { year: 'numeric', month: 'long', day: 'numeric' }),
        lawyerName: lh?.lawyer_name || '',
        letterhead: lhData as unknown,
      });
      saveAs(blob, `${editorTitle}_${new Date().toISOString().slice(0, 10)}.pdf`);
      toast({ title: 'تم تصدير المستند بصيغة PDF', variant: 'success' });
    } catch (e: unknown) {
      toast({ title: 'خطأ في تصدير PDF', description: (e as Error).message, variant: 'destructive' });
    } finally {
      setIsExporting(false);
    }
  };

  const saveCustomTemplate = async () => {
    if (!user || !newTemplateName.trim() || !newTemplateContent.trim()) return;
    try {
      const payload = {
        user_id: user.id,
        name: newTemplateName.trim(),
        category: newTemplateCategory,
        description: newTemplateDescription.trim() || null,
        content: newTemplateContent,
        court_required: newTemplateCourtRequired,
        case_number_required: newTemplateCaseNumberRequired,
        is_builtin: false,
      };

      if (editingTemplate) {
        const { error } = await (supabase.from('document_templates') as any).update(payload).eq('id', editingTemplate.id);
        if (error) throw error;
        setCustomTemplates(prev => prev.map(t => t.id === editingTemplate.id ? { ...t, ...payload } as CustomTemplate : t));
        toast({ title: 'تم تعديل القالب', variant: 'success' });
      } else {
        const { data, error } = await (supabase.from('document_templates') as any).insert(payload).select().single();
        if (error) throw error;
        if (data) setCustomTemplates(prev => [data as CustomTemplate, ...prev]);
        toast({ title: 'تم إنشاء القالب الجديد', variant: 'success' });
      }
      resetTemplateForm();
    } catch (e: unknown) {
      toast({ title: 'خطأ', description: (e as Error).message, variant: 'destructive' });
    }
  };

  const deleteCustomTemplate = async (id: string) => {
    try {
      const { error } = await (supabase.from('document_templates') as any).delete().eq('id', id);
      if (error) throw error;
      setCustomTemplates(prev => prev.filter(t => t.id !== id));
      toast({ title: 'تم حذف القالب', variant: 'success' });
    } catch (e: unknown) {
      toast({ title: 'خطأ', description: (e as Error).message, variant: 'destructive' });
    }
  };

  const startEditTemplate = (t: CustomTemplate) => {
    setEditingTemplate(t);
    setNewTemplateName(t.name);
    setNewTemplateCategory(t.category);
    setNewTemplateDescription(t.description || '');
    setNewTemplateContent(t.content);
    setNewTemplateCourtRequired(t.court_required);
    setNewTemplateCaseNumberRequired(t.case_number_required);
    setManageDialogOpen(true);
  };

  const resetTemplateForm = () => {
    setEditingTemplate(null);
    setNewTemplateName('');
    setNewTemplateCategory('مذكرات');
    setNewTemplateDescription('');
    setNewTemplateContent('');
    setNewTemplateCourtRequired(false);
    setNewTemplateCaseNumberRequired(false);
    setManageDialogOpen(false);
  };

  const saveAsTemplate = () => {
    setNewTemplateName(editorTitle || selectedTemplate?.name || '');
    setNewTemplateContent(editorContent);
    setNewTemplateCategory(selectedTemplate?.category || 'أخرى');
    setNewTemplateDescription(selectedTemplate?.description || '');
    setManageDialogOpen(true);
  };

  const goBack = () => {
    if (view === 'editor') setView('select');
    else if (view === 'select') {
      setSelectedTemplate(null);
      setView('library');
    } else {
      setView('library');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[60vh]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {view === 'library' && (
        <>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
                <BookOpen className="h-5 w-5 text-primary" />
                قوالب المستندات
              </h1>
              <p className="text-muted-foreground text-xs mt-1">اختر قالباً جاهزاً وعبئه تلقائياً من بيانات الملف</p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setView('manage')} className="gap-1.5">
                <Settings2 className="h-4 w-4" /> إدارة القوالب
              </Button>
              <Button size="sm" onClick={() => { resetTemplateForm(); setManageDialogOpen(true); }} className="gap-1.5">
                <Plus className="h-4 w-4" /> قالب جديد
              </Button>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="ابحث في القوالب..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pr-9 text-sm h-9"
              />
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {TEMPLATE_CATEGORIES.map(cat => (
                <button
                  key={cat.id}
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                    activeCategory === cat.id
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground hover:bg-accent'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filteredTemplates.map(template => (
              <Card
                key={template.id}
                className="cursor-pointer hover:border-primary/40 hover:shadow-md transition-all group"
                onClick={() => selectTemplate(template)}
              >
                <CardContent className="p-4">
                  <div className="flex items-start gap-3">
                    <span className="text-2xl">{template.icon}</span>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors">
                        {template.name}
                      </h3>
                      <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                        {template.description}
                      </p>
                      <div className="flex items-center gap-1.5 mt-2">
                        <Badge variant="secondary" className="text-[10px] h-5">{template.category}</Badge>
                        {template.courtRequired && (
                          <Badge variant="outline" className="text-[10px] h-5">يتطلب محكمة</Badge>
                        )}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
            {filteredTemplates.length === 0 && (
              <div className="col-span-full text-center py-12 text-muted-foreground">
                <FileText className="h-10 w-10 mx-auto mb-3 opacity-40" />
                <p className="text-sm">لا توجد قوالب مطابقة</p>
              </div>
            )}
          </div>
        </>
      )}

      {view === 'select' && selectedTemplate && (
        <>
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={goBack}>
              <ArrowRight className="h-4 w-4" />
            </Button>
            <div>
              <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                <span className="text-xl">{selectedTemplate.icon}</span>
                {selectedTemplate.name}
              </h2>
              <p className="text-xs text-muted-foreground">{selectedTemplate.description}</p>
            </div>
          </div>

          <Card>
            <CardContent className="p-4 space-y-4">
              <h3 className="text-sm font-bold text-foreground">اختر الموكل والملف لملء البيانات تلقائياً</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground">الموكل</label>
                  <Select value={selectedClientId} onValueChange={v => { setSelectedClientId(v); setSelectedCaseId(''); }}>
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue placeholder="اختر الموكل" />
                    </SelectTrigger>
                    <SelectContent>
                      {clients.map(c => (
                        <SelectItem key={c.id} value={c.id}>{c.full_name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label className="text-xs font-medium text-foreground">الملف (اختياري)</label>
                  <Select value={selectedCaseId} onValueChange={setSelectedCaseId}>
                    <SelectTrigger className="h-9 text-sm">
                      <SelectValue placeholder="اختر الملف" />
                    </SelectTrigger>
                    <SelectContent>
                      {clientCases.map(c => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.title} {c.case_number ? `(${c.case_number})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-medium text-foreground">الترويسة (اختياري)</label>
                <Select value={selectedLetterheadId} onValueChange={setSelectedLetterheadId}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue placeholder="اختر ترويسة المكتب" />
                  </SelectTrigger>
                  <SelectContent>
                    {letterheads.map(lh => (
                      <SelectItem key={lh.id} value={lh.id}>{lh.lawyer_name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {selectedClient && (
                <div className="bg-muted/50 rounded-lg p-3 space-y-1">
                  <p className="text-xs font-semibold text-foreground">البيانات التي ستُملأ تلقائياً:</p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                    <span>الموكل: {selectedClient.full_name}</span>
                    {selectedClient.cin && <span>البطاقة: {selectedClient.cin}</span>}
                    {selectedClient.address && <span>العنوان: {selectedClient.address}</span>}
                    {selectedClient.phone && <span>الهاتف: {selectedClient.phone}</span>}
                    {selectedCase?.opposing_party && <span>الخصم: {selectedCase.opposing_party}</span>}
                    {selectedCase?.court && <span>المحكمة: {selectedCase.court}</span>}
                    {selectedCase?.case_number && <span>رقم الملف: {selectedCase.case_number}</span>}
                    {selectedLetterhead && <span>المحامي: {selectedLetterhead.lawyer_name}</span>}
                  </div>
                </div>
              )}

              {selectedTemplate.courtRequired && !selectedCase?.court && selectedCaseId && (
                <p className="text-xs text-destructive">⚠ هذا القالب يتطلب ملفاً مرتبطاً بمحكمة</p>
              )}
              {selectedTemplate.caseNumberRequired && !selectedCase?.case_number && selectedCaseId && (
                <p className="text-xs text-destructive">⚠ هذا القالب يتطلب ملفاً يحتوي على رقم القضية</p>
              )}

              <Button
                onClick={fillAndEdit}
                className="w-full gap-2"
                disabled={
                  (!selectedClientId && !selectedCaseId) ||
                  (selectedTemplate.courtRequired && !selectedCase?.court) ||
                  (selectedTemplate.caseNumberRequired && !selectedCase?.case_number)
                }
              >
                <Sparkles className="h-4 w-4" /> ملء تلقائي وتحرير المستند
              </Button>

              <Button
                variant="outline"
                onClick={() => {
                  setEditorContent(selectedTemplate.content);
                  setEditorTitle(selectedTemplate.name);
                  setView('editor');
                }}
                className="w-full gap-2 text-xs"
              >
                <Edit2 className="h-3.5 w-3.5" /> فتح القالب بدون ملء تلقائي
              </Button>
            </CardContent>
          </Card>
        </>
      )}

      {view === 'editor' && (
        <>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="sm" onClick={goBack}>
                <ArrowRight className="h-4 w-4" />
              </Button>
              <div>
                <Input
                  value={editorTitle}
                  onChange={e => setEditorTitle(e.target.value)}
                  className="text-lg font-bold border-0 p-0 h-auto focus-visible:ring-0 bg-transparent"
                  placeholder="عنوان المستند"
                />
              </div>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <Button
                variant="outline"
                size="sm"
                onClick={enhanceWithAI}
                disabled={isEnhancing}
                className="gap-1.5"
              >
                {isEnhancing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                تحسين بالذكاء الاصطناعي
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={saveAsTemplate}
                className="gap-1.5"
              >
                <Copy className="h-3.5 w-3.5" /> حفظ كقالب
              </Button>
              <Separator orientation="vertical" className="h-6" />
              <Button
                variant="outline"
                size="sm"
                onClick={saveDocument}
                disabled={isSaving}
                className="gap-1.5"
              >
                {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                حفظ
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={exportWord}
                disabled={isExporting}
                className="gap-1.5"
              >
                {isExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
                Word
              </Button>
              <Button
                size="sm"
                onClick={exportPDF}
                disabled={isExporting}
                className="gap-1.5"
              >
                {isExporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                PDF
              </Button>
            </div>
          </div>

          {selectedTemplate && (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              {(() => {
                const stats = countFilledFields(selectedTemplate.content, editorContent);
                return (
                  <>
                    <Badge variant="secondary" className="text-[10px]">
                      {stats.filled}/{stats.total} حقول مملوءة
                    </Badge>
                    {selectedClient && <span>الموكل: {selectedClient.full_name}</span>}
                    {selectedCase && <span>• الملف: {selectedCase.title}</span>}
                  </>
                );
              })()}
            </div>
          )}

          <Card className="flex-1">
            <CardContent className="p-0">
              <div className="flex border-b border-border">
                <button
                  onClick={() => setPreviewMode(false)}
                  className={`px-4 py-2 text-sm font-medium transition-colors ${
                    !previewMode ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Edit2 className="h-3.5 w-3.5 inline ml-1.5" /> تحرير
                </button>
                <button
                  onClick={() => setPreviewMode(true)}
                  className={`px-4 py-2 text-sm font-medium transition-colors ${
                    previewMode ? 'text-primary border-b-2 border-primary' : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5 inline ml-1.5" /> معاينة
                </button>
              </div>

              {!previewMode ? (
                <Textarea
                  ref={editorRef}
                  value={editorContent}
                  onChange={e => setEditorContent(e.target.value)}
                  className="min-h-[60vh] border-0 rounded-none focus-visible:ring-0 text-sm leading-relaxed resize-none font-[IBM_Plex_Sans_Arabic] p-6"
                  dir="rtl"
                  placeholder="محتوى المستند..."
                />
              ) : (
                <ScrollArea className="h-[60vh]">
                  <div className="p-6 max-w-3xl mx-auto" dir="rtl">
                    {editorContent.split('\n').map((line, i) => {
                      const trimmed = line.trim();
                      if (!trimmed) return <div key={i} className="h-3" />;
                      const isBismillah = trimmed.startsWith('بسم الله');
                      const isSectionTitle = /^(الوقائع|في الشكل|في الموضوع|بناءً عليه|لهذه الأسباب|المناقشة|الأساس القانوني|الطلبات|أسباب|وسائل|ملتمسات|التعقيب|الوسيلة|التكييف|الأدلة|أولاً|ثانياً|ثالثاً)/.test(trimmed);
                      const isHeading = /^(إلى السيد|الموضوع:|ملف عدد:)/.test(trimmed);
                      const isVersus = trimmed === 'ضـــد' || trimmed === 'ضد';
                      const isSignature = /^(وتفضلوا|عن الموكل|الإمضاء|الأستاذ|الموكل)/.test(trimmed);
                      const isUnfilled = trimmed.includes('[...]');

                      let cls = 'text-sm text-foreground leading-relaxed mb-1';
                      if (isBismillah) cls = 'text-lg font-bold text-center text-foreground mb-4';
                      else if (isSectionTitle) cls = 'text-sm font-bold text-primary mt-4 mb-2 underline underline-offset-4';
                      else if (isHeading) cls = 'text-sm font-bold text-foreground mb-1';
                      else if (isVersus) cls = 'text-base font-bold text-center text-foreground my-3';
                      else if (isSignature) cls = 'text-sm text-center text-foreground mt-4';

                      return (
                        <p key={i} className={cls}>
                          {isUnfilled ? (
                            <>
                              {trimmed.split(/(\[\.{3}\])/).map((part, j) =>
                                part === '[...]' ? (
                                  <span key={j} className="bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 px-1 rounded text-xs font-medium">[...]</span>
                                ) : part
                              )}
                            </>
                          ) : trimmed}
                        </p>
                      );
                    })}
                  </div>
                </ScrollArea>
              )}
            </CardContent>
          </Card>
        </>
      )}

      {view === 'manage' && (
        <>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="sm" onClick={() => setView('library')}>
                <ArrowRight className="h-4 w-4" />
              </Button>
              <div>
                <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                  <Settings2 className="h-5 w-5 text-primary" />
                  إدارة القوالب
                </h2>
                <p className="text-xs text-muted-foreground">إنشاء وتعديل وحذف القوالب المخصصة</p>
              </div>
            </div>
            <Button size="sm" onClick={() => { resetTemplateForm(); setManageDialogOpen(true); }} className="gap-1.5">
              <Plus className="h-4 w-4" /> قالب جديد
            </Button>
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-bold text-muted-foreground">القوالب المدمجة ({BUILT_IN_TEMPLATES.length})</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {BUILT_IN_TEMPLATES.map(t => (
                <Card key={t.id} className="opacity-70">
                  <CardContent className="p-3">
                    <div className="flex items-center gap-2">
                      <span>{t.icon}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">{t.name}</p>
                        <p className="text-xs text-muted-foreground">{t.category} • مدمج</p>
                      </div>
                      <Badge variant="secondary" className="text-[10px] shrink-0">مدمج</Badge>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </div>

          {customTemplates.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-sm font-bold text-muted-foreground">القوالب المخصصة ({customTemplates.length})</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {customTemplates.map(t => (
                  <Card key={t.id}>
                    <CardContent className="p-3">
                      <div className="flex items-center gap-2">
                        <span>📄</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{t.name}</p>
                          <p className="text-xs text-muted-foreground">{t.category}</p>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={() => startEditTemplate(t)}>
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="ghost" className="h-7 w-7 p-0 text-destructive" onClick={() => deleteCustomTemplate(t.id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      <Dialog open={manageDialogOpen} onOpenChange={setManageDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingTemplate ? 'تعديل القالب' : 'قالب جديد'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <label className="text-xs font-medium">اسم القالب *</label>
                <Input
                  value={newTemplateName}
                  onChange={e => setNewTemplateName(e.target.value)}
                  placeholder="مثال: مذكرة جوابية مدنية"
                  className="text-sm"
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-medium">التصنيف *</label>
                <Select value={newTemplateCategory} onValueChange={setNewTemplateCategory}>
                  <SelectTrigger className="text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TEMPLATE_CATEGORIES.filter(c => c.id !== 'الكل').map(c => (
                      <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium">الوصف</label>
              <Input
                value={newTemplateDescription}
                onChange={e => setNewTemplateDescription(e.target.value)}
                placeholder="وصف مختصر للقالب"
                className="text-sm"
              />
            </div>
            <div className="space-y-2">
              <label className="text-xs font-medium">محتوى القالب *</label>
              <p className="text-[10px] text-muted-foreground">
                {'استخدم المتغيرات التالية: {{CLIENT_NAME}} {{CLIENT_ADDRESS}} {{CLIENT_CIN}} {{OPPOSING_PARTY}} {{COURT}} {{CASE_NUMBER}} {{LAWYER_NAME}} {{DATE}}'}
              </p>
              <Textarea
                value={newTemplateContent}
                onChange={e => setNewTemplateContent(e.target.value)}
                placeholder="اكتب محتوى القالب هنا مع المتغيرات..."
                className="min-h-[300px] text-sm leading-relaxed"
                dir="rtl"
              />
            </div>
            <div className="flex gap-4">
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={newTemplateCourtRequired}
                  onChange={e => setNewTemplateCourtRequired(e.target.checked)}
                  className="rounded"
                />
                يتطلب محكمة
              </label>
              <label className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={newTemplateCaseNumberRequired}
                  onChange={e => setNewTemplateCaseNumberRequired(e.target.checked)}
                  className="rounded"
                />
                يتطلب رقم ملف
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={resetTemplateForm}>إلغاء</Button>
            <Button onClick={saveCustomTemplate} disabled={!newTemplateName.trim() || !newTemplateContent.trim()}>
              {editingTemplate ? 'تعديل' : 'إنشاء'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default DocumentTemplates;
