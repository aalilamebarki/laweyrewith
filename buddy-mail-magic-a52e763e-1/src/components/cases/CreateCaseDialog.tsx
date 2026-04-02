import { getAuthToken } from '@/lib/authClient';
import { arabicAndThoseWith } from '@/lib/formatters';
import { useState, useEffect, useMemo } from 'react';
import { useFormPersist } from '@/hooks/useFormPersist';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Plus, X, ChevronsUpDown, Check, UserPlus, UserRoundPlus, AlertTriangle } from 'lucide-react';
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';
import { useClients } from '@/hooks/useClients';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { CaseNumberInput } from '@/components/cases/CaseNumberInput';
import { getCategoryFromCode, CASE_CODE_MAP, COURT_HIERARCHY, filterAppellateByCode, validateHierarchy, findAppellateByPrimary, buildFlatCourtList, type AppellateCourt, type FlatCourtEntry } from '@/lib/court-mapping';

/* ─── Types ─── */
export interface Opponent {
  name: string;
  address: string;
  phone: string;
}

export interface PresenceParty {
  name: string;
  address: string;
  phone: string;
}

export interface CaseForm {
  title: string;
  case_type: string;
  description: string;
  client_id: string;
  court: string;
  case_number_raw: string;
  internal_ref: string;
}

/* ─── Constants ─── */
const emptyForm: CaseForm = { title: '', case_type: '', description: '', client_id: '', court: '', case_number_raw: '', internal_ref: '' };
const emptyOpponent: Opponent = { name: '', address: '', phone: '' };
const NIYABA = 'النيابة العامة';
const HIDDEN_ADDRESS_PARTIES = [NIYABA, 'قاضي التوثيق', 'قاضي شؤون القاصرين'];
export const caseTypes = ['مدني', 'جنائي', 'تجاري', 'إداري', 'عقاري', 'أسري', 'شغل', 'آخر'];

/** يحدد نوع الملف الدقيق من رمز القضية الرسمي (4 أرقام) بالاعتماد على لائحة الرموز الرسمية */
function getCaseTypeFromCode(code: string): string {
  if (!code || code.length !== 4) return '';
  // الاسم الرسمي الدقيق من لائحة محاكم أولاً
  if (CASE_CODE_MAP[code]) return CASE_CODE_MAP[code];
  // fallback → تصنيف عام
  const cat = getCategoryFromCode(code);
  if (cat === 'commercial') return 'تجاري';
  if (cat === 'administrative') return 'إداري';
  const prefix = code.substring(0, 2);
  if (['21','22','23','24','25','26','27','28','29','31','32','41'].includes(prefix)) return 'جنائي';
  if (prefix === '16') return 'أسري';
  if (prefix === '15') return 'شغل';
  if (prefix === '14') return 'عقاري';
  return 'مدني';
}

const isNiyaba = (name: string) => HIDDEN_ADDRESS_PARTIES.includes(name.trim());

const categoryLabels: Record<string, string> = {
  civil: 'مدني / جنائي / أسري',
  commercial: 'تجاري',
  administrative: 'إداري',
};

/* ─── Props ─── */
interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (caseId: string) => void;
  preselectedClientId?: string;
  editingCase?: unknown;
}

type CaseDraft = { form: CaseForm; opponents: Opponent[]; presenceParties: PresenceParty[]; againstAllInterested: boolean };

