/**
 * mahakimScheduler.ts — نظام الجدولة الذكية لمزامنة الملفات مع محاكم.ما
 *
 * قواعد ساعات العمل (بتوقيت المغرب UTC+1):
 *  - الأيام: الاثنين → الجمعة فقط (لا جلب السبت أو الأحد)
 *  - الساعات: 06:00 → 19:00
 *
 * أنواع الأخطاء:
 *  NETWORK   → فشل شبكة/انتهاء مهلة   → إعادة محاولة تلقائية (حد 3 مرات)
 *  NOT_FOUND → الملف غير موجود        → لا إعادة محاولة، تنبيه المستخدم
 *  COURT     → محكمة غير معروفة       → لا إعادة محاولة، تنبيه المستخدم
 *  UNKNOWN   → خطأ غير محدد           → إعادة محاولة واحدة
 */

import { dbSelect, dbInsert, dbUpdate } from "./neonDb.js";
import { getAppealCourts } from "./mahakim.js";
import {
  callMahakimAPI,
  buildSearchPayload,
  saveScraperResult,
} from "../routes/mahakim.js";

// ─── ثوابت ────────────────────────────────────────────────────────────────────
const MOROCCO_TZ          = "Africa/Casablanca";
const SYNC_HOUR_START     = 6;    // 06:00 صباحا
const SYNC_HOUR_END       = 19;   // 07:00 مساء
const INTER_CASE_DELAY_MS = 3500; // تأخير بين الملفات لحماية API
const QUEUE_BATCH_SIZE    = 5;    // أقصى عدد في الدفعة الواحدة
const MAX_NETWORK_RETRIES = 3;    // أقصى إعادة محاولات الشبكة

// ─── ساعات العمل ──────────────────────────────────────────────────────────────
export function isMahakimSyncHours(): boolean {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: MOROCCO_TZ,
    hour: "numeric",
    hour12: false,
    weekday: "short",
  }).formatToParts(now);

  const hour    = parseInt(parts.find(p => p.type === "hour")?.value   || "0", 10);
  const weekday = parts.find(p => p.type === "weekday")?.value || "";

  const isWeekend = weekday === "Sat" || weekday === "Sun";
  const inHours   = hour >= SYNC_HOUR_START && hour < SYNC_HOUR_END;

  return !isWeekend && inHours;
}

/** حساب أول وقت عمل في اليوم التالي (08:00 صباحا بتوقيت المغرب) */
export function getNextBusinessMorning(): Date {
  const now     = new Date();
  const parts   = new Intl.DateTimeFormat("en-US", {
    timeZone: MOROCCO_TZ,
    weekday: "short",
    hour: "numeric",
    hour12: false,
  }).formatToParts(now);

  const hour    = parseInt(parts.find(p => p.type === "hour")?.value   || "0", 10);
  const weekday = parts.find(p => p.type === "weekday")?.value || "";

  // إذا كنا أمام نهاية الأسبوع أو بعد الساعة 7 مساء → الاثنين/غدا الصباح
  let daysToAdd = 1;
  if (weekday === "Fri" && hour >= SYNC_HOUR_END) daysToAdd = 3; // الجمعة بعد 7م → الاثنين
  if (weekday === "Sat") daysToAdd = 2; // السبت → الاثنين
  if (weekday === "Sun") daysToAdd = 1; // الأحد → الاثنين

  const next = new Date(now.getTime() + daysToAdd * 24 * 60 * 60 * 1000);
  // ضبط على 08:00 بتوقيت المغرب (UTC+1) = 07:00 UTC
  next.setUTCHours(7, 0, 0, 0);
  return next;
}

// ─── تصنيف الخطأ ──────────────────────────────────────────────────────────────
export type ErrorType = "NETWORK" | "NOT_FOUND" | "COURT" | "UNKNOWN";

export function classifyError(msg: string | null | undefined): ErrorType {
  if (!msg) return "UNKNOWN";
  const m = msg.toLowerCase();
  if (
    m.includes("timeout") ||
    m.includes("timed out") ||
    m.includes("econnrefused") ||
    m.includes("econnreset") ||
    m.includes("enetunreach") ||
    m.includes("socket") ||
    m.includes("تعذر الاتصال") ||
    m.includes("الاتصال بموقع") ||
    m.includes("الخادم")
  ) return "NETWORK";

  if (
    m.includes("لم يتم العثور على الملف") ||
    m.includes("no data found") ||
    m.includes("لم يعثر") ||
    m.includes("لا نتائج")
  ) return "NOT_FOUND";

  if (
    m.includes("محكمة الاستئناف") ||
    m.includes("محكمة الابتدائية") ||
    m.includes("لم يتم العثور على محكمة") ||
    m.includes("بيانات المحكمة ناقصة") ||
    m.includes("court")
  ) return "COURT";

  return "UNKNOWN";
}

