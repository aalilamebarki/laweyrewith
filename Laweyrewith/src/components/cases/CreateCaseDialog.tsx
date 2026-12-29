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
import { useLanguage } from '@/context/LanguageContext';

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
}

/* ─── Constants ─── */
const emptyForm: CaseForm = { title: '', case_type: '', description: '', client_id: '', court: '', case_number_raw: '' };
const emptyOpponent: Opponent = { name: '', address: '', phone: '' };
const NIYABA = 'النيابة العامة';
const HIDDEN_ADDRESS_PARTIES = [NIYABA, 'قاضي التوثيق', 'قاضي شؤون القاصرين'];
export const caseTypes = ['مدني', 'جنائي', 'تجاري', 'إداري', 'عقاري', 'أسري', 'شغل', 'آخر'];

/** يحدد نوع الملف الدقيق من رمز القضية الرسمي (4 أرقام) بالاعتماد على لائحة الرموز الرسمية */
function getCaseTypeFromCode(code: string): string {
  if (!code || code.length !== 4) return '';
  if (CASE_CODE_MAP[code]) return CASE_CODE_MAP[code];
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
  const { t, lang } = useLanguage();

  const caseTypeFrLabels: Record<string, string> = {
    'مدني': 'Civil',
    'جنائي': 'Pénal',
    'تجاري': 'Commercial',
    'إداري': 'Administratif',
    'عقاري': 'Immobilier',
    'أسري': 'Familial',
    'شغل': 'Travail',
    'آخر': 'Autre',
  };

  const categoryLabels: Record<string, string> = {
    civil: t('مدني / جنائي / أسري', 'Civil / Pénal / Familial'),
    commercial: t('تجاري', 'Commercial'),
    administrative: t('إداري', 'Administratif'),
  };

  const draft = useFormPersist<CaseDraft>('draft-create-case');

  const [form, setForm] = useState<CaseForm>(emptyForm);
  const [opponents, setOpponents] = useState<Opponent[]>([{ ...emptyOpponent }]);
  const [presenceParties, setPresenceParties] = useState<PresenceParty[]>([]);
  const [againstAllInterested, setAgainstAllInterested] = useState(false);
  const [saving, setSaving] = useState(false);

  const [courtLevel, setCourtLevel] = useState('');
  const [courtPopoverOpen, setCourtPopoverOpen] = useState(false);
  const [courtSearchTerm, setCourtSearchTerm] = useState('');
  const [selectedAppellateIdx, setSelectedAppellateIdx] = useState<number>(-1);
  const [selectedCourtEntry, setSelectedCourtEntry] = useState<FlatCourtEntry | null>(null);

  const [clientPopoverOpen, setClientPopoverOpen] = useState(false);
  const [clientSearch, setClientSearch] = useState('');
  const [addClientDialogOpen, setAddClientDialogOpen] = useState(false);
  const [newClient, setNewClient] = useState({ full_name: '', phone: '', address: '', cin: '' });
  const [duplicateHint, setDuplicateHint] = useState<{ id: string; full_name: string } | null>(null);
  const [duplicateChecking, setDuplicateChecking] = useState(false);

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

  useEffect(() => {
    if (!open || editingCase) return;
    draft.save({ form, opponents, presenceParties, againstAllInterested });
  }, [form, opponents, presenceParties, againstAllInterested, open]);

  const updateField = (field: keyof CaseForm, value: string) => setForm(prev => ({ ...prev, [field]: value }));

  const parsedCodeForAutoType = useMemo(() => {
    const parts = form.case_number_raw.split('/');
    return parts[1]?.trim() || '';
  }, [form.case_number_raw]);

  const parsedCode = useMemo(() => {
    const parts = form.case_number_raw.split('/');
    return parts[1]?.trim() || '';
  }, [form.case_number_raw]);

  // Live lookup against the DB-backed catalog (single source of truth).
  // Falls back silently to the local CASE_CODE_MAP if the API is unreachable.
  const [apiCodeLabel, setApiCodeLabel] = useState<string>('');
  useEffect(() => {
    if (parsedCode.length !== 4) { setApiCodeLabel(''); return; }
    let cancelled = false;
    apiGet<{ data: { code: string; label_ar: string; level?: string | null } }>(
      `/api/crud/case-type-codes/${encodeURIComponent(parsedCode)}`
    )
      .then(r => { if (!cancelled) setApiCodeLabel(r?.data?.label_ar || ''); })
      .catch(() => { if (!cancelled) setApiCodeLabel(''); });
    return () => { cancelled = true; };
  }, [parsedCode]);

  useEffect(() => {
    if (editingCase) return;
    if (parsedCodeForAutoType.length === 4) {
      // Prefer the live API label (DB is the source of truth); fall back to local map.
      const suggested = apiCodeLabel || getCaseTypeFromCode(parsedCodeForAutoType);
      if (suggested && !form.case_type) {
        setForm(prev => ({ ...prev, case_type: suggested }));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsedCodeForAutoType, editingCase, apiCodeLabel]);

  const codeCategory = useMemo(() => {
    return parsedCode.length === 4 ? getCategoryFromCode(parsedCode) : null;
  }, [parsedCode]);

  const flatCourtList = useMemo(() => {
    let list = buildFlatCourtList(parsedCode.length === 4 ? parsedCode : undefined);
    if (courtSearchTerm) {
      const q = courtSearchTerm.toLowerCase();
      list = list.filter(c => c.label.toLowerCase().includes(q) || c.portalLabel.toLowerCase().includes(q) || (c.parentLabel || '').toLowerCase().includes(q));
    }
    return list;
  }, [parsedCode, courtSearchTerm]);

  const hierarchyError = useMemo(() => {
    if (selectedAppellateIdx >= 0 && parsedCode.length === 4) {
      return validateHierarchy(parsedCode, selectedAppellateIdx);
    }
    return null;
  }, [parsedCode, selectedAppellateIdx]);

  const updateOpponent = (i: number, field: keyof Opponent, value: string) =>
    setOpponents(prev => prev.map((o, idx) => idx === i ? { ...o, [field]: value } : o));
  const addOpponent = () => setOpponents(prev => [...prev, { ...emptyOpponent }]);
  const removeOpponent = (i: number) => { if (opponents.length > 1) setOpponents(prev => prev.filter((_, idx) => idx !== i)); };

  const updatePresenceParty = (i: number, field: keyof PresenceParty, value: string) =>
    setPresenceParties(prev => prev.map((p, idx) => idx === i ? { ...p, [field]: value } : p));
  const addPresenceParty = () => setPresenceParties(prev => [...prev, { name: '', address: '', phone: '' }]);
  const removePresenceParty = (i: number) => setPresenceParties(prev => prev.filter((_, idx) => idx !== i));

  const filteredClients = useMemo(() => {
    if (!clientSearch) return clients;
    const q = clientSearch.toLowerCase();
    return clients.filter(c => c.full_name.toLowerCase().includes(q));
  }, [clients, clientSearch]);

  const selectedClientLabel = form.client_id ? clients.find(c => c.id === form.client_id)?.full_name : '';

  // ── Live duplicate check (debounced) when typing phone/CIN in quick-add dialog
  useEffect(() => {
    if (!addClientDialogOpen) { setDuplicateHint(null); return; }
    const phone = newClient.phone.trim();
    const cin = newClient.cin.trim();
    if (!phone && !cin) { setDuplicateHint(null); return; }
    setDuplicateChecking(true);
    const handle = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (phone) params.set('phone', phone);
        if (cin) params.set('cin', cin);
        const r = await apiGet<{ duplicate: boolean; existing_client: any }>(
          `/api/crud/clients/check-duplicate?${params.toString()}`,
        );
        setDuplicateHint(r.duplicate && r.existing_client ? { id: r.existing_client.id, full_name: r.existing_client.full_name } : null);
      } catch { setDuplicateHint(null); }
      finally { setDuplicateChecking(false); }
    }, 350);
    return () => clearTimeout(handle);
  }, [addClientDialogOpen, newClient.phone, newClient.cin]);

  const handleAddQuickClient = async () => {
    // Only the name is required — phone / address / CIN are optional
    // (so users can save a minimal record and enrich it later).
    if (!newClient.full_name.trim()) { toast.error(t('اسم الموكل مطلوب', 'Le nom du client est requis')); return; }
    try {
      const { data } = await apiPost<{ data: any }>('/api/crud/clients', {
        full_name: newClient.full_name.trim(),
        phone: newClient.phone.trim() || null,
        address: newClient.address.trim() || null,
        cin: newClient.cin.trim() || null,
      });
      setClients(prev => [...prev, data].sort((a, b) => a.full_name.localeCompare(b.full_name)));
      updateField('client_id', data.id);
      setNewClient({ full_name: '', phone: '', address: '', cin: '' });
      setDuplicateHint(null);
      setAddClientDialogOpen(false);
      toast.success(t('تم إضافة الموكل', 'Client ajouté'));
    } catch (err: any) {
      const msg = err?.body?.error || err?.message || '';
      const existing = err?.body?.existing_client;
      if (existing) {
        toast.error(t(`موكل بنفس الهاتف/البطاقة موجود فعلا: ${existing.full_name}`, `Client existant : ${existing.full_name}`));
        // Auto-select the existing client to avoid creating a duplicate.
        if (!clients.some(c => c.id === existing.id)) {
          setClients(prev => [...prev, existing].sort((a, b) => a.full_name.localeCompare(b.full_name)));
        }
        updateField('client_id', existing.id);
        setAddClientDialogOpen(false);
        return;
      }
      toast.error(msg || t('خطأ في إضافة الموكل', 'Erreur lors de l\'ajout du client'));
    }
  };

  const handleSave = async () => {
    if (!form.title.trim()) { toast.error(t('عنوان الملف مطلوب', 'Le titre du dossier est requis')); return; }
    if (!form.client_id) { toast.error(t('يجب اختيار الموكل', 'Veuillez sélectionner un client')); return; }
    if (!form.court.trim()) { toast.error(t('المحكمة مطلوبة', 'Le tribunal est requis')); return; }
    if (!form.case_type) { toast.error(t('نوع الملف مطلوب', 'Le type de dossier est requis')); return; }
    if (hierarchyError) { toast.error(hierarchyError); return; }

    const ALL_INTERESTED = 'كل من له المصلحة';
    const hasNiyabaPresence = presenceParties.some(p => isNiyaba(p.name));
    const validOpponents = againstAllInterested ? [] : opponents.filter(o => o.name.trim());

    if (!againstAllInterested && !hasNiyabaPresence && validOpponents.length === 0) {
      toast.error(t('يجب إضافة خصم واحد على الأقل أو تفعيل "كل من له المصلحة"', 'Ajoutez au moins un adversaire ou activez « Toute personne intéressée »'));
      return;
    }

    const names = validOpponents.map(o => o.name.trim());
    if (new Set(names).size !== names.length) { toast.error(t('لقد سبق إدخال هذا المدعى عليه', 'Ce défendeur a déjà été saisi')); return; }

    for (const opp of validOpponents) {
      if (!isNiyaba(opp.name) && !opp.address.trim()) {
        toast.error(lang === 'ar' ? `عنوان الخصم "${opp.name}" مطلوب` : `L'adresse de l'adversaire "${opp.name}" est requise`);
        return;
      }
    }

    for (const p of presenceParties.filter(p => p.name.trim())) {
      if (!isNiyaba(p.name) && !p.address.trim()) {
        toast.error(lang === 'ar' ? `عنوان الطرف بحضور "${p.name}" مطلوب` : `L'adresse de la partie en présence "${p.name}" est requise`);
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

      toast.success(editingCase ? t('تم تحديث الملف', 'Dossier mis à jour') : t('تم إنشاء الملف بنجاح', 'Dossier créé avec succès'));
      if (!editingCase) draft.clear();
      onOpenChange(false);
      onCreated(caseId);

      if (!editingCase && caseNum && selectedCourtEntry) {
        toast.info(t('⏳ جاري جلب البيانات من بوابة محاكم... (60-90 ثانية)', '⏳ Récupération des données depuis le portail Mahakim... (60-90 s)'), { duration: 6000 });
        triggerAutoSync(caseId, caseNum, selectedCourtEntry);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('حدث خطأ غير متوقع', 'Une erreur inattendue est survenue');
      if (msg.includes('موجود فعلا')) {
        toast.error(msg, {
          duration: 7000,
          description: t('لا يمكن إضافة نفس رقم الملف مرتين في المحكمة ذاتها.', 'Impossible d\'ajouter le même numéro de dossier deux fois dans le même tribunal.'),
        });
      } else {
        toast.error(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleSelectCourt = (entry: FlatCourtEntry) => {
    updateField('court', entry.label);
    setCourtLevel(entry.level);
    setSelectedAppellateIdx(entry.appellateIdx);
    setSelectedCourtEntry(entry);
    setCourtPopoverOpen(false);
    setCourtSearchTerm('');
  };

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
          accessToken,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        toast.warning(lang === 'ar'
          ? `تم إنشاء الملف، لكن جلب البيانات فشل: ${data.error || 'خطأ غير محدد'}`
          : `Dossier créé, mais la récupération a échoué : ${data.error || 'erreur indéterminée'}`, { duration: 8000 });
      } else if (data.queued || res.status === 202 || (data.jobId && data.procedures_saved === undefined)) {
        // the server starts a background job and answers at once: nothing has been fetched yet
        toast.info(data.message || t('جارٍ جلب البيانات من بوابة محاكم — ستظهر في صفحة الملف عند اكتمالها', 'Récupération Mahakim planifiée — les données apparaîtront dans le dossier'), { duration: 7000 });
      } else {
        const parts: string[] = [];
        if (data.procedures_saved > 0) parts.push(`${data.procedures_saved} ${t('إجراء', 'procédure(s)')}`);
        if (data.opponents_saved > 0) parts.push(`${data.opponents_saved} ${t('طرف', 'partie(s)')}`);
        if (data.session_created) parts.push(t('جلسة مقبلة', 'audience à venir'));
        if (data.national_number) parts.push(`${t('ر.و', 'N.N')}: ${data.national_number}`);
        const detail = parts.length > 0 ? ` (${parts.join(' · ')})` : '';
        toast.success(t(`✅ تم جلب البيانات من بوابة محاكم${detail}`, `✅ Données récupérées depuis le portail Mahakim${detail}`), { duration: 7000 });
        if (data.is_final_judgment) {
          toast.warning(t('⚖️ تنبيه: صدر في هذا الملف حكم نهائي', '⚖️ Attention : un jugement définitif a été rendu dans ce dossier'), { duration: 10000 });
        }
      }
    } catch {
      toast.warning(t('تعذر الاتصال بخدمة المحاكم — يمكنك المزامنة لاحقا من صفحة الملف', 'Connexion au service Mahakim impossible — vous pourrez synchroniser plus tard depuis la page du dossier'), { duration: 8000 });
    } finally {
      // ── تحديث تلقائي للقائمة بعد اكتمال الجلب من بوابة محاكم ──
      // (سواء نجح الجلب أو فشل، نحدث القائمة لإظهار آخر حالة دون تدخل يدوي)
      try {
        onCreated(caseId);
      } catch {
        /* تجاهل أي خطأ في إعادة التحديث */
      }
    }
  };

  const selectedAppellate = selectedAppellateIdx >= 0 ? COURT_HIERARCHY[selectedAppellateIdx] : null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingCase ? t('تعديل الملف', 'Modifier le dossier') : t('إنشاء ملف جديد', 'Créer un nouveau dossier')}</DialogTitle>
            <DialogDescription>{editingCase ? t('قم بتعديل بيانات الملف', 'Modifiez les données du dossier') : t('أدخل بيانات الملف الجديد', 'Saisissez les données du nouveau dossier')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {/* Client */}
            <div>
              <Label>{t('الموكل', 'Client')} *</Label>
              <Popover open={clientPopoverOpen} onOpenChange={setClientPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    {selectedClientLabel || t('ابحث عن الموكل أو أضف جديد...', 'Rechercher un client ou en ajouter...')}
                    <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start" side="bottom" avoidCollisions={false} sideOffset={4}>
                  <Command shouldFilter={false}>
                    <CommandInput placeholder={t('ابحث باسم الموكل...', 'Rechercher par nom du client...')} value={clientSearch} onValueChange={setClientSearch} />
                    <CommandList className="max-h-[220px] overflow-y-auto">
                      <CommandEmpty className="p-2">
                        <Button variant="ghost" className="w-full justify-start gap-2 text-primary" onClick={() => { setNewClient(p => ({ ...p, full_name: clientSearch })); setAddClientDialogOpen(true); setClientPopoverOpen(false); }}>
                          <UserPlus className="h-4 w-4" /> {lang === 'ar' ? `إضافة "${clientSearch}" كموكل جديد` : `Ajouter "${clientSearch}" comme nouveau client`}
                        </Button>
                      </CommandEmpty>
                      <CommandGroup>
                        {filteredClients.map(c => (
                          <CommandItem key={c.id} value={c.id} onSelect={() => { updateField('client_id', c.id); setClientPopoverOpen(false); setClientSearch(''); }}>
                            <Check className={cn("ms-2 h-4 w-4", form.client_id === c.id ? "opacity-100" : "opacity-0")} />
                            {c.full_name}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                      {clientSearch && filteredClients.length > 0 && (
                        <CommandGroup>
                          <CommandItem onSelect={() => { setNewClient(p => ({ ...p, full_name: clientSearch })); setAddClientDialogOpen(true); setClientPopoverOpen(false); }}>
                            <UserPlus className="ms-2 h-4 w-4 text-primary" />
                            <span className="text-primary">{lang === 'ar' ? `إضافة "${clientSearch}" كموكل جديد` : `Ajouter "${clientSearch}" comme nouveau client`}</span>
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
              <Label>{t('عنوان الملف', 'Titre du dossier')} *</Label>
              <Input value={form.title} onChange={e => updateField('title', e.target.value)} placeholder={t('مثال: نزاع عقاري - الدار البيضاء', 'Ex : Litige immobilier - Casablanca')} />
            </div>

            {/* Case Number */}
            <div className="space-y-2">
              <Label>{t('رقم الملف', 'Numéro du dossier')}</Label>
              <CaseNumberInput
                value={form.case_number_raw}
                onChange={v => {
                  updateField('case_number_raw', v);
                  setSelectedAppellateIdx(-1);
                  updateField('court', courtLevel === 'نقض' ? 'محكمة النقض' : '');
                }}
                placeholder={t('رقم/رمز/سنة — مثال: 1/1401/2025', 'numéro/code/année — ex : 1/1401/2025')}
              />
              <p className="text-[10px] text-muted-foreground">
                {t('اكتب الرقم ثم / ثم الرمز (4 أرقام) ثم السنة — السلاش يضاف تلقائيا بعد الرمز', 'Saisissez le numéro puis / puis le code (4 chiffres) puis l\'année — le slash s\'ajoute automatiquement après le code')}
              </p>
              {codeCategory && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                  {categoryLabels[codeCategory]} — {t('سيتم تصفية المحاكم تلقائيا', 'Les tribunaux seront filtrés automatiquement')}
                </Badge>
              )}
            </div>

            {/* Case Type */}
            {(() => {
              const specificLabel = parsedCode.length === 4
                ? (apiCodeLabel || CASE_CODE_MAP[parsedCode] || '')
                : '';
              return (
                <div>
                  <Label>{t('نوع الملف', 'Type de dossier')} *</Label>
                  <Select value={form.case_type} onValueChange={v => updateField('case_type', v)}>
                    <SelectTrigger><SelectValue placeholder={t('اختر النوع', 'Choisir le type')} /></SelectTrigger>
                    <SelectContent>
                      {specificLabel && !caseTypes.includes(specificLabel) && (
                        <SelectItem key={specificLabel} value={specificLabel} className="font-semibold text-primary">
                          {specificLabel}
                        </SelectItem>
                      )}
                      {caseTypes.map(ct => <SelectItem key={ct} value={ct}>{lang === 'fr' ? (caseTypeFrLabels[ct] || ct) : ct}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {specificLabel && (
                    <p className="text-[10px] text-muted-foreground mt-1 text-right">
                      {t(`النوع المقترح من الرمز ${parsedCode}:`, `Type suggéré par le code ${parsedCode} :`)} <span className="font-semibold text-foreground">{specificLabel}</span>
                    </p>
                  )}
                </div>
              );
            })()}

            {/* Opponents */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <Label className="text-sm font-medium">{t('المدعى عليهم (الخصوم)', 'Défendeurs (adversaires)')} {!againstAllInterested && '*'}</Label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={againstAllInterested} onChange={e => setAgainstAllInterested(e.target.checked)} className="rounded border-border" />
                  <span className="text-xs text-muted-foreground">{t('كل من له المصلحة', 'Toute personne intéressée')}</span>
                </label>
              </div>

              {againstAllInterested ? (
                <div className="border rounded-lg p-3 bg-muted/30 text-center">
                  <p className="text-sm text-muted-foreground">{t('ضد', 'Contre')} : <strong className="text-foreground">{t('كل من له المصلحة', 'Toute personne intéressée')}</strong></p>
                </div>
              ) : (
                <>
                  {opponents.map((opp, index) => {
                    const niyaba = isNiyaba(opp.name);
                    return (
                      <div key={index} className="relative border rounded-lg p-3 space-y-2 bg-muted/30">
                        <div className="flex items-center justify-between">
                          <span className="text-xs text-muted-foreground font-medium">{t('خصم', 'Adversaire')} {index + 1}</span>
                          {opponents.length > 1 && (
                            <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => removeOpponent(index)}>
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                        <div>
                          <Label className="text-xs">{t('الخصم (ضد)', 'Adversaire (contre)')} *</Label>
                          <Input
                            value={opp.name}
                            onChange={e => updateOpponent(index, 'name', e.target.value)}
                            onBlur={() => {
                              const name = opp.name.trim();
                              if (name && opponents.some((o, i) => i !== index && o.name.trim() === name)) {
                                toast.error(t('لقد سبق إدخال هذا المدعى عليه', 'Ce défendeur a déjà été saisi'));
                              }
                            }}
                            placeholder={t('اسم الطرف المقابل', 'Nom de la partie adverse')}
                          />
                        </div>
                        {!niyaba && (
                          <>
                            <div>
                              <Label className="text-xs">{t('عنوان الخصم', 'Adresse de l\'adversaire')} *</Label>
                              <Input value={opp.address} onChange={e => updateOpponent(index, 'address', e.target.value)} placeholder={t('عنوان الطرف المقابل', 'Adresse de la partie adverse')} />
                            </div>
                            <div>
                              <Label className="text-xs">{t('هاتف الخصم', 'Téléphone de l\'adversaire')}</Label>
                              <Input value={opp.phone} onChange={e => updateOpponent(index, 'phone', e.target.value)} placeholder={t('اختياري', 'Optionnel')} />
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                  <Button type="button" variant="outline" className="w-full border-dashed text-muted-foreground" onClick={addOpponent}>
                    <Plus className="h-4 w-4 ms-1" /> {t('أضف مدعى عليه آخر', 'Ajouter un autre défendeur')}
                  </Button>
                </>
              )}
            </div>

            {/* Presence Parties */}
            <div className="space-y-3">
              <Label className="text-sm font-medium">{t('بحضور (أطراف مدخلة في الدعوى)', 'En présence de (parties mises en cause)')}</Label>
              {presenceParties.map((party, index) => {
                const niyaba = isNiyaba(party.name);
                return (
                  <div key={index} className="relative border rounded-lg p-3 space-y-2 bg-accent/20 border-accent/40">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-muted-foreground font-medium">{t('طرف', 'Partie')} {index + 1}</span>
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:text-destructive" onClick={() => removePresenceParty(index)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div>
                      <Label className="text-xs">{t('الاسم', 'Nom')} *</Label>
                      <Input value={party.name} onChange={e => updatePresenceParty(index, 'name', e.target.value)} placeholder={t('مثال: النيابة العامة، قاضي التوثيق...', 'Ex : Ministère public, juge notarial...')} />
                    </div>
                    {!niyaba && (
                      <>
                        <div>
                          <Label className="text-xs">{t('العنوان', 'Adresse')} *</Label>
                          <Input value={party.address} onChange={e => updatePresenceParty(index, 'address', e.target.value)} placeholder={t('عنوان الطرف', 'Adresse de la partie')} />
                        </div>
                        <div>
                          <Label className="text-xs">{t('الهاتف', 'Téléphone')}</Label>
                          <Input value={party.phone} onChange={e => updatePresenceParty(index, 'phone', e.target.value)} placeholder={t('اختياري', 'Optionnel')} />
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
              <Button type="button" variant="outline" className="w-full border-dashed text-muted-foreground" onClick={addPresenceParty}>
                <UserRoundPlus className="h-4 w-4 ms-1" /> {t('أضف طرف بحضور', 'Ajouter une partie en présence')}
              </Button>
            </div>

            {/* ═══ Court Selection — Single Flat Searchable Dropdown ═══ */}
            <div className="space-y-2">
              <Label>{t('المحكمة', 'Tribunal')} *</Label>
              
              <Popover open={courtPopoverOpen} onOpenChange={setCourtPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    <span className="truncate">{form.court || t('ابحث واختر المحكمة...', 'Rechercher et sélectionner le tribunal...')}</span>
                    <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start" side="bottom" avoidCollisions={false} sideOffset={4}>
                  <Command shouldFilter={false}>
                    <CommandInput placeholder={t('ابحث باسم المحكمة أو المدينة...', 'Rechercher par nom du tribunal ou ville...')} value={courtSearchTerm} onValueChange={setCourtSearchTerm} />
                    <CommandList className="max-h-[220px] overflow-y-auto">
                      <CommandEmpty>
                        <p className="text-sm text-muted-foreground py-4 text-center">{t('لا توجد نتائج', 'Aucun résultat')}</p>
                      </CommandEmpty>
                      {(() => {
                        const appellate = flatCourtList.filter(c => c.level === 'استئناف');
                        const primary = flatCourtList.filter(c => c.level === 'ابتدائية');
                        const naqd = flatCourtList.filter(c => c.level === 'نقض');
                        return (
                          <>
                            {naqd.length > 0 && (
                              <CommandGroup heading={t('محكمة النقض', 'Cour de cassation')}>
                                {naqd.map((entry, i) => (
                                  <CommandItem key={`naqd-${i}`} value={entry.label} onSelect={() => handleSelectCourt(entry)}>
                                    <Check className={cn("ms-2 h-4 w-4", form.court === entry.label ? "opacity-100" : "opacity-0")} />
                                    <span className="text-sm">{entry.label}</span>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            )}
                            {appellate.length > 0 && (
                              <CommandGroup heading={t('محاكم الاستئناف', 'Cours d\'appel')}>
                                {appellate.map((entry, i) => (
                                  <CommandItem key={`app-${i}`} value={entry.label} onSelect={() => handleSelectCourt(entry)}>
                                    <Check className={cn("ms-2 h-4 w-4", form.court === entry.label ? "opacity-100" : "opacity-0")} />
                                    <span className="text-sm">{entry.label}</span>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            )}
                            {primary.length > 0 && (
                              <CommandGroup heading={t('المحاكم الابتدائية والأقسام المتخصصة', 'Tribunaux de première instance et sections spécialisées')}>
                                {primary.map((entry, i) => (
                                  <CommandItem key={`pri-${i}`} value={entry.label} onSelect={() => handleSelectCourt(entry)}>
                                    <Check className={cn("ms-2 h-4 w-4", form.court === entry.label ? "opacity-100" : "opacity-0")} />
                                    <div className="flex flex-col">
                                      <span className="text-sm">{entry.label}</span>
                                      {entry.parentLabel && (
                                        <span className="text-[10px] text-muted-foreground">{t('تابعة لـ', 'Rattaché à')} {entry.parentLabel}</span>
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

              {form.court && selectedAppellate && courtLevel === 'ابتدائية' && (
                <p className="text-[10px] text-muted-foreground">
                  📍 {t('تابعة لـ', 'Rattaché à')} <strong>{selectedAppellate.label}</strong> {t('(يستخدم تلقائيا للجلب من البوابة)', '(utilisé automatiquement pour la récupération depuis le portail)')}
                </p>
              )}

              {hierarchyError && (
                <div className="flex items-start gap-2 p-2.5 rounded-md bg-destructive/10 border border-destructive/30">
                  <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                  <p className="text-xs text-destructive">{hierarchyError}</p>
                </div>
              )}
            </div>

            {/* Notes */}
            <div>
              <Label>{t('ملاحظات', 'Notes')}</Label>
              <Textarea value={form.description} onChange={e => updateField('description', e.target.value)} placeholder={t('وصف مختصر للملف...', 'Brève description du dossier...')} rows={3} />
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)}>{t('إلغاء', 'Annuler')}</Button>
            <Button onClick={handleSave} disabled={saving || !!hierarchyError}>{saving ? t('جاري الحفظ...', 'Enregistrement...') : t('حفظ', 'Enregistrer')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Quick Add Client Dialog — expanded with phone/address/CIN + live duplicate check */}
      <Dialog open={addClientDialogOpen} onOpenChange={setAddClientDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('إضافة موكل جديد', 'Ajouter un nouveau client')}</DialogTitle>
            <DialogDescription>
              {t('أدخل بيانات الموكل — سنمنع التكرار تلقائيا عبر الهاتف أو البطاقة الوطنية',
                 'Saisissez les données du client — les doublons (téléphone / CIN) sont détectés automatiquement')}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>{t('الاسم الكامل', 'Nom complet')} *</Label>
              <Input
                value={newClient.full_name}
                onChange={e => setNewClient(p => ({ ...p, full_name: e.target.value }))}
                placeholder={t('اسم الموكل', 'Nom du client')}
                autoFocus
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>{t('الهاتف', 'Téléphone')}</Label>
                <Input
                  value={newClient.phone}
                  onChange={e => setNewClient(p => ({ ...p, phone: e.target.value }))}
                  placeholder="06XXXXXXXX"
                  dir="ltr"
                />
              </div>
              <div>
                <Label>{t('البطاقة الوطنية', 'CIN')}</Label>
                <Input
                  value={newClient.cin}
                  onChange={e => setNewClient(p => ({ ...p, cin: e.target.value }))}
                  placeholder={t('اختياري', 'Optionnel')}
                  dir="ltr"
                />
              </div>
            </div>
            <div>
              <Label>{t('العنوان', 'Adresse')}</Label>
              <Textarea
                value={newClient.address}
                onChange={e => setNewClient(p => ({ ...p, address: e.target.value }))}
                rows={2}
                placeholder={t('العنوان الكامل', 'Adresse complète')}
              />
            </div>
            {duplicateChecking && (
              <p className="text-[11px] text-muted-foreground">{t('جاري التحقق من التكرار...', 'Vérification en cours...')}</p>
            )}
            {duplicateHint && (
              <div className="flex items-start gap-2 p-2.5 rounded-md bg-amber-100 dark:bg-amber-900/30 border border-amber-300 dark:border-amber-700">
                <AlertTriangle className="h-4 w-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                <div className="text-xs flex-1">
                  <p className="font-medium text-amber-900 dark:text-amber-200">
                    {t(`موكل موجود فعلا: ${duplicateHint.full_name}`, `Client déjà existant : ${duplicateHint.full_name}`)}
                  </p>
                  <Button
                    variant="link"
                    size="sm"
                    className="h-auto p-0 text-amber-900 dark:text-amber-200 underline"
                    onClick={() => {
                      updateField('client_id', duplicateHint.id);
                      setAddClientDialogOpen(false);
                      setNewClient({ full_name: '', phone: '', address: '', cin: '' });
                      setDuplicateHint(null);
                    }}
                  >
                    {t('استخدم هذا الموكل بدل الإنشاء', 'Utiliser ce client au lieu d\'en créer un nouveau')}
                  </Button>
                </div>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setAddClientDialogOpen(false)}>{t('إلغاء', 'Annuler')}</Button>
            <Button onClick={handleAddQuickClient} disabled={!!duplicateHint}>{t('إضافة', 'Ajouter')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default CreateCaseDialog;
