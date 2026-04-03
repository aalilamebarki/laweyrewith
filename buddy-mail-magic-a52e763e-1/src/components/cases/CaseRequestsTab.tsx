/**
 * CaseRequestsTab — تبويب الطلبات القانونية
 * يُولِّد ملفات Word لـ 6 أنواع من الطلبات القانونية الشائعة لدى المحامين المغاربة
 */
import { useState, useEffect, useRef } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FileDown,
  Scale,
  Bell,
  Gavel,
  BookLock,
  Clock,
  Copy,
  Loader2,
  ChevronLeft,
  FileText,
  Eye,
} from "lucide-react";
import { apiGet } from "@/lib/api";
import { toast } from "@/hooks/use-toast";
import { useLetterheadOptions } from "@/hooks/useInvoices";

// ── أنواع الطلبات ──────────────────────────────────────────────────────────
type RequestType =
  | "register_prosecution"
  | "notify_judgment"
  | "execute_judgment"
  | "provisional_registration"
  | "additional_time"
  | "copy_judgment";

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

interface RequestCard {
  type: RequestType;
  label: string;
  description: string;
  icon: React.ElementType;
  recipient: string;
  color: string;
  extraFields?: ExtraField[];
}

interface ExtraField {
  key: string;
  label: string;
  type: "text" | "date" | "textarea" | "checkbox-group";
  placeholder?: string;
  defaultValue?: string;
  options?: { key: string; label: string }[];
}

// ── بيانات كل طلب ─────────────────────────────────────────────────────────
const REQUEST_CARDS: RequestCard[] = [
  {
    type: "register_prosecution",
    label: "سجل نيابة",
    description: "طلب تسجيل الدعوى في سجل النيابة العامة",
    icon: Scale,
    recipient: "رئيس المحكمة",
    color: "text-violet-600",
    extraFields: [],
  },
  {
    type: "notify_judgment",
    label: "تبليغ حكم",
    description: "طلب تبليغ الحكم الصادر إلى الخصم",
    icon: Bell,
    recipient: "رئيس كتابة الضبط",
    color: "text-blue-600",
    extraFields: [
      {
        key: "judgmentDate",
        label: "تاريخ الحكم",
        type: "date",
        placeholder: "YYYY-MM-DD",
      },
    ],
  },
  {
    type: "execute_judgment",
    label: "تنفيذ حكم",
    description: "طلب استصدار الصيغة التنفيذية للحكم",
    icon: Gavel,
    recipient: "رئيس كتابة الضبط",
    color: "text-orange-600",
    extraFields: [
      {
        key: "judgmentDate",
        label: "تاريخ الحكم",
        type: "date",
        placeholder: "YYYY-MM-DD",
      },
    ],
  },
  {
    type: "provisional_registration",
    label: "تقييد احتياطي",
    description: "طلب إجراء التقييد الاحتياطي على العقار",
    icon: BookLock,
    recipient: "رئيس كتابة الضبط",
    color: "text-red-600",
    extraFields: [
      {
        key: "propertyRef",
        label: "مرجع العقار (اختياري)",
        type: "text",
        placeholder: "رقم الرسم العقاري أو وصف العقار",
      },
      {
        key: "notes",
        label: "ملاحظات إضافية (اختياري)",
        type: "textarea",
        placeholder: "أي توضيحات إضافية...",
      },
    ],
  },
  {
    type: "additional_time",
    label: "مهلة إضافية",
    description: "طلب منح مهلة للإدلاء بالمذكرات والحجج",
    icon: Clock,
    recipient: "رئيس المحكمة",
    color: "text-green-600",
    extraFields: [
      {
        key: "reason",
        label: "سبب طلب المهلة (اختياري)",
        type: "textarea",
        placeholder: "حداثة التوصل بالإجراءات، الحاجة إلى استيفاء الحجج...",
      },
    ],
  },
  {
    type: "copy_judgment",
    label: "نسخة حكم",
    description: "طلب الحصول على نسخة من الحكم الصادر",
    icon: Copy,
    recipient: "رئيس كتابة الضبط",
    color: "text-teal-600",
    extraFields: [
      {
        key: "judgmentDate",
        label: "تاريخ الحكم",
        type: "date",
        placeholder: "YYYY-MM-DD",
      },
      {
        key: "copyTypes",
        label: "نوع النسخة المطلوبة",
        type: "checkbox-group",
        options: [
          { key: "copyNormal", label: "نسخة عادية" },
          { key: "copyExecutable", label: "نسخة تنفيذية" },
          { key: "copyNotification", label: "نسخة تبليغية" },
        ],
      },
    ],
  },
];

