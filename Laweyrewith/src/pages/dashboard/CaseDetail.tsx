import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { displayCaseNumber, formatCaseNumbersInText, normalizeCaseNumberForStorage, formatDateShort, formatDateFull, formatSessionDate, arabicAndThoseWith } from '@/lib/formatters';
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
  Gavel, RefreshCw, Phone, Building2, ChevronsUpDown, UserX, ArrowLeftRight, Loader2, Search, Lock, Link2
} from 'lucide-react';
import DigitalVault from '@/components/cases/DigitalVault';
import { apiGet, apiPost, apiPut, apiDelete } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { format, differenceInDays, isPast, isToday } from 'date-fns';
import { fr } from 'date-fns/locale/fr';
import { ar } from 'date-fns/locale/ar';
import { cn } from '@/lib/utils';
import CaseParties from '@/components/cases/CaseParties';
import type { Party } from '@/components/cases/CaseParties';
import CaseRequestsTab from '@/components/cases/CaseRequestsTab';
import { resolvePortalCourts, parseCaseNumber, CASE_CODE_MAP, isNotificationCode } from '@/lib/court-mapping';
import { useLanguage } from '@/context/LanguageContext';
import { useJoinedCases } from '@/hooks/useJoinedCases';
import { CaseStatusBadge } from '@/components/shared';
import { usePageTitle } from '@/context/PageTitleContext';

