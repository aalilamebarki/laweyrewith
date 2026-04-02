import { useState, useEffect, useCallback, useMemo } from 'react';
import { displayCaseNumber, formatDateShort, formatDateFull, arabicAndThoseWith } from '@/lib/formatters';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MahakimSyncStatus } from '@/components/cases/MahakimSyncStatus';
import { useMahakimSync } from '@/hooks/useMahakimSync';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  ArrowRight, FileText, User, Scale, MapPin, ClipboardList, CalendarDays,
  Plus, Pencil, Trash2, Check, X, Clock, AlertCircle, ChevronDown, ChevronUp,
  Gavel, RefreshCw, Phone, Building2, ChevronsUpDown, UserX, ArrowLeftRight, Loader2, Search,
  Link2, Unlink, ExternalLink, UserPlus, UserCheck, Send
} from 'lucide-react';
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { format, differenceInDays, isPast, isToday } from 'date-fns';
import { ar } from 'date-fns/locale';
import { cn } from '@/lib/utils';
import CaseParties from '@/components/cases/CaseParties';
import type { Party } from '@/components/cases/CaseParties';
import { CaseRequestsTab } from '@/components/cases/CaseRequestsTab';
import { resolvePortalCourts, parseCaseNumber, CASE_CODE_MAP } from '@/lib/court-mapping';
import CaseArchiveSection from '@/components/cases/CaseArchiveSection';

