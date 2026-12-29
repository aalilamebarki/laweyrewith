/**
 * CaseRequestsTab — تبويب الطلبات القانونية
 * يولد ملفات Word لـ 11 نوعا من الطلبات القانونية لدى المحامين المغاربة
 */
import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor } from "@/components/ui/RichTextEditor";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  FileDown, Scale, Bell, Gavel, BookLock, Clock, Copy,
  Loader2, ChevronLeft, FileText, Eye, Printer,
  ShieldCheck, ShieldX, FileSearch, FolderSearch, FolderUp,
  FilePlus2, Trash2, Plus,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import { useLetterheadOptions } from "@/hooks/useInvoices";
import { useLanguage } from '@/context/LanguageContext';
import { storageFrom } from "@/lib/storageClient";
import { generateRequestHtml, type RequestHtmlData } from "@/lib/generate-request-html";
import { displayCaseNumber } from "@/lib/formatters";
import type { CustomRequestTemplate } from "../../../shared/schema";

// ── Types ────────────────────────────────────────────────────────────────────

type RequestType =
  | "register_prosecution"
  | "notify_judgment"
  | "execute_judgment"
  | "provisional_registration"
  | "additional_time"
  | "copy_judgment"
  | "cert_no_appeal_opposition"
  | "cert_no_appeal_cassation"
  | "cert_judgment_ruling"
  | "cert_case_status"
  | "cert_appeals_status"
  | "custom_request";

interface PrefillData {
  caseNumber: string;
  caseType: string;
  court: string;
  city: string;
  judge: string;
  nextSessionDate: string;
  nextSessionRoom: string;
  lastJudgmentDate: string;
  lastJudgmentText: string;
  lastJudgmentNumber: string;
  clientName: string;
  clientRole: string;
  clientAddress: string;
  opponents: { name: string; role: string; address: string }[];
  lawyerName: string;
  lawyerBarNameAr?: string;
  lawyerAddress?: string;
  lawyerEmail?: string;
  lawyerPhone?: string;
  lawyerFax?: string;
  internalRef?: string;
  todayDate: string;
}

interface ExtraField {
  key: string;
  label: string;
  type: "text" | "date" | "textarea" | "checkbox-group";
  placeholder?: string;
  options?: { key: string; label: string }[];
}

interface RequestCard {
  type: RequestType;
  label: string;
  description: string;
  icon: React.ElementType;
  recipient: string;
  color: string;
  extraFields?: ExtraField[];
}

// ── Component ─────────────────────────────────────────────────────────────────

interface Props {
  caseId: string;
}