/** هل يجب إعادة المحاولة تلقائيا بناء على نوع الخطأ وعدد المحاولات؟ */
function shouldAutoRetry(errorType: ErrorType, retryCount: number): boolean {
  if (errorType === "NOT_FOUND" || errorType === "COURT") return false;
  if (errorType === "NETWORK") return retryCount < MAX_NETWORK_RETRIES;
  if (errorType === "UNKNOWN") return retryCount < 1;
  return false;
}

/** حساب وقت إعادة المحاولة بالانسحاب التدريجي */
function retryDelay(retryCount: number): number {
  // 15 دقيقة، 30 دقيقة، 60 دقيقة
  return [15, 30, 60][Math.min(retryCount, 2)] * 60 * 1000;
}

// ─── ping التحقق من إتاحة API ─────────────────────────────────────────────────
// آخر نتيجة فحص حقيقية لبوابة محاكم (تُعرض في شريط لوحة التحكم بدل شارة "متصل" ثابتة).
// لا يُجرى أي طلب إضافي للبوابة من أجلها: تُحدَّث فقط حين يفحص المجدول البوابة كل 5 دقائق.
let lastPing: { at: string; alive: boolean } | null = null;
export function getMahakimHealth() {
  return { lastPing, syncHours: isMahakimSyncHours() };
}

async function pingMahakim(): Promise<boolean> {
  let alive = false;
  try {
    const courts = await getAppealCourts("1101");
    alive = Array.isArray(courts) && courts.length > 0;
  } catch {
    alive = false;
  }
  lastPing = { at: new Date().toISOString(), alive };
  return alive;
}

// ─── إنشاء مهمة مزامنة جديدة (auto-queue) ────────────────────────────────────
export async function enqueueCaseSync(
  caseId: string,
  userId: string,
  caseNumber: string,
  requestPayload?: Record<string, any>
): Promise<string | null> {
  try {
    const scheduledAfter = isMahakimSyncHours() ? null : getNextBusinessMorning();
    const existing = await dbSelect(
      "SELECT id FROM mahakim_sync_jobs WHERE case_id=$1 AND status IN ('queued','running') LIMIT 1",
      [caseId]
    );
    if (existing.length > 0) return existing[0].id;

    const job = await dbInsert("mahakim_sync_jobs", {
      case_id: caseId,
      user_id: userId,
      case_number: caseNumber,
      status: "queued",
      scheduled_after: scheduledAfter,
      request_payload: requestPayload ? JSON.stringify(requestPayload) : null,
    });
    return job?.id ?? null;
  } catch (e: any) {
    console.error("[scheduler/enqueue]", e.message);
    return null;
  }
}