const getSessionStatus = (dateStr: string) => {
  const d = new Date(dateStr + 'T00:00:00');
  if (isToday(d)) return { label: 'اليوم', color: 'bg-primary text-primary-foreground', urgent: true };
  if (isPast(d)) return { label: 'منتهية', color: 'bg-muted text-muted-foreground', urgent: false };
  const days = differenceInDays(d, new Date());
  if (days <= 7) return { label: `بعد ${days} أيام`, color: 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300', urgent: true };
  if (days <= 30) return { label: `بعد ${days} يوماً`, color: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300', urgent: false };
  return { label: 'قادمة', color: 'bg-secondary text-secondary-foreground', urgent: false };
};

const InfoRow = ({
  label,
  align = 'center',
  children,
}: {
  label: string;
  align?: 'center' | 'start';
  children: React.ReactNode;
}) => (
  <div
    dir="rtl"
    className={`flex justify-between gap-3 ${align === 'start' ? 'items-start' : 'items-center'}`}
  >
    {/* الوسم (يمين) */}
    <span className="text-muted-foreground shrink-0">{label}:</span>
    {/* القيمة */}
    <div className="flex-1 min-w-0 text-right">{children}</div>
  </div>
);

const CaseDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();

  const [caseData, setCaseData] = useState<unknown>(null);
  const [documents, setDocuments] = useState<unknown[]>([]);
  const [sessions, setSessions] = useState<unknown[]>([]);
  const [opponents, setOpponents] = useState<Party[]>([]);
  const [procedures, setProcedures] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);

  // ── الملفات المرتبطة ──────────────────────────────────────────────
  type LinkedCase = {
    id: string; case_id: string; linked_case_id: string; created_at: string;
    link_type?: string;
    linked_title?: string; linked_case_number?: string; linked_court?: string;
    linked_status?: string; linked_mahakim_status?: string; linked_last_synced_at?: string;
    linked_case_category?: string;
  };
  const [linkedCases, setLinkedCases] = useState<LinkedCase[]>([]);
  const [linkedCasesLoading, setLinkedCasesLoading] = useState(false);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState('');
  const [linkResults, setLinkResults] = useState<{ id: string; title?: string; case_number?: string; court?: string }[]>([]);
  const [linkSearching, setLinkSearching] = useState(false);
  const [fetchingRelated, setFetchingRelated] = useState(false);
  const [unlinkTargetId, setUnlinkTargetId] = useState<string | null>(null);

  // ── مبدّل الملف: الملف النشط (null = الملف الأصلي) ───────────────
  const [activeLinkId, setActiveLinkId] = useState<string | null>(null);

  // كاش بيانات الملفات المرتبطة (إجراءات + جلسات) حين يتم تحديدها
  const [linkedDataCache, setLinkedDataCache] = useState<Record<string, {
    procedures: any[];
    sessions: any[];
    loadingProcs: boolean;
    loadingSessions: boolean;
    loaded: boolean;
  }>>({});


  const [sessionDialogOpen, setSessionDialogOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<unknown>(null);
  const [sessionDate, setSessionDate] = useState<Date | undefined>(undefined);
  const [sessionNotes, setSessionNotes] = useState('');
  const [sessionAction, setSessionAction] = useState('');
  const [actionPopoverOpen, setActionPopoverOpen] = useState(false);
  const [actionSearch, setActionSearch] = useState('');
  const [actionOptions, setActionOptions] = useState<string[]>([]);
  const [sessionTime, setSessionTime] = useState('');
  const [sessionRoom, setSessionRoom] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchActions = useCallback(async () => {
    try {
      const res = await apiGet<{ data: Array<{ label: string }> }>('/api/crud/required-actions');
      if (res.data) setActionOptions(res.data.map(d => d.label));
    } catch { }
  }, []);

  useEffect(() => { fetchActions(); }, [fetchActions]);

  const filteredActions = useMemo(() => {
    if (!actionSearch) return actionOptions;
    const normalize = (s: string) =>
      s.replace(/[\u0610-\u065F\u06D6-\u06ED]/g, '')
       .replace(/^ال/g, '').replace(/ ال/g, ' ')
       .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
       .toLowerCase().trim();
    const words = normalize(actionSearch).split(/\s+/).filter(Boolean);
    return actionOptions.filter(a => {
      const norm = normalize(a);
      return words.every(w => norm.includes(w));
    });
  }, [actionOptions, actionSearch]);

  const [editingCaseNumber, setEditingCaseNumber] = useState(false);
  const [caseNumberEdit, setCaseNumberEdit] = useState('');
  const [editingCourt, setEditingCourt] = useState(false);
  const [courtEdit, setCourtEdit] = useState('');
  const [expandedProc, setExpandedProc] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('procedures');

  // ── الملف النشط في المبدّل ─────────────────────────────────────
  const activeLinkedCase = activeLinkId ? linkedCases.find(lc => lc.id === activeLinkId) ?? null : null;
  const activeCaseId: string = activeLinkedCase?.linked_case_id ?? (id || '');
  const activeData = activeLinkId && activeLinkedCase ? linkedDataCache[activeLinkedCase.linked_case_id] : null;
  // IDs الموكلين الحقيقيين كما حددهم المحامي في تبويب الأطراف
  const [clientPartyIds, setClientPartyIds] = useState<Set<string>>(new Set());

  // ── إدارة الموكل (تعديل / تغيير / فصل) ──────────────────────────
  const [clientEditOpen, setClientEditOpen] = useState(false);
  const [clientEditForm, setClientEditForm] = useState({
    full_name: '', full_name_fr: '', phone: '', email: '', cin: '', address: '', notes: '',
  });
  const [clientEditSaving, setClientEditSaving] = useState(false);

  const [unlinkClientOpen, setUnlinkClientOpen] = useState(false);

  const [changeClientOpen, setChangeClientOpen] = useState(false);
  const [allClients, setAllClients] = useState<{ id: string; full_name: string; phone?: string; cin?: string }[]>([]);
  const [clientSearch, setClientSearch] = useState('');
  const [changeClientSaving, setChangeClientSaving] = useState(false);
  // تحذير عند اختيار موكل غير موجود في أطراف الملف
  const [mismatchPending, setMismatchPending] = useState<{ id: string; full_name: string } | null>(null);
  // ── إضافة موكل جديد من نافذة الربط ──
  const [showAddClientForm, setShowAddClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newClientCin, setNewClientCin] = useState('');
  const [addingNewClient, setAddingNewClient] = useState(false);

  // ── مطابقة ذكية للأسماء العربية ──────────────────────────────────
  // تتعامل مع: اختلاف الترتيب، الجسيمات المتصلة (بنمحمد = بن محمد)،
  // والاسم المختصر (علي بن محمد ⊂ علي بن محمد بن شريف)
  const smartNameMatch = (() => {
    const STOP = new Set(['بن','بنت','ابن','ابو','ابي','ام','و','من','في','على','عن']);
    const ATTACHED = ['بنت','بن','ابن','ابو','ابي','ام'];

    function normAr(s: string): string {
      let t = s
        .replace(/[\u064B-\u065F\u0640\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/gu, '')
        .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
        .replace(/[\u0649\u0620\u06CC]/g, '\u064A')
        .replace(/\u0629/g, '\u0647')
        .replace(/[\u0624\u0626\u0621]/g, '')
        .toLowerCase().trim();
      for (const p of ATTACHED)
        t = t.replace(new RegExp(`${p}(?=[\\u0600-\\u06FF])`, 'g'), `${p} `);
      return t.replace(/\s+/g, ' ').trim();
    }

    function tokens(s: string): string[] {
      return normAr(s).split(/\s+/).filter(w => w.length > 1 && !STOP.has(w));
    }

    return (a: string, b: string): boolean => {
      const ta = tokens(a); const tb = tokens(b);
      if (!ta.length || !tb.length) return false;
      const shorter = ta.length <= tb.length ? ta : tb;
      const longer  = ta.length <= tb.length ? tb : ta;
      const used = new Set<number>();
      let matched = 0;
      for (const sw of shorter) {
        for (let i = 0; i < longer.length; i++) {
          if (used.has(i)) continue;
          const lw = longer[i];
          if (sw === lw || (sw.length >= 3 && lw.length >= 3 &&
              (lw.includes(sw) || sw.includes(lw)))) {
            matched++; used.add(i); break;
          }
        }
      }
      return matched / shorter.length >= 0.75;
    };
  })();

  // هل الموكل موجود بين أطراف الملف؟
  const clientIsInParties = (clientName: string): boolean =>
    opponents.some(op => smartNameMatch(op.name, clientName));

  // فتح dialog تعديل الموكل مع ملء البيانات الحالية
  const openClientEdit = () => {
    if (!caseData?.clients) return;
    const c = caseData.clients;
    setClientEditForm({
      full_name:    c.full_name    || '',
      full_name_fr: c.full_name_fr || '',
      phone:        c.phone        || '',
      email:        c.email        || '',
      cin:          c.cin          || '',
      address:      c.address      || '',
      notes:        c.notes        || '',
    });
    setClientEditOpen(true);
  };

  const saveClientEdit = async () => {
    if (!clientEditForm.full_name.trim()) { toast.error('الاسم الكامل مطلوب'); return; }
    setClientEditSaving(true);
    try {
      await apiPut(`/api/crud/clients/${caseData.client_id}`, clientEditForm);
      toast.success('تم تحديث بيانات الموكل');
      setClientEditOpen(false);
      fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'خطأ في تحديث بيانات الموكل');
    } finally {
      setClientEditSaving(false);
    }
  };

  const unlinkClient = async () => {
    try {
      await apiPut(`/api/crud/cases/${id}`, { client_id: null });
      toast.success('تم فصل الموكل من الملف');
      setUnlinkClientOpen(false);
      fetchData();
    } catch {
      toast.error('خطأ في فصل الموكل');
    }
  };

  const openChangeClient = async () => {
    setClientSearch('');
    setShowAddClientForm(false);
    setNewClientName(''); setNewClientPhone(''); setNewClientCin('');
    try {
      const res = await apiGet<{ data: any[] }>('/api/crud/clients?limit=500');
      setAllClients(res.data || []);
    } catch { toast.error('خطأ في جلب قائمة الموكلين'); }
    setChangeClientOpen(true);
  };

  // ── إنشاء موكل جديد وربطه بالملف مباشرةً ──
  const createAndLinkNewClient = async () => {
    if (!newClientName.trim()) { toast.error('الاسم مطلوب'); return; }
    setAddingNewClient(true);
    try {
      const { data: newClient } = await apiPost<{ data: { id: string; full_name: string } }>('/api/crud/clients', {
        full_name: newClientName.trim(),
        phone: newClientPhone.trim() || null,
        cin: newClientCin.trim() || null,
      });
      if (!newClient?.id) throw new Error('فشل إنشاء سجل الموكل');
      await apiPut(`/api/crud/cases/${id}`, { client_id: newClient.id });
      toast.success(`تم إضافة "${newClient.full_name}" كموكل للملف`);
      setChangeClientOpen(false);
      setShowAddClientForm(false);
      fetchData();
    } catch (err: any) {
      toast.error(err?.message || 'خطأ في إضافة الموكل');
    } finally {
      setAddingNewClient(false);
    }
  };

  const linkNewClient = async (clientId: string, force = false) => {
    // البحث عن الموكل في القائمة
    const client = allClients.find(c => c.id === clientId);
    // تحقق: هل هو ضمن أطراف الملف؟
    if (client && !force && !clientIsInParties(client.full_name)) {
      setMismatchPending(client);
      return; // أوقف ووضع التحذير
    }
    setMismatchPending(null);
    setChangeClientSaving(true);
    try {
      await apiPut(`/api/crud/cases/${id}`, { client_id: clientId });
      toast.success('تم تغيير الموكل بنجاح');
      setChangeClientOpen(false);
      fetchData();
    } catch {
      toast.error('خطأ في تغيير الموكل');
    } finally {
      setChangeClientSaving(false);
    }
  };

  const fetchData = async () => {
    if (!id) return;
    try {
      const [caseRes, docsRes, sessionsRes, opponentsRes, procsRes, clientsRes] = await Promise.all([
        apiGet<{ data: any }>(`/api/crud/cases/${id}`),
        apiGet<{ data: any[] }>(`/api/crud/generated-documents?caseId=${id}`),
        apiGet<{ data: any[] }>(`/api/crud/court-sessions?case_id=${id}`),
        apiGet<{ data: any[] }>(`/api/crud/case-opponents?case_id=${id}`),
        apiGet<{ data: any[] }>(`/api/crud/case-procedures?case_id=${id}`),
        apiGet<{ data: any[] }>('/api/crud/clients'),
      ]);
      if (!caseRes.data) {
        toast.error('لم يتم العثور على الملف');
        navigate('/dashboard/cases');
        return;
      }
      setCaseData(caseRes.data);
      if (docsRes.data) setDocuments(docsRes.data);
      if (sessionsRes.data) setSessions(sessionsRes.data);
      const loadedOpponents = (opponentsRes.data || []) as Party[];
      setOpponents(loadedOpponents);
      if (procsRes.data) setProcedures(procsRes.data);

      // حساب clientPartyIds فور التحميل (بدون انتظار زيارة تبويب الأطراف)
      if (clientsRes.data && loadedOpponents.length > 0) {
        // مطابقة مرنة — تقبل اختلاف ترتيب الكلمات (محمد الغالي = الغالي محمد)
        const normName = (s: string) =>
          s.replace(/[\u0610-\u065F\u06D6-\u06ED]/g, '')
           .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
           .toLowerCase().trim();
        // تحقق مما إذا كانت إحدى الكلمتين تساوي الأخرى بحذف حرف واحد
        const oneDelete = (shorter: string, longer: string): boolean => {
          if (longer.length - shorter.length !== 1) return false;
          for (let i = 0; i < longer.length; i++) {
            if (longer.slice(0, i) + longer.slice(i + 1) === shorter) return true;
          }
          return false;
        };
        const bagMatch = (a: string, b: string) => {
          const na = normName(a); const nb = normName(b);
          if (na === nb) return true;
          if (na.includes(nb) || nb.includes(na)) return true;
          // مطابقة الكلمات بغض النظر عن الترتيب
          const STOP = new Set(['بن', 'بنت', 'ابن', 'و', 'من']);
          const ta = na.split(/\s+/).filter(t => t.length > 1 && !STOP.has(t)).sort();
          const tb = nb.split(/\s+/).filter(t => t.length > 1 && !STOP.has(t)).sort();
          if (ta.join(' ') === tb.join(' ')) return true;
          // مطابقة جزئية: على الأقل 70% من الكلمات مشتركة
          // مع تسامح في الاختلاف بحرف واحد لكل كلمة (مثال: قنيوي ≈ قنوي)
          const tokenSoft = (w: string, v: string): boolean => {
            if (v.includes(w) || w.includes(v)) return true;
            if (w.length >= 3 && v.length >= 3) {
              const s = w.length <= v.length ? w : v;
              const l = w.length <= v.length ? v : w;
              if (oneDelete(s, l)) return true;
            }
            return false;
          };
          const shared = ta.filter(w => tb.some(v => tokenSoft(w, v))).length;
          return ta.length > 0 && shared / Math.min(ta.length, tb.length) >= 0.70;
        };
        const ids = new Set<string>();
        let autoAssignMatch: { party: Party; client: any } | null = null;
        loadedOpponents.forEach(p => {
          const matched = (clientsRes.data as any[]).find(
            (c: any) => bagMatch(c.full_name, p.name)
          );
          if (matched) {
            ids.add(p.id);
            if (!autoAssignMatch) autoAssignMatch = { party: p, client: matched };
          }
        });
        setClientPartyIds(ids);

        // ── تعيين تلقائي للموكل إذا كان الملف بدون موكل وهناك مطابق ──
        if (!caseRes.data.client_id && autoAssignMatch) {
          const { party: ap, client: ac } = autoAssignMatch as { party: Party; client: any };
          const clientIds = new Set([ap.id]);
          const opposingNames = loadedOpponents
            .filter(o => !clientIds.has(o.id) && (o.party_type as string) !== 'lawyer')
            .map(o => o.name);
          // اختصار: أول اسمين مع "و"
          const opposingLabel = opposingNames.length === 1
            ? opposingNames[0]
            : opposingNames.slice(0, 2).join(' و ') + (opposingNames.length > 2 ? ' وآخرون' : '');
          try {
            await apiPut(`/api/crud/cases/${id}`, {
              client_id: ac.id,
              ...(opposingLabel ? { opposing_party: opposingLabel } : {}),
            });
            // إعادة تحميل بيانات الملف بعد التعيين التلقائي
            const refreshed = await apiGet<{ data: any }>(`/api/crud/cases/${id}`);
            if (refreshed.data) setCaseData(refreshed.data);
            toast.success(`تم تعيين «${ac.full_name}» كموكل للملف تلقائياً`, { duration: 3000 });
          } catch { /* غير حرج — يمكن للمستخدم التعيين يدوياً */ }
        }
      }
      setLoading(false);
    } catch {
      toast.error('لم يتم العثور على الملف');
      navigate('/dashboard/cases');
    }
  };

  useEffect(() => { fetchData(); }, [id, navigate]);

  // ── الملفات المرتبطة: جلب ──────────────────────────────────────────
  const fetchLinkedCases = useCallback(async () => {
    if (!id) return;
    setLinkedCasesLoading(true);
    try {
      const res = await apiGet<{ data: LinkedCase[] }>(`/api/crud/case-links?case_id=${id}`);
      if (res.data) setLinkedCases(res.data);
    } catch { /* ignore */ }
    finally { setLinkedCasesLoading(false); }
  }, [id]);

  useEffect(() => { fetchLinkedCases(); }, [fetchLinkedCases]);

  // ── بحث عن ملف لربطه ──────────────────────────────────────────────
  const searchCasesToLink = useCallback(async (q: string) => {
    if (q.trim().length < 2) { setLinkResults([]); return; }
    setLinkSearching(true);
    try {
      const res = await apiGet<{ data: { id: string; title?: string; case_number?: string; court?: string }[] }>(
        `/api/crud/cases?search=${encodeURIComponent(q)}`
      );
      if (res.data) {
        setLinkResults(res.data.filter(c => c.id !== id));
      }
    } catch { setLinkResults([]); }
    finally { setLinkSearching(false); }
  }, [id]);

  useEffect(() => {
    const t = setTimeout(() => searchCasesToLink(linkSearch), 350);
    return () => clearTimeout(t);
  }, [linkSearch, searchCasesToLink]);

  // ── ربط ملف ──────────────────────────────────────────────────────
  const linkCase = async (linkedId: string) => {
    if (!id) return;
    try {
      await apiPost('/api/crud/case-links', { case_id: id, linked_case_id: linkedId });
      toast.success('تم ربط الملف بنجاح');
      setLinkDialogOpen(false);
      setLinkSearch('');
      setLinkResults([]);
      fetchLinkedCases();
    } catch (err: unknown) {
      toast.error((err as Error).message || 'خطأ في ربط الملف');
    }
  };

  // ── فك ربط ملف ──────────────────────────────────────────────────
  const unlinkCase = async (linkId: string) => {
    try {
      await apiDelete(`/api/crud/case-links/${linkId}`);
      toast.success('تم فك الربط');
      setUnlinkTargetId(null);
      setLinkedCases(prev => prev.filter(l => l.id !== linkId));
    } catch {
      toast.error('خطأ في فك الربط');
    }
  };

  const handleFetchRelatedFromMahakim = async () => {
    if (!id) return;
    setFetchingRelated(true);
    try {
      const res = await apiPost<{ message: string; linked: number; total_found?: number }>(
        `/api/mahakim/related/${id}`, {}
      );
      if (res.linked > 0) {
        toast.success(`${res.message}`);
        // إعادة تحميل الملفات المرتبطة
        const linksRes = await apiGet<{ data: LinkedCase[] }>(`/api/crud/case-links?case_id=${id}`);
        setLinkedCases(linksRes.data || []);
      } else {
        toast.info(res.message || 'لا توجد ملفات مرتبطة في بوابة محاكم');
      }
    } catch (e: any) {
      toast.error(e?.message || 'خطأ أثناء جلب الملفات المرتبطة');
    } finally {
      setFetchingRelated(false);
    }
  };

  // جلب بيانات ملف مرتبط (إجراءات + جلسات) عند التحديد
  const fetchLinkedCaseData = useCallback(async (linkedCaseId: string) => {
    if (linkedDataCache[linkedCaseId]?.loaded) return;
    setLinkedDataCache(prev => ({
      ...prev,
      [linkedCaseId]: { procedures: [], sessions: [], loadingProcs: true, loadingSessions: true, loaded: false },
    }));
    const [procsRes, sessRes] = await Promise.allSettled([
      apiGet<{ data: any[] }>(`/api/crud/case-procedures?case_id=${linkedCaseId}`),
      apiGet<{ data: any[] }>(`/api/crud/court-sessions?case_id=${linkedCaseId}`),
    ]);
    setLinkedDataCache(prev => ({
      ...prev,
      [linkedCaseId]: {
        procedures: procsRes.status === 'fulfilled' ? (procsRes.value.data || []) : [],
        sessions: sessRes.status === 'fulfilled' ? (sessRes.value.data || []) : [],
        loadingProcs: false,
        loadingSessions: false,
        loaded: true,
      },
    }));
  }, [linkedDataCache]);

  // useMahakimSync — مع callback مباشر يُحدِّث الواجهة فور اكتمال الجلب
  const { latestJob, syncing, outsideHours, scheduledAfter, startSync, forceRetry, openPortal } = useMahakimSync(id, fetchData);

  // حساب محكمة الاستئناف تلقائياً من اسم المحكمة المُخزَّن
  const resolvedCourts = caseData
    ? resolvePortalCourts(
        caseData.court,
        parseCaseNumber(caseData.case_number || '').code
      )
    : null;

  // مزامنة تلقائية عند فتح الملف
  useEffect(() => {
    if (!caseData || !caseData.case_number || syncing) return;

    // نأخذ محكمة الاستئناف من الحقل المُخزَّن أو من الحساب التلقائي
    const savedAppealCourt = (caseData as unknown).mahakim_appellate_court;
    const computedAppealCourt = resolvePortalCourts(
      caseData.court,
      parseCaseNumber(caseData.case_number).code
    ).appealPortalLabel;
    const appealCourt = savedAppealCourt || computedAppealCourt;
    if (!appealCourt) return;

    const lastSynced = caseData.last_synced_at ? new Date(caseData.last_synced_at as string) : null;
    const hoursSinceSync = lastSynced
      ? (Date.now() - lastSynced.getTime()) / (1000 * 60 * 60)
      : Infinity;

    // آخر مزامنة لم تُرجع جلسة مقبلة (next_session_date فارغ)
    const lastSyncHadNoSession = !(caseData as unknown).last_sync_result?.next_session_date;

    const shouldSync =
      hoursSinceSync >= 24 ||                              // لم يُزامَن منذ 24 ساعة
      (lastSyncHadNoSession && hoursSinceSync >= 1);       // آخر مزامنة بلا جلسة → أعد المحاولة بعد ساعة

    if (shouldSync) {
      startSync(
        caseData.case_number,
        appealCourt,
        resolvePortalCourts(caseData.court, parseCaseNumber(caseData.case_number).code).primaryPortalLabel || undefined
      );
    }
  }, [caseData?.id]);

  useEffect(() => {
    if (!loading && caseData && (location.state as unknown)?.openAddSession) {
      openAddSession();
      window.history.replaceState({}, '');
    }
  }, [loading, caseData, location.state]);

  const upcomingSessions = sessions.filter(s => !isPast(new Date(s.session_date + 'T23:59:59')));
  const nextSession = upcomingSessions[0];

  const openEditSession = (session: unknown) => {
    setEditingSession(session);
    setSessionDate(new Date(session.session_date + 'T00:00:00'));
    setSessionNotes(session.notes || '');
    setSessionAction(session.required_action || '');
    setActionSearch('');
    setSessionTime(session.session_time || '');
    setSessionRoom(session.court_room || '');
    setSessionDialogOpen(true);
  };

  const openAddSession = () => {
    setEditingSession(null);
    setSessionDate(undefined);
    setSessionNotes('');
    setSessionAction('');
    setActionSearch('');
    setSessionTime('');
    setSessionRoom('');
    setSessionDialogOpen(true);
  };

  const handleSaveSession = async () => {
    if (!sessionDate || !user || !id) { toast.error('يرجى اختيار تاريخ الجلسة'); return; }
    if (!sessionAction.trim()) { toast.error('يرجى تحديد المطلوب في هذه الجلسة'); return; }
    setSaving(true);
    try {
      const payload: any = {
        session_date: format(sessionDate, 'yyyy-MM-dd'),
        notes: sessionNotes || null,
        required_action: sessionAction.trim(),
        session_time: sessionTime || null,
        court_room: sessionRoom || null,
        status: 'scheduled',
      };
      if (editingSession) {
        await apiPut(`/api/crud/court-sessions/${(editingSession as any).id}`, payload);
        toast.success('تم تعديل الجلسة');
      } else {
        await apiPost('/api/crud/court-sessions', { ...payload, case_id: id });
        toast.success('تمت إضافة الجلسة');
      }
      const trimmedAction = sessionAction.trim();
      if (trimmedAction && !actionOptions.includes(trimmedAction)) {
        setActionOptions(prev => [...prev, trimmedAction].sort((a, b) => a.localeCompare(b, 'ar')));
        apiPost('/api/crud/required-actions', { label: trimmedAction }).catch(() => {});
      }
      setSessionDialogOpen(false);
      setActionSearch('');
      fetchData();
    } catch { toast.error('خطأ في حفظ الجلسة'); }
    setSaving(false);
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!confirm('هل تريد حذف هذه الجلسة؟')) return;
    try {
      await apiDelete(`/api/crud/court-sessions/${sessionId}`);
      toast.success('تم حذف الجلسة');
      fetchData();
    } catch {
      toast.error('خطأ في حذف الجلسة');
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <div className="space-y-2 text-center">
        <div className="h-8 w-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin mx-auto" />
        <p className="text-sm text-muted-foreground">جاري تحميل الملف...</p>
      </div>
    </div>
  );
  if (!caseData) return null;

  const clientName = caseData.clients?.full_name || '—';

  // دالة مطابقة مرنة لأسماء الموكلين (تتسامح مع اختلاف الترتيب وحرف واحد)
  const flexNameMatch = (a: string, b: string): boolean => {
    const norm = (s: string) =>
      s.replace(/[\u0610-\u065F\u06D6-\u06ED]/g, '')
       .replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
       .trim().toLowerCase();
    const na = norm(a); const nb = norm(b);
    if (na === nb) return true;
    if (na.includes(nb) || nb.includes(na)) return true;
    const STOP = new Set(['بن', 'بنت', 'ابن', 'و', 'من']);
    const ta = na.split(/\s+/).filter(t => t.length > 1 && !STOP.has(t)).sort();
    const tb = nb.split(/\s+/).filter(t => t.length > 1 && !STOP.has(t)).sort();
    if (ta.join(' ') === tb.join(' ')) return true;
    const oneDelMatch = (w: string, v: string) => {
      const s = w.length <= v.length ? w : v;
      const l = w.length <= v.length ? v : w;
      if (l.length - s.length !== 1 || s.length < 3) return false;
      for (let k = 0; k < l.length; k++)
        if (l.slice(0, k) + l.slice(k + 1) === s) return true;
      return false;
    };
    const shared = ta.filter(w => tb.some(v => v.includes(w) || w.includes(v) || oneDelMatch(w, v))).length;
    return ta.length > 0 && shared / Math.min(ta.length, tb.length) >= 0.70;
  };

  // صفة الموكل الرئيسي في الأطراف
  const clientParty = opponents.find(o =>
    clientName !== '—' && flexNameMatch(o.name, clientName)
  );
  const clientRole: string | null = clientParty?.party_type || null;
  const clientSideType = clientRole || 'plaintiff';

  // ─── عرض "لفائدة" ───────────────────────────────────────────────
  // clientPartyIds يصلنا من CaseParties (يطابق أسماء الأطراف مع قاعدة الموكلين).
  // إذا وُجد أكثر من موكل حقيقي واحد → أضف "ومن معه/ها" حسب جنس الاسم
  const clientCountInCase = clientPartyIds.size > 0
    ? opponents.filter(o => clientPartyIds.has(o.id)).length
    : 0;
  const clientDisplayLabel = clientName === '—'
    ? '—'
    : clientCountInCase > 1
      ? `${clientName} ${arabicAndThoseWith(clientName)}`
      : clientName;

  // ─── عرض "ضد" ────────────────────────────────────────────────────
  // نستخدم opposing_party المحفوظ في قاعدة البيانات لأنه يُحسَب بدقة
  // في CaseParties عند تعيين الموكلين (buildOpposingLabel).
  // احتياطياً: إذا لم يُخزَّن، نشتق من الأطراف حسب الصفة المقابلة.
  const opposingLabel = (() => {
    if (caseData.opposing_party) return caseData.opposing_party;
    const opposingType = clientSideType === 'plaintiff' ? 'defendant' : 'plaintiff';
    const names = opponents
      .filter(o => o.party_type === opposingType)
      .map(o => o.name.trim())
      .filter(Boolean);
    if (names.length === 0) return '—';
    if (names.length === 1) return names[0];
    return names[0] + ' ' + arabicAndThoseWith(names[0]);
  })();

  // نوع الملف من الرمز
  const parsedCase = parseCaseNumber(caseData.case_number || '');
  const mappedCaseType = parsedCase?.code ? CASE_CODE_MAP[parsedCase.code] : null;
  const displayCaseType = mappedCaseType || caseData.case_type;

  return (
    <div className="space-y-4 md:space-y-5">

      {/* ══════════════════════════════════════════
          بطاقة رأس الملف — تصميم احترافي
      ══════════════════════════════════════════ */}
      <div dir="rtl" className="rounded-xl border bg-card shadow-sm overflow-hidden">

        {/* ─── شريط التنقل والإجراءات ─── */}
        <div className="flex items-center justify-between gap-2 px-3 py-2.5 border-b bg-muted/20">
          <div className="flex items-center gap-1.5 min-w-0">
            <Button
              variant="ghost" size="icon"
              className="h-8 w-8 shrink-0 rounded-lg"
              onClick={() => navigate('/dashboard/cases')}
            >
              <ArrowRight className="h-4 w-4" />
            </Button>
            <span className="text-xs text-muted-foreground hidden sm:block truncate">الملفات</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end shrink-0">
            {displayCaseType && (
              <Badge variant="secondary" className="text-xs">{displayCaseType}</Badge>
            )}
            <Badge className={cn(
              "text-xs",
              caseData.status === 'active'
                ? 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300'
                : ''
            )}>
              {caseData.status === 'active' ? 'نشط' : caseData.status}
            </Badge>
            <Button
              size="sm"
              onClick={() => navigate(`/dashboard/document-generator?case_id=${id}`)}
              className="gap-1.5 h-8 text-xs"
            >
              <FileText className="h-3.5 w-3.5" /> مستند جديد
            </Button>
          </div>
        </div>

        {/* ─── محتوى البطاقة ─── */}
        <div className="px-4 py-4 space-y-3">

          {/* رقم الملف + المحكمة */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 bg-primary/5 border border-primary/15 rounded-lg px-2.5 py-1">
              <Scale className="h-3.5 w-3.5 text-primary shrink-0" />
              <span
                dir="ltr"
                className="text-sm font-mono font-semibold text-primary tracking-wider"
                style={{ direction: 'ltr', textAlign: 'right', unicodeBidi: 'plaintext' }}
              >
                {displayCaseNumber(caseData.case_number) || '—'}
              </span>
            </div>
            {caseData.court && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Building2 className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate max-w-[180px]">{caseData.court}</span>
              </div>
            )}
          </div>

          {/* لفائدة + ضد */}
          <div className="space-y-1.5">
            {/* الموكل */}
            <div className="flex items-baseline gap-2">
              <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400 shrink-0 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded px-1.5 py-0.5">
                لفائدة
              </span>
              <h1 className="text-base md:text-lg font-bold text-foreground leading-tight truncate">
                {clientDisplayLabel}
              </h1>
            </div>
            {/* الطرف الآخر */}
            <div className="flex items-baseline gap-2">
              <span className="text-xs font-medium text-rose-600 dark:text-rose-400 shrink-0 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded px-1.5 py-0.5">
                ضد
              </span>
              <p className="text-sm text-muted-foreground leading-tight truncate">
                {opposingLabel}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── الجلسة القادمة banner ── */}
      {nextSession && (() => {
        const s = getSessionStatus(nextSession.session_date);
        return (
          <div className={cn(
            "flex items-center gap-3 p-3 rounded-lg border",
            s.urgent ? "bg-orange-50 border-orange-200 dark:bg-orange-900/20 dark:border-orange-800" : "bg-emerald-50 border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800"
          )}>
            <CalendarDays className={cn("h-5 w-5 shrink-0", s.urgent ? "text-orange-600" : "text-emerald-600")} />
            <div className="flex-1 min-w-0">
              <p className={cn("text-sm font-semibold", s.urgent ? "text-orange-700 dark:text-orange-300" : "text-emerald-700 dark:text-emerald-300")}>
                الجلسة القادمة — {formatDateFull(nextSession.session_date)}
                {nextSession.session_time && <> — الساعة <span dir="ltr" className="tabular-nums">{nextSession.session_time}</span></>}
                {(nextSession as unknown).court_room && <span> — القاعة {(nextSession as unknown).court_room}</span>}
              </p>
              {nextSession.notes && <p className="text-xs text-muted-foreground mt-0.5">{nextSession.notes}</p>}
            </div>
            <Badge className={s.color}>{s.label}</Badge>
          </div>
        );
      })()}

      {/* ══════════════════════════════════════════════════════════════
          مبدّل الملف — يُظهر الملف الأصلي + الملفات المرتبطة كحبوب
      ══════════════════════════════════════════════════════════════ */}
      <div className="rounded-xl border bg-card overflow-hidden" dir="rtl">
        {/* الصف العلوي: تسمية + أزرار إدارة */}
        <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30">
          <span className="text-xs font-semibold text-muted-foreground">الملفات</span>
          <div className="flex gap-1.5">
            <Button variant="ghost" size="sm" className="gap-1 h-6 text-[11px] px-2"
              onClick={handleFetchRelatedFromMahakim} disabled={fetchingRelated}
              title="جلب الملفات المرتبطة من بوابة محاكم"
            >
              {fetchingRelated ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              جلب من محاكم
            </Button>
            <Button variant="ghost" size="sm" className="gap-1 h-6 text-[11px] px-2"
              onClick={() => { setLinkDialogOpen(true); setLinkSearch(''); setLinkResults([]); }}
            >
              <Link2 className="h-3 w-3" /> ربط ملف
            </Button>
          </div>
        </div>

        {/* شريط الحبوب */}
        <div className="flex gap-2 px-3 py-2.5 overflow-x-auto scrollbar-thin">
          {/* حبة الملف الأصلي */}
          <button
            onClick={() => { setActiveLinkId(null); setExpandedProc(null); }}
            className={cn(
              "flex-shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all",
              activeLinkId === null
                ? "bg-primary text-primary-foreground border-primary shadow-sm"
                : "bg-background text-foreground border-border hover:bg-muted/60"
            )}
          >
            <Scale className="h-3 w-3 shrink-0" />
            <span>الملف الموضوعي</span>
            {(caseData as any).case_number && (
              <span className={cn("font-mono text-[10px]", activeLinkId === null ? "opacity-80" : "text-muted-foreground")} dir="ltr">
                {displayCaseNumber((caseData as any).case_number)}
              </span>
            )}
          </button>

          {/* حبات الملفات الاستئنافية فقط — قابلة للتبديل */}
          {linkedCasesLoading ? (
            <div className="flex items-center gap-1 text-muted-foreground px-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span className="text-xs">تحميل...</span>
            </div>
          ) : linkedCases.filter(lc => {
            const cat = lc.linked_case_category || lc.link_type || '';
            return cat.includes('استئناف') || cat.includes('نقض');
          }).map(lc => {
            const cat = lc.linked_case_category || lc.link_type || '';
            const isNaqd = cat.includes('نقض');
            const typeLabel = isNaqd ? 'نقضي' : 'استئنافي';
            const isActive = activeLinkId === lc.id;
            const activeCls   = isNaqd ? 'bg-red-600 text-white border-red-600' : 'bg-violet-600 text-white border-violet-600';
            const inactiveCls = isNaqd
              ? 'border-red-300 text-red-700 hover:bg-red-50 dark:border-red-700 dark:text-red-300 dark:hover:bg-red-950/30'
              : 'border-violet-300 text-violet-700 hover:bg-violet-50 dark:border-violet-700 dark:text-violet-300 dark:hover:bg-violet-950/30';
            return (
              <div key={lc.id} className="flex-shrink-0 flex items-center gap-0.5 group">
                <button
                  onClick={() => {
                    setActiveLinkId(lc.id);
                    setExpandedProc(null);
                    fetchLinkedCaseData(lc.linked_case_id);
                  }}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-medium transition-all",
                    isActive ? activeCls : `bg-background ${inactiveCls}`
                  )}
                >
                  <Gavel className="h-3 w-3 shrink-0" />
                  <span>{typeLabel}</span>
                  {lc.linked_case_number && (
                    <span className={cn("font-mono text-[10px]", isActive ? "opacity-80" : "text-muted-foreground")} dir="ltr">
                      {lc.linked_case_number}
                    </span>
                  )}
                </button>
                {/* فك الربط */}
                <button
                  className="opacity-0 group-hover:opacity-100 h-5 w-5 rounded-full flex items-center justify-center hover:bg-destructive/10 transition-all ml-0.5"
                  title="فك الربط" onClick={() => setUnlinkTargetId(lc.id)}
                >
                  <Unlink className="h-3 w-3 text-muted-foreground hover:text-destructive" />
                </button>
              </div>
            );
          })}
        </div>

        {/* معلومات الملف الاستئنافي النشط */}
        {activeLinkedCase && (
          <div className="px-3 pb-2 flex items-center justify-between gap-2 flex-wrap text-xs text-muted-foreground border-t pt-2" dir="rtl">
            <div className="flex items-center gap-3 flex-wrap">
              {activeLinkedCase.linked_court && (
                <span className="flex items-center gap-1"><Building2 className="h-3 w-3" />{activeLinkedCase.linked_court}</span>
              )}
              {activeLinkedCase.linked_mahakim_status && (
                <Badge variant="outline" className="text-[10px] h-4">⚖️ {activeLinkedCase.linked_mahakim_status}</Badge>
              )}
            </div>
            <Button variant="outline" size="sm" className="h-6 text-[10px] px-2 gap-1"
              onClick={() => navigate(`/dashboard/cases/${activeLinkedCase.linked_case_id}`)}>
              <ExternalLink className="h-3 w-3" /> فتح الملف
            </Button>
          </div>
        )}

        {/* الملفات ذات الطبيعة الخاصة (تبليغي / تنفيذي) — معلوماتية فقط */}
        {!linkedCasesLoading && linkedCases.some(lc => {
          const cat = lc.linked_case_category || lc.link_type || '';
          return !cat.includes('استئناف') && !cat.includes('نقض');
        }) && (
          <div className="border-t px-3 py-2 flex flex-wrap gap-2 items-center" dir="rtl">
            <span className="text-[10px] text-muted-foreground font-medium shrink-0">ملفات أخرى مرتبطة:</span>
            {linkedCases.filter(lc => {
              const cat = lc.linked_case_category || lc.link_type || '';
              return !cat.includes('استئناف') && !cat.includes('نقض');
            }).map(lc => {
              const cat = lc.linked_case_category || lc.link_type || 'عام';
              const isExec  = cat.includes('تنفيذ');
              const isNotif = cat.includes('تبليغ');
              const typeLabel = isExec ? 'تنفيذي' : isNotif ? 'تبليغي' : 'مرتبط';
              const colorCls  = isExec
                ? 'border-emerald-200 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300'
                : isNotif
                  ? 'border-amber-200 text-amber-700 dark:border-amber-800 dark:text-amber-300'
                  : 'border-border text-muted-foreground';
              return (
                <div key={lc.id} className="flex items-center gap-1 group">
                  <div className={cn("flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-medium bg-background", colorCls)}>
                    <span>{typeLabel}</span>
                    {lc.linked_case_number && (
                      <span className="font-mono text-[10px] opacity-70" dir="ltr">{lc.linked_case_number}</span>
                    )}
                    <button
                      className="mr-1 opacity-60 hover:opacity-100 transition-opacity"
                      title="فتح الملف"
                      onClick={() => navigate(`/dashboard/cases/${lc.linked_case_id}`)}
                    >
                      <ExternalLink className="h-2.5 w-2.5" />
                    </button>
                    <button
                      className="opacity-0 group-hover:opacity-60 hover:!opacity-100 transition-opacity"
                      title="فك الربط"
                      onClick={() => setUnlinkTargetId(lc.id)}
                    >
                      <Unlink className="h-2.5 w-2.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Tabs ── */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList dir="rtl" className="w-full flex h-auto">
          <TabsTrigger value="procedures" className="flex-1 text-xs py-2 gap-1">
            <ClipboardList className="h-3.5 w-3.5 hidden sm:block" />
            الإجراءات
          </TabsTrigger>
          <TabsTrigger value="parties" className="flex-1 text-xs py-2 gap-1">
            <Scale className="h-3.5 w-3.5 hidden sm:block" />
            الأطراف
          </TabsTrigger>
          <TabsTrigger value="sessions" className="flex-1 text-xs py-2 gap-1">
            <CalendarDays className="h-3.5 w-3.5 hidden sm:block" />
            الجلسات
          </TabsTrigger>
          <TabsTrigger value="documents" className="flex-1 text-xs py-2 gap-1">
            <FileText className="h-3.5 w-3.5 hidden sm:block" />
            المستندات
          </TabsTrigger>
          <TabsTrigger value="details" className="flex-1 text-xs py-2 gap-1">
            <MapPin className="h-3.5 w-3.5 hidden sm:block" />
            التفاصيل
          </TabsTrigger>
          <TabsTrigger value="requests" className="flex-1 text-xs py-2 gap-1">
            <Send className="h-3.5 w-3.5 hidden sm:block" />
            الطلبات
          </TabsTrigger>
        </TabsList>

        {/* ══════════════════════════════════════════════════════════════════
            TAB: الإجراءات — إجراءات الملف النشط
        ══════════════════════════════════════════════════════════════════ */}
        <TabsContent value="procedures" className="mt-4 space-y-3">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2" dir="rtl">
                <ClipboardList className="h-4 w-4" />
                الإجراءات
                {!activeLinkId && procedures.length > 0 && (
                  <span className="text-muted-foreground font-normal text-sm">({procedures.length})</span>
                )}
                {activeLinkId && activeData && !activeData.loadingProcs && (
                  <span className="text-muted-foreground font-normal text-sm">({activeData.procedures.length})</span>
                )}
              </CardTitle>
              {/* زر المزامنة — للملف الأصلي فقط */}
              {!activeLinkId && (caseData as any).case_number && (
                <Button size="sm" variant="outline" className="gap-1 h-7 text-xs" disabled={syncing}
                  onClick={() => {
                    const ac = (caseData as any).mahakim_appellate_court || resolvedCourts?.appealPortalLabel;
                    startSync((caseData as any).case_number, ac || undefined, resolvedCourts?.primaryPortalLabel || undefined);
                  }}
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", syncing && "animate-spin")} />
                  {syncing ? 'جاري التحديث...' : 'تحديث من محاكم'}
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {/* ── محتوى الملف الأصلي ── */}
              {!activeLinkId && (
                procedures.length === 0 ? (
                  <div className="text-center py-10 space-y-2">
                    <Scale className="h-9 w-9 text-muted-foreground/30 mx-auto" />
                    <p className="text-sm text-muted-foreground">لا توجد إجراءات مستوردة من بوابة محاكم</p>
                    {(caseData as any).case_number && (
                      <Button variant="outline" size="sm" onClick={() => startSync((caseData as any).case_number)}>
                        <RefreshCw className="h-4 w-4 ml-2" /> مزامنة الآن
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {procedures.map((p: any) => (
                      <div key={p.id} className="border rounded-lg overflow-hidden">
                        <button
                          className="w-full text-right p-3 hover:bg-muted/30 flex items-center gap-3"
                          onClick={() => setExpandedProc(expandedProc === p.id ? null : p.id)}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs text-muted-foreground whitespace-nowrap" dir="ltr">{p.action_date || '—'}</span>
                              <span className="font-medium text-sm truncate">{p.action_type}</span>
                            </div>
                            {p.next_session_date && (
                              <p className="text-xs text-emerald-600 mt-0.5">📅 الجلسة التالية: {p.next_session_date}</p>
                            )}
                          </div>
                          {p.decision && (expandedProc === p.id ? <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />)}
                        </button>
                        {expandedProc === p.id && p.decision && (
                          <div className="px-3 pb-3 pt-0 border-t bg-muted/20">
                            <p className="text-xs text-muted-foreground mt-2 leading-relaxed">{p.decision}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* ── محتوى الملف المرتبط ── */}
              {activeLinkId && (
                !activeData || activeData.loadingProcs ? (
                  <div className="flex items-center justify-center py-10 text-muted-foreground gap-2">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span className="text-sm">جاري تحميل الإجراءات...</span>
                  </div>
                ) : activeData.procedures.length === 0 ? (
                  <div className="text-center py-10 space-y-2">
                    <Gavel className="h-9 w-9 text-muted-foreground/30 mx-auto" />
                    <p className="text-sm text-muted-foreground">لا توجد إجراءات لهذا الملف</p>
                    <Button variant="outline" size="sm" className="gap-1"
                      onClick={() => activeLinkedCase && navigate(`/dashboard/cases/${activeLinkedCase.linked_case_id}`)}>
                      <ExternalLink className="h-3.5 w-3.5" /> فتح الملف لمزامنته
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeData.procedures.map((p: any) => (
                      <div key={p.id} className="border rounded-lg overflow-hidden">
                        <button
                          className="w-full text-right p-3 hover:bg-muted/30 flex items-center gap-3"
                          onClick={() => setExpandedProc(expandedProc === p.id ? null : p.id)}
                        >
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-xs text-muted-foreground whitespace-nowrap" dir="ltr">{p.action_date || '—'}</span>
                              <span className="font-medium text-sm truncate">{p.action_type}</span>
                            </div>
                            {p.next_session_date && (
                              <p className="text-xs text-emerald-600 mt-0.5">📅 الجلسة التالية: {p.next_session_date}</p>
                            )}
                          </div>
                          {p.decision && (expandedProc === p.id ? <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />)}
                        </button>
                        {expandedProc === p.id && p.decision && (
                          <div className="px-3 pb-3 pt-0 border-t bg-muted/20">
                            <p className="text-xs text-muted-foreground mt-2 leading-relaxed">{p.decision}</p>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ════════ TAB: المستندات ════════ */}
        <TabsContent value="documents" className="mt-4 space-y-4">
          {activeLinkId ? (
            /* عند تحديد ملف مرتبط، يُعرض رابط لفتح الملف */
            <div className="text-center py-14 space-y-3">
              <FileText className="h-10 w-10 text-muted-foreground/30 mx-auto" />
              <p className="text-sm text-muted-foreground">المستندات متاحة من صفحة الملف المرتبط</p>
              <Button variant="outline" size="sm" className="gap-1.5"
                onClick={() => activeLinkedCase && navigate(`/dashboard/cases/${activeLinkedCase.linked_case_id}`)}>
                <ExternalLink className="h-4 w-4" /> فتح الملف المرتبط
              </Button>
            </div>
          ) : (
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between flex-wrap gap-2" dir="rtl">
                  <CardTitle className="text-base flex items-center gap-2">
                    <FileText className="h-4 w-4" />
                    المستندات
                    {documents.length > 0 && (
                      <Badge variant="secondary" className="h-5 px-1.5 text-xs">{documents.length}</Badge>
                    )}
                  </CardTitle>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" className="h-7 text-xs gap-1"
                      onClick={() => navigate(`/dashboard/document-templates?case=${(caseData as any).id}&client=${(caseData as any).client_id || ''}`)}>
                      <ClipboardList className="h-3.5 w-3.5" /> من قالب
                    </Button>
                    <Button size="sm" className="h-7 text-xs gap-1"
                      onClick={() => navigate(`/dashboard/document-generator?case_id=${(caseData as any).id}`)}>
                      <FileText className="h-3.5 w-3.5" /> إنشاء بالذكاء الاصطناعي
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <CaseArchiveSection caseId={id!} />
                {documents.length === 0 ? (
                  <div className="text-center py-6 space-y-2 border-t pt-6">
                    <FileText className="h-8 w-8 text-muted-foreground/30 mx-auto" />
                    <p className="text-sm text-muted-foreground">لا توجد وثائق منشأة بعد</p>
                    <Button variant="outline" size="sm" className="gap-1"
                      onClick={() => navigate(`/dashboard/document-generator?case_id=${(caseData as any).id}`)}>
                      <Plus className="h-3.5 w-3.5" /> إنشاء مستند
                    </Button>
                  </div>
                ) : (
                  <div className="border-t pt-4 space-y-1">
                    <p className="text-xs font-medium text-muted-foreground mb-2" dir="rtl">الوثائق المنشأة ({documents.length})</p>
                    {[...(documents as any[])]
                      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
                      .map((doc: any) => (
                        <div key={doc.id}
                          className="flex items-center gap-3 px-3 py-2.5 rounded-lg hover:bg-muted/50 cursor-pointer border border-transparent hover:border-border transition-all"
                          onClick={() => navigate(`/dashboard/document-generator?doc_id=${doc.id}`)} dir="rtl"
                        >
                          <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium truncate">{doc.title || doc.doc_type || 'مستند'}</p>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span className="text-xs text-muted-foreground">{formatDateShort(doc.created_at)}</span>
                              {doc.doc_type && <Badge variant="outline" className="h-4 px-1 text-[10px]">{doc.doc_type}</Badge>}
                              {doc.status && doc.status !== 'draft' && <Badge variant="secondary" className="h-4 px-1 text-[10px]">{doc.status}</Badge>}
                            </div>
                          </div>
                          <ExternalLink className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        </div>
                      ))
                    }
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>


        {/* ────────── TAB: التفاصيل ────────── */}
        <TabsContent value="details" className="mt-4 space-y-4">
          {/* تنبيه عند عرض ملف مرتبط: التفاصيل أدناه للملف الأصلي */}
          {activeLinkId && activeLinkedCase && (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg border bg-muted/40" dir="rtl">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-500" />
                <span>التفاصيل أدناه تخص الملف الأصلي — لعرض تفاصيل الملف المرتبط بشكل كامل افتحه على حدة.</span>
              </div>
              <Button size="sm" variant="outline" className="shrink-0 h-7 text-xs gap-1"
                onClick={() => navigate(`/dashboard/cases/${activeLinkedCase.linked_case_id}`)}>
                <ExternalLink className="h-3.5 w-3.5" /> فتح الملف
              </Button>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            {/* بيانات الموكل — تظهر فقط إذا كان الموكل مُحدَّداً */}
            {caseData.client_id && caseData.clients?.full_name ? (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between" dir="rtl">
                    <CardTitle className="text-base flex items-center gap-2">
                      <User className="h-4 w-4" />
                      بيانات الموكل
                    </CardTitle>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost" size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-primary"
                        title="تعديل بيانات الموكل"
                        onClick={openClientEdit}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost" size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-blue-600"
                        title="تغيير الموكل"
                        onClick={openChangeClient}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost" size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        title="فصل الموكل من الملف"
                        onClick={() => setUnlinkClientOpen(true)}
                      >
                        <UserX className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm">
                  <InfoRow label="الاسم">
                    <span className="font-medium">{clientName}</span>
                  </InfoRow>
                  {caseData.clients?.full_name_fr && (
                    <InfoRow label="بالفرنسية">
                      <span className="text-xs text-muted-foreground" dir="ltr">{caseData.clients.full_name_fr}</span>
                    </InfoRow>
                  )}
                  {caseData.clients?.phone && (
                    <InfoRow label="الهاتف">
                      <a href={`tel:${caseData.clients.phone}`} className="text-primary font-mono" dir="ltr">{caseData.clients.phone}</a>
                    </InfoRow>
                  )}
                  {caseData.clients?.email && (
                    <InfoRow label="البريد">
                      <span className="truncate font-mono text-xs" dir="ltr">{caseData.clients.email}</span>
                    </InfoRow>
                  )}
                  {caseData.clients?.cin && (
                    <InfoRow label="رقم البطاقة">
                      <span className="font-mono" dir="ltr">{caseData.clients.cin}</span>
                    </InfoRow>
                  )}
                  {caseData.clients?.address && (
                    <InfoRow label="العنوان" align="start">
                      <span className="text-xs">{caseData.clients.address}</span>
                    </InfoRow>
                  )}
                  {caseData.clients?.notes && (
                    <InfoRow label="ملاحظات" align="start">
                      <span className="text-xs text-muted-foreground">{caseData.clients.notes}</span>
                    </InfoRow>
                  )}
                </CardContent>
              </Card>
            ) : (
              /* بطاقة موكل فارغة — عرض رسالة مع زر الربط */
              <Card className="border-dashed">
                <CardContent className="pt-6 pb-6 flex flex-col items-center justify-center gap-3 text-center text-muted-foreground">
                  <User className="h-8 w-8 opacity-30" />
                  <p className="text-sm">لم يُحدَّد موكل لهذا الملف بعد</p>
                  <Button variant="outline" size="sm" onClick={openChangeClient} className="gap-1.5">
                    <Plus className="h-3.5 w-3.5" />
                    ربط موكل
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* بيانات الملف */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Gavel className="h-4 w-4" />
                  بيانات الملف
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                {caseData.title && (
                  <InfoRow label="العنوان" align="start">
                    <span className="text-xs">{caseData.title}</span>
                  </InfoRow>
                )}
                <InfoRow label="المحكمة">
                  {editingCourt ? (
                    <div className="flex items-center gap-1 flex-wrap" dir="rtl">
                      <Input
                        value={courtEdit}
                        onChange={e => setCourtEdit(e.target.value)}
                        className="h-7 text-sm text-right flex-1 min-w-0"
                        placeholder="المحكمة الابتدائية بـ..."
                        dir="rtl"
                        autoFocus
                      />
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={async () => {
                        if (!courtEdit.trim()) { toast.error('اسم المحكمة مطلوب'); return; }
                        try {
                          await apiPut(`/api/crud/cases/${id}`, { court: courtEdit.trim() });
                          toast.success('تم تحديث المحكمة');
                          setEditingCourt(false);
                          fetchData();
                        } catch { toast.error('خطأ في تحديث المحكمة'); }
                      }}>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => setEditingCourt(false)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5" dir="rtl">
                      <span className="font-medium text-right">{caseData.court || '—'}</span>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => { setCourtEdit(caseData.court || ''); setEditingCourt(true); }}>
                        <Pencil className="h-3 w-3" />
                      </Button>
                    </div>
                  )}
                </InfoRow>
                <InfoRow label="رقم الملف">
                  {editingCaseNumber ? (
                    <div className="flex items-center gap-1" dir="rtl">
                      <Input
                        value={caseNumberEdit}
                        onChange={e => setCaseNumberEdit(e.target.value.replace(/[^\d/]/g, ''))}
                        className="h-7 w-36 text-sm text-right font-mono"
                        placeholder="41/1201/2025"
                        dir="ltr"
                        style={{ direction: 'ltr', textAlign: 'right' }}
                        autoFocus
                      />
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={async () => {
                        if (!caseNumberEdit.trim()) { toast.error('رقم الملف مطلوب'); return; }
                        try {
                          await apiPut(`/api/crud/cases/${id}`, { case_number: caseNumberEdit.trim() });
                          toast.success('تم تحديث رقم الملف');
                          setEditingCaseNumber(false);
                          fetchData();
                        } catch { toast.error('خطأ في تحديث رقم الملف'); }
                      }}>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingCaseNumber(false)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5" dir="rtl">
                      <span className="font-mono font-semibold text-primary" dir="ltr">{displayCaseNumber(caseData.case_number)}</span>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => { setCaseNumberEdit(caseData.case_number || ''); setEditingCaseNumber(true); }}>
                        <Pencil className="h-3 w-3" />
                      </Button>
                    </div>
                  )}
                </InfoRow>
                <InfoRow label="تاريخ التسجيل">
                  <span>{formatDateShort(caseData.created_at)}</span>
                </InfoRow>
                {caseData.description && (
                  <div className="pt-2 border-t border-border/60 mt-1">
                    <p className="text-xs text-muted-foreground leading-relaxed">{caseData.description}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* بيانات محاكم */}
          {(caseData.mahakim_judge || caseData.mahakim_department || caseData.mahakim_status) && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Building2 className="h-4 w-4" />
                  بيانات بوابة محاكم
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                {caseData.mahakim_judge && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">القاضي / المستشار المقرر</p>
                    <p className="font-medium">{caseData.mahakim_judge}</p>
                  </div>
                )}
                {caseData.mahakim_department && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">الشعبة / الغرفة</p>
                    <p className="font-medium">{caseData.mahakim_department}</p>
                  </div>
                )}
                {caseData.mahakim_status && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">آخر حكم / قرار</p>
                    <p className="text-xs">{caseData.mahakim_status}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

          {/* مزامنة محاكم */}
          {caseData.case_number && (
            <Card>
              <CardContent className="pt-4">
                <MahakimSyncStatus
                  caseNumber={caseData.case_number}
                  courtName={caseData.court}
                  courtLevel={caseData.court_level}
                  latestJob={latestJob}
                  syncing={syncing}
                  outsideHours={outsideHours}
                  scheduledAfter={scheduledAfter}
                  onSync={(appealCourt, firstInstanceCourt) => startSync(caseData.case_number, appealCourt, firstInstanceCourt)}
                  onForceRetry={(cn, ac, fic) => forceRetry(cn, ac, fic)}
                  onOpenPortal={() => openPortal(caseData.case_number)}
                />
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* ────────── TAB: الأطراف ────────── */}
        <TabsContent value="parties" className="mt-4">
          {activeLinkId ? (
            /* الملف المرتبط — CaseParties يُعيد التحميل بمجرد تغيير key */
            <CaseParties
              key={activeCaseId}
              caseId={activeCaseId}
              caseNumber={activeLinkedCase?.linked_case_number || undefined}
              parties={[]}
              onRefresh={() => {}}
              clientName={clientName}
              clientRole={clientRole}
              currentClientId={caseData.client_id || undefined}
              onClientPartyIdsChange={() => {}}
            />
          ) : (
            /* الملف الأصلي */
            <CaseParties
              key={id}
              caseId={id!}
              caseNumber={caseData.case_number || undefined}
              parties={opponents}
              onRefresh={fetchData}
              clientName={clientName}
              clientRole={clientRole}
              currentClientId={caseData.client_id || undefined}
              onClientPartyIdsChange={(ids) => setClientPartyIds(ids)}
            />
          )}
        </TabsContent>

        {/* ────────── TAB: الجلسات ────────── */}
        <TabsContent value="sessions" className="mt-4">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2" dir="rtl">
                <CalendarDays className="h-4 w-4" />
                الجلسات
                {!activeLinkId && <span className="text-muted-foreground font-normal text-sm">({sessions.length})</span>}
                {activeLinkId && activeData && !activeData.loadingSessions && (
                  <span className="text-muted-foreground font-normal text-sm">({activeData.sessions.length})</span>
                )}
              </CardTitle>
              {/* إضافة جلسة: فقط للملف الأصلي */}
              {!activeLinkId && (
                <Button size="sm" onClick={openAddSession} className="gap-1">
                  <Plus className="h-4 w-4" /> إضافة جلسة
                </Button>
              )}
              {activeLinkId && activeLinkedCase && (
                <Button size="sm" variant="outline" className="gap-1 text-xs"
                  onClick={() => navigate(`/dashboard/cases/${activeLinkedCase.linked_case_id}`)}>
                  <ExternalLink className="h-3.5 w-3.5" /> فتح الملف لإضافة جلسات
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {/* ── الملف المرتبط: جلساته من الكاش ── */}
              {activeLinkId && (
                !activeData || activeData.loadingSessions ? (
                  <div className="flex items-center justify-center py-10 text-muted-foreground gap-2">
                    <Loader2 className="h-5 w-5 animate-spin" />
                    <span className="text-sm">جاري تحميل الجلسات...</span>
                  </div>
                ) : activeData.sessions.length === 0 ? (
                  <div className="text-center py-10 space-y-2">
                    <CalendarDays className="h-10 w-10 text-muted-foreground/30 mx-auto" />
                    <p className="text-sm text-muted-foreground">لا توجد جلسات لهذا الملف</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {activeData.sessions.map((s: any) => {
                      const status = getSessionStatus(s.session_date);
                      return (
                        <div key={s.id} className={cn(
                          "p-4 rounded-lg border transition-colors",
                          status.urgent && !isPast(new Date(s.session_date + 'T00:00:00'))
                            ? "border-orange-200 bg-orange-50/50 dark:bg-orange-900/10 dark:border-orange-800/50"
                            : "hover:bg-muted/30"
                        )}>
                          <div className="flex items-start gap-3" dir="rtl">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                <p className="font-semibold text-sm">{formatDateFull(s.session_date)}</p>
                                {s.session_time && <span className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" /> {s.session_time}</span>}
                                {s.court_room && <span className="text-xs text-muted-foreground">🏛️ القاعة {s.court_room}</span>}
                              </div>
                              <Badge className={status.color}>{status.label}</Badge>
                              {s.notes && <p className="text-xs text-muted-foreground mt-1.5">{s.notes}</p>}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}

              {/* ── الملف الأصلي: جلساته القابلة للتعديل ── */}
              {!activeLinkId && (
                sessions.length === 0 ? (
                  <div className="text-center py-10 space-y-2">
                    <CalendarDays className="h-10 w-10 text-muted-foreground/30 mx-auto" />
                    <p className="text-sm text-muted-foreground">لا توجد جلسات مسجلة</p>
                    <Button variant="outline" size="sm" onClick={openAddSession} className="gap-1">
                      <Plus className="h-4 w-4" /> إضافة جلسة
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {sessions.map(s => {
                      const status = getSessionStatus(s.session_date);
                      return (
                        <div key={s.id} className={cn(
                          "p-4 rounded-lg border transition-colors",
                          status.urgent && !isPast(new Date(s.session_date + 'T00:00:00'))
                            ? "border-orange-200 bg-orange-50/50 dark:bg-orange-900/10 dark:border-orange-800/50"
                            : "hover:bg-muted/30"
                        )}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap mb-1">
                                <p className="font-semibold text-sm">{formatDateFull(s.session_date)}</p>
                                {s.session_time && <span className="text-xs text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" /> {s.session_time}</span>}
                                {(s as any).court_room && <span className="text-xs text-muted-foreground flex items-center gap-1">🏛️ القاعة {(s as any).court_room}</span>}
                              </div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <Badge className={status.color}>{status.label}</Badge>
                                {s.required_action && s.required_action !== 'attend' && (
                                  <Badge variant="outline" className="text-xs">
                                    {SESSION_ACTIONS.find(a => a.value === s.required_action)?.label || s.required_action}
                                  </Badge>
                                )}
                              </div>
                              {s.notes && <p className="text-xs text-muted-foreground mt-1.5">{s.notes}</p>}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditSession(s)}>
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => handleDeleteSession(s.id)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ────────── TAB: الطلبات ────────── */}
        <TabsContent value="requests" className="mt-4">
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base flex items-center gap-2" dir="rtl">
                <Send className="h-4 w-4" />
                الطلبات القانونية
              </CardTitle>
            </CardHeader>
            <CardContent>
              <CaseRequestsTab caseId={activeLinkId ? activeLinkedCase?.linked_case_id || id! : id!} />
            </CardContent>
          </Card>
        </TabsContent>

      </Tabs>

      {/* ────────── Session Dialog ────────── */}
      <Dialog open={sessionDialogOpen} onOpenChange={(open) => { setSessionDialogOpen(open); if (!open) { setEditingSession(null); setActionSearch(''); } }}>
        <DialogContent className="sm:max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle>{editingSession ? 'تعديل الجلسة' : 'إضافة جلسة جديدة'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            {/* Date */}
            <div className="space-y-2">
              <Label>تاريخ الجلسة *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start font-normal", !sessionDate && "text-muted-foreground")}>
                    <CalendarDays className="h-4 w-4 ml-2" />
                    {sessionDate ? format(sessionDate, 'PPP', { locale: ar }) : 'اختر التاريخ'}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={sessionDate} onSelect={setSessionDate} locale={ar} />
                </PopoverContent>
              </Popover>
            </div>

            {/* Required action — combobox */}
            <div className="space-y-2">
              <Label>المطلوب في هذه الجلسة *</Label>
              <Popover open={actionPopoverOpen} onOpenChange={setActionPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    {sessionAction || <span className="text-muted-foreground">اختر المطلوب...</span>}
                    <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0 pointer-events-auto" align="start">
                  <Command shouldFilter={false}>
                    <CommandInput
                      placeholder="ابحث أو اكتب مطلوباً جديداً..."
                      value={actionSearch}
                      onValueChange={setActionSearch}
                    />
                    <CommandList>
                      {filteredActions.length === 0 && !actionSearch.trim() && (
                        <CommandEmpty>لا توجد خيارات</CommandEmpty>
                      )}
                      {actionSearch.trim() && !actionOptions.includes(actionSearch.trim()) && (
                        <CommandGroup heading="إضافة جديد">
                          <CommandItem
                            value={`__add__${actionSearch.trim()}`}
                            onSelect={() => {
                              setSessionAction(actionSearch.trim());
                              setActionSearch('');
                              setActionPopoverOpen(false);
                            }}
                          >
                            <Plus className="h-4 w-4 ml-2" />
                            إضافة: <span className="font-medium mr-1">{actionSearch.trim()}</span>
                          </CommandItem>
                        </CommandGroup>
                      )}
                      <CommandGroup>
                        {filteredActions.map(action => (
                          <CommandItem
                            key={action}
                            value={action}
                            onSelect={() => {
                              setSessionAction(action);
                              setActionSearch('');
                              setActionPopoverOpen(false);
                            }}
                          >
                            <Check className={cn("h-4 w-4 ml-2", sessionAction === action ? "opacity-100" : "opacity-0")} />
                            {action}
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
            </div>

            {/* Time & Room */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label>ساعة الجلسة</Label>
                <Input
                  type="time"
                  value={sessionTime}
                  onChange={e => setSessionTime(e.target.value)}
                  className="w-full"
                  dir="ltr"
                />
              </div>
              <div className="space-y-2">
                <Label>القاعة</Label>
                <Input
                  placeholder="مثال: قاعة 3"
                  value={sessionRoom}
                  onChange={e => setSessionRoom(e.target.value)}
                  className="w-full"
                />
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <Label>ملاحظات</Label>
              <Textarea
                value={sessionNotes}
                onChange={e => setSessionNotes(e.target.value)}
                placeholder="ملاحظات اختيارية..."
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSessionDialogOpen(false)}>إلغاء</Button>
            <Button onClick={handleSaveSession} disabled={saving || !sessionDate || !sessionAction.trim()}>
              {saving ? 'جاري الحفظ...' : editingSession ? 'تعديل' : 'إضافة'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══════════════════════════════════════════════════════
          Dialog: تعديل بيانات الموكل
          ══════════════════════════════════════════════════════ */}
      <Dialog open={clientEditOpen} onOpenChange={setClientEditOpen}>
        <DialogContent className="max-w-lg" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4" />
              تعديل بيانات الموكل
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* الاسم بالعربية */}
            <div className="space-y-1.5">
              <Label>الاسم الكامل <span className="text-destructive">*</span></Label>
              <Input
                value={clientEditForm.full_name}
                onChange={e => setClientEditForm(f => ({ ...f, full_name: e.target.value }))}
                placeholder="محمد بن أحمد..."
                dir="rtl"
              />
            </div>
            {/* الاسم بالفرنسية */}
            <div className="space-y-1.5">
              <Label>الاسم بالفرنسية</Label>
              <Input
                value={clientEditForm.full_name_fr}
                onChange={e => setClientEditForm(f => ({ ...f, full_name_fr: e.target.value }))}
                placeholder="Mohammed Ben Ahmed..."
                dir="ltr"
                className="text-left"
              />
            </div>
            {/* هاتف + بريد */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>الهاتف</Label>
                <Input
                  value={clientEditForm.phone}
                  onChange={e => setClientEditForm(f => ({ ...f, phone: e.target.value }))}
                  placeholder="0600000000"
                  dir="ltr"
                  className="text-left font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label>رقم البطاقة (CIN)</Label>
                <Input
                  value={clientEditForm.cin}
                  onChange={e => setClientEditForm(f => ({ ...f, cin: e.target.value }))}
                  placeholder="AB123456"
                  dir="ltr"
                  className="text-left font-mono"
                />
              </div>
            </div>
            {/* بريد إلكتروني */}
            <div className="space-y-1.5">
              <Label>البريد الإلكتروني</Label>
              <Input
                value={clientEditForm.email}
                onChange={e => setClientEditForm(f => ({ ...f, email: e.target.value }))}
                placeholder="example@mail.com"
                type="email"
                dir="ltr"
                className="text-left font-mono text-sm"
              />
            </div>
            {/* عنوان */}
            <div className="space-y-1.5">
              <Label>العنوان</Label>
              <Input
                value={clientEditForm.address}
                onChange={e => setClientEditForm(f => ({ ...f, address: e.target.value }))}
                placeholder="حي..., مدينة..."
                dir="rtl"
              />
            </div>
            {/* ملاحظات */}
            <div className="space-y-1.5">
              <Label>ملاحظات</Label>
              <Textarea
                value={clientEditForm.notes}
                onChange={e => setClientEditForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="ملاحظات إضافية..."
                rows={2}
                dir="rtl"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setClientEditOpen(false)} disabled={clientEditSaving}>
              إلغاء
            </Button>
            <Button onClick={saveClientEdit} disabled={clientEditSaving}>
              {clientEditSaving ? <><Loader2 className="h-3.5 w-3.5 ml-1.5 animate-spin" />جاري الحفظ...</> : 'حفظ التعديلات'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══════════════════════════════════════════════════════
          Dialog: تغيير الموكل (اختيار موكل آخر)
          ══════════════════════════════════════════════════════ */}
      <Dialog open={changeClientOpen} onOpenChange={v => { setChangeClientOpen(v); if (!v) setMismatchPending(null); }}>
        <DialogContent className="max-w-md" dir="rtl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4" />
              {caseData?.client_id ? 'تغيير الموكل' : 'ربط موكل بالملف'}
            </DialogTitle>
          </DialogHeader>

          {/* ── تحذير عدم التطابق مع أطراف الملف ── */}
          {mismatchPending && (
            <div className="rounded-lg border-2 border-orange-400 bg-orange-50 dark:bg-orange-950/40 p-3 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-orange-500 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-orange-800 dark:text-orange-300">
                    تحذير — الموكل غير موجود في أطراف الملف
                  </p>
                  <p className="text-orange-700 dark:text-orange-400 text-xs mt-0.5">
                    <strong>{mismatchPending.full_name}</strong> ليس ضمن المدعين أو المدعى عليهم المدرجين في هذا الملف. هل تريد المتابعة على أي حال؟
                  </p>
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setMismatchPending(null)}>
                  إلغاء
                </Button>
                <Button
                  size="sm"
                  className="h-7 text-xs bg-orange-600 hover:bg-orange-700 text-white gap-1"
                  disabled={changeClientSaving}
                  onClick={() => linkNewClient(mismatchPending.id, true)}
                >
                  {changeClientSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                  متابعة على أي حال
                </Button>
              </div>
            </div>
          )}

          {/* بحث */}
          {!mismatchPending && (
            <div className="relative">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                value={clientSearch}
                onChange={e => setClientSearch(e.target.value)}
                placeholder="ابحث باسم الموكل أو رقم البطاقة..."
                className="pr-9"
                dir="rtl"
                autoFocus
              />
            </div>
          )}

          {/* ── أيقونة توضيحية ── */}
          {!mismatchPending && opponents.length > 0 && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <Check className="h-3 w-3 text-emerald-500" /> موجود في أطراف الملف
              <span className="mr-2 text-orange-400">⚠</span> غير موجود في الأطراف
            </p>
          )}

          {/* قائمة الموكلين */}
          {!mismatchPending && !showAddClientForm && (
            <div className="max-h-56 overflow-y-auto space-y-1 mt-1">
              {allClients
                .filter(c => {
                  if (!clientSearch.trim()) return true;
                  const q = clientSearch.toLowerCase();
                  return (
                    c.full_name.toLowerCase().includes(q) ||
                    (c.cin || '').toLowerCase().includes(q) ||
                    (c.phone || '').includes(q)
                  );
                })
                .map(c => {
                  const inParties = clientIsInParties(c.full_name);
                  const isCurrent = (caseData as any)?.client_id === c.id;
                  return (
                    <button
                      key={c.id}
                      disabled={changeClientSaving}
                      onClick={() => linkNewClient(c.id)}
                      className={cn(
                        'w-full text-right px-3 py-2.5 rounded-md transition-colors',
                        'flex items-center justify-between gap-2',
                        isCurrent
                          ? 'bg-primary/10 border border-primary/30'
                          : inParties
                            ? 'hover:bg-emerald-50 dark:hover:bg-emerald-900/20 border border-transparent hover:border-emerald-200'
                            : 'hover:bg-orange-50 dark:hover:bg-orange-900/10 border border-transparent',
                        changeClientSaving && 'opacity-50 cursor-not-allowed'
                      )}
                    >
                      <div className="flex flex-col items-start gap-0.5 min-w-0">
                        <div className="flex items-center gap-1.5">
                          {inParties
                            ? <Check className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
                            : <span className="text-orange-400 text-sm leading-none shrink-0">⚠</span>}
                          <span className="font-medium text-sm truncate">{c.full_name}</span>
                        </div>
                        {(c.phone || c.cin) && (
                          <span className="text-xs text-muted-foreground font-mono pr-5" dir="ltr">
                            {[c.phone, c.cin].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </div>
                      {isCurrent && (
                        <Badge variant="secondary" className="shrink-0 text-xs">الحالي</Badge>
                      )}
                    </button>
                  );
                })}
              {allClients.length === 0 && (
                <p className="text-center text-sm text-muted-foreground py-4">لا يوجد موكلون في القائمة</p>
              )}
            </div>
          )}

          {/* ── نموذج إضافة موكل جديد ── */}
          {!mismatchPending && showAddClientForm && (
            <div className="space-y-3 pt-1">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">الاسم الكامل *</Label>
                <Input
                  value={newClientName}
                  onChange={e => setNewClientName(e.target.value)}
                  placeholder="اسم الموكل..."
                  autoFocus
                  disabled={addingNewClient}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">رقم الهاتف</Label>
                  <Input
                    value={newClientPhone}
                    onChange={e => setNewClientPhone(e.target.value)}
                    placeholder="0600000000"
                    dir="ltr"
                    disabled={addingNewClient}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">رقم البطاقة</Label>
                  <Input
                    value={newClientCin}
                    onChange={e => setNewClientCin(e.target.value)}
                    placeholder="ب. الوطنية..."
                    disabled={addingNewClient}
                  />
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 flex-wrap">
            {!showAddClientForm ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5 mr-auto"
                  onClick={() => { setShowAddClientForm(true); setClientSearch(''); }}
                  disabled={changeClientSaving}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  إضافة موكل جديد
                </Button>
                <Button variant="outline" onClick={() => setChangeClientOpen(false)}>إغلاق</Button>
              </>
            ) : (
              <>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAddClientForm(false)}
                  disabled={addingNewClient}
                >
                  رجوع
                </Button>
                <Button
                  size="sm"
                  onClick={createAndLinkNewClient}
                  disabled={addingNewClient || !newClientName.trim()}
                  className="gap-1.5"
                >
                  {addingNewClient
                    ? <><Loader2 className="h-3.5 w-3.5 animate-spin" />جاري الإضافة...</>
                    : <><UserCheck className="h-3.5 w-3.5" />إضافة وربط بالملف</>
                  }
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══════════════════════════════════════════════════════
          AlertDialog: تأكيد فصل الموكل من الملف
          ══════════════════════════════════════════════════════ */}
      <AlertDialog open={unlinkClientOpen} onOpenChange={setUnlinkClientOpen}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <UserX className="h-5 w-5 text-destructive" />
              فصل الموكل من الملف
            </AlertDialogTitle>
            <AlertDialogDescription>
              هل تريد فصل <strong>{clientName}</strong> من هذا الملف؟
              <br />
              <span className="text-xs text-muted-foreground">
                لن تُحذف بيانات الموكل، بل ستُزال الرابطة بينه وبين هذا الملف فقط.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              onClick={unlinkClient}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              نعم، فصل الموكل
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ── Dialog: ربط ملف مرتبط ── */}
      <Dialog open={linkDialogOpen} onOpenChange={setLinkDialogOpen}>
        <DialogContent dir="rtl" className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Link2 className="h-4 w-4" />
              ربط ملف مرتبط
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              ابحث عن الملف المرتبط بهذا الملف (مثل ملف الاستئناف أو النقض). سيُزامَن تلقائياً عند صدور حكم قطعي في هذا الملف.
            </p>
            <div className="relative">
              <Search className="absolute right-3 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                dir="rtl"
                placeholder="ابحث برقم الملف أو اسم الموكل..."
                className="pr-9"
                value={linkSearch}
                onChange={e => setLinkSearch(e.target.value)}
                autoFocus
              />
            </div>
            {linkSearching && (
              <div className="flex items-center justify-center py-4 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin ml-2" />
                <span className="text-sm">جاري البحث...</span>
              </div>
            )}
            {!linkSearching && linkSearch.length >= 2 && linkResults.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-3">لا توجد نتائج</p>
            )}
            {linkResults.length > 0 && (
              <div className="space-y-1.5 max-h-64 overflow-y-auto">
                {linkResults.map(c => {
                  const alreadyLinked = linkedCases.some(l => l.linked_case_id === c.id);
                  return (
                    <button
                      key={c.id}
                      className={cn(
                        "w-full text-right p-2.5 rounded-lg border text-sm transition-colors",
                        alreadyLinked
                          ? "opacity-50 cursor-not-allowed bg-muted"
                          : "hover:bg-muted/60 cursor-pointer"
                      )}
                      onClick={() => !alreadyLinked && linkCase(c.id)}
                      disabled={alreadyLinked}
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        {c.case_number && (
                          <span className="font-mono text-xs text-primary" dir="ltr">{c.case_number}</span>
                        )}
                        {alreadyLinked && <Badge className="h-4 px-1 text-[10px]">مرتبط</Badge>}
                      </div>
                      {c.title && <p className="text-xs text-muted-foreground truncate mt-0.5">{c.title}</p>}
                      {c.court && <p className="text-xs text-muted-foreground truncate">{c.court}</p>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setLinkDialogOpen(false)}>إلغاء</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── AlertDialog: تأكيد فك الربط ── */}
      <AlertDialog open={!!unlinkTargetId} onOpenChange={open => !open && setUnlinkTargetId(null)}>
        <AlertDialogContent dir="rtl">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <Unlink className="h-4 w-4 text-destructive" />
              فك ربط الملف
            </AlertDialogTitle>
            <AlertDialogDescription>
              هل تريد فك الربط بين هذا الملف والملف المرتبط؟ لن تُزامَن الملفات تلقائياً بعد ذلك عند صدور حكم قطعي.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>إلغاء</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive/90"
              onClick={() => unlinkTargetId && unlinkCase(unlinkTargetId)}
            >
              فك الربط
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
};

export default CaseDetail;
