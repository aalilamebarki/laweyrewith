/**
 * هوك إدارة مزامنة بيانات الملفات من بوابة محاكم
 * Hook for managing Mahakim portal sync jobs
 *
 * المسؤوليات:
 * - جلب آخر مهمة مزامنة للملف من Express API
 * - إنشاء مهمة مزامنة جديدة عبر POST /api/mahakim/sync/:caseId
 * - عرض حالة المزامنة (running → completed/failed)
 * - استقصاء حالة المهمة كل 4 ثوانٍ حتى تنتهي
 * - فتح بوابة محاكم يدوياً مع نسخ رقم الملف
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useQueryClient } from '@tanstack/react-query';

/** نوع مهمة المزامنة — مطابق لجدول mahakim_sync_jobs في Neon DB */
export type SyncJob = {
  id: string;
  case_id: string;
  user_id: string;
  status: 'pending' | 'running' | 'scraping' | 'completed' | 'failed';
  case_number: string | null;
  result_data: Record<string, unknown> | null;
  error_message: string | null;
  next_session_date: string | null;
  request_payload: Record<string, unknown> | null;
  retry_count: number;
  max_retries: number;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

/** نوع مزود الجلب — محتفظ به للتوافق */
export type ScrapeProvider = 'auto' | 'firecrawl' | 'scrapingbee';

const API_BASE = '/api/mahakim';
const POLL_INTERVAL_MS = 4000;
const MAX_POLL_DURATION_MS = 10 * 60 * 1000; // 10 دقائق كحد أقصى

/** تحويل الـ status من الـ backend إلى قيمة صديقة للـ UI */
function normalizeStatus(status: string): SyncJob['status'] {
  if (status === 'running') return 'scraping';
  return status as SyncJob['status'];
}

export const useMahakimSync = (
  caseId: string | undefined,
  onSyncComplete?: () => void,
) => {
  const [latestJob, setLatestJob] = useState<SyncJob | null>(null);
  const [syncing, setSyncing] = useState(false);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollStartRef = useRef<number>(0);
  const queryClient = useQueryClient();
  const onSyncCompleteRef = useRef(onSyncComplete);
  onSyncCompleteRef.current = onSyncComplete;

  /* ── إيقاف الاستقصاء ── */
  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  /* ── جلب آخر مهمة مزامنة من Express API ── */
  const fetchLatestJob = useCallback(async (): Promise<SyncJob | null> => {
    if (!caseId) return null;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      const headers: Record<string, string> = {};
      if (token) headers['Authorization'] = `Bearer ${token}`;
      const res = await fetch(`${API_BASE}/case/${caseId}/latest-job`, { headers });
      if (!res.ok) return null;
      const data = await res.json();
      if (!data) return null;
      return { ...data, status: normalizeStatus(data.status) } as SyncJob;
    } catch (err) {
      console.warn('[useMahakimSync] fetchLatestJob error:', err);
      return null;
    }
  }, [caseId]);

  /* ── بدء الاستقصاء حتى اكتمال المهمة ── */
  const startPolling = useCallback((jobId: string) => {
    stopPolling();
    pollStartRef.current = Date.now();

    pollTimerRef.current = setInterval(async () => {
      // حد أقصى 10 دقائق
      if (Date.now() - pollStartRef.current > MAX_POLL_DURATION_MS) {
        stopPolling();
        setSyncing(false);
        setLatestJob(prev => prev ? { ...prev, status: 'failed', error_message: 'انتهت مهلة الاستقصاء' } : prev);
        return;
      }

      const job = await fetchLatestJob();
      if (!job || job.id !== jobId) return;

      setLatestJob(job);

      if (job.status === 'completed') {
        stopPolling();
        setSyncing(false);
        const nextDate = job.next_session_date ? ` — الجلسة المقبلة: ${job.next_session_date}` : '';
        toast.success(`تم جلب بيانات الملف من بوابة محاكم بنجاح ✅${nextDate}`, { variant: 'success' } as unknown);
        // تحديث الـ cache
        queryClient.invalidateQueries({ queryKey: ['court_sessions'] });
        queryClient.invalidateQueries({ queryKey: ['case_procedures'] });
        queryClient.invalidateQueries({ queryKey: ['cases'] });
        // callback مباشر لتحديث الواجهة فوراً دون الاعتماد على useEffect
        // تأخير 600ms لضمان اكتمال كتابة Supabase قبل القراءة
        setTimeout(() => onSyncCompleteRef.current?.(), 600);
      } else if (job.status === 'failed') {
        stopPolling();
        setSyncing(false);
        const errMsg = job.error_message || 'فشل جلب البيانات من بوابة محاكم';
        const isNetworkErr = errMsg.toLowerCase().includes('timeout') || errMsg.includes('ERR_CONNECTION');
        if (isNetworkErr) {
          toast.error('تعذّر الاتصال بموقع محاكم — تأكد من أن الخادم يمكنه الوصول للموقع');
        } else {
          toast.error(errMsg);
        }
      }
    }, POLL_INTERVAL_MS);
  }, [fetchLatestJob, stopPolling, queryClient]);

  /* ── جلب آخر مهمة عند التحميل ── */
  useEffect(() => {
    fetchLatestJob().then(job => {
      if (job) {
        setLatestJob(job);
        // إذا كانت المهمة ما زالت قيد التشغيل، نبدأ الاستقصاء
        if (job.status === 'scraping' || job.status === 'running' as unknown) {
          setSyncing(true);
          startPolling(job.id);
        }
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
  ) => {
    if (!caseId) return;
    setSyncing(true);
    stopPolling();

    // عرض حالة "جاري الجلب" فوراً
    const now = new Date().toISOString();
    setLatestJob({
      id: '',
      case_id: caseId,
      user_id: '',
      status: 'scraping',
      case_number: caseNumber,
      result_data: null,
      error_message: null,
      next_session_date: null,
      request_payload: null,
      retry_count: 0,
      max_retries: 3,
      created_at: now,
      updated_at: now,
      completed_at: null,
    });

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const accessToken = sessionData?.session?.access_token;
      const userId = sessionData?.session?.user?.id;

      const postHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (accessToken) postHeaders['Authorization'] = `Bearer ${accessToken}`;
      const res = await fetch(`${API_BASE}/sync/${caseId}`, {
        method: 'POST',
        headers: postHeaders,
        body: JSON.stringify({ appealCourt, firstInstanceCourt, caseNumber, accessToken, userId }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        const errMsg = data.error || 'فشل بدء المزامنة';
        setLatestJob(prev => prev ? { ...prev, status: 'failed', error_message: errMsg } : prev);
        toast.error(errMsg);
        setSyncing(false);
        return;
      }

      const data = await res.json();
      const jobId: string = data.jobId;

      // تحديث الـ ID بعد إنشاء المهمة
      setLatestJob(prev => prev ? { ...prev, id: jobId || '' } : prev);

      if (jobId) {
        // بدء الاستقصاء كل 4 ثوانٍ حتى اكتمال المهمة
        startPolling(jobId);
      } else {
        // لا يوجد jobId — نتوقف
        setSyncing(false);
      }
    } catch (err: unknown) {
      console.error('[useMahakimSync] startSync error:', err);
      setLatestJob(prev => prev ? {
        ...prev,
        status: 'failed',
        error_message: 'خطأ في الاتصال بخدمة المزامنة',
      } : prev);
      toast.error('خطأ في الاتصال بخدمة المزامنة');
      setSyncing(false);
    }
  }, [caseId, startPolling, stopPolling]);

  /* ── فتح بوابة محاكم يدوياً ── */
  const openPortal = useCallback(async (caseNumber: string) => {
    try {
      await navigator.clipboard.writeText(caseNumber);
      toast.info('تم نسخ رقم الملف — سيتم فتح بوابة محاكم');
    } catch {
      toast.info('سيتم فتح بوابة محاكم');
    }
    window.open('https://www.mahakim.ma/#/suivi/dossier-suivi', '_blank');
  }, []);

  return { latestJob, syncing, startSync, openPortal, refetch: fetchLatestJob };
};
