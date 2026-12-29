import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/hooks/use-toast';
import { apiGet } from '@/lib/api';
import {
  ChevronRight, ChevronLeft, User, Scale, Users, Building, FileDown,
  Loader2, Plus, Trash2, Sparkles, CheckCircle2,
} from 'lucide-react';
import {
  fetchAiDraft,
  fetchCaseAwareDraft,
  generateLegalDocx,
  CASE_AWARE_DOC_TYPES,
  type BuildDocInput,
  type DocType,
  type WizardClient,
  type WizardCase,
  type WizardCourt,
  type WizardParty,
  type WizardLetterheadInfo,
  type CaseAwareContextSummary,
  DOC_TYPE_LABEL_AR,
} from '@/lib/legal-doc-builder';
import type { Letterhead } from '@shared/schema';
import ClientQuickEditModal from './ClientQuickEditModal';
import { useLanguage } from '@/context/LanguageContext';

// ── Types ─────────────────────────────────────────────────────────

export interface PrefillData {
  caseId?: string;          // when set, the case-aware backend is used
  client?: Partial<WizardClient>;
  case?: Partial<WizardCase>;
  parties?: WizardParty[];
  court?: Partial<WizardCourt>;
}

interface DocumentWizardProps {
  prefill?: PrefillData | null;
  onClose: () => void;
}

const CASE_TYPES = ['مدنية', 'تجارية', 'عقارية', 'أسرية', 'شغلية', 'إدارية', 'جنحية', 'جنائية'] as const;
const COURT_LEVELS = ['ابتدائية', 'استئنافية', 'تجارية', 'إدارية', 'محكمة النقض'] as const;

interface DocTypeOption {
  value: DocType;
  label: string;
  description: string;
  caseRequired?: boolean;
}

const DOC_TYPES: DocTypeOption[] = [
  {
    value: 'opening_article',
    label: 'مقال افتتاحي',
    description: 'فتح دعوى جديدة أمام المحكمة',
  },
  {
    value: 'response_memo',
    label: 'مذكرة جوابية',
    description: 'الرد على مذكرة الخصم — مقيدة بنطاقها فقط',
    caseRequired: true,
  },
  {
    value: 'rejoinder_memo',
    label: 'مذكرة تعقيبية',
    description: 'التعقيب على المذكرة الجوابية للخصم — مقيدة بما أثاره',
    caseRequired: true,
  },
  {
    value: 'civil_claim_memo',
    label: 'مذكرة المطالب المدنية',
    description: 'تقرأ المحضر، تحلل وسائل الإثبات والضرر، تؤسس على المتابعة',
    caseRequired: true,
  },
  {
    value: 'criminal_defense_memo',
    label: 'مذكرة دفاع عن متهم',
    description: 'تقرأ المحضر وتستعمل وسائل الإثبات النافية',
    caseRequired: true,
  },
  {
    value: 'free_instruction',
    label: 'تعليمة حرة',
    description: 'اكتب ما تريد وسأنفذه من معطيات الملف',
    caseRequired: true,
  },
];

// ── Helpers ───────────────────────────────────────────────────────

function emptyClient(): WizardClient {
  return { full_name: '', address: '', phone: '', cin: '', email: '' };
}

function emptyCase(): WizardCase {
  return { type: 'مدنية', subject: '', facts: '', claims: '', legal_basis: '' };
}

function emptyCourt(): WizardCourt {
  return { name: '', level: 'ابتدائية', city: '' };
}

function emptyParty(role: 'against' | 'present' = 'against'): WizardParty {
  return { role, name: '', address: '', phone: '', party_type: 'individual' };
}

// ── Component ─────────────────────────────────────────────────────