// ─── معالجة ملف واحد ──────────────────────────────────────────────────────────
async function processSingleCase(c: any): Promise<"success" | "failed" | "skipped"> {
  const payload = buildSearchPayload(c);
  if (!payload) {
    const nowTs = new Date().toISOString();
    await dbUpdate("mahakim_sync_jobs", { case_id: c.id }, {
      status: "failed",
      error_message: "بيانات المحكمة ناقصة — تحقق من اسم المحكمة ونوعها",
      error_type: "COURT",
      completed_at: nowTs,
      updated_at: nowTs,
    });
    console.warn(`[scheduler] ⏭ ${c.case_number} — محكمة غير معروفة`);
    return "skipped";
  }

  // إنشاء أو تحديث المهمة إلى وضع running
  let job = await dbSelect(
    "SELECT id, retry_count FROM mahakim_sync_jobs WHERE case_id=$1 AND status='queued' ORDER BY created_at ASC LIMIT 1",
    [c.id]
  ).then(r => r[0] || null);

  if (!job) {
    job = await dbInsert("mahakim_sync_jobs", {
      case_id: c.id,
      user_id: "00000000-0000-0000-0000-000000000000",
      case_number: c.case_number || "",
      status: "running",
      request_payload: JSON.stringify(payload),
    });
  } else {
    await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
      status: "running",
      updated_at: new Date().toISOString(),
    });
  }

  if (!job) return "skipped";

  const nowTs = () => new Date().toISOString();
  const retryCount = job.retry_count ?? 0;

  try {
    const result = await callMahakimAPI(payload);

    if (result.status === "success") {
      const saved = await saveScraperResult(c.id, result, c.assigned_to || undefined);
      await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
        status: "completed",
        result_data: JSON.stringify(saved),
        next_session_date: saved.next_session_date || null,
        completed_at: nowTs(),
        updated_at: nowTs(),
        error_type: null,
      });
      console.log(`[scheduler] ✅ ${c.case_number} — نجح الجلب`);
      return "success";
    } else {
      const errMsg = result.error || "لا نتائج من محاكم";
      const errType = classifyError(errMsg);
      const canRetry = shouldAutoRetry(errType, retryCount);
      const scheduledAfter = canRetry
        ? new Date(Date.now() + retryDelay(retryCount)).toISOString()
        : null;

      await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
        status: "failed",
        error_message: errMsg,
        error_type: errType,
        retry_count: retryCount + 1,
        scheduled_after: canRetry ? scheduledAfter : null,
        completed_at: nowTs(),
        updated_at: nowTs(),
      });
      console.warn(`[scheduler] ⚠️ ${c.case_number} — ${errType}: ${errMsg}`);
      return "failed";
    }
  } catch (err: any) {
    const errType = classifyError(err.message);
    const canRetry = shouldAutoRetry(errType, retryCount);
    const scheduledAfter = canRetry
      ? new Date(Date.now() + retryDelay(retryCount)).toISOString()
      : null;

    await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
      status: "failed",
      error_message: err.message,
      error_type: errType,
      retry_count: retryCount + 1,
      scheduled_after: canRetry ? scheduledAfter : null,
      completed_at: nowTs(),
      updated_at: nowTs(),
    });
    console.warn(`[scheduler] ❌ ${c.case_number} — ${errType}: ${err.message}`);
    return "failed";
  }
}

const delay = (ms: number) => new Promise(r => setTimeout(r, ms));

// ═══════════════════════════════════════════════════════════════════════════════
// معالج قائمة الانتظار الرئيسي
// يستدعى كل 5 دقائق خلال ساعات العمل
// ═══════════════════════════════════════════════════════════════════════════════
export async function processQueue(): Promise<{
  processed: number; succeeded: number; failed: number; skipped: number;
}> {
  if (!isMahakimSyncHours()) return { processed: 0, succeeded: 0, failed: 0, skipped: 0 };

  const alive = await pingMahakim();
  if (!alive) {
    console.warn("[scheduler/queue] ⛔ mahakim.ma غير متاح");
    return { processed: 0, succeeded: 0, failed: 0, skipped: 0 };
  }

  const now = new Date().toISOString();

  // 1. ملفات في طابور الانتظار (queued) — صالحة للمعالجة الآن
  // 2. ملفات فاشلة قابلة لإعادة المحاولة (failed مع scheduled_after < now)
  const pendingCaseIds = await dbSelect(
    `SELECT DISTINCT case_id FROM mahakim_sync_jobs
     WHERE (
       status = 'queued' AND (scheduled_after IS NULL OR scheduled_after <= $1)
     ) OR (
       status = 'failed'
       AND error_type = 'NETWORK'
       AND retry_count < $2
       AND (scheduled_after IS NULL OR scheduled_after <= $1)
     )
     ORDER BY case_id
     LIMIT $3`,
    [now, MAX_NETWORK_RETRIES, QUEUE_BATCH_SIZE]
  );

  if (pendingCaseIds.length === 0) return { processed: 0, succeeded: 0, failed: 0, skipped: 0 };

  const ids = pendingCaseIds.map((r: any) => r.case_id);
  const cases = await dbSelect(
    `SELECT id, case_number, court, court_level, mahakim_appellate_court, assigned_to
     FROM cases
     WHERE id = ANY($1::uuid[])
       AND status = 'active'
       AND case_number IS NOT NULL`,
    [ids]
  );

  let succeeded = 0, failed = 0, skipped = 0;
  for (let i = 0; i < cases.length; i++) {
    const r = await processSingleCase(cases[i]);
    if (r === "success") succeeded++;
    else if (r === "failed") failed++;
    else skipped++;
    if (i < cases.length - 1) await delay(INTER_CASE_DELAY_MS);
  }

  const total = succeeded + failed + skipped;
  if (total > 0) {
    console.log(`[scheduler/queue] ✅ ${succeeded} نجح | ${failed} فشل | ${skipped} تخطى`);
  }
  return { processed: total, succeeded, failed, skipped };
}