export function CaseRequestsTab({ caseId }: Props) {
  const { t, lang } = useLanguage();
  const letterheads = useLetterheadOptions();

  const REQUEST_CARDS: RequestCard[] = [
    {
      type: "register_prosecution",
      label: t("سجل نيابة", "Registre du parquet"),
      description: t("طلب تسجيل الدعوى في سجل النيابة العامة", "Demande d'enregistrement de l'affaire au registre du parquet"),
      icon: Scale,
      recipient: t("رئيس المحكمة", "Président du tribunal"),
      color: "text-violet-600",
      extraFields: [
        { key: "notes", label: t("ملاحظات إضافية (اختياري)", "Notes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أي توضيحات إضافية...", "Précisions supplémentaires...") },
      ],
    },
    {
      type: "notify_judgment",
      label: t("تبليغ حكم", "Notification de jugement"),
      description: t("طلب تبليغ الحكم الصادر إلى الخصم", "Demande de notification du jugement à l'adversaire"),
      icon: Bell,
      recipient: t("رئيس كتابة الضبط", "Greffier en chef"),
      color: "text-blue-600",
      extraFields: [
        { key: "judgmentDate", label: t("تاريخ الحكم", "Date du jugement"), type: "date", placeholder: "YYYY-MM-DD" },
        {
          key: "includeExecutionCheck",
          label: "",
          type: "checkbox-group",
          options: [
            { key: "includeExecution", label: t("إضافة طلب تنفيذ الحكم", "Ajouter une demande d'exécution du jugement") },
          ],
        },
        { key: "otherAttachments", label: t("هل هناك مرفقات أخرى؟", "Y a-t-il d'autres pièces jointes ?"), type: "textarea", placeholder: t("أدخل كل مرفق في سطر مستقل...", "Entrez chaque pièce jointe sur une ligne...") },
      ],
    },
    {
      type: "execute_judgment",
      label: t("تنفيذ حكم", "Exécution de jugement"),
      description: t("طلب استصدار الصيغة التنفيذية للحكم", "Demande de formule exécutoire du jugement"),
      icon: Gavel,
      recipient: t("رئيس كتابة الضبط", "Greffier en chef"),
      color: "text-orange-600",
      extraFields: [
        { key: "judgmentDate", label: t("تاريخ الحكم", "Date du jugement"), type: "date", placeholder: "YYYY-MM-DD" },
        { key: "otherAttachments", label: t("هل هناك مرفقات أخرى؟", "Y a-t-il d'autres pièces jointes ?"), type: "textarea", placeholder: t("أدخل كل مرفق في سطر مستقل...", "Entrez chaque pièce jointe sur une ligne...") },
      ],
    },
    {
      type: "provisional_registration",
      label: t("تقييد احتياطي", "Inscription provisoire"),
      description: t("طلب إجراء التقييد الاحتياطي على العقار", "Demande d'inscription provisoire sur le bien immobilier"),
      icon: BookLock,
      recipient: t("المحافظ على الأملاك العقارية", "Conservateur foncier"),
      color: "text-red-600",
      extraFields: [
        { key: "propertyRef", label: t("مرجع العقار (اختياري)", "Référence du bien (facultatif)"), type: "text", placeholder: t("رقم الرسم العقاري أو وصف العقار", "N° du titre foncier ou description du bien") },
        { key: "notes", label: t("ملاحظات إضافية (اختياري)", "Notes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أي توضيحات إضافية...", "Précisions supplémentaires...") },
      ],
    },
    {
      type: "additional_time",
      label: t("مهلة إضافية", "Délai supplémentaire"),
      description: t("طلب منح مهلة للإدلاء بالمذكرات والحجج", "Demande de délai pour soumettre les mémoires et pièces"),
      icon: Clock,
      recipient: t("رئيس المحكمة", "Président du tribunal"),
      color: "text-green-600",
      extraFields: [
        { key: "reason", label: t("سبب طلب المهلة (اختياري)", "Motif de la demande (facultatif)"), type: "textarea", placeholder: t("حداثة التوصل بالإجراءات، الحاجة إلى استيفاء الحجج...", "Réception récente des actes, nécessité de compléter les preuves...") },
      ],
    },
    {
      type: "copy_judgment",
      label: t("نسخة حكم", "Copie de jugement"),
      description: t("طلب الحصول على نسخة من الحكم الصادر", "Demande d'obtention d'une copie du jugement"),
      icon: Copy,
      recipient: t("رئيس كتابة الضبط", "Greffier en chef"),
      color: "text-teal-600",
      extraFields: [
        { key: "judgmentDate", label: t("تاريخ الحكم", "Date du jugement"), type: "date", placeholder: "YYYY-MM-DD" },
        {
          key: "copyTypes",
          label: t("نوع النسخة المطلوبة", "Type de copie demandée"),
          type: "checkbox-group",
          options: [
            { key: "copyNormal", label: t("نسخة عادية", "Copie simple") },
            { key: "copyExecutable", label: t("نسخة تنفيذية", "Copie exécutoire") },
            { key: "copyNotification", label: t("نسخة تبليغية", "Copie de notification") },
          ],
        },
        { key: "notes", label: t("ملاحظات إضافية (اختياري)", "Notes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أي توضيحات إضافية...", "Précisions supplémentaires...") },
      ],
    },
    {
      type: "cert_no_appeal_opposition",
      label: t("شهادة بعدم التعرض/الاستئناف", "Certificat de non-opposition/appel"),
      description: t("طلب شهادة بعدم الطعن بالتعرض أو الاستئناف", "Demande de certificat de non-recours par opposition ou appel"),
      icon: ShieldCheck,
      recipient: t("رئيس كتابة الضبط", "Greffier en chef"),
      color: "text-emerald-600",
      extraFields: [
        { key: "judgmentDate", label: t("تاريخ الحكم", "Date du jugement"), type: "date", placeholder: "YYYY-MM-DD" },
        { key: "otherAttachments", label: t("مرفقات إضافية (اختياري)", "Pièces jointes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أدخل كل مرفق في سطر مستقل...", "Entrez chaque pièce jointe sur une ligne...") },
        { key: "notes", label: t("ملاحظات إضافية (اختياري)", "Notes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أي توضيحات إضافية...", "Précisions supplémentaires...") },
      ],
    },
    {
      type: "cert_no_appeal_cassation",
      label: t("شهادة بعدم التعرض أو النقض", "Certificat de non-opposition ou cassation"),
      description: t("طلب شهادة بعدم الطعن بالتعرض أو النقض", "Demande de certificat de non-recours par opposition ou cassation"),
      icon: ShieldX,
      recipient: t("رئيس كتابة الضبط", "Greffier en chef"),
      color: "text-cyan-600",
      extraFields: [
        { key: "judgmentDate", label: t("تاريخ الحكم", "Date du jugement"), type: "date", placeholder: "YYYY-MM-DD" },
        { key: "otherAttachments", label: t("مرفقات إضافية (اختياري)", "Pièces jointes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أدخل كل مرفق في سطر مستقل...", "Entrez chaque pièce jointe sur une ligne...") },
        { key: "notes", label: t("ملاحظات إضافية (اختياري)", "Notes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أي توضيحات إضافية...", "Précisions supplémentaires...") },
      ],
    },
    {
      type: "cert_judgment_ruling",
      label: t("شهادة بمنطوق حكم", "Certificat du dispositif de jugement"),
      description: t("طلب شهادة ضبطية بمنطوق حكم صادر", "Demande de certificat greffier du dispositif d'un jugement"),
      icon: FileSearch,
      recipient: t("رئيس كتابة الضبط", "Greffier en chef"),
      color: "text-indigo-600",
      extraFields: [
        { key: "judgmentDate", label: t("تاريخ الحكم", "Date du jugement"), type: "date", placeholder: "YYYY-MM-DD" },
        { key: "notes", label: t("ملاحظات إضافية (اختياري)", "Notes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أي توضيحات إضافية...", "Précisions supplémentaires...") },
      ],
    },
    {
      type: "cert_case_status",
      label: t("شهادة بوضعية الملف", "Certificat de situation du dossier"),
      description: t("طلب شهادة ضبطية بوضعية الملف", "Demande de certificat greffier de situation du dossier"),
      icon: FolderSearch,
      recipient: t("رئيس كتابة الضبط", "Greffier en chef"),
      color: "text-amber-600",
      extraFields: [
        { key: "notes", label: t("ملاحظات إضافية (اختياري)", "Notes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أي توضيحات إضافية...", "Précisions supplémentaires...") },
      ],
    },
    {
      type: "cert_appeals_status",
      label: t("شهادة بوضعية الاستئنافات", "Certificat de situation des appels"),
      description: t("طلب شهادة ضبطية بوضعية استئنافات الملف", "Demande de certificat greffier de situation des appels"),
      icon: FolderUp,
      recipient: t("رئيس كتابة الضبط", "Greffier en chef"),
      color: "text-rose-600",
      extraFields: [
        { key: "judgmentDate", label: t("تاريخ الحكم", "Date du jugement"), type: "date", placeholder: "YYYY-MM-DD" },
        { key: "otherAttachments", label: t("مرفقات إضافية (اختياري)", "Pièces jointes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أدخل كل مرفق في سطر مستقل...", "Entrez chaque pièce jointe sur une ligne...") },
        { key: "notes", label: t("ملاحظات إضافية (اختياري)", "Notes supplémentaires (facultatif)"), type: "textarea", placeholder: t("أي توضيحات إضافية...", "Précisions supplémentaires...") },
      ],
    },
  ];

  const [prefill, setPrefill]               = useState<PrefillData | null>(null);
  const [loadingPrefill, setLoadingPrefill] = useState(false);
  const [prefillLoaded, setPrefillLoaded]   = useState(false);
  const [prefillError, setPrefillError]     = useState(false);

  const [dialogCard, setDialogCard]         = useState<RequestCard | null>(null);
  const [extras, setExtras]                 = useState<Record<string, string>>({});
  const [letterheadId, setLetterheadId]     = useState<string>("");
  const [generating, setGenerating]         = useState(false);

  const [previewOpen, setPreviewOpen]       = useState(false);
  const [previewing, setPreviewing]         = useState(false);
  const [previewHtml, setPreviewHtml]       = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const [customTemplates, setCustomTemplates] = useState<CustomRequestTemplate[]>([]);
  const [customDialogOpen, setCustomDialogOpen] = useState(false);
  const [customMode, setCustomMode] = useState<"pick" | "create">("pick");
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [newTplName, setNewTplName] = useState("");
  const [newTplRecipient, setNewTplRecipient] = useState("");
  const [newTplSubject, setNewTplSubject] = useState("");
  const [newTplBody, setNewTplBody] = useState("");
  const [newTplAttachments, setNewTplAttachments] = useState("");
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [activeCustomTemplate, setActiveCustomTemplate] = useState<CustomRequestTemplate | null>(null);

  // اختيار الترويسة الأولى تلقائيا
  useEffect(() => {
    if (letterheads.length > 0 && !letterheadId) {
      setLetterheadId(letterheads[0].id);
    }
  }, [letterheads, letterheadId]);

  // تحميل البيانات المسبقة عند أول فتح
  useEffect(() => {
    if (prefillLoaded || loadingPrefill) return;
    setLoadingPrefill(true);
    setPrefillError(false);
    apiGet<{ data: PrefillData }>(`/api/requests/prefill/${caseId}`)
      .then((res) => {
        if (res?.data) setPrefill(res.data);
        setPrefillLoaded(true);
      })
      .catch((err) => {
        console.error("[CaseRequestsTab] prefill failed:", err?.message || err);
        setPrefillError(true);
        setPrefillLoaded(true);
      })
      .finally(() => setLoadingPrefill(false));
  }, [caseId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const token = localStorage.getItem("auth_token") || "";
    fetch("/api/custom-templates", { headers: { Authorization: token ? `Bearer ${token}` : "" } })
      .then(r => r.json())
      .then(data => { if (Array.isArray(data)) setCustomTemplates(data); })
      .catch(() => {});
  }, []);

  async function loadCustomTemplates() {
    const token = localStorage.getItem("auth_token") || "";
    const res = await fetch("/api/custom-templates", { headers: { Authorization: token ? `Bearer ${token}` : "" } });
    const data = await res.json();
    if (Array.isArray(data)) setCustomTemplates(data);
  }

  async function handleSaveTemplate() {
    if (!newTplName.trim() || !newTplRecipient.trim() || !newTplSubject.trim()) {
      toast({ variant: "destructive", title: t("حقول إلزامية", "Champs obligatoires"), description: t("يرجى ملء اسم القالب والجهة والموضوع", "Veuillez remplir le nom du modèle, le destinataire et l'objet") });
      return;
    }
    setSavingTemplate(true);
    try {
      const token = localStorage.getItem("auth_token") || "";
      const attachments = newTplAttachments.split('\n').map(l => l.trim()).filter(l => l);
      const res = await fetch("/api/custom-templates", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: token ? `Bearer ${token}` : "" },
        body: JSON.stringify({ name: newTplName, recipient_title: newTplRecipient, subject: newTplSubject, body_text: newTplBody, attachments }),
      });
      if (!res.ok) throw new Error(lang === 'ar' ? "فشل حفظ القالب" : "Échec de l'enregistrement du modèle");
      await loadCustomTemplates();
      toast({ title: t("تم الحفظ", "Enregistré"), description: lang === 'ar' ? `تم حفظ قالب "${newTplName}" بنجاح` : `Le modèle "${newTplName}" a été enregistré` });
      setCustomMode("pick");
      setNewTplName(""); setNewTplRecipient(""); setNewTplSubject(""); setNewTplBody(""); setNewTplAttachments("");
    } catch (err: any) {
      toast({ variant: "destructive", title: t("خطأ", "Erreur"), description: err.message });
    } finally {
      setSavingTemplate(false);
    }
  }

  async function handleDeleteTemplate(id: string) {
    const token = localStorage.getItem("auth_token") || "";
    await fetch(`/api/custom-templates/${id}`, { method: "DELETE", headers: { Authorization: token ? `Bearer ${token}` : "" } });
    await loadCustomTemplates();
    if (selectedTemplateId === id) setSelectedTemplateId("");
  }

  function openCustomRequestDialog(tpl: CustomRequestTemplate) {
    setActiveCustomTemplate(tpl);
    const card: RequestCard = {
      type: "custom_request" as RequestType,
      label: tpl.name,
      description: tpl.subject,
      icon: FilePlus2,
      recipient: tpl.recipient_title,
      color: "text-purple-600",
    };
    setExtras({ court: prefill?.court || "", date: prefill?.todayDate || new Date().toISOString().slice(0, 10) });
    setDialogCard(card);
    setPreviewHtml(null);
    setCustomDialogOpen(false);
  }

  // ── Handlers ───────────────────────────────────────────────────────────────

  function buildDefaultExtras(card: RequestCard): Record<string, string> {
    const e: Record<string, string> = {
      court: prefill?.court || "",
      date:  prefill?.todayDate || new Date().toISOString().slice(0, 10),
    };
    if (["notify_judgment", "execute_judgment", "copy_judgment"].includes(card.type)) {
      e.judgmentDate = prefill?.lastJudgmentDate || "";
    }
    if (card.type === "copy_judgment") {
      e.copyNormal = "true";
    }
    if (["notify_judgment", "execute_judgment"].includes(card.type)) {
      e.clientAddress = prefill?.clientAddress || "";
      e.opponentAddress = prefill?.opponents?.[0]?.address || "";
    }
    return e;
  }

  function openDialog(card: RequestCard) {
    setActiveCustomTemplate(null);
    setExtras(buildDefaultExtras(card));
    setDialogCard(card);
    setPreviewHtml(null);
  }

  function setExtra(key: string, value: string) {
    setExtras((prev) => ({ ...prev, [key]: value }));
  }

  function toggleCheckbox(key: string) {
    setExtras((prev) => ({ ...prev, [key]: prev[key] === "true" ? "false" : "true" }));
  }

  // ── تنزيل قالب الرأسية من Supabase ────────────────────────────────────────
  async function fetchTemplateBase64(): Promise<string> {
    const selectedLh = letterheads.find((lh) => lh.id === letterheadId);
    if (!selectedLh?.template_path) {
      throw new Error(lang === 'ar' ? "لا يوجد ملف رأسية مرفوع لهذه الترويسة. يرجى رفع ملف .docx من إعدادات الترويسة." : "Aucun fichier d'en-tête n'est attaché. Veuillez téléverser un fichier .docx depuis les paramètres d'en-tête.");
    }
    const { data: tplBlob, error } = await storageFrom("letterhead-templates")
      .download(selectedLh.template_path);
    if (error) {
      console.error("[fetchTemplateBase64] storage error:", error.message, "path:", selectedLh.template_path);
      throw new Error(lang === 'ar' ? `تعذر تحميل ملف الرأسية: ${error.message}` : `Impossible de charger le fichier d'en-tête : ${error.message}`);
    }
    if (!tplBlob) {
      throw new Error(lang === 'ar' ? "ملف الرأسية فارغ أو غير موجود في التخزين." : "Le fichier d'en-tête est vide ou introuvable dans le stockage.");
    }
    const arrayBuf = await tplBlob.arrayBuffer();
    const bytes = new Uint8Array(arrayBuf);
    // تحويل آمن بدون stack overflow لأي حجم ملف
    const chunks: string[] = [];
    for (let i = 0; i < bytes.length; i += 8192) {
      chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
    }
    return btoa(chunks.join(""));
  }

  // ── معاينة HTML ────────────────────────────────────────────────────────────
  function validateAddresses(): boolean {
    if (!dialogCard) return true;
    if (!["notify_judgment", "execute_judgment"].includes(dialogCard.type)) return true;
    if (!extras.clientAddress?.trim()) {
      toast({ variant: "destructive", title: t("حقل إلزامي", "Champ obligatoire"), description: t("يرجى إدخال عنوان الموكل", "Veuillez saisir l'adresse du client") });
      return false;
    }
    if (!extras.opponentAddress?.trim()) {
      toast({ variant: "destructive", title: t("حقل إلزامي", "Champ obligatoire"), description: t("يرجى إدخال عنوان المدعى عليه", "Veuillez saisir l'adresse du défendeur") });
      return false;
    }
    return true;
  }

  function buildHtmlData(): RequestHtmlData {
    const selectedLh = letterheads.find((lh) => lh.id === letterheadId);
    return {
      requestType: dialogCard!.type,
      caseNumber: prefill?.caseNumber || "",
      caseType: prefill?.caseType || "",
      court: prefill?.court || extras.court || "",
      city: prefill?.city || selectedLh?.city || "",
      judge: prefill?.judge || "",
      nextSessionDate: prefill?.nextSessionDate || "",
      nextSessionRoom: prefill?.nextSessionRoom || "",
      lastJudgmentDate: prefill?.lastJudgmentDate || "",
      lastJudgmentNumber: prefill?.lastJudgmentNumber || "",
      clientName: prefill?.clientName || "",
      clientRole: prefill?.clientRole || "",
      clientAddress: extras.clientAddress || prefill?.clientAddress || "",
      opponents: (prefill?.opponents || []).map((op, i) =>
        i === 0 && extras.opponentAddress ? { ...op, address: extras.opponentAddress } : op
      ),
      lawyerName: prefill?.lawyerName || selectedLh?.lawyer_name || "",
      internalRef: prefill?.internalRef || "",
      date: extras.date || prefill?.todayDate || new Date().toISOString().slice(0, 10),
      extras,
      letterhead: selectedLh ? {
        lawyer_name: selectedLh.lawyer_name,
        name_fr: selectedLh.name_fr || undefined,
        title_ar: selectedLh.title_ar || undefined,
        title_fr: selectedLh.title_fr || undefined,
        bar_name_ar: selectedLh.bar_name_ar || undefined,
        bar_name_fr: selectedLh.bar_name_fr || undefined,
        address: selectedLh.address || undefined,
        city: selectedLh.city || undefined,
        phone: selectedLh.phone || undefined,
        email: selectedLh.email || undefined,
      } : null,
      customTemplate: activeCustomTemplate ? {
        name: activeCustomTemplate.name,
        recipient_title: activeCustomTemplate.recipient_title,
        subject: activeCustomTemplate.subject,
        body_text: activeCustomTemplate.body_text,
        attachments: Array.isArray(activeCustomTemplate.attachments) ? activeCustomTemplate.attachments : [],
      } : null,
    };
  }

  async function handlePreview() {
    if (!dialogCard) return;
    if (!letterheadId) {
      toast({ variant: "destructive", title: t("يرجى اختيار الترويسة", "Veuillez sélectionner l'en-tête") });
      return;
    }
    if (!validateAddresses()) return;
    setPreviewing(true);
    try {
      if (dialogCard.type === "custom_request") {
        const html = await generateRequestHtml(buildHtmlData());
        setPreviewHtml(html);
        setPreviewOpen(true);
      } else {
        const token = localStorage.getItem("auth_token") || "";
        const res = await fetch("/api/requests/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: token ? `Bearer ${token}` : "" },
          body: JSON.stringify({ caseId, requestType: dialogCard.type, prefillData: prefill ?? {}, extras, letterheadId }),
        });
        const json = await res.json().catch(() => null);
        if (!res.ok || !json) throw new Error(json?.error || (lang === 'ar' ? "فشل تحميل المعاينة" : "Échec du chargement de l'aperçu"));
        setPreviewHtml(json.html);
        setPreviewOpen(true);
      }
    } catch (err: any) {
      toast({ variant: "destructive", title: t("خطأ", "Erreur"), description: err.message });
    } finally {
      setPreviewing(false);
    }
  }

  // ── طباعة ──────────────────────────────────────────────────────────────────
  function handlePrint() {
    if (!previewHtml) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(previewHtml);
    win.document.close();
    setTimeout(() => win.print(), 600);
  }

  // ── تحميل PDF ──────────────────────────────────────────────────────────────
  function stripTatweel(html: string): string {
    return html.replace(/\u0640/g, '');
  }

  async function handleDownloadPdf() {
    if (!dialogCard) return;
    if (!letterheadId) {
      toast({ variant: "destructive", title: t("يرجى اختيار الترويسة", "Veuillez sélectionner l'en-tête") });
      return;
    }
    if (!validateAddresses()) return;
    setDownloadingPdf(true);
    try {
      const token = localStorage.getItem("auth_token") || "";

      const rawHtml = await generateRequestHtml(buildHtmlData());
      const html = stripTatweel(rawHtml);

      const pdfRes = await fetch("/api/html-to-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: token ? `Bearer ${token}` : "" },
        body: JSON.stringify({ html }),
      });
      if (!pdfRes.ok) throw new Error(lang === 'ar' ? "فشل تحويل الملف إلى PDF" : "Échec de la conversion en PDF");
      const blob = await pdfRes.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${dialogCard.label}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast({ variant: "destructive", title: t("خطأ", "Erreur"), description: err.message });
    } finally {
      setDownloadingPdf(false);
    }
  }

  // ── تحميل Word ─────────────────────────────────────────────────────────────
  async function handleGenerate() {
    if (!dialogCard) return;
    if (!letterheadId) {
      toast({ variant: "destructive", title: t("يرجى اختيار الترويسة", "Veuillez sélectionner l'en-tête") });
      return;
    }
    if (!validateAddresses()) return;
    setGenerating(true);
    try {
      const token = localStorage.getItem("auth_token") || "";

      if (dialogCard.type === "custom_request") {
        const html = await generateRequestHtml(buildHtmlData());
        const docxRes = await fetch("/api/html-to-docx", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: token ? `Bearer ${token}` : "" },
          body: JSON.stringify({ html }),
        });
        if (!docxRes.ok) throw new Error(lang === 'ar' ? "فشل تحويل الملف إلى Word" : "Échec de la conversion en Word");
        const blob = await docxRes.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `${dialogCard.label}.docx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        const templateBase64 = await fetchTemplateBase64();
        const htmlData = buildHtmlData();

        let res = await fetch("/api/requests/generate", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: token ? `Bearer ${token}` : "" },
          body: JSON.stringify({
            caseId,
            requestType: dialogCard.type,
            prefillData: prefill ?? {},
            extras,
            letterheadId,
            templateBase64,
            htmlData,
          }),
        });
        let json = await res.json().catch(() => null);

        if (res.status === 409 && json?.duplicate) {
          const doForce = window.confirm(json.message + "\n\nاضغط موافق لإعادة التوليد، أو إلغاء للتراجع.");
          if (!doForce) {
            setGenerating(false);
            return;
          }
          res = await fetch("/api/requests/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: token ? `Bearer ${token}` : "" },
            body: JSON.stringify({
              caseId,
              requestType: dialogCard.type,
              prefillData: prefill ?? {},
              extras,
              letterheadId,
              templateBase64,
              htmlData,
              forceRegenerate: true,
            }),
          });
          json = await res.json().catch(() => null);
        }
        if (!res.ok || !json) throw new Error(json?.error || (lang === 'ar' ? "فشل إنشاء الملف" : "Échec de la génération du fichier"));

        const raw = atob(json.base64 as string);
        const bytes = new Uint8Array(raw.length);
        for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        const blob = new Blob([bytes], {
          type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = (json.filename as string) || `${dialogCard.label}.docx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }

      toast({ title: t("تم إنشاء الطلب", "Demande générée"), description: lang === 'ar' ? `تم تحميل "${dialogCard.label}" بنجاح` : `"${dialogCard.label}" téléchargé avec succès` });
      setDialogCard(null);
    } catch (err: any) {
      toast({ variant: "destructive", title: t("خطأ", "Erreur"), description: err.message || t("تعذر إنشاء الملف", "Impossible de générer le fichier") });
    } finally {
      setGenerating(false);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4">
      {/* رأس التبويب */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-muted-foreground">{t('انقر على نوع الطلب لمعاينته وتحميله بصيغة Word', 'Cliquez sur le type de demande pour l\'aperçu et le téléchargement en Word')}</p>
        </div>
        {loadingPrefill && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            {t('جاري تحميل البيانات...', 'Chargement des données...')}
          </div>
        )}
      </div>

      {/* شبكة البطاقات */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {REQUEST_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.type}
              type="button"
              className="text-right w-full"
              onClick={() => openDialog(card)}
              disabled={loadingPrefill || generating}
            >
              <Card className="hover:border-primary/50 hover:shadow-sm transition-all cursor-pointer group h-full">
                <CardContent className="p-4 flex items-start gap-3">
                  <div className={`mt-0.5 shrink-0 ${card.color}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-semibold text-sm">{card.label}</span>
                      <Badge variant="outline" className="text-[10px] px-1.5 h-4 shrink-0">
                        {card.recipient}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed">{card.description}</p>
                  </div>
                  <ChevronLeft className="h-4 w-4 text-muted-foreground/40 shrink-0 mt-0.5 group-hover:text-primary/60 transition-colors" />
                </CardContent>
              </Card>
            </button>
          );
        })}

        {/* كارد طلب مخصص */}
        <button
          type="button"
          className="text-right w-full"
          onClick={() => { setCustomDialogOpen(true); setCustomMode(customTemplates.length > 0 ? "pick" : "create"); }}
          disabled={loadingPrefill || generating}
        >
          <Card className="hover:border-purple-400/50 hover:shadow-sm transition-all cursor-pointer group h-full border-dashed border-purple-300">
            <CardContent className="p-4 flex items-start gap-3">
              <div className="mt-0.5 shrink-0 text-purple-600">
                <FilePlus2 className="h-5 w-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <span className="font-semibold text-sm">{t('طلب آخر', 'Autre demande')}</span>
                  <Badge variant="outline" className="text-[10px] px-1.5 h-4 shrink-0 border-purple-300 text-purple-600">
                    {t('مخصص', 'Personnalisé')}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{t('إنشاء طلب مخصص أو اختيار من القوالب المحفوظة', 'Créer une demande personnalisée ou choisir parmi les modèles enregistrés')}</p>
              </div>
              <ChevronLeft className="h-4 w-4 text-muted-foreground/40 shrink-0 mt-0.5 group-hover:text-purple-500 transition-colors" />
            </CardContent>
          </Card>
        </button>
      </div>

      <p className="text-[11px] text-muted-foreground text-center pt-1">
        {t('تولد الطلبات تلقائيا بناء على بيانات الملف ويمكن تعديلها قبل التحميل', 'Les demandes sont générées automatiquement à partir des données du dossier et peuvent être modifiées avant le téléchargement')}
      </p>

      {/* نافذة اختيار / إنشاء قالب مخصص */}
      <Dialog open={customDialogOpen} onOpenChange={setCustomDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <FilePlus2 className="h-4 w-4 text-purple-600" />
              {customMode === "pick" ? t("اختر قالب طلب", "Choisir un modèle") : t("إنشاء قالب طلب جديد", "Créer un nouveau modèle")}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-1 max-h-[65vh] overflow-y-auto px-1">
            {customMode === "pick" ? (
              <>
                {customTemplates.length === 0 ? (
                  <div className="text-center py-8 text-sm text-muted-foreground">
                    <FilePlus2 className="h-10 w-10 mx-auto mb-3 text-muted-foreground/30" />
                    <p>{t('لا توجد قوالب محفوظة بعد', 'Aucun modèle enregistré')}</p>
                    <p className="text-xs mt-1">{t('أنشئ قالبا جديدا لتتمكن من إعادة استخدامه مع أي ملف', 'Créez un nouveau modèle pour le réutiliser avec n\'importe quel dossier')}</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {customTemplates.map((tpl) => (
                      <div key={tpl.id} className="flex items-center gap-2 rounded-lg border p-3 hover:bg-muted/50 transition-colors">
                        <button type="button" className="flex-1 text-right" onClick={() => openCustomRequestDialog(tpl)}>
                          <div className="font-semibold text-sm">{tpl.name}</div>
                          <div className="text-xs text-muted-foreground mt-0.5">{tpl.recipient_title} — {tpl.subject}</div>
                        </button>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 hover:text-red-700 hover:bg-red-50 shrink-0" onClick={() => handleDeleteTemplate(tpl.id)}>
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">{t('اسم القالب', 'Nom du modèle')} <span className="text-red-500">*</span></Label>
                  <Input className="h-8 text-sm" value={newTplName} onChange={e => setNewTplName(e.target.value)} placeholder={t("مثال: تظلم إداري", "Ex : Recours administratif")} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{t('الجهة المرفوع إليها الطلب', 'Destinataire de la demande')} <span className="text-red-500">*</span></Label>
                  <Input className="h-8 text-sm" value={newTplRecipient} onChange={e => setNewTplRecipient(e.target.value)} placeholder={t("مثال: السيد الوالي", "Ex : Monsieur le Wali")} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{t('موضوع الطلب', 'Objet de la demande')} <span className="text-red-500">*</span></Label>
                  <Input className="h-8 text-sm" value={newTplSubject} onChange={e => setNewTplSubject(e.target.value)} placeholder={t("مثال: تظلم إداري في شأن...", "Ex : Recours administratif concernant...")} />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{t('نص الطلب', 'Texte de la demande')}</Label>
                  <RichTextEditor
                    value={newTplBody}
                    onChange={setNewTplBody}
                    placeholder={t("اكتب نص الطلب هنا... يمكنك كتابة عدة فقرات بتخطي الأسطر", "Rédigez le texte de la demande ici...")}

                    minHeight="140px"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">{t('المرفقات (كل مرفق في سطر)', 'Pièces jointes (une par ligne)')}</Label>
                  <Textarea rows={3} className="text-sm resize-none" value={newTplAttachments} onChange={e => setNewTplAttachments(e.target.value)} placeholder={t("نسخة من البطاقة الوطنية\nنسخة من عقد الملكية\n...", "Copie de la CIN\nCopie du titre de propriété\n...")} />
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2 sm:gap-2 flex-row-reverse flex-wrap">
            {customMode === "pick" ? (
              <>
                <Button type="button" onClick={() => setCustomMode("create")} className="gap-1.5">
                  <Plus className="h-4 w-4" />
                  إنشاء قالب جديد
                </Button>
                <Button type="button" variant="outline" onClick={() => setCustomDialogOpen(false)}>إلغاء</Button>
              </>
            ) : (
              <>
                <Button type="button" onClick={handleSaveTemplate} disabled={savingTemplate} className="gap-1.5">
                  {savingTemplate ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
                  {savingTemplate ? "جاري الحفظ..." : "حفظ القالب"}
                </Button>
                {customTemplates.length > 0 && (
                  <Button type="button" variant="secondary" onClick={() => setCustomMode("pick")}>العودة للقوالب</Button>
                )}
                <Button type="button" variant="outline" onClick={() => setCustomDialogOpen(false)}>إلغاء</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* نافذة الطلب */}
      <Dialog open={!!dialogCard} onOpenChange={(open) => !open && setDialogCard(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {dialogCard && (
                <>
                  <dialogCard.icon className={`h-4 w-4 ${dialogCard.color}`} />
                  طلب رامي إلى {dialogCard.label}
                </>
              )}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1 max-h-[65vh] overflow-y-auto px-1">
            {/* حالة التحميل */}
            {loadingPrefill && (
              <div className="flex items-center gap-2 rounded-lg bg-muted/40 border px-3 py-2.5 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
                جاري تحميل بيانات الملف...
              </div>
            )}
            {/* حالة الخطأ */}
            {prefillError && !loadingPrefill && (
              <div className="flex items-center justify-between rounded-lg bg-amber-50 border border-amber-200 px-3 py-2.5 text-xs text-amber-700">
                <span>تعذر تحميل بيانات الملف — سيولد الطلب بحقول فارغة</span>
              </div>
            )}
            {/* ملخص بيانات الملف — مخصص حسب نوع الطلب */}
            {prefill && !loadingPrefill && dialogCard && (
              <div className="rounded-lg bg-muted/50 border p-3 space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground mb-2">بيانات الملف (تعبأ تلقائيا)</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div><span className="text-muted-foreground">رقم الملف: </span><span className="font-medium font-mono case-number-ltr">{displayCaseNumber(prefill.caseNumber, 'ar')}</span></div>
                  <div><span className="text-muted-foreground">نوع الملف: </span><span className="font-medium">{prefill.caseType || "—"}</span></div>
                  <div><span className="text-muted-foreground">المحكمة: </span><span className="font-medium">{prefill.court || "—"}</span></div>
                  <div><span className="text-muted-foreground">الموكل: </span><span className="font-medium">{prefill.clientName || "—"}</span></div>

                  {dialogCard.type === "register_prosecution" && (
                    <>
                      {prefill.opponents.length > 0 && <div><span className="text-muted-foreground">الخصم: </span><span className="font-medium">{prefill.opponents[0].name}</span></div>}
                      {prefill.judge && <div><span className="text-muted-foreground">القاضي: </span><span className="font-medium">{prefill.judge}</span></div>}
                    </>
                  )}

                  {dialogCard.type === "additional_time" && (
                    <>
                      {prefill.judge && <div><span className="text-muted-foreground">القاضي: </span><span className="font-medium">{prefill.judge}</span></div>}
                      {prefill.nextSessionDate && <div><span className="text-muted-foreground">الجلسة القادمة: </span><span className="font-medium">{prefill.nextSessionDate}{prefill.nextSessionRoom ? ` — ${prefill.nextSessionRoom}` : ""}</span></div>}
                    </>
                  )}

                  {dialogCard.type === "provisional_registration" && (
                    <>
                      {prefill.opponents.length > 0 && <div><span className="text-muted-foreground">الخصم: </span><span className="font-medium">{prefill.opponents[0].name}</span></div>}
                    </>
                  )}

                  {["notify_judgment", "execute_judgment", "copy_judgment"].includes(dialogCard.type) && (
                    <>
                      {prefill.opponents.length > 0 && <div><span className="text-muted-foreground">الخصم: </span><span className="font-medium">{prefill.opponents[0].name}</span></div>}
                      {prefill.lastJudgmentDate && <div><span className="text-muted-foreground">تاريخ الحكم: </span><span className="font-medium">{prefill.lastJudgmentDate}</span></div>}
                      {prefill.lastJudgmentText && <div className="col-span-2"><span className="text-muted-foreground">منطوق الحكم: </span><span className="font-medium">{prefill.lastJudgmentText}</span></div>}
                    </>
                  )}

                  {["cert_no_appeal_opposition", "cert_no_appeal_cassation", "cert_judgment_ruling"].includes(dialogCard.type) && (
                    <>
                      {prefill.opponents.length > 0 && <div><span className="text-muted-foreground">الخصم: </span><span className="font-medium">{prefill.opponents[0].name}</span></div>}
                      {prefill.lastJudgmentDate && <div><span className="text-muted-foreground">تاريخ الحكم: </span><span className="font-medium">{prefill.lastJudgmentDate}</span></div>}
                      {prefill.lastJudgmentText && <div className="col-span-2"><span className="text-muted-foreground">منطوق الحكم: </span><span className="font-medium">{prefill.lastJudgmentText}</span></div>}
                    </>
                  )}

                  {dialogCard.type === "cert_case_status" && (
                    <>
                      {prefill.judge && <div><span className="text-muted-foreground">القاضي: </span><span className="font-medium">{prefill.judge}</span></div>}
                      {prefill.nextSessionDate && <div><span className="text-muted-foreground">الجلسة القادمة: </span><span className="font-medium">{prefill.nextSessionDate}</span></div>}
                    </>
                  )}

                  {dialogCard.type === "cert_appeals_status" && (
                    <>
                      {prefill.opponents.length > 0 && <div><span className="text-muted-foreground">الخصم: </span><span className="font-medium">{prefill.opponents[0].name}</span></div>}
                      {prefill.lastJudgmentDate && <div><span className="text-muted-foreground">تاريخ الحكم: </span><span className="font-medium">{prefill.lastJudgmentDate}</span></div>}
                    </>
                  )}
                </div>
              </div>
            )}

            {/* اختيار الترويسة */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-muted-foreground" />
                الترويسة
              </Label>
              {letterheads.length === 0 ? (
                <p className="text-xs text-amber-600 bg-amber-50 rounded-md px-3 py-2 border border-amber-200">
                  لم تضف أي ترويسة — يمكنك إضافتها من قائمة الترويسات
                </p>
              ) : (
                <Select value={letterheadId} onValueChange={setLetterheadId}>
                  <SelectTrigger className="h-9 text-sm">
                    <SelectValue placeholder={t("اختر الترويسة...", "Choisir l'en-tête...")} />
                  </SelectTrigger>
                  <SelectContent>
                    {letterheads.map((lh) => (
                      <SelectItem key={lh.id} value={lh.id}>
                        <span className="font-medium">{lh.lawyer_name}</span>
                        {lh.city && <span className="text-muted-foreground mr-1.5">— {lh.city}</span>}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>

            {/* حقول العناوين الإلزامية لطلبات التبليغ والتنفيذ */}
            {dialogCard && ["notify_judgment", "execute_judgment"].includes(dialogCard.type) && (
              <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/50 p-3">
                <p className="text-xs font-semibold text-amber-700">العناوين (إلزامية)</p>
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    عنوان الموكل (المدعي) <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    type="text"
                    className={`h-8 text-sm ${!extras.clientAddress?.trim() ? "border-red-300 focus-visible:ring-red-400" : ""}`}
                    value={extras.clientAddress || ""}
                    onChange={(e) => setExtra("clientAddress", e.target.value)}
                    placeholder={t("أدخل عنوان الموكل...", "Adresse du client...")}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">
                    عنوان المدعى عليه (الخصم) <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    type="text"
                    className={`h-8 text-sm ${!extras.opponentAddress?.trim() ? "border-red-300 focus-visible:ring-red-400" : ""}`}
                    value={extras.opponentAddress || ""}
                    onChange={(e) => setExtra("opponentAddress", e.target.value)}
                    placeholder={t("أدخل عنوان المدعى عليه...", "Adresse du défendeur...")}
                  />
                </div>
              </div>
            )}

            {/* الحقول الخاصة بهذا الطلب */}
            {dialogCard?.extraFields && dialogCard.extraFields.length > 0 && (
              <div className="space-y-3">
                {dialogCard.extraFields.map((field) => {
                  if (field.type === "checkbox-group") {
                    return (
                      <div key={field.key} className="space-y-2">
                        <Label className="text-xs">{field.label}</Label>
                        <div className="flex flex-wrap gap-3">
                          {field.options?.map((opt) => (
                            <div key={opt.key} className="flex items-center gap-1.5">
                              <Checkbox
                                id={opt.key}
                                checked={extras[opt.key] === "true"}
                                onCheckedChange={() => toggleCheckbox(opt.key)}
                              />
                              <label htmlFor={opt.key} className="text-sm cursor-pointer">{opt.label}</label>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  }
                  if (field.type === "textarea") {
                    return (
                      <div key={field.key} className="space-y-1.5">
                        <Label className="text-xs">{field.label}</Label>
                        <Textarea
                          rows={3}
                          className="text-sm resize-none"
                          value={extras[field.key] || ""}
                          onChange={(e) => setExtra(field.key, e.target.value)}
                          placeholder={field.placeholder}
                        />
                      </div>
                    );
                  }
                  return (
                    <div key={field.key} className="space-y-1.5">
                      <Label className="text-xs">{field.label}</Label>
                      <Input
                        type={field.type === "date" ? "date" : "text"}
                        className="h-8 text-sm"
                        value={extras[field.key] || ""}
                        onChange={(e) => setExtra(field.key, e.target.value)}
                        placeholder={field.placeholder}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2 flex-row-reverse flex-wrap">
            <Button type="button" onClick={handlePreview} variant="secondary" disabled={generating || previewing || downloadingPdf || loadingPrefill} className="gap-1.5">
              {previewing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Eye className="h-4 w-4" />}
              {previewing ? "جاري المعاينة..." : "معاينة"}
            </Button>
            <Button type="button" onClick={handleGenerate} disabled={generating || previewing || downloadingPdf || loadingPrefill} className="gap-1.5">
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
              {generating ? "جاري التحميل..." : "تحميل Word"}
            </Button>
            <Button type="button" onClick={handleDownloadPdf} disabled={generating || previewing || downloadingPdf || !letterheadId || loadingPrefill} variant="default" className="gap-1.5 bg-red-600 hover:bg-red-700">
              {downloadingPdf ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileDown className="h-4 w-4" />}
              {downloadingPdf ? "جاري التحميل..." : "تحميل PDF"}
            </Button>
            <Button type="button" variant="outline" onClick={() => setDialogCard(null)} disabled={generating || previewing || downloadingPdf}>
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* نافذة معاينة PDF */}
      <Sheet
        open={previewOpen}
        onOpenChange={(open) => { setPreviewOpen(open); if (!open) setPreviewHtml(null); }}
      >
        <SheetContent side="bottom" className="h-[92dvh] flex flex-col p-0 gap-0">
          <SheetHeader className="flex flex-row items-center justify-between px-4 py-3 border-b shrink-0 gap-3">
            <SheetTitle className="text-base font-bold flex items-center gap-2">
              <Eye className="h-4 w-4 text-muted-foreground" />
              معاينة: {dialogCard?.label}
            </SheetTitle>
            <div className="flex gap-2 mr-auto">
              <Button size="sm" variant="outline" disabled={!previewHtml} className="gap-1.5 h-8" onClick={handlePrint}>
                <Printer className="h-3.5 w-3.5" />
                طباعة
              </Button>
              <Button size="sm" disabled={downloadingPdf || !letterheadId} className="gap-1.5 h-8" onClick={handleDownloadPdf}>
                {downloadingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
                {downloadingPdf ? "جاري التحميل..." : "تحميل PDF"}
              </Button>
            </div>
          </SheetHeader>
          <div className="flex-1 overflow-hidden bg-[#e8e8e8]">
            {previewHtml ? (
              <iframe
                srcDoc={previewHtml}
                title="معاينة الطلب"
                className="w-full h-full border-0"
                style={{ display: "block" }}
              />
            ) : (
              <div className="flex items-center justify-center gap-2 h-full text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>جاري تحميل المعاينة...</span>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export default CaseRequestsTab;