export default function DocumentWizard({ prefill, onClose }: DocumentWizardProps) {
  const { t } = useLanguage();
  const { toast } = useToast();

  const caseId = prefill?.caseId;
  const isCaseAware = !!caseId; // existing-case mode

  const [step, setStep] = useState(1);
  const [docType, setDocType] = useState<DocType>('opening_article');
  const [userInstruction, setUserInstruction] = useState<string>('');
  const [opponentMemo, setOpponentMemo] = useState<string>('');

  const [client, setClient] = useState<WizardClient>(() => ({
    ...emptyClient(),
    ...(prefill?.client || {}),
  }));
  const [caseInfo, setCaseInfo] = useState<WizardCase>(() => ({
    ...emptyCase(),
    ...(prefill?.case || {}),
  }));
  const [parties, setParties] = useState<WizardParty[]>(() =>
    (prefill?.parties && prefill.parties.length > 0)
      ? prefill.parties.map(p => ({ ...p }))
      : [emptyParty('against')]
  );
  const [court, setCourt] = useState<WizardCourt>(() => ({
    ...emptyCourt(),
    ...(prefill?.court || {}),
  }));

  const [letterheads, setLetterheads] = useState<Letterhead[]>([]);
  const [selectedLetterheadId, setSelectedLetterheadId] = useState<string>('');
  const [generating, setGenerating] = useState(false);
  const [lastContextSummary, setLastContextSummary] = useState<CaseAwareContextSummary | null>(null);
  const [clientEditOpen, setClientEditOpen] = useState(false);

  // Load letterheads on mount
  useEffect(() => {
    apiGet<{ data: Letterhead[] } | Letterhead[]>('/api/crud/letterheads')
      .then((resp) => {
        const arr: Letterhead[] = Array.isArray(resp)
          ? resp
          : (resp && Array.isArray((resp as any).data) ? (resp as any).data : []);
        setLetterheads(arr);
        if (arr.length === 1) setSelectedLetterheadId(arr[0].id);
      })
      .catch(() => {
        toast({ title: 'تعذر تحميل قائمة الترويسات', variant: 'destructive' });
      });
  }, [toast]);

  const selectedLetterhead = useMemo(
    () => letterheads.find((l) => l.id === selectedLetterheadId),
    [letterheads, selectedLetterheadId]
  );

  // ── Step validation ────────────────────────────────────────────

  const validateStep = (s: number): string | null => {
    if (s === 1) {
      if (!client.full_name.trim()) return 'اسم الموكل مطلوب';
      if (!client.address.trim()) return 'عنوان الموكل مطلوب';
      if (!client.phone.trim()) return 'هاتف الموكل مطلوب';
    }
    if (s === 2) {
      if (!caseInfo.subject.trim()) return 'موضوع الدعوى مطلوب';
      // For case-aware mode, AI reads vault docs → facts may be empty.
      // For pre-filing mode, facts are required.
      if (!isCaseAware && (!caseInfo.facts.trim() || caseInfo.facts.trim().length < 30)) {
        return 'الوقائع مطلوبة (30 حرفا على الأقل) — اشرح ما حدث بكلامك';
      }
      // Free-instruction mode REQUIRES the instruction (it's the brief)
      if (docType === 'free_instruction' && (!userInstruction.trim() || userInstruction.trim().length < 15)) {
        return 'تعليمة المحامي مطلوبة (15 حرفا على الأقل) — اشرح ما تريد أن يكتب الذكاء الاصطناعي';
      }
    }
    if (s === 3) {
      // In case-aware mode the opponents come from the case file (case_opponents);
      // empty is OK because the backend already loaded them. Only validate names typed in.
      if (!isCaseAware) {
        const against = parties.filter((p) => p.role === 'against');
        if (against.length === 0) return 'يجب إضافة طرف واحد على الأقل بصفة "ضد"';
      }
      for (const p of parties) {
        if (!p.name.trim()) return 'كل طرف يجب أن يحمل اسما';
      }
    }
    if (s === 4) {
      if (!court.name.trim()) return 'اسم المحكمة مطلوب';
      if (!selectedLetterheadId) return 'اختر ترويسة المحامي';
    }
    return null;
  };

  const canGoNext = validateStep(step) === null;

  const goNext = () => {
    const err = validateStep(step);
    if (err) {
      toast({ title: err, variant: 'destructive' });
      return;
    }
    setStep((s) => Math.min(s + 1, 5));
  };
  const goBack = () => setStep((s) => Math.max(s - 1, 1));

  // ── Party operations ───────────────────────────────────────────

  const addParty = (role: 'against' | 'present') =>
    setParties((arr) => [...arr, emptyParty(role)]);

  const removeParty = (idx: number) =>
    setParties((arr) => arr.filter((_, i) => i !== idx));

  const updateParty = (idx: number, patch: Partial<WizardParty>) =>
    setParties((arr) => arr.map((p, i) => (i === idx ? { ...p, ...patch } : p)));

  // ── Generate ────────────────────────────────────────────────────

  const handleGenerate = async () => {
    for (let s = 1; s <= 4; s++) {
      const err = validateStep(s);
      if (err) {
        toast({ title: `خطأ في الخطوة ${s}: ${err}`, variant: 'destructive' });
        setStep(s);
        return;
      }
    }
    if (!selectedLetterhead) {
      toast({ title: 'اختر ترويسة المحامي أولا', variant: 'destructive' });
      return;
    }

    setGenerating(true);
    try {
      const letterheadInfo: WizardLetterheadInfo = {
        id: selectedLetterhead.id,
        lawyer_name: selectedLetterhead.lawyer_name,
        city: selectedLetterhead.city,
        letterhead_structure: (selectedLetterhead.header_data as any) || null,
      };

      const input: BuildDocInput = {
        doc_type: docType,
        client,
        parties,
        case: caseInfo,
        court,
        letterhead: letterheadInfo,
        case_id: caseId,
        user_instruction: userInstruction || undefined,
        opponent_memo: opponentMemo || undefined,
        save_to_case: true,
      };

      const useCaseAware = isCaseAware && CASE_AWARE_DOC_TYPES.includes(docType);

      toast({
        title: useCaseAware
          ? 'جاري قراءة الملف وصياغة المسودة...'
          : 'جاري الصياغة بالذكاء الاصطناعي...',
        description: useCaseAware
          ? 'الذكاء الاصطناعي يقرأ الوثائق الممسوحة والمذكرات السابقة (30-60 ثانية)'
          : 'قد يستغرق الأمر 20-40 ثانية',
      });

      let draft;
      let summary: CaseAwareContextSummary | null = null;
      if (useCaseAware) {
        const result = await fetchCaseAwareDraft(input);
        draft = result;
        summary = result.contextSummary || null;
        setLastContextSummary(summary);
      } else {
        draft = await fetchAiDraft(input);
      }

      toast({ title: 'جاري توليد ملف Word...' });
      await generateLegalDocx(input, draft);

      const summaryDesc = summary
        ? `استعملت ${summary.vault_docs_used} وثيقة و${summary.prev_memos_used} مذكرة سابقة من الملف${summary.rulings_attached ? ' + قرارات نقض ذات صلة' : ''}`
        : 'تم تنزيل الملف على جهازك';
      toast({ title: '✓ تم التوليد بنجاح', description: summaryDesc });
      onClose();
    } catch (err: any) {
      toast({
        title: 'فشل التوليد',
        description: err?.message || 'خطأ غير معروف',
        variant: 'destructive',
      });
    } finally {
      setGenerating(false);
    }
  };

  // ── Render ──────────────────────────────────────────────────────

  // Available doc types — case-required ones are disabled in pre-filing mode
  const visibleDocTypes = DOC_TYPES.filter((d) => isCaseAware || !d.caseRequired);

  return (
    <div className="max-w-4xl mx-auto p-4 md:p-6 space-y-4">
      {/* Case-aware banner */}
      {isCaseAware && (
        <div className="rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3 text-sm flex items-start gap-2">
          <Sparkles className="h-4 w-4 text-emerald-700 dark:text-emerald-400 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-medium text-emerald-900 dark:text-emerald-200">
              وضع الذكاء الواعي بالملف مفعل
            </p>
            <p className="text-emerald-800 dark:text-emerald-300 text-xs">
              الذكاء الاصطناعي سيقرأ تلقائيا الوثائق الممسوحة والمذكرات السابقة والإجراءات المسجلة في هذا الملف.
            </p>
          </div>
        </div>
      )}

      {/* Doc-type chooser */}
      <Card>
        <CardContent className="p-3">
          <Label className="text-xs text-muted-foreground mb-2 block">نوع الوثيقة المطلوب توليدها</Label>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2">
            {visibleDocTypes.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setDocType(d.value)}
                className={`text-right p-2 rounded-md border transition-colors text-xs ${
                  docType === d.value
                    ? 'bg-primary text-primary-foreground border-primary'
                    : 'bg-background hover:bg-muted border-border'
                }`}
                data-testid={`doc-type-${d.value}`}
              >
                <div className="font-medium">{d.label}</div>
                <div className={`text-[10px] mt-0.5 leading-tight ${docType === d.value ? 'opacity-90' : 'text-muted-foreground'}`}>
                  {d.description}
                </div>
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Stepper */}
      <div className="flex items-center justify-between gap-2 mb-4 overflow-x-auto pb-2">
        {[
          { n: 1, label: 'الموكل', icon: User },
          { n: 2, label: 'الموضوع', icon: Scale },
          { n: 3, label: 'الأطراف', icon: Users },
          { n: 4, label: 'المحكمة', icon: Building },
          { n: 5, label: 'توليد', icon: Sparkles },
        ].map(({ n, label, icon: Icon }, idx, arr) => (
          <div key={n} className="flex items-center gap-2 flex-shrink-0">
            <div
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                step === n
                  ? 'bg-primary text-primary-foreground border-primary'
                  : step > n
                    ? 'bg-muted text-muted-foreground border-muted'
                    : 'bg-background text-muted-foreground border-border'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="hidden sm:inline">{label}</span>
              <span className="text-xs opacity-70">({n})</span>
            </div>
            {idx < arr.length - 1 && <ChevronLeft className="h-4 w-4 text-muted-foreground" />}
          </div>
        ))}
      </div>

      {/* Step 1: Client */}
      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <User className="h-5 w-5" /> بيانات الموكل (الشخص الذي تنوب عنه)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {isCaseAware ? (
              // ── Case-aware mode: read-only card sourced from the case file ──
              <div className="rounded-lg border bg-muted/40 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm text-muted-foreground">
                    تم جلب بيانات الموكل تلقائيا من الملف (مصدر حقيقة وحيد).
                  </p>
                  {prefill?.client && (client as any).id && (
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={() => setClientEditOpen(true)}
                      data-testid="btn-quickedit-client"
                    >
                      تعديل
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  <div><span className="text-muted-foreground">الاسم: </span><strong>{client.full_name || '—'}</strong></div>
                  <div><span className="text-muted-foreground">الهاتف: </span><strong dir="ltr" className="inline-block">{client.phone || '—'}</strong></div>
                  <div className="md:col-span-2"><span className="text-muted-foreground">العنوان: </span><strong>{client.address || '—'}</strong></div>
                  {client.cin && (<div><span className="text-muted-foreground">البطاقة الوطنية: </span><strong dir="ltr" className="inline-block">{client.cin}</strong></div>)}
                  {client.email && (<div><span className="text-muted-foreground">البريد: </span><strong dir="ltr" className="inline-block">{client.email}</strong></div>)}
                </div>
                {(client as any).id && (
                  <ClientQuickEditModal
                    open={clientEditOpen}
                    clientId={(client as any).id}
                    initial={client}
                    onClose={() => setClientEditOpen(false)}
                    onSaved={(updated) => {
                      setClient((prev) => ({ ...prev, ...updated }));
                      toast({ title: '✓ تم تحديث بيانات الموكل' });
                    }}
                  />
                )}
              </div>
            ) : (
              <>
                <div>
                  <Label>الاسم الكامل *</Label>
                  <Input
                    value={client.full_name}
                    onChange={(e) => setClient({ ...client, full_name: e.target.value })}
                    placeholder={t("مثال: محمد بنعلي", "Ex. : Mohammed Benali")}
                    data-testid="input-client-name"
                  />
                </div>
                <div>
                  <Label>العنوان الكامل *</Label>
                  <Textarea
                    value={client.address}
                    onChange={(e) => setClient({ ...client, address: e.target.value })}
                    placeholder={t("رقم 12، شارع محمد الخامس، الرماني", "12, avenue Mohammed V, Rommani")}
                    rows={2}
                    data-testid="input-client-address"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <Label>رقم الهاتف *</Label>
                    <Input
                      value={client.phone}
                      onChange={(e) => setClient({ ...client, phone: e.target.value })}
                      placeholder="06XXXXXXXX"
                      dir="ltr"
                      data-testid="input-client-phone"
                    />
                  </div>
                  <div>
                    <Label>البطاقة الوطنية (CIN)</Label>
                    <Input
                      value={client.cin || ''}
                      onChange={(e) => setClient({ ...client, cin: e.target.value })}
                      placeholder={t("اختياري", "Optionnel")}
                      dir="ltr"
                      data-testid="input-client-cin"
                    />
                  </div>
                </div>
                <div>
                  <Label>البريد الإلكتروني (اختياري)</Label>
                  <Input
                    value={client.email || ''}
                    onChange={(e) => setClient({ ...client, email: e.target.value })}
                    placeholder="email@example.com"
                    dir="ltr"
                    type="email"
                  />
                </div>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 2: Case Subject */}
      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Scale className="h-5 w-5" /> موضوع الدعوى
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isCaseAware && (
              <div>
                <Label>نوع الدعوى *</Label>
                <Select
                  value={caseInfo.type}
                  onValueChange={(v) => setCaseInfo({ ...caseInfo, type: v })}
                >
                  <SelectTrigger data-testid="select-case-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CASE_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>{t}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>عنوان موجز للموضوع *</Label>
              <Input
                value={caseInfo.subject}
                onChange={(e) => setCaseInfo({ ...caseInfo, subject: e.target.value })}
                placeholder={t("مثال: المطالبة بالتعويض عن حادثة سير", "Ex. : demande d'indemnisation suite à un accident de la route")}
                data-testid="input-case-subject"
              />
            </div>
            <div>
              <Label>
                الوقائع — اشرح ما حدث بكلامك العادي
                {!isCaseAware && ' *'}
                {isCaseAware && (
                  <span className="text-xs font-normal text-muted-foreground mr-2">
                    (اختياري — الذكاء الاصطناعي سيقرأ وثائق الملف تلقائيا)
                  </span>
                )}
              </Label>
              <Textarea
                value={caseInfo.facts}
                onChange={(e) => setCaseInfo({ ...caseInfo, facts: e.target.value })}
                placeholder={
                  isCaseAware
                    ? 'يمكنك إضافة وقائع إضافية لم تذكر في الوثائق الممسوحة، أو تركه فارغا ليعتمد الذكاء الاصطناعي على الوثائق فقط.'
                    : `اكتب الوقائع بأسلوبك العادي. الذكاء الاصطناعي سيحولها إلى صياغة قانونية رسمية.\n\nمثال: في يوم 10/03/2026 على الساعة العاشرة صباحا، كان الموكل يقود سيارته في الطريق الوطنية رقم 1، وفجأة اصطدمت به سيارة أخرى من الخلف كانت يقودها السيد X بسرعة مفرطة...`
                }
                rows={isCaseAware ? 4 : 8}
                data-testid="input-case-facts"
              />
              {!isCaseAware && (
                <p className="text-xs text-muted-foreground mt-1">
                  {caseInfo.facts.length} حرف — كلما كانت التفاصيل أدق، كانت الصياغة أفضل
                </p>
              )}
            </div>

            {/* Free instruction box — required for free_instruction, optional otherwise */}
            <div>
              <Label>
                تعليمة المحامي
                {docType === 'free_instruction' ? ' *' : ' (اختياري — توجيهات إضافية)'}
              </Label>
              <Textarea
                value={userInstruction}
                onChange={(e) => setUserInstruction(e.target.value)}
                placeholder={
                  docType === 'free_instruction'
                    ? 'اكتب بالضبط ما تريد توليده. مثال:\n— "اكتب لي طلب رد القاضي بسبب صلة قرابة بأحد الأطراف"\n— "اكتب طعنا بالاستئناف ضد الحكم الابتدائي مع التركيز على خرق حقوق الدفاع"\n— "اكتب طلب إجراء خبرة هندسية لتقييم الأضرار"'
                    : 'وجه الذكاء الاصطناعي بأي تعليمات خاصة (نبرة، تركيز، استثناءات...).'
                }
                rows={docType === 'free_instruction' ? 6 : 3}
                data-testid="input-user-instruction"
              />
            </div>

            {/* Opponent memo — response and rejoinder memos */}
            {(docType === 'response_memo' || docType === 'rejoinder_memo') && (
              <div>
                <Label>
                  مذكرة الخصم (اختياري — أو ارفعها في الخزانة الرقمية للملف)
                </Label>
                <Textarea
                  value={opponentMemo}
                  onChange={(e) => setOpponentMemo(e.target.value)}
                  placeholder={t("الصق هنا نص مذكرة الخصم. الذكاء الاصطناعي سيرد عليها نقطة بنقطة دون فتح نقاش جديد.", "Collez ici le mémoire adverse. L'IA y répondra point par point sans ouvrir de nouveau débat.")}
                  rows={6}
                  data-testid="input-opponent-memo"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  ⚠️ {docType === 'rejoinder_memo' ? 'المذكرة التعقيبية' : 'المذكرة الجوابية'} ستلتزم حصرا بنطاق ما أثاره الخصم.
                </p>
              </div>
            )}

            <div>
              <Label>الطلبات (اختياري) — ما الذي يطلبه الموكل؟</Label>
              <Textarea
                value={caseInfo.claims || ''}
                onChange={(e) => setCaseInfo({ ...caseInfo, claims: e.target.value })}
                placeholder={t("مثال: التعويض عن الأضرار المادية بمبلغ 50,000 درهم، والتعويض عن الضرر المعنوي بمبلغ 30,000 درهم...", "Ex. : 50 000 DH de dommages matériels et 30 000 DH de préjudice moral...")}
                rows={3}
              />
            </div>
            <div>
              <Label>أساس قانوني (اختياري) — فصول/قوانين تريد الاستناد إليها</Label>
              <Input
                value={caseInfo.legal_basis || ''}
                onChange={(e) => setCaseInfo({ ...caseInfo, legal_basis: e.target.value })}
                placeholder={t("مثال: الفصل 77 و78 من ق ل ع، الفصل 88 من ق م م", "Ex. : art. 77 et 78 du DOC, art. 88 du CPC")}
              />
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Parties */}
      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" /> الأطراف الأخرى
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-2">
              أضف كل الأطراف، وحدد لكل واحد صفته:
              <Badge variant="destructive" className="mx-1">ضد</Badge>
              (الخصوم) أو
              <Badge variant="secondary" className="mx-1">بحضور</Badge>
              (مدخلون في الدعوى دون كونهم خصوما)
            </p>
          </CardHeader>
          <CardContent className="space-y-3">
            {parties.map((p, idx) => (
              <div
                key={idx}
                className="border rounded-lg p-4 space-y-3 bg-muted/30"
                data-testid={`party-card-${idx}`}
              >
                <div className="flex items-center justify-between">
                  <RadioGroup
                    value={p.role}
                    onValueChange={(v) => updateParty(idx, { role: v as any })}
                    className="flex gap-4"
                  >
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="against" id={`r-against-${idx}`} />
                      <Label htmlFor={`r-against-${idx}`} className="cursor-pointer font-medium">
                        ضد
                      </Label>
                    </div>
                    <div className="flex items-center gap-2">
                      <RadioGroupItem value="present" id={`r-present-${idx}`} />
                      <Label htmlFor={`r-present-${idx}`} className="cursor-pointer font-medium">
                        بحضور
                      </Label>
                    </div>
                  </RadioGroup>
                  {parties.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => removeParty(idx)}
                      data-testid={`btn-remove-party-${idx}`}
                    >
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <Label>الاسم *</Label>
                    <Input
                      value={p.name}
                      onChange={(e) => updateParty(idx, { name: e.target.value })}
                      placeholder={t("اسم الشخص أو الجهة", "Nom de la personne ou de l'organisme")}
                    />
                  </div>
                  <div>
                    <Label>الهاتف</Label>
                    <Input
                      value={p.phone || ''}
                      onChange={(e) => updateParty(idx, { phone: e.target.value })}
                      dir="ltr"
                    />
                  </div>
                </div>
                <div>
                  <Label>العنوان</Label>
                  <Textarea
                    value={p.address}
                    onChange={(e) => updateParty(idx, { address: e.target.value })}
                    rows={2}
                  />
                </div>
              </div>
            ))}
            <div className="flex gap-2 flex-wrap">
              <Button
                variant="outline"
                onClick={() => addParty('against')}
                data-testid="btn-add-against"
              >
                <Plus className="h-4 w-4 ml-2" /> إضافة طرف "ضد"
              </Button>
              <Button
                variant="outline"
                onClick={() => addParty('present')}
                data-testid="btn-add-present"
              >
                <Plus className="h-4 w-4 ml-2" /> إضافة طرف "بحضور"
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 4: Court & Letterhead */}
      {step === 4 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Building className="h-5 w-5" /> المحكمة والترويسة
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label>اسم المحكمة *</Label>
              <Input
                value={court.name}
                onChange={(e) => setCourt({ ...court, name: e.target.value })}
                placeholder={t("المحكمة الابتدائية بالرماني", "Tribunal de première instance de Rommani")}
                data-testid="input-court-name"
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {!isCaseAware && (
                <div>
                  <Label>درجة المحكمة</Label>
                  <Select
                    value={court.level || 'ابتدائية'}
                    onValueChange={(v) => setCourt({ ...court, level: v })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COURT_LEVELS.map((l) => (
                        <SelectItem key={l} value={l}>{l}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
              <div>
                <Label>المدينة (تظهر في "حرر بـ ...")</Label>
                <Input
                  value={court.city || ''}
                  onChange={(e) => setCourt({ ...court, city: e.target.value })}
                  placeholder={t("الرباط", "Rabat")}
                />
              </div>
            </div>
            {isCaseAware && court.level && (
              <p className="text-xs text-muted-foreground">
                درجة المحكمة محسومة من بيانات الملف: <strong>{court.level}</strong>
              </p>
            )}
            <Separator />
            <div>
              <Label>ترويسة المحامي *</Label>
              {letterheads.length === 0 ? (
                <p className="text-sm text-muted-foreground p-3 border rounded-md mt-1">
                  لا توجد ترويسات محفوظة. اذهب إلى "الترويسات" من القائمة الجانبية لإنشاء واحدة.
                </p>
              ) : (
                <Select value={selectedLetterheadId} onValueChange={setSelectedLetterheadId}>
                  <SelectTrigger data-testid="select-letterhead">
                    <SelectValue placeholder={t("اختر الترويسة", "Choisir l'en-tête")} />
                  </SelectTrigger>
                  <SelectContent>
                    {letterheads.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.lawyer_name}{l.city ? ` — ${l.city}` : ''}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 5: Generate */}
      {step === 5 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5" /> مراجعة وتوليد
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-3 text-sm">
              <SummaryRow label="نوع الوثيقة" value={DOC_TYPE_LABEL_AR[docType]} />
              <SummaryRow label="الموكل" value={`${client.full_name} — ${client.phone}`} />
              <SummaryRow label="العنوان" value={client.address} />
              <SummaryRow label="موضوع الدعوى" value={caseInfo.subject} />
              <SummaryRow label="نوع الدعوى" value={caseInfo.type} />
              <SummaryRow
                label="الأطراف"
                value={
                  <div className="space-y-1">
                    {parties.filter((p) => p.role === 'against').length > 0 && (
                      <div>
                        <Badge variant="destructive" className="ml-2">ضد</Badge>
                        {parties.filter((p) => p.role === 'against').map((p) => p.name).join('، ')}
                      </div>
                    )}
                    {parties.filter((p) => p.role === 'present').length > 0 && (
                      <div>
                        <Badge variant="secondary" className="ml-2">بحضور</Badge>
                        {parties.filter((p) => p.role === 'present').map((p) => p.name).join('، ')}
                      </div>
                    )}
                  </div>
                }
              />
              <SummaryRow label="المحكمة" value={`${court.name} (${court.level})`} />
              <SummaryRow label="الترويسة" value={selectedLetterhead?.lawyer_name || '—'} />
            </div>

            <Separator />

            <div className="bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 rounded-md p-3 text-sm">
              <p className="font-medium mb-1 flex items-center gap-2">
                <Sparkles className="h-4 w-4" /> ماذا يحدث الآن؟
              </p>
              <ol className="list-decimal list-inside space-y-1 text-muted-foreground">
                <li>الذكاء الاصطناعي يحول الوقائع التي كتبتها إلى صياغة قانونية احترافية</li>
                <li>يضيف الأساس القانوني المناسب من القانون المغربي</li>
                <li>يولد ملف Word جاهز مع ترويستك</li>
                <li>تنزل الملف وتراجعه/تعدله حسب الحاجة قبل الإيداع</li>
              </ol>
            </div>

            <Button
              onClick={handleGenerate}
              disabled={generating}
              className="w-full"
              size="lg"
              data-testid="btn-generate"
            >
              {generating ? (
                <>
                  <Loader2 className="h-5 w-5 ml-2 animate-spin" /> جاري التوليد...
                </>
              ) : (
                <>
                  <FileDown className="h-5 w-5 ml-2" /> توليد المستند وتنزيله
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Navigation */}
      <div className="flex items-center justify-between gap-2 sticky bottom-0 bg-background p-3 border-t">
        <Button
          variant="outline"
          onClick={step === 1 ? onClose : goBack}
          disabled={generating}
          data-testid="btn-back"
        >
          <ChevronRight className="h-4 w-4 ml-1" />
          {step === 1 ? 'إلغاء' : 'السابق'}
        </Button>
        {step < 5 ? (
          <Button onClick={goNext} disabled={!canGoNext} data-testid="btn-next">
            التالي
            <ChevronLeft className="h-4 w-4 mr-1" />
          </Button>
        ) : (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <CheckCircle2 className="h-4 w-4 text-green-600" />
            جاهز للتوليد
          </div>
        )}
      </div>
    </div>
  );
}

// ── Helpers ───────────────────────────────────────────────────────

function SummaryRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-3 py-1">
      <span className="font-medium text-muted-foreground min-w-[120px]">{label}:</span>
      <span className="flex-1">{value || <em className="text-muted-foreground">—</em>}</span>
    </div>
  );
}
