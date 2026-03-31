/**
 * مدير المزامنة الذكي — معطّل مؤقتاً (يمكن إعادة تفعيله)
 * Smart Sync Queue Manager — temporarily disabled (can be re-enabled)
 * 
 * لإعادة التفعيل: غيّر SYNC_ENABLED إلى true
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { apiGet } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';

const API_BASE = '/api/mahakim';

/** 🔴 مفتاح التعطيل — غيّره إلى true لإعادة تفعيل المزامنة التلقائية */
const SYNC_ENABLED = false;

/** تصنيف نوع الخطأ */
function classifyError(msg?: string | null): SyncFailure['errorType'] {
  if (!msg) return 'unknown';
  if (msg.includes('حظر') || msg.includes('blocked') || msg.includes('Imperva') || msg.includes('F5')) return 'blocked';
  if (msg.includes('مهلة') || msg.includes('timeout') || msg.includes('Timeout')) return 'timeout';
  if (msg.includes('لم يتم') || msg.includes('0 إجراء')) return 'empty';
  if (msg.includes('network') || msg.includes('fetch') || msg.includes('اتصال')) return 'network';
  return 'unknown';
}

export interface SyncFailure {
  caseId: string;
  caseNumber: string;
  caseTitle: string;
  errorMessage: string;
  errorType: 'blocked' | 'timeout' | 'empty' | 'network' | 'unknown';
  timestamp: Date;
}

export interface SyncQueueState {
  totalQueued: number;
  completedCount: number;
  isRunning: boolean;
  currentBatch: string[];
  lastError: string | null;
  failures: SyncFailure[];
  successCount: number;
}

const BATCH_SIZE = 3;
const STALE_HOURS = 24;
const CHECK_INTERVAL_MS = 60_000;

const DISABLED_STATE: SyncQueueState = {
  totalQueued: 0,
  completedCount: 0,
  isRunning: false,
  currentBatch: [],
  lastError: null,
  failures: [],
  successCount: 0,
};