// ═══════════════════════════════════════════════════════════════════════════════
// الجلب الأولي: ملفات لم تزامن قط — يضاف إلى الطابور فقط
// ═══════════════════════════════════════════════════════════════════════════════
export async function queueNeverSyncedCases(): Promise<number> {
  // عتبة إعادة المحاولة لأخطاء المحكمة/عدم الوجود: 6 ساعات
  const courtRetryThreshold = new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString();

  const cases = await dbSelect(
    `SELECT c.id, c.case_number, c.assigned_to
     FROM cases c
     WHERE c.status = 'active'
       AND c.case_number IS NOT NULL
       AND c.last_synced_at IS NULL
       AND NOT EXISTS (
         SELECT 1 FROM mahakim_sync_jobs j
         WHERE j.case_id = c.id
           AND j.status IN ('queued','running')
       )
       AND NOT EXISTS (
         SELECT 1 FROM mahakim_sync_jobs j2
         WHERE j2.case_id = c.id
           AND j2.status = 'failed'
           AND j2.error_type IN ('COURT','NOT_FOUND')
           AND j2.updated_at > $1
       )
     ORDER BY c.created_at ASC
     LIMIT 50`,
    [courtRetryThreshold]
  );

  if (cases.length === 0) return 0;

  let queued = 0;
  for (const c of cases) {
    const scheduledAfter = isMahakimSyncHours() ? null : getNextBusinessMorning();
    await dbInsert("mahakim_sync_jobs", {
      case_id: c.id,
      user_id: c.assigned_to || "00000000-0000-0000-0000-000000000000",
      case_number: c.case_number,
      status: "queued",
      scheduled_after: scheduledAfter,
    });
    queued++;
  }

  if (queued > 0) {
    console.log(`[scheduler/queue-new] ➕ ${queued} ملف جديد أضيف إلى الطابور`);
  }
  return queued;
}

// ═══════════════════════════════════════════════════════════════════════════════
// إعادة مزامنة الملفات القديمة (لم تحدث منذ 24 ساعة أو أكثر)
// يضمن أن جميع الملفات النشطة تحصل على تحديث يومي للجلسات
// ═══════════════════════════════════════════════════════════════════════════════
const RESYNC_INTERVAL_HOURS = 24; // إعادة المزامنة كل 24 ساعة
const RESYNC_BATCH_SIZE = 20;     // أقصى عدد ملفات لإعادة المزامنة في الجولة الواحدة

export async function queueStaleForResync(): Promise<number> {
  const staleThreshold = new Date(
    Date.now() - RESYNC_INTERVAL_HOURS * 60 * 60 * 1000
  ).toISOString();

  // الملفات النشطة التي مضى على آخر مزامنة لها أكثر من 24 ساعة
  // أو التي فشلت بخطأ غير COURT وتحتاج إعادة محاولة
  const cases = await dbSelect(
    `SELECT c.id, c.case_number, c.assigned_to
     FROM cases c
     WHERE c.status = 'active'
       AND c.case_number IS NOT NULL
       AND c.last_synced_at IS NOT NULL
       AND c.last_synced_at < $1
       AND NOT EXISTS (
         SELECT 1 FROM mahakim_sync_jobs j
         WHERE j.case_id = c.id
           AND j.status IN ('queued','running')
       )
     ORDER BY c.last_synced_at ASC
     LIMIT $2`,
    [staleThreshold, RESYNC_BATCH_SIZE]
  );

  if (cases.length === 0) return 0;

  let queued = 0;
  const scheduledAfter = isMahakimSyncHours() ? null : getNextBusinessMorning();
  for (const c of cases) {
    await dbInsert("mahakim_sync_jobs", {
      case_id: c.id,
      user_id: c.assigned_to || "00000000-0000-0000-0000-000000000000",
      case_number: c.case_number,
      status: "queued",
      scheduled_after: scheduledAfter,
    });
    queued++;
  }

  if (queued > 0) {
    console.log(`[scheduler/resync] 🔄 ${queued} ملف قديم أضيف للمزامنة الدورية`);
  }
  return queued;
}