const CreateCaseDialog = ({ open, onOpenChange, onCreated, preselectedClientId, editingCase }: Props) => {
  const { clients, setClients } = useClients();
  const { user } = useAuth();

  // ── مسودة تلقائية — حفظ النموذج واستئنافه عند إعادة الفتح ──
  const draft = useFormPersist<CaseDraft>('draft-create-case');

  const [form, setForm] = useState<CaseForm>(emptyForm);
  const [opponents, setOpponents] = useState<Opponent[]>([{ ...emptyOpponent }]);
  const [presenceParties, setPresenceParties] = useState<PresenceParty[]>([]);
  const [againstAllInterested, setAgainstAllInterested] = useState(false);
  const [saving, setSaving] = useState(false);

  // Court selection — single flat dropdown
  const [courtLevel, setCourtLevel] = useState('');
  const [courtPopoverOpen, setCourtPopoverOpen] = useState(false);
  const [courtSearchTerm, setCourtSearchTerm] = useState('');
  const [selectedAppellateIdx, setSelectedAppellateIdx] = useState<number>(-1);
  const [selectedCourtEntry, setSelectedCourtEntry] = useState<FlatCourtEntry | null>(null);

  // Client
  const [clientPopoverOpen, setClientPopoverOpen] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [addClientDialogOpen, setAddClientDialogOpen] = useState(false);
  const [newClientName, setNewClientName] = useState('');

  // Reset form on open
  useEffect(() => {
    if (!open) return;
    if (editingCase) {
      setForm({
        title: editingCase.title || '',
        case_type: editingCase.case_type || '',
        description: editingCase.description || '',
        client_id: editingCase.client_id || '',
        court: editingCase.court || '',
        case_number_raw: editingCase.case_number || '',
        internal_ref: (editingCase as any).internal_ref || '',
      });
      apiGet<{ data: any[] }>(`/api/crud/case-opponents?case_id=${editingCase.id}`).then(({ data }) => {
        if (data && data.length > 0) {
          const opps = data.filter((o: any) => o.party_type !== 'presence');
          const pres = data.filter((o: any) => o.party_type === 'presence');
          const isAll = opps.length === 1 && opps[0].name === 'كل من له المصلحة';
          setAgainstAllInterested(isAll);
          setOpponents(isAll ? [{ ...emptyOpponent }] : opps.map((o: any) => ({ name: o.name, address: o.address || '', phone: o.phone || '' })));
          setPresenceParties(pres.map((o: any) => ({ name: o.name, address: o.address || '', phone: o.phone || '' })));
        } else {
          setOpponents([{ name: editingCase.opposing_party || '', address: editingCase.opposing_party_address || '', phone: editingCase.opposing_party_phone || '' }]);
          setPresenceParties([]);
          setAgainstAllInterested(false);
        }
      });
      // Auto-detect court level from existing court
      if (editingCase.court) {
        const parentIdx = findAppellateByPrimary(editingCase.court);
        if (parentIdx >= 0) {
          setCourtLevel('ابتدائية');
          setSelectedAppellateIdx(parentIdx);
        } else {
          const acIdx = COURT_HIERARCHY.findIndex(ac => ac.label === editingCase.court);
          if (acIdx >= 0) {
            setCourtLevel('استئناف');
            setSelectedAppellateIdx(acIdx);
          } else if (editingCase.court === 'محكمة النقض') {
            setCourtLevel('نقض');
          }
        }
      }
    } else {
      // استئناف المسودة المحفوظة إن وُجدت، وإلا نموذج فارغ
      const saved = draft.get();
      if (saved) {
        setForm(saved.form);
        setOpponents(saved.opponents.length ? saved.opponents : [{ ...emptyOpponent }]);
        setPresenceParties(saved.presenceParties);
        setAgainstAllInterested(saved.againstAllInterested);
      } else {
        setForm({ ...emptyForm, client_id: preselectedClientId || '' });
        setOpponents([{ ...emptyOpponent }]);
        setPresenceParties([]);
        setAgainstAllInterested(false);
        setCourtLevel('');
        setSelectedAppellateIdx(-1);
        setSelectedCourtEntry(null);
      }
    }
    setCourtSearchTerm('');
  }, [open, editingCase, preselectedClientId]);

  // ── حفظ المسودة كلما تغيّرت الحقول (لملفات جديدة فقط) ──
  useEffect(() => {
    if (!open || editingCase) return;
    draft.save({ form, opponents, presenceParties, againstAllInterested });
  }, [form, opponents, presenceParties, againstAllInterested, open]);

  const updateField = (field: keyof CaseForm, value: string) => setForm(prev => ({ ...prev, [field]: value }));

  /* ─── اقتراح نوع الملف تلقائياً من رمز القضية (لملفات جديدة فقط) ─── */
  const parsedCodeForAutoType = useMemo(() => {
    const parts = form.case_number_raw.split('/');
    return parts[1]?.trim() || '';
  }, [form.case_number_raw]);

  useEffect(() => {
    if (editingCase) return;
    if (parsedCodeForAutoType.length === 4) {
      const suggested = getCaseTypeFromCode(parsedCodeForAutoType);
      if (suggested && !form.case_type) {
        setForm(prev => ({ ...prev, case_type: suggested }));
      }
    }
  }, [parsedCodeForAutoType, editingCase]);

  /* ─── Derived: case code and category ─── */
  const parsedCode = useMemo(() => {
    const parts = form.case_number_raw.split('/');
    return parts[1]?.trim() || '';
  }, [form.case_number_raw]);

  const codeCategory = useMemo(() => {
    return parsedCode.length === 4 ? getCategoryFromCode(parsedCode) : null;
  }, [parsedCode]);

  /** Flat court list — single searchable dropdown */
  const flatCourtList = useMemo(() => {
    let list = buildFlatCourtList(parsedCode.length === 4 ? parsedCode : undefined);
    if (courtSearchTerm) {
      const q = courtSearchTerm.toLowerCase();
      list = list.filter(c => c.label.toLowerCase().includes(q) || c.portalLabel.toLowerCase().includes(q) || (c.parentLabel || '').toLowerCase().includes(q));
    }
    return list;
  }, [parsedCode, courtSearchTerm]);

  /** Hierarchy validation — mismatch between code and selected court */
  const hierarchyError = useMemo(() => {
    if (selectedAppellateIdx >= 0 && parsedCode.length === 4) {
      return validateHierarchy(parsedCode, selectedAppellateIdx);
    }
    return null;
  }, [parsedCode, selectedAppellateIdx]);

  /* ─── Opponents ─── */
  const updateOpponent = (i: number, field: keyof Opponent, value: string) =>
    setOpponents(prev => prev.map((o, idx) => idx === i ? { ...o, [field]: value } : o));
  const addOpponent = () => setOpponents(prev => [...prev, { ...emptyOpponent }]);
  const removeOpponent = (i: number) => { if (opponents.length > 1) setOpponents(prev => prev.filter((_, idx) => idx !== i)); };

  /* ─── Presence ─── */
  const updatePresenceParty = (i: number, field: keyof PresenceParty, value: string) =>
    setPresenceParties(prev => prev.map((p, idx) => idx === i ? { ...p, [field]: value } : p));
  const addPresenceParty = () => setPresenceParties(prev => [...prev, { name: '', address: '', phone: '' }]);
  const removePresenceParty = (i: number) => setPresenceParties(prev => prev.filter((_, idx) => idx !== i));
  /* ─── Client filtering ─── */
  const filteredClients = useMemo(() => {
    if (!clientSearch) return clients;
    const q = clientSearch.toLowerCase();
    return clients.filter(c => c.full_name.toLowerCase().includes(q));
  }, [clients, clientSearch]);

  const selectedClientLabel = form.client_id ? clients.find(c => c.id === form.client_id)?.full_name : '';

  const handleAddQuickClient = async () => {
    if (!newClientName.trim()) { toast.error('اسم الموكل مطلوب'); return; }
    try {
      const { data } = await apiPost<{ data: any }>('/api/crud/clients', { full_name: newClientName.trim() });
      setClients(prev => [...prev, data].sort((a, b) => a.full_name.localeCompare(b.full_name)));
      updateField('client_id', data.id);
    } catch { toast.error('خطأ في إضافة الموكل'); return; }
    setNewClientName('');
    setAddClientDialogOpen(false);
    toast.success('تم إضافة الموكل');
  };

  /* ─── Save ─── */
  const handleSave = async () => {
    if (!form.title.trim()) { toast.error('عنوان الملف مطلوب'); return; }
    if (!form.client_id) { toast.error('يجب اختيار الموكل'); return; }
    if (!form.court.trim()) { toast.error('المحكمة مطلوبة'); return; }
    if (!form.case_type) { toast.error('نوع الملف مطلوب'); return; }
    if (hierarchyError) { toast.error(hierarchyError); return; }

    const ALL_INTERESTED = 'كل من له المصلحة';
    const hasNiyabaPresence = presenceParties.some(p => isNiyaba(p.name));
    const validOpponents = againstAllInterested ? [] : opponents.filter(o => o.name.trim());

    if (!againstAllInterested && !hasNiyabaPresence && validOpponents.length === 0) {
      toast.error('يجب إضافة خصم واحد على الأقل أو تفعيل "كل من له المصلحة"');
      return;
    }

    const names = validOpponents.map(o => o.name.trim());
    if (new Set(names).size !== names.length) { toast.error('لقد سبق إدخال هذا المدعى عليه'); return; }

    for (const opp of validOpponents) {
      if (!isNiyaba(opp.name) && !opp.address.trim()) {
        toast.error(`عنوان الخصم "${opp.name}" مطلوب`);
        return;
      }
    }

    for (const p of presenceParties.filter(p => p.name.trim())) {
      if (!isNiyaba(p.name) && !p.address.trim()) {
        toast.error(`عنوان الطرف بحضور "${p.name}" مطلوب`);
        return;
      }
    }

    setSaving(true);
    try {
      let opposingSummary: string | null = null;
      let oppAddress: string | null = null;
      let oppPhone: string | null = null;
      if (againstAllInterested) {
        opposingSummary = ALL_INTERESTED;
      } else if (validOpponents.length > 0) {
        opposingSummary = validOpponents.length > 1 ? `${validOpponents[0].name.trim()} ${arabicAndThoseWith(validOpponents[0].name.trim())}` : validOpponents[0].name.trim();
        oppAddress = validOpponents[0].address.trim() || null;
        oppPhone = validOpponents[0].phone.trim() || null;
      } else if (hasNiyabaPresence) {
        opposingSummary = NIYABA;
      }

      const cnParts = form.case_number_raw.split('/');
      const hasFullNumber = cnParts.length === 3 && cnParts[0].trim() && cnParts[1].trim().length === 4 && cnParts[2].trim().length === 4;
      const caseNum = hasFullNumber ? form.case_number_raw.trim() : null;
      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        case_type: form.case_type,
        description: form.description.trim() || null,
        client_id: form.client_id,
        opposing_party: opposingSummary,
        opposing_party_address: oppAddress,
        opposing_party_phone: oppPhone,
        court: form.court.trim(),
        court_level: courtLevel || 'ابتدائية',
        case_number: caseNum,
        assigned_to: user?.id ?? null,
        // المرجع الداخلي — إن تُرك فارغاً يُولَّد تلقائياً في السيرفر
        internal_ref: form.internal_ref.trim() || null,
      };

      let caseId: string;
      if (editingCase) {
        await apiPut(`/api/crud/cases/${editingCase.id}`, payload);
        caseId = editingCase.id;
        await apiDelete(`/api/crud/case-opponents/by-case/${caseId}`);
      } else {
        const { data } = await apiPost<{ data: { id: string } }>('/api/crud/cases', payload);
        caseId = data.id;
      }

      const validPresence = presenceParties.filter(p => p.name.trim());
      const opponentsPayload = againstAllInterested
        ? [{ case_id: caseId, name: ALL_INTERESTED, address: null, phone: null, sort_order: 0, party_type: 'opponent' }]
        : validOpponents.map((o, i) => ({ case_id: caseId, name: o.name.trim(), address: o.address.trim() || null, phone: o.phone.trim() || null, sort_order: i, party_type: 'opponent' }));
      const presencePayload = validPresence.map((p, i) => ({ case_id: caseId, name: p.name.trim(), address: p.address.trim() || null, phone: p.phone.trim() || null, sort_order: i, party_type: 'presence' }));
      await apiPost('/api/crud/case-opponents', [...opponentsPayload, ...presencePayload]);

      toast.success(editingCase ? 'تم تحديث الملف' : 'تم إنشاء الملف بنجاح');
      if (!editingCase) draft.clear();
      onOpenChange(false);
      onCreated(caseId);

      // جلب البيانات تلقائياً من بوابة محاكم عند إنشاء ملف جديد برقم قضية
      if (!editingCase && caseNum && selectedCourtEntry) {
        toast.info('⏳ جاري جلب البيانات من بوابة محاكم... (60-90 ثانية)', { duration: 6000 });
        triggerAutoSync(caseId, caseNum, selectedCourtEntry);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'حدث خطأ غير متوقع';
      // رسالة خاصة لتكرار رقم الملف (409)
      if (msg.includes('موجود فعلاً')) {
        toast.error(msg, {
          duration: 7000,
          description: 'لا يمكن إضافة نفس رقم الملف مرتين في المحكمة ذاتها.',
        });
      } else {
        toast.error(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  /** Handle selecting a court from the flat list */
  const handleSelectCourt = (entry: FlatCourtEntry) => {
    updateField('court', entry.label);
    setCourtLevel(entry.level);
    setSelectedAppellateIdx(entry.appellateIdx);
    setSelectedCourtEntry(entry);
    setCourtPopoverOpen(false);
    setCourtSearchTerm('');
  };

  /**
   * جلب بيانات الملف من بوابة محاكم في الخلفية
   */
  const triggerAutoSync = async (caseId: string, caseNumber: string, courtEntry: FlatCourtEntry | null) => {
    if (!courtEntry) return;
    try {
      const accessToken = getAuthToken();

      let appealCourt = '';
      let firstInstanceCourt: string | undefined;

      if (courtEntry.level === 'ابتدائية' && courtEntry.appellateIdx >= 0) {
        const appellate = COURT_HIERARCHY[courtEntry.appellateIdx];
        appealCourt = appellate?.portalLabel || courtEntry.portalLabel;
        firstInstanceCourt = courtEntry.portalLabel;
      } else {
        appealCourt = courtEntry.portalLabel;
      }

      const syncHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (accessToken) syncHeaders['Authorization'] = `Bearer ${accessToken}`;
      const res = await fetch(`/api/mahakim/sync/${caseId}`, {
        method: 'POST',
        headers: syncHeaders,
        body: JSON.stringify({
          appealCourt,
          firstInstanceCourt,
          caseNumber,
          userId: user?.id,
          accessToken,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.warning(`تم إنشاء الملف، لكن جلب البيانات فشل: ${data.error || 'خطأ غير محدد'}`, { duration: 8000 });
      } else {
        const parts: string[] = [];
        if (data.procedures_saved > 0) parts.push(`${data.procedures_saved} إجراء`);
        if (data.opponents_saved > 0) parts.push(`${data.opponents_saved} طرف`);
        if (data.session_created) parts.push('جلسة مقبلة');
        if (data.national_number) parts.push(`ر.و: ${data.national_number}`);
        const detail = parts.length > 0 ? ` (${parts.join(' · ')})` : '';
        toast.success(`✅ تم جلب البيانات من بوابة محاكم${detail}`, { duration: 7000 });
        if (data.is_final_judgment) {
          toast.warning('⚖️ تنبيه: صدر في هذا الملف حكم نهائي', { duration: 10000 });
        }
      }
    } catch {
      toast.warning('تعذّر الاتصال بخدمة المحاكم — يمكنك المزامنة لاحقاً من صفحة الملف', { duration: 8000 });
    }
  };

  const selectedAppellate = selectedAppellateIdx >= 0 ? COURT_HIERARCHY[selectedAppellateIdx] : null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto" dir="rtl">
          <DialogHeader>
            <DialogTitle>{editingCase ? 'تعديل الملف' : 'إنشاء ملف جديد'}</DialogTitle>
            <DialogDescription>{editingCase ? 'قم بتعديل بيانات الملف' : 'أدخل بيانات الملف الجديد'}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {/* Client */}
            <div>
              <Label>الموكل *</Label>
              <Popover open={clientPopoverOpen} onOpenChange={setClientPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    {selectedClientLabel || 'ابحث عن الموكل أو أضف جديد...'}
                    <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                  <Command shouldFilter={false}>
                    <CommandInput placeholder="ابحث باسم الموكل..." value={clientSearch} onValueChange={setClientSearch} />
                    <CommandList>
                      <CommandEmpty className="p-2">
                        <Button variant="ghost" className="w-full justify-start gap-2 text-primary" onClick={() => { setNewClientName(clientSearch); setAddClientDialogOpen(true); setClientPopoverOpen(false); }}>
                          <UserPlus className="h-4 w-4" /> إضافة "{clientSearch}" كموكل جديد
                        </Button>
                      </CommandEmpty>
                      <CommandGroup>
                        {filteredClients.map(c => (
                          <CommandItem key={c.id} value={c.id} onSelect={() => { updateField('client_id', c.id); setClientPopoverOpen(false); setClientSearch(''); }}>
                            <Check className={cn("ml-2 h-4 w-4", form.client_id === c.id ? "opacity-100" : "opacity-0")} />
                            {c.full_name}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                      {clientSearch && filteredClients.length > 0 && (
                        <CommandGroup>
                          <CommandItem onSelect={() => { setNewClientName(clientSearch); setAddClientDialogOpen(true); setClientPopoverOpen(false); }}>
                            <UserPlus className="ml-2 h-4 w-4 text-primary" />
                            <span className="text-primary">إضافة "{clientSearch}" كموكل جديد</span>
                          </CommandItem>
                        </CommandGroup>
                      )}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            {/* Title */}
            <div>
              <Label>عنوان الملف *</Label>
              <Input value={form.title} onChange={e => updateField('title', e.target.value)} placeholder="مثال: نزاع عقاري - الدار البيضاء" />
            </div>

            {/* المرجع الداخلي */}
            <div>
              <Label className="flex items-center gap-1">
                مرجعنا
                <span className="text-[10px] text-muted-foreground font-normal">(يُولَّد تلقائياً إن تُرك فارغاً)</span>
              </Label>
              <Input
                value={form.internal_ref}
                onChange={e => updateField('internal_ref', e.target.value)}
                placeholder="مثال: 5/2026"
                className="font-mono text-sm"
                dir="ltr"
              />
              <p className="text-[10px] text-muted-foreground mt-1">
                يظهر هذا الرقم كـ "مرجعنا" في الطلبات القانونية المُنشأة من هذا الملف
              </p>
            </div>

            {/* Case Number */}
            <div className="space-y-2">
              <Label>رقم الملف</Label>
              <CaseNumberInput
                value={form.case_number_raw}
                onChange={v => {
                  updateField('case_number_raw', v);
                  // Reset appellate selection when code changes
                  setSelectedAppellateIdx(-1);
                  updateField('court', courtLevel === 'نقض' ? 'محكمة النقض' : '');
                }}
                placeholder="رقم/رمز/سنة — مثال: 1/1401/2025"
              />
              <p className="text-[10px] text-muted-foreground">
                اكتب الرقم ثم / ثم الرمز (4 أرقام) ثم السنة — السلاش يُضاف تلقائياً بعد الرمز
              </p>
              {/* Show detected category */}
              {codeCategory && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                  {categoryLabels[codeCategory]} — سيتم تصفية المحاكم تلقائياً
                </Badge>
              )}
            </div>

            {/* Case Type */}
            {(() => {
              const specificLabel = parsedCode.length === 4 ? CASE_CODE_MAP[parsedCode] : '';
              return (
                <div>
                  <Label>نوع الملف *</Label>
                  <Select value={form.case_type} onValueChange={v => updateField('case_type', v)}>
                    <SelectTrigger><SelectValue placeholder="اختر النوع" /></SelectTrigger>
                    <SelectContent>
                      {specificLabel && !caseTypes.includes(specificLabel) && (
                        <SelectItem key={specificLabel} value={specificLabel} className="font-semibold text-primary">
                          {specificLabel}
                        </SelectItem>
                      )}
                      {caseTypes.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {specificLabel && (
                    <p className="text-[10px] text-muted-foreground mt-1 text-right">
                      النوع المقترح من الرمز {parsedCode}: <span className="font-semibold text-foreground">{specificLabel}</span>
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Opponents */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium">المدعى عليهم (الخصوم) {!againstAllInterested && '*'}</Label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={againstAllInterested} onChange={e => setAgainstAllInterested(e.target.checked)} className="rounded border-border" />
                  <span className="text-xs text-muted-foreground">كل من له المصلحة</span>
                </label>
              </div>

              {againstAllInterested ? (
                <div className="border rounded-lg p-3 bg-muted/30 text-center">
                  <p className="text-sm text-muted-foreground">ضد: <strong className="text-foreground">كل من له المصلحة</strong></p>
                </div>
              ) : (
                <>
                  {opponents.map((opp, index) => {
                    const niyaba = isNiyaba(opp.name);
                    return (
                      <div key={index} className="relative border rounded-lg p-3 space-y-2 bg-muted/30">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground font-medium">خصم {index + 1}</span>
                          {opponents.length > 1 && (
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => removeOpponent(index)}>
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div>
                          <Label className="text-xs">الخصم (ضد) *</Label>
                          <Input
                            value={opp.name}
                            onChange={e => updateOpponent(index, 'name', e.target.value)}
                            onBlur={() => {
                              const name = opp.name.trim();
                              if (name && opponents.some((o, i) => i !== index && o.name.trim() === name)) {
                                toast.error('لقد سبق إدخال هذا المدعى عليه');
                              }
                            }}
                            placeholder="اسم الطرف المقابل"
                          />
                        </div>
                        {!niyaba && (
                          <>
                            <div>
                              <Label className="text-xs">عنوان الخصم *</Label>
                              <Input value={opp.address} onChange={e => updateOpponent(index, 'address', e.target.value)} placeholder="عنوان الطرف المقابل" />
                            </div>
                            <div>
                              <Label className="text-xs">هاتف الخصم</Label>
                              <Input value={opp.phone} onChange={e => updateOpponent(index, 'phone', e.target.value)} placeholder="اختياري" />
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                  <Button type="button" variant="outline" className="w-full border-dashed text-muted-foreground" onClick={addOpponent}>
                    <Plus className="h-4 w-4 ml-1" /> أضف مدعى عليه آخر
                  </Button>
                </>
              )}
            </div>

            {/* Presence Parties */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">بحضور (أطراف مدخلة في الدعوى)</Label>
              {presenceParties.map((party, index) => {
                const niyaba = isNiyaba(party.name);
                return (
                  <div key={index} className="relative border rounded-lg p-3 space-y-2 bg-accent/20 border-accent/40">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground font-medium">طرف {index + 1}</span>
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => removePresenceParty(index)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div>
                      <Label className="text-xs">الاسم *</Label>
                      <Input value={party.name} onChange={e => updatePresenceParty(index, 'name', e.target.value)} placeholder="مثال: النيابة العامة، قاضي التوثيق..." />
                    </div>
                    {!niyaba && (
                      <>
                        <div>
                          <Label className="text-xs">العنوان *</Label>
                          <Input value={party.address} onChange={e => updatePresenceParty(index, 'address', e.target.value)} placeholder="عنوان الطرف" />
                        </div>
                        <div>
                          <Label className="text-xs">الهاتف</Label>
                          <Input value={party.phone} onChange={e => updatePresenceParty(index, 'phone', e.target.value)} placeholder="اختياري" />
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
              <Button type="button" variant="outline" className="w-full border-dashed text-muted-foreground" onClick={addPresenceParty}>
                <UserRoundPlus className="h-4 w-4 ml-1" /> أضف طرف بحضور
              </Button>
            </div>

            {/* ═══ Court Selection — Single Flat Searchable Dropdown ═══ */}
            <div className="space-y-2">
              <Label>المحكمة *</Label>
              
              <Popover open={courtPopoverOpen} onOpenChange={setCourtPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    <span className="truncate">{form.court || 'ابحث واختر المحكمة...'}</span>
                    <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                  <Command shouldFilter={false}>
                    <CommandInput placeholder="ابحث باسم المحكمة أو المدينة..." value={courtSearchTerm} onValueChange={setCourtSearchTerm} />
                    <CommandList>
                      <CommandEmpty>
                        <p className="text-sm text-muted-foreground py-4 text-center">لا توجد نتائج</p>
                      </CommandEmpty>
                      {/* Group by level */}
                      {(() => {
                        const appellate = flatCourtList.filter(c => c.level === 'استئناف');
                        const primary = flatCourtList.filter(c => c.level === 'ابتدائية');
                        const naqd = flatCourtList.filter(c => c.level === 'نقض');
                        return (
                          <>
                            {naqd.length > 0 && (
                              <CommandGroup heading="محكمة النقض">
                                {naqd.map((entry, i) => (
                                  <CommandItem key={`naqd-${i}`} value={entry.label} onSelect={() => handleSelectCourt(entry)}>
                                    <Check className={cn("ml-2 h-4 w-4", form.court === entry.label ? "opacity-100" : "opacity-0")} />
                                    <span className="text-sm">{entry.label}</span>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            )}
                            {appellate.length > 0 && (
                              <CommandGroup heading="محاكم الاستئناف">
                                {appellate.map((entry, i) => (
                                  <CommandItem key={`app-${i}`} value={entry.label} onSelect={() => handleSelectCourt(entry)}>
                                    <Check className={cn("ml-2 h-4 w-4", form.court === entry.label ? "opacity-100" : "opacity-0")} />
                                    <span className="text-sm">{entry.label}</span>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            )}
                            {primary.length > 0 && (
                              <CommandGroup heading="المحاكم الابتدائية والأقسام المتخصصة">
                                {primary.map((entry, i) => (
                                  <CommandItem key={`pri-${i}`} value={entry.label} onSelect={() => handleSelectCourt(entry)}>
                                    <Check className={cn("ml-2 h-4 w-4", form.court === entry.label ? "opacity-100" : "opacity-0")} />
                                    <div className="flex flex-col">
                                      <span className="text-sm">{entry.label}</span>
                                      {entry.parentLabel && (
                                        <span className="text-[10px] text-muted-foreground">تابعة لـ {entry.parentLabel}</span>
                                      )}
                                    </div>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            )}
                          </>
                        );
                      })()}
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>

              {/* Show auto-detected info */}
              {form.court && selectedAppellate && courtLevel === 'ابتدائية' && (
                <p className="text-[10px] text-muted-foreground">
                  📍 تابعة لـ <strong>{selectedAppellate.label}</strong> (يُستخدم تلقائياً للجلب من البوابة)
                </p>
              )}

              {/* Hierarchy mismatch warning */}
              {hierarchyError && (
                <div className="flex items-start gap-2 p-2.5 rounded-md bg-destructive/10 border border-destructive/30">
                  <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                  <p className="text-xs text-destructive">{hierarchyError}</p>
                </div>
              )}
            </div>

            {/* Notes */}
            <div>
              <Label>ملاحظات</Label>
              <Textarea value={form.description} onChange={e => updateField('description', e.target.value)} placeholder="وصف مختصر للملف..." rows={3} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>إلغاء</Button>
            <Button onClick={handleSave} disabled={saving || !!hierarchyError}>{saving ? 'جاري الحفظ...' : 'حفظ'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Add Client Dialog */}
      <Dialog open={addClientDialogOpen} onOpenChange={setAddClientDialogOpen}>
        <DialogContent className="max-w-sm" dir="rtl">
          <DialogHeader>
            <DialogTitle>إضافة موكل جديد</DialogTitle>
            <DialogDescription>أدخل اسم الموكل لإضافته بسرعة</DialogDescription>
          </DialogHeader>
          <div>
            <Label>الاسم الكامل *</Label>
            <Input value={newClientName} onChange={e => setNewClientName(e.target.value)} placeholder="اسم الموكل" autoFocus />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAddClientDialogOpen(false)}>إلغاء</Button>
            <Button onClick={handleAddQuickClient}>إضافة</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CreateCaseDialog;
