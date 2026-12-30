/**
 * useMahakimSync — هوك إدارة مزامنة الملفات مع بوابة محاكم.ما
 *
 * الحالات:
 *  queued         → في الطابور (خارج ساعات العمل أو ينتظر معالجة)
 *  running        → جاري الجلب الآن
 *  completed      → نجح الجلب
 *  failed         → فشل — يحمل error_type: NETWORK | NOT_FOUND | COURT | UNKNOWN
 *
 * ساعات عمل محاكم: الإثنين-الجمعة 06:00-19:00 (بتوقيت المغرب)
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { getAuthToken } from '@/lib/authClient';
import { toLocalDate } from '@/lib/formatters';

// ── أنواع ─────────────────────────────────────────────────────────────────────
export type ErrorType = 'NETWORK' | 'NOT_FOUND' | 'COURT' | 'UNKNOWN' | null;

export type SyncJob = {
  id: string;
  case_id: string;
  user_id: string;
  status: 'queued' | 'pending' | 'running' | 'scraping' | 'completed' | 'failed';
  case_number: string | null;
  result_data: Record<string, unknown> | null;
  error_message: string | null;
  error_type: ErrorType;
  next_session_date: string | null;
  request_payload: Record<string, unknown> | null;
  retry_count: number;
  max_retries: number;
  scheduled_after: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

/** @deprecated للتوافق */
export type ScrapeProvider = 'auto' | 'firecrawl' | 'scrapingbee';

// ── ثوابت ─────────────────────────────────────────────────────────────────────
const API_BASE           = '/api/mahakim';
const POLL_INTERVAL_MS   = 4000;
const MAX_POLL_DURATION  = 10 * 60 * 1000;

// ── تطبيع الحالة ──────────────────────────────────────────────────────────────
function normalizeStatus(status: string): SyncJob['status'] {
  if (status === 'running') return 'scraping';
  if (status === 'pending') return 'queued';
  return status as SyncJob['status'];
}