export const useSyncQueue = (): SyncQueueState => {
  const { user } = useAuth();
  const [state, setState] = useState<SyncQueueState>(DISABLED_STATE);
  const queueRef = useRef<string[]>([]);
  const isProcessingRef = useRef(false);
  const mountedRef = useRef(true);

  const fetchOutdatedCases = useCallback(async (): Promise<string[]> => {
    if (!SYNC_ENABLED || !user) return [];

    const staleThreshold = new Date(Date.now() - STALE_HOURS * 60 * 60 * 1000).toISOString();

    const casesRes = await apiGet<{ data: { id: string; case_number: string; last_synced_at: string | null }[] }>(
      '/api/crud/cases?status=active&limit=100'
    );
    const allCases = casesRes?.data || [];

    const staleCases = allCases.filter(c =>
      c.case_number && c.case_number.trim() !== '' &&
      (!c.last_synced_at || c.last_synced_at < staleThreshold)
    );
    const caseIds = staleCases.map(c => c.id);
    if (caseIds.length === 0) return [];

    const recentGte = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const [pendingRes, scrapingRes] = await Promise.all([
      apiGet<{ data: { case_id: string }[] }>(
        `/api/crud/mahakim-sync-jobs?status=pending&gte=${encodeURIComponent(recentGte)}`
      ),
      apiGet<{ data: { case_id: string }[] }>(
        `/api/crud/mahakim-sync-jobs?status=scraping&gte=${encodeURIComponent(recentGte)}`
      ),
    ]);

    const busyCaseIds = new Set([
      ...(pendingRes?.data || []).map(j => j.case_id),
      ...(scrapingRes?.data || []).map(j => j.case_id),
    ]);

    const cooldownGte = new Date(Date.now() - 30 * 60 * 60 * 1000).toISOString();
    const emptyJobsRes = await apiGet<{ data: { case_id: string; result_data: unknown }[] }>(
      `/api/crud/mahakim-sync-jobs?status=completed&gte=${encodeURIComponent(cooldownGte)}`
    );
    const cooldownCaseIds = new Set<string>();
    (emptyJobsRes?.data || []).forEach(j => {
      const rd = j.result_data as Record<string, unknown> | null;
      const procedures = rd?.procedures;
      if (Array.isArray(procedures) && procedures.length === 0) {
        cooldownCaseIds.add(j.case_id);
      }
    });

    return caseIds.filter(id => !busyCaseIds.has(id) && !cooldownCaseIds.has(id));
  }, [user]);

  const checkBatchResults = useCallback(async (batchIds: string[]) => {
    if (!mountedRef.current) return;

    const allJobs: { case_id: string; status: string; error_message: string | null; result_data: unknown }[] = [];
    await Promise.allSettled(
      batchIds.map(async caseId => {
        const res = await apiGet<{ data: { case_id: string; status: string; error_message: string | null; result_data: unknown }[] }>(
          `/api/crud/mahakim-sync-jobs?case_id=${caseId}`
        );
        allJobs.push(...(res?.data || []));
      })
    );

    if (allJobs.length === 0) return;

    const latestByCaseId = new Map<string, typeof allJobs[0]>();
    allJobs.forEach(j => {
      if (!latestByCaseId.has(j.case_id)) latestByCaseId.set(j.case_id, j);
    });

    const newFailures: SyncFailure[] = [];
    let newSuccesses = 0;

    for (const [caseId, job] of latestByCaseId) {
      if (job.status === 'failed') {
        const caseRes = await apiGet<{ data: { title: string; case_number: string } | null }>(
          `/api/crud/cases/${caseId}`
        ).catch(() => null);
        const caseData = caseRes?.data;
        newFailures.push({
          caseId,
          caseNumber: caseData?.case_number || '',
          caseTitle: caseData?.title || 'ملف غير معروف',
          errorMessage: job.error_message || 'خطأ غير محدد',
          errorType: classifyError(job.error_message),
          timestamp: new Date(),
        });
      } else if (job.status === 'completed') {
        const rd = job.result_data as Record<string, unknown> | null;
        const procedures = rd?.procedures;
        if (Array.isArray(procedures) && procedures.length === 0) {
          const caseRes = await apiGet<{ data: { title: string; case_number: string } | null }>(
            `/api/crud/cases/${caseId}`
          ).catch(() => null);
          const caseData = caseRes?.data;
          newFailures.push({
            caseId,
            caseNumber: caseData?.case_number || '',
            caseTitle: caseData?.title || 'ملف غير معروف',
            errorMessage: 'لم يتم العثور على إجراءات — الملف قد لا يكون مسجلاً بعد في البوابة',
            errorType: 'empty',
            timestamp: new Date(),
          });
        } else {
          newSuccesses++;
        }
      }
    }

    if (mountedRef.current) {
      setState(s => ({
        ...s,
        failures: [...s.failures, ...newFailures],
        successCount: s.successCount + newSuccesses,
      }));
    }
  }, []);

  const processBatch = useCallback(async (batchIds: string[]) => {
    if (!user || batchIds.length === 0) return;

    setState(s => ({ ...s, currentBatch: batchIds }));

    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData?.session?.access_token;
    const userId = sessionData?.session?.user?.id;

    const promises = batchIds.map(async (caseId) => {
      try {
        const hdrs: Record<string, string> = { 'Content-Type': 'application/json' };
        if (accessToken) hdrs['Authorization'] = `Bearer ${accessToken}`;
        await fetch(`${API_BASE}/sync/${caseId}`, {
          method: 'POST',
          headers: hdrs,
          body: JSON.stringify({ accessToken, userId }),
        });
      } catch (err) {
        console.error(`Sync queue error for case ${caseId}:`, err);
      }
    });

    await Promise.allSettled(promises);

    if (mountedRef.current) {
      setState(s => ({
        ...s,
        completedCount: s.completedCount + batchIds.length,
        currentBatch: [],
      }));
    }
  }, [user]);

  const processQueue = useCallback(async () => {
    if (isProcessingRef.current || !mountedRef.current) return;
    isProcessingRef.current = true;

    try {
      const outdated = await fetchOutdatedCases();
      if (outdated.length === 0) {
        setState(s => ({ ...s, isRunning: false, totalQueued: 0 }));
        isProcessingRef.current = false;
        return;
      }

      queueRef.current = outdated;
      setState(s => ({
        ...s,
        isRunning: true,
        totalQueued: outdated.length,
        completedCount: 0,
        lastError: null,
        failures: [],
        successCount: 0,
      }));

      for (let i = 0; i < outdated.length; i += BATCH_SIZE) {
        if (!mountedRef.current) break;

        const batch = outdated.slice(i, i + BATCH_SIZE);
        await processBatch(batch);

        await new Promise(r => setTimeout(r, 3000));
        await checkBatchResults(batch);

        if (i + BATCH_SIZE < outdated.length && mountedRef.current) {
          await new Promise(r => setTimeout(r, 10_000));
        }
      }

      setState(s => ({ ...s, isRunning: false, currentBatch: [] }));
    } catch (err) {
      console.error('Sync queue error:', err);
      setState(s => ({
        ...s,
        isRunning: false,
        lastError: 'خطأ في مدير المزامنة',
      }));
    } finally {
      isProcessingRef.current = false;
    }
  }, [fetchOutdatedCases, processBatch, checkBatchResults]);

  useEffect(() => {
    mountedRef.current = true;

    if (!SYNC_ENABLED || !user) return;

    const startTimeout = setTimeout(() => {
      processQueue();
    }, 5000);

    const interval = setInterval(() => {
      if (!isProcessingRef.current) {
        processQueue();
      }
    }, CHECK_INTERVAL_MS);

    return () => {
      mountedRef.current = false;
      clearTimeout(startTimeout);
      clearInterval(interval);
    };
  }, [user, processQueue]);

  if (!SYNC_ENABLED) {
    return DISABLED_STATE;
  }

  return state;
};