const getSessionStatus = (dateStr: string, t: (ar: string, fr: string) => string, lang: string) => {
  const d = new Date(String(dateStr).slice(0, 10) + 'T00:00:00');
  if (isToday(d)) return { label: t('اليوم', "Aujourd'hui"), color: 'bg-primary text-primary-foreground', urgent: true };
  if (isPast(d)) return { label: t('منتهية', 'Terminée'), color: 'bg-muted text-muted-foreground', urgent: false };
  const days = differenceInDays(d, new Date());
  if (days <= 7) return { label: lang === 'ar' ? `بعد ${days} أيام` : `Dans ${days} jours`, color: 'bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300', urgent: true };
  if (days <= 30) return { label: lang === 'ar' ? `بعد ${days} يوم` : `Dans ${days} jours`, color: 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-300', urgent: false };
  return { label: t('قادمة', 'À venir'), color: 'bg-secondary text-secondary-foreground', urgent: false };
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
    className={`grid w-full gap-x-2 ${align === 'start' ? 'items-start' : 'items-center'}`}
    style={{ gridTemplateColumns: 'auto 1fr' }}
  >
    <span className="text-muted-foreground whitespace-nowrap text-right">{label} :</span>
    <div className="min-w-0 text-right">{children}</div>
  </div>
);

// Case tabs: on phones a 4-column grid (icon above a short label) so every tab is visible without sideways scrolling.
const TAB_CLS = 'relative shrink-0 flex-col sm:flex-row gap-1 py-2 px-1 sm:px-2.5 text-[11px] sm:text-xs leading-tight whitespace-normal sm:whitespace-nowrap text-center';

const CaseDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const { setPageTitle } = usePageTitle();

  const [caseData, setCaseData] = useState<unknown>(null);
  const [documents, setDocuments] = useState<unknown[]>([]);
  const [sessions, setSessions] = useState<unknown[]>([]);
  const [opponents, setOpponents] = useState<Party[]>([]);
  const [procedures, setProcedures] = useState<unknown[]>([]);
  const [loading, setLoading] = useState(true);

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
  const [activeTab, setActiveTab] = useState('info');
  // IDs of real clients as identified by the lawyer in the parties tab
  const [clientPartyIds, setClientPartyIds] = useState<Set<string>>(new Set());

  // ── Is this a notification case? ──────────────────────────────────────────
  const isNotificationCase = useMemo(() => {
    if (!caseData) return false;
    const cn = (caseData as any).case_number || '';
    const code = parseCaseNumber(cn).code;
    if (code && isNotificationCode(code)) return true;
    const ct = (caseData as any).case_type || '';
    return ct.includes('تبليغ') || ct.includes('notification');
  }, [caseData]);

  const linkedCase = useMemo(() => (caseData as any)?.linked_case || null, [caseData]);

  const { joinedCases, joinCase, unjoinCase, isJoining, refetch: refetchJoined } = useJoinedCases(id);
  const [joinDialogOpen, setJoinDialogOpen] = useState(false);
  const [joinSearch, setJoinSearch] = useState('');
  const [joinSearchResults, setJoinSearchResults] = useState<Array<{ id: string; title: string; case_number: string | null; court: string | null; status: string }>>([]);

  // ── Client management (edit / change / unlink) ──────────────────────────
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
  // Warning when selecting a client not in the case parties
  const [mismatchPending, setMismatchPending] = useState<{ id: string; full_name: string } | null>(null);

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
    if (!clientEditForm.full_name.trim()) { toast.error(t('الاسم الكامل مطلوب', 'Le nom complet est requis')); return; }
    setClientEditSaving(true);
    try {
      await apiPut(`/api/crud/clients/${caseData.client_id}`, clientEditForm);
      toast.success(t('تم تحديث بيانات الموكل', 'Données du client mises à jour'));
      setClientEditOpen(false);
      fetchData();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t('خطأ أثناء تحديث بيانات الموكل', 'Erreur lors de la mise à jour du client'));
    } finally {
      setClientEditSaving(false);
    }
  };

  const unlinkClient = async () => {
    try {
      await apiPut(`/api/crud/cases/${id}`, { client_id: null });
      toast.success(t('تم فصل الموكل عن الملف', 'Client dissocié du dossier'));
      setUnlinkClientOpen(false);
      fetchData();
    } catch {
      toast.error(t('خطأ أثناء فصل الموكل', 'Erreur lors de la dissociation du client'));
    }
  };

  const openChangeClient = async () => {
    setClientSearch('');
    try {
      const res = await apiGet<{ data: any[] }>('/api/crud/clients?limit=500');
      setAllClients(res.data || []);
    } catch { toast.error(t('خطأ أثناء تحميل قائمة الموكلين', 'Erreur lors du chargement de la liste des clients')); }
    setChangeClientOpen(true);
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
      toast.success(t('تم تغيير الموكل بنجاح', 'Client modifié avec succès'));
      setChangeClientOpen(false);
      fetchData();
    } catch {
      toast.error(t('خطأ أثناء تغيير الموكل', 'Erreur lors du changement de client'));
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
        toast.error(t('الملف غير موجود', 'Dossier introuvable'));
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
        const bagMatch = (a: string, b: string) => {
          const na = normName(a); const nb = normName(b);
          if (na === nb) return true;
          if (na.includes(nb) || nb.includes(na)) return true;
          // مطابقة الكلمات بغض النظر عن الترتيب
          const STOP = new Set(['بن', 'بنت', 'ابن', 'و', 'من']);
          const ta = na.split(/\s+/).filter(t => t.length > 1 && !STOP.has(t)).sort();
          const tb = nb.split(/\s+/).filter(t => t.length > 1 && !STOP.has(t)).sort();
          if (ta.join(' ') === tb.join(' ')) return true;
          // مطابقة جزئية: على الأقل 75% من الكلمات مشتركة
          const shared = ta.filter(w => tb.some(v => v.includes(w) || w.includes(v))).length;
          return ta.length > 0 && shared / Math.min(ta.length, tb.length) >= 0.75;
        };
        const ids = new Set<string>();
        loadedOpponents.forEach(p => {
          const matched = (clientsRes.data as any[]).find(
            (c: any) => bagMatch(c.full_name, p.name)
          );
          if (matched) ids.add(p.id);
        });
        setClientPartyIds(ids);
      }
      setLoading(false);
    } catch {
      toast.error(t('الملف غير موجود', 'Dossier introuvable'));
      navigate('/dashboard/cases');
    }
  };

  useEffect(() => { fetchData(); }, [id, navigate]);

  useEffect(() => {
    if (!caseData) return;
    const cd = caseData as any;
    const label = cd.case_number
      ? displayCaseNumber(cd.case_number, lang)
      : (formatCaseNumbersInText(cd.title, lang) || id || '');
    setPageTitle(label);
    return () => { setPageTitle(undefined); };
  }, [caseData, id, lang, setPageTitle]);

  // useMahakimSync — مع callback مباشر يحدث الواجهة فور اكتمال الجلب
  const { latestJob, syncing, outsideHours, scheduledAfter, startSync, forceRetry, openPortal } = useMahakimSync(id, fetchData);

  // حساب محكمة الاستئناف تلقائيا من اسم المحكمة المخزن
  const resolvedCourts = caseData
    ? resolvePortalCourts(
        caseData.court,
        parseCaseNumber(caseData.case_number || '').code
      )
    : null;

  // مزامنة تلقائية عند فتح الملف
  useEffect(() => {
    if (!caseData || !caseData.case_number || syncing) return;

    // نأخذ محكمة الاستئناف من الحقل المخزن أو من الحساب التلقائي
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

    // آخر مزامنة لم ترجع جلسة مقبلة (next_session_date فارغ)
    const lastSyncHadNoSession = !(caseData as unknown).last_sync_result?.next_session_date;

    const shouldSync =
      hoursSinceSync >= 24 ||                              // لم يزامن منذ 24 ساعة
      (lastSyncHadNoSession && hoursSinceSync >= 1);       // آخر مزامنة بلا جلسة → أعد المحاولة بعد ساعة

    if (shouldSync) {
      startSync(
        caseData.case_number,
        appealCourt,
        resolvePortalCourts(caseData.court, parseCaseNumber(caseData.case_number).code).primaryPortalLabel || undefined
      );
    }
  }, [caseData?.id]);

  // إعادة محاولة تلقائية عند فشل COURT — مرة واحدة فقط لكل ملف
  const courtRetryDoneForCase = useRef<string | null>(null);
  useEffect(() => {
    if (!caseData?.case_number || syncing) return;
    if (latestJob?.status !== 'failed' || latestJob?.error_type !== 'COURT') return;
    if (courtRetryDoneForCase.current === caseData.id) return;

    const computed = resolvePortalCourts(
      caseData.court,
      parseCaseNumber(caseData.case_number).code
    );
    if (!computed.appealPortalLabel) return;

    courtRetryDoneForCase.current = caseData.id;
    startSync(
      caseData.case_number,
      computed.appealPortalLabel,
      computed.primaryPortalLabel || undefined
    );
  }, [caseData?.id, latestJob?.status, latestJob?.error_type, syncing]);

  useEffect(() => {
    if (!loading && caseData && (location.state as unknown)?.openAddSession) {
      openAddSession();
      window.history.replaceState({}, '');
    }
  }, [loading, caseData, location.state]);

  const upcomingSessions = (sessions as any[])
    .filter(s => s.status !== 'completed' && !isPast(new Date(String(s.session_date).slice(0, 10) + 'T23:59:59')))
    .sort((a, b) => String(a.session_date).localeCompare(String(b.session_date)));
  const nextSession = upcomingSessions[0];

  const openEditSession = (session: any) => {
    setEditingSession(session);
    setSessionDate(new Date(String(session.session_date).slice(0, 10) + 'T00:00:00'));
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
    if (!sessionDate || !user || !id) { toast.error(t('يرجى اختيار تاريخ الجلسة', 'Veuillez sélectionner une date d\'audience')); return; }
    if (!sessionAction.trim()) { toast.error(t('يرجى تحديد الإجراء المطلوب', 'Veuillez préciser l\'action requise pour cette audience')); return; }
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
        toast.success(t('تم تعديل الجلسة', 'Audience modifiée'));
      } else {
        await apiPost('/api/crud/court-sessions', { ...payload, case_id: id });
        toast.success(t('تمت إضافة الجلسة', 'Audience ajoutée'));
      }
      const trimmedAction = sessionAction.trim();
      if (trimmedAction && !actionOptions.includes(trimmedAction)) {
        setActionOptions(prev => [...prev, trimmedAction].sort((a, b) => a.localeCompare(b, 'ar')));
        apiPost('/api/crud/required-actions', { label: trimmedAction }).catch(() => {});
      }
      setSessionDialogOpen(false);
      setActionSearch('');
      fetchData();
    } catch { toast.error(t('خطأ أثناء حفظ الجلسة', 'Erreur lors de l\'enregistrement de l\'audience')); }
    setSaving(false);
  };

  const handleDeleteSession = async (sessionId: string) => {
    if (!confirm(t('هل تريد حذف هذه الجلسة؟', 'Voulez-vous supprimer cette audience ?'))) return;
    try {
      await apiDelete(`/api/crud/court-sessions/${sessionId}`);
      toast.success(t('تم حذف الجلسة', 'Audience supprimée'));
      fetchData();
    } catch {
      toast.error(t('خطأ أثناء حذف الجلسة', 'Erreur lors de la suppression de l\'audience'));
    }
  };

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <div className="space-y-2 text-center">
        <div className="h-8 w-8 border-4 border-primary/30 border-t-primary rounded-full animate-spin mx-auto" />
        <p className="text-sm text-muted-foreground">{t('جاري تحميل الملف...', 'Chargement du dossier...')}</p>
      </div>
    </div>
  );
  if (!caseData) return null;

  const clientName = caseData.clients?.full_name || '—';

  // صفة الموكل الرئيسي في الأطراف
  const clientParty = opponents.find(o =>
    clientName !== '—' && o.name.trim() === clientName.trim()
  );
  const clientRole: string | null = clientParty?.party_type || null;
  const clientSideType = clientRole || 'plaintiff';

  // ─── عرض "لفائدة" ───────────────────────────────────────────────
  // clientPartyIds يصلنا من CaseParties (يطابق أسماء الأطراف مع قاعدة الموكلين).
  // إذا وجد أكثر من موكل حقيقي واحد → أضف "ومن معه/ها" حسب جنس الاسم
  const clientCountInCase = clientPartyIds.size > 0
    ? opponents.filter(o => clientPartyIds.has(o.id)).length
    : 0;
  const clientDisplayLabel = clientName === '—'
    ? '—'
    : clientCountInCase > 1
      ? `${clientName} ${arabicAndThoseWith(clientName)}`
      : clientName;

  // ─── عرض "ضد" ────────────────────────────────────────────────────
  // نستخدم opposing_party المحفوظ في قاعدة البيانات لأنه يحسب بدقة
  // في CaseParties عند تعيين الموكلين (buildOpposingLabel).
  // احتياطيا: إذا لم يخزن، نشتق من الأطراف حسب الصفة المقابلة.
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
    <div className="space-y-4 md:space-y-5 overflow-x-hidden w-full min-w-0">

      {/* ══════════════════════════════════════════
          بطاقة رأس الملف — تصميم احترافي
      ══════════════════════════════════════════ */}
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">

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
            <span className="text-xs text-muted-foreground hidden sm:block truncate">{t('الملفات', 'Dossiers')}</span>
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
              {caseData.status === 'active' ? t('نشط', 'Actif') : caseData.status}
            </Badge>
            <Button
              size="sm"
              onClick={() => navigate(`/dashboard/document-generator?case_id=${id}`)}
              className="gap-1.5 h-8 text-xs"
            >
              <FileText className="h-3.5 w-3.5" /> {t('مستند جديد', 'Nouveau document')}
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
                className="text-sm font-mono font-semibold text-primary tracking-wider case-number-ltr"
              >
                {displayCaseNumber(caseData.case_number, lang) || '—'}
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
                {t('للـ', 'Pour')}
              </span>
              <h1 className="text-base md:text-lg font-bold text-foreground leading-tight truncate">
                {clientDisplayLabel}
              </h1>
            </div>
            {/* الطرف الآخر */}
            <div className="flex items-baseline gap-2">
              <span className="text-xs font-medium text-rose-600 dark:text-rose-400 shrink-0 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded px-1.5 py-0.5">
                {t('ضد', 'Contre')}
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
        const s = getSessionStatus(nextSession.session_date, t, lang);
        return (
          <div className={cn(
            "flex items-start gap-2.5 p-3 rounded-lg border",
            s.urgent ? "bg-orange-50 border-orange-200 dark:bg-orange-900/20 dark:border-orange-800" : "bg-emerald-50 border-emerald-200 dark:bg-emerald-900/20 dark:border-emerald-800"
          )}>
            <CalendarDays className={cn("h-4 w-4 shrink-0 mt-0.5", s.urgent ? "text-orange-600" : "text-emerald-600")} />
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className={cn("text-sm font-semibold", s.urgent ? "text-orange-700 dark:text-orange-300" : "text-emerald-700 dark:text-emerald-300")}>
                  {t('الجلسة القادمة', 'Prochaine audience')} — {formatSessionDate(nextSession.session_date, lang, 'full')}
                </p>
                <Badge className={cn(s.color, "shrink-0 text-[10px] h-4 px-1.5")}>{s.label}</Badge>
              </div>
              {nextSession.session_time && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t('الساعة', 'Heure')} : <span dir="ltr" className="tabular-nums font-medium">{nextSession.session_time}</span>
                  {(nextSession as any).court_room && <> — {t('القاعة', 'Salle')} {(nextSession as any).court_room}</>}
                </p>
              )}
              {nextSession.notes && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{nextSession.notes}</p>}
            </div>
          </div>
        );
      })()}

      {/* ── Tabs ── */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <div className="sm:overflow-x-auto sm:-mx-1 sm:px-1 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          <TabsList className="grid grid-cols-4 h-auto w-full gap-1 p-1 sm:flex sm:w-max sm:min-w-full sm:gap-0">
            <TabsTrigger value="info" className={TAB_CLS}>
              <MapPin className="h-3.5 w-3.5" />
              {t('التفاصيل', 'Détails')}
            </TabsTrigger>
            <TabsTrigger value="parties" className={TAB_CLS}>
              <Scale className="h-3.5 w-3.5" />
              {t('الأطراف', 'Parties')} {opponents.length > 0 && <Badge className="sm:ms-1 h-4 px-1 text-[10px] absolute top-0.5 end-0.5 sm:static">{opponents.length}</Badge>}
            </TabsTrigger>
            {!isNotificationCase && (
              <TabsTrigger value="sessions" className={TAB_CLS}>
                <CalendarDays className="h-3.5 w-3.5" />
                {t('الجلسات', 'Audiences')} {sessions.length > 0 && <Badge className="sm:ms-1 h-4 px-1 text-[10px] absolute top-0.5 end-0.5 sm:static">{sessions.length}</Badge>}
              </TabsTrigger>
            )}
            <TabsTrigger value="procedures" className={TAB_CLS}>
              <ClipboardList className="h-3.5 w-3.5" />
              {t('محاكم', 'Mahakim')} {procedures.length > 0 && <Badge className="sm:ms-1 h-4 px-1 text-[10px] absolute top-0.5 end-0.5 sm:static">{procedures.length}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="documents" className={cn(TAB_CLS, "hidden md:flex")}>
              <FileText className="h-3.5 w-3.5" />
              {t('المستندات', 'Documents')} {documents.length > 0 && <Badge className="sm:ms-1 h-4 px-1 text-[10px] absolute top-0.5 end-0.5 sm:static">{documents.length}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="requests" className={TAB_CLS}>
              <ClipboardList className="h-3.5 w-3.5" />
              {t('الطلبات', 'Demandes')}
            </TabsTrigger>
            <TabsTrigger value="vault" className={TAB_CLS}>
              <Lock className="h-3.5 w-3.5" />
              {t('الخزنة الرقمية', 'Coffre-fort')}
            </TabsTrigger>
            <TabsTrigger value="joined" className={TAB_CLS}>
              <Link2 className="h-3.5 w-3.5" />
              {t('ملفات منضمة', 'Dossiers liés')} {joinedCases.length > 0 && <Badge className="sm:ms-1 h-4 px-1 text-[10px] absolute top-0.5 end-0.5 sm:static">{joinedCases.length}</Badge>}
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ────────── TAB: تفاصيل ────────── */}
        <TabsContent value="info" className="mt-4 space-y-4">

          {/* ── بطاقة الملف الأصلي (للملفات التبليغية) ── */}
          {isNotificationCase && (
            <Card className="border-amber-400 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-700">
              <CardHeader className="pb-2 pt-3 px-4">
                <CardTitle className="text-sm flex items-center gap-2 text-amber-800 dark:text-amber-300">
                  <span className="text-base">📬</span>
                  {t('ملف تبليغي', 'Dossier de notification')}
                  {linkedCase && (
                    <Button
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-xs text-amber-700 dark:text-amber-400 underline me-2"
                      onClick={() => navigate(`/dashboard/cases/${linkedCase.id}`)}
                    >
                      ← {t('الملف الأصلي', 'Dossier d\'origine')} : <span className="case-number-ltr">{displayCaseNumber(linkedCase.case_number, lang)}</span>
                    </Button>
                  )}
                </CardTitle>
              </CardHeader>
              {linkedCase && (
                <CardContent className="px-4 pb-3">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div>
                      <p className="text-muted-foreground">{t('رقم الملف الأصلي', 'N° dossier d\'origine')}</p>
                      <p className="font-medium case-number-ltr">{displayCaseNumber(linkedCase.case_number, lang)}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">{t('نوع القضية', 'Type d\'affaire')}</p>
                      <p className="font-medium">{linkedCase.case_type || '—'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">{t('المحكمة', 'Tribunal')}</p>
                      <p className="font-medium">{linkedCase.court || '—'}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">{t('الحالة', 'Statut')}</p>
                      <p className="font-medium">{linkedCase.status === 'active' ? t('نشط', 'Actif') : linkedCase.status === 'closed' ? t('مغلق', 'Clôturé') : linkedCase.status || '—'}</p>
                    </div>
                  </div>
                </CardContent>
              )}
              <CardContent className="px-4 pb-3 pt-0">
                <Button
                  variant="outline"
                  size="sm"
                  className="text-xs border-amber-400 text-amber-800 hover:bg-amber-100 dark:text-amber-300 dark:border-amber-700"
                  onClick={() => navigate('/dashboard/legal-deadlines')}
                >
                  ⏳ {t('عرض الآجال القانونية المرتبطة', 'Voir les délais légaux associés')}
                </Button>
              </CardContent>
            </Card>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

            {/* بيانات الموكل — تظهر فقط إذا كان الموكل محددا */}
            {caseData.client_id && caseData.clients?.full_name ? (
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base flex items-center gap-2">
                      <User className="h-4 w-4" />
                      {t('بيانات الموكل', 'Données du client')}
                    </CardTitle>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost" size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-primary"
                        title={t('تعديل بيانات الموكل', 'Modifier les données du client')}
                        onClick={openClientEdit}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost" size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-blue-600"
                        title={t('تغيير الموكل', 'Changer le client')}
                        onClick={openChangeClient}
                      >
                        <ArrowLeftRight className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost" size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        title={t('فصل الموكل عن الملف', 'Dissocier le client du dossier')}
                        onClick={() => setUnlinkClientOpen(true)}
                      >
                        <UserX className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2.5 text-sm">
                  <InfoRow label={t('الاسم', 'Nom')}>
                    <span className="font-medium">{clientName}</span>
                  </InfoRow>
                  {caseData.clients?.full_name_fr && (
                    <InfoRow label={t('بالفرنسية', 'En français')}>
                      <span className="text-xs text-muted-foreground" dir="ltr">{caseData.clients.full_name_fr}</span>
                    </InfoRow>
                  )}
                  {caseData.clients?.phone && (
                    <InfoRow label={t('الهاتف', 'Téléphone')}>
                      <a href={`tel:${caseData.clients.phone}`} className="text-primary font-mono" dir="ltr">{caseData.clients.phone}</a>
                    </InfoRow>
                  )}
                  {caseData.clients?.email && (
                    <InfoRow label={t('البريد الإلكتروني', 'E-mail')}>
                      <span className="truncate font-mono text-xs" dir="ltr">{caseData.clients.email}</span>
                    </InfoRow>
                  )}
                  {caseData.clients?.cin && (
                    <InfoRow label="CIN">
                      <span className="font-mono" dir="ltr">{caseData.clients.cin}</span>
                    </InfoRow>
                  )}
                  {caseData.clients?.address && (
                    <InfoRow label={t('العنوان', 'Adresse')} align="start">
                      <span className="text-xs">{caseData.clients.address}</span>
                    </InfoRow>
                  )}
                  {caseData.clients?.notes && (
                    <InfoRow label={t('ملاحظات', 'Notes')} align="start">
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
                  <p className="text-sm">{t('لا يوجد موكل معين لهذا الملف', 'Aucun client assigné à ce dossier')}</p>
                  <Button variant="outline" size="sm" onClick={openChangeClient} className="gap-1.5">
                    <Plus className="h-3.5 w-3.5" />
                    {t('ربط موكل', 'Associer un client')}
                  </Button>
                </CardContent>
              </Card>
            )}

            {/* بيانات الملف */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Gavel className="h-4 w-4" />
                  {t('بيانات الملف', 'Données du dossier')}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5 text-sm">
                {caseData.title && (
                  <InfoRow label={t('العنوان', 'Titre')} align="start">
                    <span className="text-xs">{formatCaseNumbersInText(caseData.title, lang)}</span>
                  </InfoRow>
                )}
                <InfoRow label={t('المحكمة', 'Tribunal')}>
                  {editingCourt ? (
                    <div className="flex items-center gap-1 flex-wrap">
                      <Input
                        value={courtEdit}
                        onChange={e => setCourtEdit(e.target.value)}
                        className="h-7 text-sm text-start flex-1 min-w-0"
                        placeholder={t('المحكمة الابتدائية ب...', 'Tribunal de première instance de...')}
                        autoFocus
                      />
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={async () => {
                        if (!courtEdit.trim()) { toast.error(t('اسم المحكمة مطلوب', 'Le nom du tribunal est requis')); return; }
                        try {
                          await apiPut(`/api/crud/cases/${id}`, { court: courtEdit.trim() });
                          toast.success(t('تم تحديث المحكمة', 'Tribunal mis à jour'));
                          setEditingCourt(false);
                          fetchData();
                        } catch { toast.error(t('خطأ أثناء تحديث المحكمة', 'Erreur lors de la mise à jour du tribunal')); }
                      }}>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={() => setEditingCourt(false)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-start">{caseData.court || '—'}</span>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => { setCourtEdit(caseData.court || ''); setEditingCourt(true); }}>
                        <Pencil className="h-3 w-3" />
                      </Button>
                    </div>
                  )}
                </InfoRow>
                <InfoRow label={t('رقم الملف', 'N° de dossier')}>
                  {editingCaseNumber ? (
                    <div className="flex items-center gap-1">
                      <Input
                        value={caseNumberEdit}
                        onChange={e => setCaseNumberEdit(e.target.value.replace(/[^\d/]/g, ''))}
                        className="h-7 w-36 text-sm font-mono"
                        placeholder={lang === 'ar' ? '2026/1402/93' : '93/1402/2026'}
                        dir="ltr"
                        autoFocus
                      />
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={async () => {
                        if (!caseNumberEdit.trim()) { toast.error(t('رقم الملف مطلوب', 'Le numéro de dossier est requis')); return; }
                        try {
                          const normalized = normalizeCaseNumberForStorage(caseNumberEdit.trim());
                          await apiPut(`/api/crud/cases/${id}`, { case_number: normalized });
                          toast.success(t('تم تحديث رقم الملف', 'Numéro de dossier mis à jour'));
                          setEditingCaseNumber(false);
                          fetchData();
                        } catch { toast.error(t('خطأ أثناء تحديث الرقم', 'Erreur lors de la mise à jour du numéro')); }
                      }}>
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditingCaseNumber(false)}>
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold text-primary case-number-ltr">{displayCaseNumber(caseData.case_number, lang)}</span>
                      <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => { setCaseNumberEdit(caseData.case_number ? displayCaseNumber(caseData.case_number, lang) : ''); setEditingCaseNumber(true); }}>
                        <Pencil className="h-3 w-3" />
                      </Button>
                    </div>
                  )}
                </InfoRow>
                <InfoRow label={t('تاريخ التسجيل', 'Date d\'enregistrement')}>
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
                  {t('بيانات بوابة محاكم', 'Données du portail Mahakim')}
                </CardTitle>
              </CardHeader>
              <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                {caseData.mahakim_judge && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">{t('القاضي / المستشار المقرر', 'Juge / Conseiller rapporteur')}</p>
                    <p className="font-medium">{caseData.mahakim_judge}</p>
                  </div>
                )}
                {caseData.mahakim_department && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">{t('القسم / الغرفة', 'Section / Chambre')}</p>
                    <p className="font-medium">{caseData.mahakim_department}</p>
                  </div>
                )}
                {caseData.mahakim_status && (
                  <div className="space-y-1">
                    <p className="text-xs text-muted-foreground">{t('آخر حكم / قرار', 'Dernier jugement / décision')}</p>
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
          <CaseParties
            caseId={id!}
            caseNumber={caseData.case_number || undefined}
            caseType={caseData.case_type || undefined}
            parties={opponents}
            onRefresh={fetchData}
            clientName={clientName}
            clientRole={clientRole}
            currentClientId={caseData.client_id || undefined}
            onClientPartyIdsChange={(ids) => setClientPartyIds(ids)}
          />
        </TabsContent>

        {/* ────────── TAB: الجلسات ────────── */}
        <TabsContent value="sessions" className="mt-4">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <CalendarDays className="h-4 w-4" />
                {t('الجلسات', 'Audiences')}
                <span className="text-muted-foreground font-normal text-sm">({sessions.length})</span>
              </CardTitle>
              <Button size="sm" onClick={openAddSession} className="gap-1">
                <Plus className="h-4 w-4" /> {t('إضافة جلسة', 'Ajouter une audience')}
              </Button>
            </CardHeader>
            <CardContent>
              {sessions.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <CalendarDays className="h-10 w-10 text-muted-foreground/30 mx-auto" />
                  <p className="text-sm text-muted-foreground">{t('لا توجد جلسات مسجلة', 'Aucune audience enregistrée')}</p>
                  <Button variant="outline" size="sm" onClick={openAddSession} className="gap-1">
                    <Plus className="h-4 w-4" /> {t('إضافة جلسة', 'Ajouter une audience')}
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  {(sessions as any[]).map(s => {
                    const cleanDateStr = String(s.session_date).slice(0, 10);
                    const status = getSessionStatus(cleanDateStr, t, lang);
                    const daysLeft = differenceInDays(new Date(cleanDateStr + 'T00:00:00'), new Date());
                    return (
                      <div key={s.id} className={cn(
                        "p-4 rounded-lg border transition-colors",
                        status.urgent && !isPast(new Date(cleanDateStr + 'T00:00:00'))
                          ? "border-orange-200 bg-orange-50/50 dark:bg-orange-900/10 dark:border-orange-800/50"
                          : "hover:bg-muted/30"
                      )}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap mb-1">
                              <p className="font-semibold text-sm">
                                {formatSessionDate(s.session_date, lang, 'full')}
                              </p>
                              {s.session_time && (
                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                  <Clock className="h-3 w-3" /> {s.session_time}
                                </span>
                              )}
                              {(s as unknown).court_room && (
                                <span className="text-xs text-muted-foreground flex items-center gap-1">
                                  🏛️ {t('القاعة', 'Salle')} {(s as unknown).court_room}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <Badge className={status.color}>{status.label}</Badge>
                              {s.required_action && s.required_action !== 'attend' && (
                                <Badge variant="outline" className="text-xs">
                                  {s.required_action}
                                </Badge>
                              )}
                            </div>
                            {s.notes && (
                              <p className="text-xs text-muted-foreground mt-1.5">{s.notes}</p>
                            )}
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
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ────────── TAB: الإجراءات من محاكم ────────── */}
        <TabsContent value="procedures" className="mt-4">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <Scale className="h-4 w-4" />
                {t('سجل إجراءات محاكم', 'Registre des procédures Mahakim')}
                <span className="text-muted-foreground font-normal text-sm">({procedures.length})</span>
              </CardTitle>
              {caseData.case_number && (
                <Button
                  size="sm"
                  variant="outline"
                  className="gap-1"
                  disabled={syncing}
                  onClick={() => {
                    const ac = (caseData as unknown).mahakim_appellate_court || resolvedCourts?.appealPortalLabel;
                    startSync(caseData.case_number, ac || undefined, resolvedCourts?.primaryPortalLabel || undefined);
                  }}
                >
                  <RefreshCw className={cn("h-4 w-4", syncing && "animate-spin")} />
                  {syncing ? t('جاري التحديث...', 'Mise à jour...') : t('تحديث', 'Actualiser')}
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {procedures.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <Scale className="h-10 w-10 text-muted-foreground/30 mx-auto" />
                  <p className="text-sm text-muted-foreground">{t('لا توجد إجراءات مستوردة من بوابة محاكم', 'Aucune procédure importée du portail Mahakim')}</p>
                  {caseData.case_number && (
                    <Button variant="outline" size="sm" onClick={() => startSync(caseData.case_number)}>
                      <RefreshCw className="h-4 w-4 ms-2" /> {t('مزامنة الآن', 'Synchroniser maintenant')}
                    </Button>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {procedures.map(p => (
                    <div key={p.id} className="border rounded-lg overflow-hidden">
                      <button
                        className="w-full text-right p-3 hover:bg-muted/30 flex items-center gap-3"
                        onClick={() => setExpandedProc(expandedProc === p.id ? null : p.id)}
                      >
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs text-muted-foreground whitespace-nowrap">
                              {formatSessionDate(p.action_date, lang, 'numeric') || '—'}
                            </span>
                            <span className="font-medium text-sm truncate">{p.action_type}</span>
                          </div>
                          {p.next_session_date && (
                            <p className="text-xs text-emerald-600 mt-0.5">📅 {t('الجلسة القادمة', 'Prochaine audience')} : {formatSessionDate(p.next_session_date, lang, 'numeric')}</p>
                          )}
                        </div>
                        {p.decision ? (
                          expandedProc === p.id ? <ChevronUp className="h-4 w-4 text-muted-foreground shrink-0" /> : <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                        ) : null}
                      </button>
                      {expandedProc === p.id && p.decision && (
                        <div className="px-3 pb-3 pt-0 border-t bg-muted/20">
                          <p className="text-xs text-muted-foreground mt-2 leading-relaxed">{p.decision}</p>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ────────── TAB: الوثائق ────────── */}
        <TabsContent value="documents" className="mt-4">
          <Card>
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-base flex items-center gap-2">
                <ClipboardList className="h-4 w-4" />
                {t('سجل المستندات والإجراءات', 'Registre des documents et procédures')}
                <span className="text-muted-foreground font-normal text-sm">({documents.length})</span>
              </CardTitle>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" onClick={() => navigate(`/dashboard/document-templates?case=${caseData.id}&client=${caseData.client_id || ''}`)}>
                  <ClipboardList className="h-4 w-4 ms-1" /> {t('إنشاء من نموذج', 'Créer depuis un modèle')}
                </Button>
                <Button size="sm" onClick={() => navigate(`/dashboard/document-generator?case_id=${caseData.id}`)}>
                  <FileText className="h-4 w-4 ms-1" /> {t('إنشاء بالذكاء الاصطناعي', 'Créer avec l\'IA')}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {documents.length === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <FileText className="h-10 w-10 text-muted-foreground/30 mx-auto" />
                  <p className="text-sm text-muted-foreground">{t('لا توجد مستندات حاليا', 'Aucun document pour le moment')}</p>
                  <Button variant="outline" size="sm" onClick={() => navigate(`/dashboard/document-generator?case_id=${caseData.id}`)}>
                    {t('إنشاء مستند جديد', 'Créer un nouveau document')}
                  </Button>
                </div>
              ) : (
                <div className="overflow-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-start">{t('التاريخ', 'Date')}</TableHead>
                        <TableHead className="text-start">{t('نوع الإجراء', 'Type de procédure')}</TableHead>
                        <TableHead className="text-start">{t('العنوان', 'Titre')}</TableHead>
                        <TableHead className="text-start">{t('الجلسة القادمة', 'Prochaine audience')}</TableHead>
                        <TableHead className="text-start">{t('الحالة', 'Statut')}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {documents.map(doc => (
                        <TableRow key={doc.id} className="cursor-pointer hover:bg-muted/50" onClick={() => navigate(`/dashboard/document-generator?doc_id=${doc.id}`)}>
                          <TableCell className="text-sm whitespace-nowrap">{formatDateShort(doc.created_at)}</TableCell>
                          <TableCell><Badge variant="outline" className="text-xs">{doc.doc_type}</Badge></TableCell>
                          <TableCell className="text-sm font-medium">{doc.title}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{doc.next_court || '—'}</TableCell>
                          <TableCell><Badge variant="secondary" className="text-xs">{doc.status}</Badge></TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ────────── TAB: الطلبات ────────── */}
        <TabsContent value="requests" className="mt-4">
          <Card>
            <CardContent className="p-4">
              <CaseRequestsTab caseId={id!} />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ────────── TAB: المخزن الرقمي ────────── */}
        <TabsContent value="vault" className="mt-4">
          <Card>
            <CardContent className="p-4">
              <DigitalVault caseId={id!} caseNumber={(caseData as any)?.case_number} />
            </CardContent>
          </Card>
        </TabsContent>

        {/* ────────── TAB: ملفات منضمة ────────── */}
        <TabsContent value="joined" className="mt-4 space-y-4">
          <Card>
            <CardHeader className="pb-2 pt-3 px-4">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Link2 className="h-4 w-4 text-blue-500" />
                  {t('الملفات المنضمة', 'Dossiers liés')}
                  {joinedCases.length > 0 && (
                    <Badge variant="secondary" className="text-[10px] h-5 px-1.5">{joinedCases.length}</Badge>
                  )}
                </CardTitle>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1"
                  onClick={() => { setJoinDialogOpen(true); setJoinSearch(''); setJoinSearchResults([]); }}
                >
                  <Plus className="h-3 w-3" /> {t('إضافة ملف منضم', 'Ajouter un dossier lié')}
                </Button>
              </div>
            </CardHeader>
            <CardContent className="px-4 pb-4">
              {joinedCases.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Link2 className="h-8 w-8 mx-auto mb-2 opacity-30" />
                  <p className="text-sm">{t('لا توجد ملفات منضمة', 'Aucun dossier lié')}</p>
                  <p className="text-xs mt-1">{t('يمكنك ربط ملفات أخرى بهذا الملف', 'Vous pouvez lier d\'autres dossiers à celui-ci')}</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {joinedCases.map(jc => (
                    <div
                      key={jc.id}
                      className="flex items-center gap-3 px-3 py-2.5 rounded-lg border bg-card hover:bg-muted/50 transition-colors cursor-pointer group"
                      onClick={() => navigate(`/dashboard/cases/${jc.id}`)}
                    >
                      <Link2 className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-semibold case-number-ltr">
                            {displayCaseNumber(jc.case_number, lang)}
                          </span>
                          <span className="text-sm font-medium truncate">{formatCaseNumbersInText(jc.title, lang)}</span>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          {jc.court && (
                            <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                              <Building2 className="h-2.5 w-2.5" /> {jc.court}
                            </span>
                          )}
                          {jc.case_type && (
                            <span className="text-[10px] text-muted-foreground">{jc.case_type}</span>
                          )}
                        </div>
                      </div>
                      <CaseStatusBadge status={jc.status} />
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-destructive opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          unjoinCase(jc.id).then(() => {
                            toast.success(t('تم فك ارتباط الملف', 'Dossier délié'));
                            refetchJoined();
                          }).catch(() => toast.error(t('خطأ في فك الارتباط', 'Erreur lors de la suppression du lien')));
                        }}
                        title={t('فك الارتباط', 'Délier')}
                      >
                        <X className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ────────── Join Case Dialog ────────── */}
      <Dialog open={joinDialogOpen} onOpenChange={setJoinDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t('إضافة ملف منضم', 'Ajouter un dossier lié')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder={t('بحث بالعنوان أو رقم الملف...', 'Rechercher par titre ou n° de dossier...')}
                value={joinSearch}
                onChange={async (e) => {
                  const q = e.target.value;
                  setJoinSearch(q);
                  if (q.length < 2) { setJoinSearchResults([]); return; }
                  try {
                    const res = await apiGet<{ data: any[] }>(`/api/crud/cases?search=${encodeURIComponent(q)}&pageSize=10&count=exact&page=1`);
                    const results = (res.data || []).filter((c: any) => c.id !== id && !c.joined_to_case_id);
                    setJoinSearchResults(results);
                  } catch {
                    setJoinSearchResults([]);
                    toast.error(t('خطأ في البحث', 'Erreur de recherche'));
                  }
                }}
                className="ps-9 h-9 text-sm"
              />
            </div>
            {joinSearchResults.length > 0 && (
              <div className="max-h-[300px] overflow-y-auto space-y-1 border rounded-lg p-2">
                {joinSearchResults.map(r => (
                  <div
                    key={r.id}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-muted/60 cursor-pointer transition-colors"
                    onClick={async () => {
                      try {
                        await joinCase(r.id);
                        toast.success(t('تم ضم الملف بنجاح', 'Dossier lié avec succès'));
                        setJoinDialogOpen(false);
                        refetchJoined();
                      } catch (err: any) {
                        toast.error(err?.message || t('خطأ في ضم الملف', 'Erreur lors de la liaison'));
                      }
                    }}
                  >
                    <Scale className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <div className="flex-1 min-w-0">
                      <span className="text-xs font-mono font-semibold case-number-ltr">
                        {displayCaseNumber(r.case_number, lang)}
                      </span>
                      <span className="text-sm ms-2 truncate">{formatCaseNumbersInText(r.title, lang)}</span>
                      {r.court && (
                        <span className="text-[10px] text-muted-foreground ms-2">{r.court}</span>
                      )}
                    </div>
                    <CaseStatusBadge status={r.status} />
                    {isJoining ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                    ) : (
                      <Plus className="h-3.5 w-3.5 text-primary" />
                    )}
                  </div>
                ))}
              </div>
            )}
            {joinSearch.length >= 2 && joinSearchResults.length === 0 && (
              <p className="text-xs text-muted-foreground text-center py-4">{t('لا توجد نتائج', 'Aucun résultat')}</p>
            )}
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setJoinDialogOpen(false)}>{t('إلغاء', 'Annuler')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ────────── Session Dialog ────────── */}
      <Dialog open={sessionDialogOpen} onOpenChange={(open) => { setSessionDialogOpen(open); if (!open) { setEditingSession(null); setActionSearch(''); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingSession ? t('تعديل الجلسة', 'Modifier l\'audience') : t('إضافة جلسة جديدة', 'Ajouter une nouvelle audience')}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>{t('تاريخ الجلسة', 'Date de l\'audience')} *</Label>
              <Popover>
                <PopoverTrigger asChild>
                  <Button variant="outline" className={cn("w-full justify-start font-normal", !sessionDate && "text-muted-foreground")}>
                    <CalendarDays className="h-4 w-4 ms-2" />
                    {sessionDate ? format(sessionDate, 'PPP', { locale: lang === 'ar' ? ar : fr }) : t('اختر التاريخ', 'Sélectionner la date')}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar mode="single" selected={sessionDate} onSelect={setSessionDate} locale={lang === 'ar' ? ar : fr} />
                </PopoverContent>
              </Popover>
            </div>

            {/* Required action — combobox */}
            <div className="space-y-2">
              <Label>{t('الإجراء المطلوب لهذه الجلسة', 'Action requise pour cette audience')} *</Label>
              <Popover open={actionPopoverOpen} onOpenChange={setActionPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" role="combobox" className="w-full justify-between font-normal">
                    {sessionAction || <span className="text-muted-foreground">{t('اختر الإجراء...', 'Sélectionner l\'action...')}</span>}
                    <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0 pointer-events-auto" align="start">
                  <Command shouldFilter={false}>
                    <CommandInput
                      placeholder={t('بحث أو إضافة إجراء جديد...', 'Rechercher ou saisir une nouvelle action...')}
                      value={actionSearch}
                      onValueChange={setActionSearch}
                    />
                    <CommandList>
                      {filteredActions.length === 0 && !actionSearch.trim() && (
                        <CommandEmpty>{t('لا توجد خيارات', 'Aucune option')}</CommandEmpty>
                      )}
                      {actionSearch.trim() && !actionOptions.includes(actionSearch.trim()) && (
                        <CommandGroup heading={t('إضافة جديد', 'Ajouter nouveau')}>
                          <CommandItem
                            value={`__add__${actionSearch.trim()}`}
                            onSelect={() => {
                              setSessionAction(actionSearch.trim());
                              setActionSearch('');
                              setActionPopoverOpen(false);
                            }}
                          >
                            <Plus className="h-4 w-4 ms-2" />
                            {t('إضافة:', 'Ajouter :')} <span className="font-medium me-1">{actionSearch.trim()}</span>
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
                            <Check className={cn("h-4 w-4 ms-2", sessionAction === action ? "opacity-100" : "opacity-0")} />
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
                <Label>{t('ساعة الجلسة', 'Heure de l\'audience')}</Label>
                <Input
                  type="time"
                  value={sessionTime}
                  onChange={e => setSessionTime(e.target.value)}
                  className="w-full"
                  dir="ltr"
                />
              </div>
              <div className="space-y-2">
                <Label>{t('القاعة', 'Salle')}</Label>
                <Input
                  placeholder={t('مثال: القاعة 3', 'Ex : Salle 3')}
                  value={sessionRoom}
                  onChange={e => setSessionRoom(e.target.value)}
                  className="w-full"
                />
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-2">
              <Label>{t('ملاحظات', 'Notes')}</Label>
              <Textarea
                value={sessionNotes}
                onChange={e => setSessionNotes(e.target.value)}
                placeholder={t('ملاحظات اختيارية...', 'Notes optionnelles...')}
                rows={3}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSessionDialogOpen(false)}>{t('إلغاء', 'Annuler')}</Button>
            <Button onClick={handleSaveSession} disabled={saving || !sessionDate || !sessionAction.trim()}>
              {saving ? t('جاري الحفظ...', 'Enregistrement...') : editingSession ? t('تعديل', 'Modifier') : t('إضافة', 'Ajouter')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══════════════════════════════════════════════════════
          Dialog: تعديل بيانات الموكل
          ══════════════════════════════════════════════════════ */}
      <Dialog open={clientEditOpen} onOpenChange={setClientEditOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Pencil className="h-4 w-4" />
              {t('تعديل بيانات الموكل', 'Modifier les données du client')}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label>{t('الاسم الكامل', 'Nom complet')} <span className="text-destructive">*</span></Label>
              <Input
                value={clientEditForm.full_name}
                onChange={e => setClientEditForm(f => ({ ...f, full_name: e.target.value }))}
                placeholder={t('الاسم الكامل...', 'Nom complet...')}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t('الاسم بالفرنسية', 'Nom en français')}</Label>
              <Input
                value={clientEditForm.full_name_fr}
                onChange={e => setClientEditForm(f => ({ ...f, full_name_fr: e.target.value }))}
                placeholder="Mohammed Ben Ahmed..."
                dir="ltr"
                className="text-start"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>{t('الهاتف', 'Téléphone')}</Label>
                <Input
                  value={clientEditForm.phone}
                  onChange={e => setClientEditForm(f => ({ ...f, phone: e.target.value }))}
                  placeholder="0600000000"
                  dir="ltr"
                  className="font-mono"
                />
              </div>
              <div className="space-y-1.5">
                <Label>CIN</Label>
                <Input
                  value={clientEditForm.cin}
                  onChange={e => setClientEditForm(f => ({ ...f, cin: e.target.value }))}
                  placeholder="AB123456"
                  dir="ltr"
                  className="font-mono"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t('البريد الإلكتروني', 'E-mail')}</Label>
              <Input
                value={clientEditForm.email}
                onChange={e => setClientEditForm(f => ({ ...f, email: e.target.value }))}
                placeholder="example@mail.com"
                type="email"
                dir="ltr"
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t('العنوان', 'Adresse')}</Label>
              <Input
                value={clientEditForm.address}
                onChange={e => setClientEditForm(f => ({ ...f, address: e.target.value }))}
                placeholder={t('الحي...، المدينة...', 'Quartier..., Ville...')}
              />
            </div>
            <div className="space-y-1.5">
              <Label>{t('ملاحظات', 'Notes')}</Label>
              <Textarea
                value={clientEditForm.notes}
                onChange={e => setClientEditForm(f => ({ ...f, notes: e.target.value }))}
                placeholder={t('ملاحظات إضافية...', 'Notes supplémentaires...')}
                rows={2}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setClientEditOpen(false)} disabled={clientEditSaving}>
              {t('إلغاء', 'Annuler')}
            </Button>
            <Button onClick={saveClientEdit} disabled={clientEditSaving}>
              {clientEditSaving ? <><Loader2 className="h-3.5 w-3.5 ms-1.5 animate-spin" />{t('جاري الحفظ...', 'Enregistrement...')}</> : t('حفظ التعديلات', 'Enregistrer les modifications')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══════════════════════════════════════════════════════
          Dialog: تغيير الموكل (اختيار موكل آخر)
          ══════════════════════════════════════════════════════ */}
      <Dialog open={changeClientOpen} onOpenChange={v => { setChangeClientOpen(v); if (!v) setMismatchPending(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowLeftRight className="h-4 w-4" />
              {caseData?.client_id ? t('تغيير الموكل', 'Changer le client') : t('ربط موكل بالملف', 'Associer un client au dossier')}
            </DialogTitle>
          </DialogHeader>

          {mismatchPending && (
            <div className="rounded-lg border-2 border-orange-400 bg-orange-50 dark:bg-orange-950/40 p-3 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 text-orange-500 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-semibold text-orange-800 dark:text-orange-300">
                    {t('تنبيه — الموكل غير مدرج ضمن أطراف الملف', 'Attention — Le client ne figure pas parmi les parties du dossier')}
                  </p>
                  <p className="text-orange-700 dark:text-orange-400 text-xs mt-0.5">
                    {lang === 'ar' ? <><strong>{mismatchPending.full_name}</strong> ليس من بين المدعين أو المدعى عليهم في هذا الملف. هل تريد المتابعة؟</> : <><strong>{mismatchPending.full_name}</strong> ne fait pas partie des demandeurs ou défendeurs de ce dossier. Voulez-vous continuer quand même ?</>}
                  </p>
                </div>
              </div>
              <div className="flex gap-2 justify-end">
                <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setMismatchPending(null)}>
                  {t('إلغاء', 'Annuler')}
                </Button>
                <Button
                  size="sm"
                  className="h-7 text-xs bg-orange-600 hover:bg-orange-700 text-white gap-1"
                  disabled={changeClientSaving}
                  onClick={() => linkNewClient(mismatchPending.id, true)}
                >
                  {changeClientSaving ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                  {t('المتابعة رغم ذلك', 'Continuer quand même')}
                </Button>
              </div>
            </div>
          )}

          {!mismatchPending && (
            <div className="relative">
              <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
              <Input
                value={clientSearch}
                onChange={e => setClientSearch(e.target.value)}
                placeholder={t('بحث بالاسم أو رقم البطاقة...', 'Rechercher par nom ou CIN...')}
                className="ps-9"
                autoFocus
              />
            </div>
          )}

          {!mismatchPending && opponents.length > 0 && (
            <p className="text-[11px] text-muted-foreground flex items-center gap-1">
              <Check className="h-3 w-3 text-emerald-500" /> {t('مدرج ضمن أطراف الملف', 'Présent dans les parties du dossier')}
              <span className="me-2 text-orange-400">⚠</span> {t('غير مدرج ضمن الأطراف', 'Absent des parties')}
            </p>
          )}

          {!mismatchPending && (
            <div className="max-h-64 overflow-y-auto space-y-1 mt-1">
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
                  const isCurrent = caseData?.client_id === c.id;
                  return (
                    <button
                      key={c.id}
                      disabled={changeClientSaving}
                      onClick={() => linkNewClient(c.id)}
                      className={cn(
                        'w-full text-start px-3 py-2.5 rounded-md transition-colors',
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
                          <span className="text-xs text-muted-foreground font-mono pl-5" dir="ltr">
                            {[c.phone, c.cin].filter(Boolean).join(' · ')}
                          </span>
                        )}
                      </div>
                      {isCurrent && (
                        <Badge variant="secondary" className="shrink-0 text-xs">{t('الحالي', 'Actuel')}</Badge>
                      )}
                    </button>
                  );
                })}
              {allClients.length === 0 && (
                <p className="text-center text-sm text-muted-foreground py-8">{t('لا يوجد موكلون في القائمة', 'Aucun client dans la liste')}</p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setChangeClientOpen(false)}>{t('إغلاق', 'Fermer')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ══════════════════════════════════════════════════════
          AlertDialog: تأكيد فصل الموكل من الملف
          ══════════════════════════════════════════════════════ */}
      <AlertDialog open={unlinkClientOpen} onOpenChange={setUnlinkClientOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <UserX className="h-5 w-5 text-destructive" />
              {t('فصل الموكل عن الملف', 'Dissocier le client du dossier')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {lang === 'ar'
                ? <>هل تريد فصل <strong>{clientName}</strong> عن هذا الملف؟<br /><span className="text-xs text-muted-foreground">لن يتم حذف بيانات الموكل، سيتم فقط إزالة الربط مع هذا الملف.</span></>
                : <>Voulez-vous dissocier <strong>{clientName}</strong> de ce dossier ?<br /><span className="text-xs text-muted-foreground">Les données du client ne seront pas supprimées, seul le lien avec ce dossier sera retiré.</span></>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel>{t('إلغاء', 'Annuler')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={unlinkClient}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {t('نعم، فصل الموكل', 'Oui, dissocier le client')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
};

export default CaseDetail;