// ── المكوّن الرئيسي ──────────────────────────────────────────────────────────
interface Props {
  caseId: string;
}

export function CaseRequestsTab({ caseId }: Props) {
  const letterheads = useLetterheadOptions();

  const [prefill, setPrefill] = useState<PrefillData | null>(null);
  const [loadingPrefill, setLoadingPrefill] = useState(false);
  const [prefillLoaded, setPrefillLoaded] = useState(false);

  const [dialogCard, setDialogCard] = useState<RequestCard | null>(null);
  const [extras, setExtras] = useState<Record<string, string>>({});
  const [letterheadId, setLetterheadId] = useState<string>("");
  const [generating, setGenerating] = useState(false);

  // معاينة الوثيقة (docx-preview)
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewRendered, setPreviewRendered] = useState(false);
  const [previewFallbackHtml, setPreviewFallbackHtml] = useState<string | null>(null);
  const docxContainerRef = useRef<HTMLDivElement>(null);

  // اختيار الترويسة الأولى تلقائياً عند التحميل
  useEffect(() => {
    if (letterheads.length > 0 && !letterheadId) {
      setLetterheadId(letterheads[0].id);
    }
  }, [letterheads, letterheadId]);

  // تحميل البيانات المسبقة عند فتح التبويب أول مرة
  useEffect(() => {
    if (prefillLoaded || loadingPrefill) return;
    setLoadingPrefill(true);
    apiGet<{ data: PrefillData }>(`/api/requests/prefill/${caseId}`)
      .then((res) => {
        if (res?.data) setPrefill(res.data);
        setPrefillLoaded(true);
      })
      .catch(() => {
        setPrefillLoaded(true);
      })
      .finally(() => setLoadingPrefill(false));
  }, [caseId, prefillLoaded, loadingPrefill]);

  // بناء الـ extras الافتراضية لأي طلب
  function buildDefaultExtras(card: RequestCard): Record<string, string> {
    const defaults: Record<string, string> = {
      court: prefill?.court || "",
      date: prefill?.todayDate || new Date().toLocaleDateString("ar-MA"),
    };
    if (card.type === "notify_judgment" || card.type === "execute_judgment" || card.type === "copy_judgment") {
      defaults.judgmentDate = prefill?.lastJudgmentDate || "";
    }
    if (card.type === "copy_judgment") {
      defaults.copyNormal = "true";
    }
    return defaults;
  }

  // فتح نافذة الطلب — دائماً يعرض dialog
  function openDialog(card: RequestCard) {
    const defaultExtras = buildDefaultExtras(card);
    setExtras(defaultExtras);
    setDialogCard(card);
  }

  // تغيير قيمة حقل
  function setExtra(key: string, value: string) {
    setExtras((prev) => ({ ...prev, [key]: value }));
  }

  // تبديل قيمة checkbox
  function toggleCheckbox(key: string) {
    setExtras((prev) => ({
      ...prev,
      [key]: prev[key] === "true" ? "false" : "true",
    }));
  }

  // رندرة DOCX بـ docx-preview عند فتح المعاينة
  useEffect(() => {
    if (!previewOpen || !previewBlob) return;
    setPreviewRendered(false);
    setPreviewFallbackHtml(null);
    // تأخير 80ms لضمان ظهور الـ DOM قبل الرندرة
    const timer = setTimeout(async () => {
      const container = docxContainerRef.current;
      if (!container) return;
      container.innerHTML = "";
      try {
        const { renderAsync } = await import("docx-preview");
        await renderAsync(previewBlob, container, undefined, {
          className: "docx-preview",
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          renderHeaders: true,
          renderFooters: true,
        });
        setPreviewRendered(true);
      } catch {
        container.innerHTML = "";
        try {
          const mammoth = (await import("mammoth")).default;
          const buf = await previewBlob.arrayBuffer();
          const result = await mammoth.convertToHtml({ arrayBuffer: buf });
          setPreviewFallbackHtml(result.value || "<p>الملف فارغ</p>");
        } catch {
          setPreviewFallbackHtml("<p>تعذّر عرض الوثيقة</p>");
        }
      }
    }, 80);
    return () => clearTimeout(timer);
  }, [previewOpen, previewBlob]);

  // تطبيق zoom بعد ظهور المعاينة — يحافظ على شكل A4 مع الملاءمة للشاشة
  useEffect(() => {
    if (!previewRendered) return;
    // تأخير إضافي ليضمن أن CSS قُدِّم بالكامل وأن العرض محسوب
    const t = setTimeout(() => {
      const container = docxContainerRef.current;
      if (!container) return;
      // docx-preview يُنشئ wrapper بكلاس يعتمد على className option
      const wrapper = (
        container.querySelector(".docx-wrapper") ||
        container.querySelector('[class$="-wrapper"]') ||
        container.firstElementChild
      ) as HTMLElement | null;
      if (!wrapper) return;
      const firstPage = wrapper.querySelector("section") as HTMLElement | null;
      const pageWidth = (firstPage?.scrollWidth || wrapper.scrollWidth || 0) || 794;
      const available = window.innerWidth - 16;
      if (pageWidth > available) {
        const scale = available / pageWidth;
        (wrapper as any).style.zoom = String(scale);
      } else {
        (wrapper as any).style.zoom = "";
      }
    }, 50);
    return () => clearTimeout(t);
  }, [previewRendered]);

  // معاينة الوثيقة — يُولِّد DOCX الحقيقي ثم يعرضه بـ docx-preview
  async function handlePreview() {
    if (!dialogCard || !prefill) return;
    if (!letterheadId) {
      toast({ variant: "destructive", title: "يرجى اختيار الترويسة", description: "اختر الترويسة المراد استخدامها" });
      return;
    }
    setPreviewing(true);
    try {
      const token = localStorage.getItem("auth_token") || "";
      const res = await fetch("/api/requests/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: token ? `Bearer ${token}` : "" },
        body: JSON.stringify({ caseId, requestType: dialogCard.type, prefillData: prefill, extras, letterheadId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json?.base64) throw new Error(json?.error || "فشل توليد المعاينة");
      // base64 → Blob
      const raw = atob(json.base64 as string);
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
      const blob = new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
      setPreviewBlob(blob);
      setPreviewOpen(true);
    } catch (err: any) {
      toast({ variant: "destructive", title: "خطأ", description: err.message });
    } finally {
      setPreviewing(false);
    }
  }

  // توليد الملف (من dialog)
  async function handleGenerate() {
    if (!dialogCard || !prefill) return;
    if (!letterheadId) {
      toast({ variant: "destructive", title: "يرجى اختيار الترويسة", description: "اختر الترويسة المراد استخدامها" });
      return;
    }
    setGenerating(true);
    try {
      const token = localStorage.getItem("auth_token") || "";
      const res = await fetch("/api/requests/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: token ? `Bearer ${token}` : "",
        },
        body: JSON.stringify({
          caseId,
          requestType: dialogCard.type,
          prefillData: prefill,
          extras,
          letterheadId,
        }),
      });

      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        throw new Error(json?.error || "فشل إنشاء الملف");
      }

      // فك ترميز base64 → Uint8Array → Blob لتجنب أي تلف في البيانات من gzip/proxy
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

      toast({
        title: "تم إنشاء الطلب",
        description: `تم تحميل ملف "${dialogCard.label}" بنجاح`,
      });
      setDialogCard(null);
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "خطأ",
        description: err.message || "تعذّر إنشاء الملف",
      });
    } finally {
      setGenerating(false);
    }
  }

  // ── العرض ──────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4" dir="rtl">
      {/* رأس التبويب */}
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs text-muted-foreground">
            انقر على نوع الطلب لمعاينته وتحميله بصيغة Word
          </p>
        </div>
        {loadingPrefill && (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="h-3 w-3 animate-spin" />
            جاري تحميل البيانات...
          </div>
        )}
      </div>

      {/* شبكة الطلبات */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {REQUEST_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.type}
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
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {card.description}
                    </p>
                  </div>
                  <ChevronLeft className="h-4 w-4 text-muted-foreground/40 shrink-0 mt-0.5 group-hover:text-primary/60 transition-colors" />
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      {/* ملاحظة */}
      <p className="text-[11px] text-muted-foreground text-center pt-1">
        تُولَّد الطلبات تلقائياً بناءً على بيانات الملف ويمكن تعديلها قبل التحميل
      </p>

      {/* Dialog الطلب */}
      <Dialog open={!!dialogCard} onOpenChange={(open) => !open && setDialogCard(null)}>
        <DialogContent className="max-w-lg" dir="rtl">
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
            {/* بيانات الملف — للعرض فقط */}
            {prefill && (
              <div className="rounded-lg bg-muted/50 border p-3 space-y-1.5">
                <p className="text-xs font-medium text-muted-foreground mb-2">بيانات الملف (تُعبَّأ تلقائياً)</p>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div>
                    <span className="text-muted-foreground">رقم الملف: </span>
                    <span className="font-medium">{prefill.caseNumber || "—"}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground">المحكمة: </span>
                    <span className="font-medium">{prefill.court || "—"}</span>
                  </div>
                  {prefill.judge && (
                    <div>
                      <span className="text-muted-foreground">القاضي: </span>
                      <span className="font-medium">{prefill.judge}</span>
                    </div>
                  )}
                  {prefill.nextSessionDate && (
                    <div>
                      <span className="text-muted-foreground">الجلسة القادمة: </span>
                      <span className="font-medium">{prefill.nextSessionDate}</span>
                    </div>
                  )}
                  <div>
                    <span className="text-muted-foreground">الموكل: </span>
                    <span className="font-medium">{prefill.clientName || "—"}</span>
                  </div>
                  {prefill.opponents.length > 0 && (
                    <div>
                      <span className="text-muted-foreground">الخصم: </span>
                      <span className="font-medium">{prefill.opponents[0].name}</span>
                    </div>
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
                  لم تُضف أي ترويسة بعد — يمكنك إضافتها من قائمة الترويسات
                </p>
              ) : (
                <Select value={letterheadId} onValueChange={setLetterheadId}>
                  <SelectTrigger dir="rtl" className="h-9 text-sm">
                    <SelectValue placeholder="اختر الترويسة..." />
                  </SelectTrigger>
                  <SelectContent dir="rtl">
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

            {/* الحقول الخاصة بهذا الطلب فقط (إن وجدت) */}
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
                              <label htmlFor={opt.key} className="text-sm cursor-pointer">
                                {opt.label}
                              </label>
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
                          dir="rtl"
                          className="text-sm resize-none min-h-[70px]"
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
                        dir="rtl"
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

          <DialogFooter className="gap-2 sm:gap-2 flex-row-reverse">
            <Button
              onClick={handleGenerate}
              disabled={generating || previewing}
              className="gap-1.5"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileDown className="h-4 w-4" />
              )}
              {generating ? "جاري الإنشاء..." : "تحميل Word"}
            </Button>
            <Button
              variant="secondary"
              onClick={handlePreview}
              disabled={generating || previewing || !prefill}
              className="gap-1.5"
            >
              {previewing ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
              {previewing ? "جاري التحميل..." : "معاينة"}
            </Button>
            <Button
              variant="outline"
              onClick={() => setDialogCard(null)}
              disabled={generating || previewing}
            >
              إلغاء
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── نافذة المعاينة (docx-preview) ── */}
      <Sheet
        open={previewOpen}
        onOpenChange={(open) => {
          setPreviewOpen(open);
          if (!open) { setPreviewBlob(null); setPreviewRendered(false); setPreviewFallbackHtml(null); }
        }}
      >
        <SheetContent side="bottom" className="h-[92dvh] flex flex-col p-0 gap-0" dir="rtl">
          {/* رأس النافذة */}
          <SheetHeader className="flex flex-row items-center justify-between px-4 py-3 border-b shrink-0 gap-3">
            <SheetTitle className="text-base font-bold flex items-center gap-2">
              <Eye className="h-4 w-4 text-muted-foreground" />
              معاينة: {dialogCard?.label}
            </SheetTitle>
            <Button
              size="sm"
              disabled={!previewBlob}
              className="gap-1.5 h-8 mr-auto"
              onClick={() => {
                if (!previewBlob) return;
                const url = URL.createObjectURL(previewBlob);
                const a = document.createElement("a");
                a.href = url;
                a.download = `${dialogCard?.label || "طلب"}.docx`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                URL.revokeObjectURL(url);
              }}
            >
              <FileDown className="h-3.5 w-3.5" />
              تحميل Word
            </Button>
          </SheetHeader>

          {/* جسم المعاينة — docx-preview يعرض الملف كما في Word */}
          <div className="flex-1 overflow-auto bg-[#f0f0f0] dark:bg-zinc-900">
            {/* loading spinner */}
            {!previewRendered && !previewFallbackHtml && previewBlob && (
              <div className="flex items-center justify-center gap-2 pt-12 text-sm text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span>جاري تحميل المعاينة...</span>
              </div>
            )}
            {/* docx-preview container */}
            <div
              ref={docxContainerRef}
              className={previewRendered ? "docx-preview-shell w-full" : "hidden"}
            />
            {/* mammoth fallback */}
            {previewFallbackHtml && (
              <div
                className="prose prose-sm max-w-3xl mx-auto bg-white p-6 shadow-md mt-4 text-foreground"
                dir="rtl"
                dangerouslySetInnerHTML={{ __html: previewFallbackHtml }}
              />
            )}
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