// ── Hook ──────────────────────────────────────────────────────────────────────
export const useMahakimSync = (
  caseId: string | undefined,
  onSyncComplete?: () => void,
) => {
  const [latestJob, setLatestJob]       = useState<SyncJob | null>(null);
  const [syncing, setSyncing]           = useState(false);
  const [outsideHours, setOutsideHours] = useState(false);
  const [scheduledAfter, setScheduledAfter] = useState<string | null>(null);

  const pollTimerRef  = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollStartRef  = useRef<number>(0);
  const queryClient   = useQueryClient();
  const cbRef         = useRef(onSyncComplete);
  cbRef.current       = onSyncComplete;

  const authHeaders = useCallback((): Record<string, string> => {
    const token = getAuthToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }, []);

  /* ── إيقاف الاستقصاء ── */
  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  /* ── جلب آخر مهمة ── */
  const fetchLatestJob = useCallback(async (): Promise<SyncJob | null> => {
    if (!caseId) return null;
    try {
      const res = await fetch(`${API_BASE}/case/${caseId}/latest-job`, {
        headers: authHeaders(),
      });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data) return null;
      return { ...data, status: normalizeStatus(data.status) } as SyncJob;
    } catch {
      return null;
    }
  }, [caseId, authHeaders]);

  /* ── الاستقصاء حتى الاكتمال ── */
  const startPolling = useCallback((jobId: string) => {
    stopPolling();
    pollStartRef.current = Date.now();

    pollTimerRef.current = setInterval(async () => {
      if (Date.now() - pollStartRef.current > MAX_POLL_DURATION) {
        stopPolling();
        setSyncing(false);
        setLatestJob(prev =>
          prev ? { ...prev, status: 'failed', error_message: 'انتهت مهلة الانتظار' } : prev
        );
        return;
      }

      const job = await fetchLatestJob();
      if (!job || job.id !== jobId) return;
      setLatestJob(job);

      if (job.status === 'completed') {
        stopPolling();
        setSyncing(false);
        const extra = job.next_session_date
          ? ` — الجلسة المقبلة: ${toLocalDate(job.next_session_date).toLocaleDateString('ar-MA', { month: 'long', day: 'numeric' })}`
          : '';
        toast.success(`تم جلب بيانات الملف بنجاح ✅${extra}`);
        queryClient.invalidateQueries({ queryKey: ['court_sessions'] });
        queryClient.invalidateQueries({ queryKey: ['case_procedures'] });
        queryClient.invalidateQueries({ queryKey: ['cases'] });
        setTimeout(() => cbRef.current?.(), 600);
      } else if (job.status === 'failed') {
        stopPolling();
        setSyncing(false);
        toast.error(getFriendlyError(job.error_message, job.error_type));
      }
    }, POLL_INTERVAL_MS);
  }, [fetchLatestJob, stopPolling, queryClient]);

  /* ── جلب المهمة عند التحميل ── */
  useEffect(() => {
    fetchLatestJob().then(job => {
      if (!job) return;
      setLatestJob(job);
      if (job.status === 'scraping' || job.status === ('running' as any)) {
        setSyncing(true);
        startPolling(job.id);
      }
    });
    return () => stopPolling();
  }, [fetchLatestJob, startPolling, stopPolling]);

  /* ── بدء مزامنة جديدة ── */
  const startSync = useCallback(async (
    caseNumber: string,
    appealCourt?: string,
    firstInstanceCourt?: string,
    _provider: ScrapeProvider = 'auto',
    force = false,
  ) => {
    if (!caseId) return;

    setOutsideHours(false);
    setScheduledAfter(null);
    setSyncing(true);
    stopPolling();

    const now = new Date().toISOString();
    setLatestJob({
      id: '', case_id: caseId, user_id: '', status: 'scraping',
      case_number: caseNumber, result_data: null, error_message: null,
      error_type: null, next_session_date: null, request_payload: null,
      retry_count: 0, max_retries: 3, scheduled_after: null,
      created_at: now, updated_at: now, completed_at: null,
    });

    try {
      const token = getAuthToken();
      const res = await fetch(`${API_BASE}/sync/${caseId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ appealCourt, firstInstanceCourt, caseNumber, force }),
      });

      const data = await res.json().catch(() => ({}));

      // ── خارج ساعات العمل ──
      if (res.status === 202 && data.outside_hours) {
        setOutsideHours(true);
        setScheduledAfter(data.scheduled_after || null);
        setSyncing(false);
        setLatestJob(prev => prev ? {
          ...prev,
          status: 'queued',
          error_message: data.message || 'مجدول لساعات العمل',
          error_type: null,
        } : prev);
        toast.info(data.message || 'سيجدول الجلب في ساعات العمل');
        return;
      }

      if (!res.ok) {
        const errMsg = data.error || 'فشل بدء المزامنة';
        setLatestJob(prev => prev ? {
          ...prev, status: 'failed',
          error_message: errMsg,
          error_type: (data.error_type as ErrorType) || null,
        } : prev);
        toast.error(getFriendlyError(errMsg, data.error_type));
        setSyncing(false);
        return;
      }

      const jobId: string = data.jobId;
      setLatestJob(prev => prev ? { ...prev, id: jobId || '' } : prev);
      if (jobId) startPolling(jobId);
      else setSyncing(false);
    } catch {
      setLatestJob(prev => prev ? {
        ...prev, status: 'failed',
        error_message: 'خطأ في الاتصال بخدمة المزامنة',
        error_type: 'NETWORK',
      } : prev);
      toast.error('تعذر الاتصال بخدمة المزامنة');
      setSyncing(false);
    }
  }, [caseId, startPolling, stopPolling]);

  /* ── إعادة المحاولة بالقوة (يتجاوز ساعات العمل) ── */
  const forceRetry = useCallback(async (
    caseNumber: string,
    appealCourt?: string,
    firstInstanceCourt?: string,
  ) => {
    await startSync(caseNumber, appealCourt, firstInstanceCourt, 'auto', true);
  }, [startSync]);

  /* ── فتح البوابة يدويا ── */
  const openPortal = useCallback(async (caseNumber: string) => {
    try { await navigator.clipboard.writeText(caseNumber); } catch { /* noop */ }
    toast.info('تم نسخ رقم الملف — سيتم فتح بوابة محاكم');
    window.open('https://www.mahakim.ma/#/suivi/dossier-suivi', '_blank');
  }, []);

  return { latestJob, syncing, outsideHours, scheduledAfter, startSync, forceRetry, openPortal, refetch: fetchLatestJob };
};

// ── رسائل خطأ صديقة للمستخدم ──────────────────────────────────────────────────
export function getFriendlyError(msg?: string | null, type?: ErrorType | string | null): string {
  const t = type as ErrorType;
  if (t === 'COURT')     return 'اسم المحكمة غير معروف — تحقق من محكمة الاستئناف المختصة';
  if (t === 'NOT_FOUND') return 'الملف غير موجود في بوابة محاكم — تحقق من رقم الملف والسنة';
  if (t === 'NETWORK')   return 'تعذر الاتصال ببوابة محاكم — سيعاد المحاولة تلقائيا';

  if (!msg) return 'حدث خطأ غير متوقع — أعد المحاولة لاحقا';
  const m = msg.toLowerCase();
  if (m.includes('timeout') || m.includes('timed out')) return 'انتهت مهلة الاتصال ببوابة محاكم';
  if (m.includes('econn') || m.includes('socket'))       return 'تعذر الاتصال ببوابة محاكم';
  if (m.includes('لم يتم العثور على الملف'))             return 'الملف غير موجود في بوابة محاكم — تحقق من رقم الملف والسنة';
  if (m.includes('لم يتم العثور على محكمة'))             return 'اسم المحكمة غير معروف في بوابة محاكم';
  if (m.includes('502') || m.includes('503') || m.includes('504')) return 'البوابة غير متاحة مؤقتا';
  return msg.length < 120 ? msg : 'حدث خطأ — أعد المحاولة لاحقا';
}
