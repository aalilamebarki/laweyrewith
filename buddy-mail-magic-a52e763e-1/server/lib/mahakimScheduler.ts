/**
 * mahakimScheduler.ts
 * جدولة مزامنة الملفات مع بوابة محاكم.ما
 *
 * الوظائف:
 *  - syncNeverSyncedCases()  → يجلب الملفات التي لم تُزامَن قط (last_synced_at IS NULL)
 *  - syncDailyAll()          → يزامن جميع الملفات النشطة التي لم تُحدَّث منذ 24 ساعة
 *  - retryFailedCases()      → يعيد محاولة الملفات الفاشلة بسبب أخطاء شبكة
 */

import {
  dbSelect,
  dbInsert,
  dbUpdate,
} from "./neonDb.js";
import { getAppealCourts } from "./mahakim.js";
import {
  callMahakimAPI,
  buildSearchPayload,
  saveScraperResult,
} from "../routes/mahakim.js";

const INTER_CASE_DELAY_MS = 3500;  // تأخير بين كل ملف وآخر لتجنب الحمل الزائد على API
const BATCH_LIMIT        = 20;    // حد أقصى لعدد الملفات في الدفعة الواحدة

// ── التحقق من توفر API محاكم ──────────────────────────────────────────────────
async function pingMahakim(): Promise<boolean> {
  try {
    const courts = await getAppealCourts("1101");
    return Array.isArray(courts) && courts.length > 0;
  } catch {
    return false;
  }
}

// ── مزامنة ملف واحد ───────────────────────────────────────────────────────────
async function syncSingleCase(c: any): Promise<"success" | "failed" | "skipped"> {
  const payload = buildSearchPayload(c);
  if (!payload) {
    console.warn(`[scheduler] ⏭ ${c.case_number} — محكمة غير معروفة، تخطى`);
    return "skipped";
  }

  const job = await dbInsert("mahakim_sync_jobs", {
    case_id: c.id,
    user_id: "00000000-0000-0000-0000-000000000000",
    case_number: c.case_number || "",
    status: "running",
    request_payload: JSON.stringify(payload),
  });

  const nowTs = () => new Date().toISOString();

  try {
    const result = await callMahakimAPI(payload);

    if (result.status === "success") {
      const saved = await saveScraperResult(c.id, result);
      if (job) {
        await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
          status: "completed",
          result_data: JSON.stringify(saved),
          next_session_date: saved.next_session_date || null,
          completed_at: nowTs(),
        });
      }
      console.log(`[scheduler] ✅ ${c.case_number} — نجح الجلب`);
      return "success";
    } else {
      if (job) {
        await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
          status: "failed",
          error_message: result.error || "لا نتائج من محاكم",
          completed_at: nowTs(),
        });
      }
      console.warn(`[scheduler] ⚠️ ${c.case_number} — ${result.error || "لا نتائج"}`);
      return "failed";
    }
  } catch (err: any) {
    if (job) {
      await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
        status: "failed",
        error_message: err.message,
        completed_at: nowTs(),
      });
    }
    console.warn(`[scheduler] ❌ ${c.case_number} — ${err.message}`);
    return "failed";
  }
}

// ── تأخير مساعد ───────────────────────────────────────────────────────────────
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ═══════════════════════════════════════════════════════════════════════════════
// 1. جلب الملفات التي لم تُزامَن قط (last_synced_at IS NULL)
// ═══════════════════════════════════════════════════════════════════════════════
export async function syncNeverSyncedCases(): Promise<{
  total: number; synced: number; failed: number; skipped: number;
}> {
  const alive = await pingMahakim();
  if (!alive) {
    console.warn("[scheduler/never-synced] ⛔ mahakim.ma غير متاح، تأجيل الجلب");
    return { total: 0, synced: 0, failed: 0, skipped: 0 };
  }

  const cases = await dbSelect(
    `SELECT id, case_number, court, court_level, mahakim_appellate_court
     FROM cases
     WHERE last_synced_at IS NULL
       AND status = 'active'
       AND case_number IS NOT NULL
     ORDER BY created_at ASC
     LIMIT $1`,
    [BATCH_LIMIT]
  );

  if (cases.length === 0) {
    return { total: 0, synced: 0, failed: 0, skipped: 0 };
  }

  console.log(`[scheduler/never-synced] 🔄 بدء الجلب الأول لـ ${cases.length} ملف`);
  let synced = 0, failed = 0, skipped = 0;

  for (let i = 0; i < cases.length; i++) {
    const r = await syncSingleCase(cases[i]);
    if (r === "success") synced++;
    else if (r === "failed") failed++;
    else skipped++;

    if (i < cases.length - 1) await delay(INTER_CASE_DELAY_MS);
  }

  console.log(
    `[scheduler/never-synced] ✅ اكتمل: ${synced} نجح | ${failed} فشل | ${skipped} تخطى (من ${cases.length})`
  );
  return { total: cases.length, synced, failed, skipped };
}

// ═══════════════════════════════════════════════════════════════════════════════
// 2. المزامنة اليومية الكاملة (لم تُحدَّث منذ 24 ساعة)
// ═══════════════════════════════════════════════════════════════════════════════
export async function syncDailyAll(): Promise<{
  total: number; synced: number; failed: number; skipped: number;
}> {
  const alive = await pingMahakim();
  if (!alive) {
    console.warn("[scheduler/daily] ⛔ mahakim.ma غير متاح، تأجيل المزامنة");
    return { total: 0, synced: 0, failed: 0, skipped: 0 };
  }

  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const cases = await dbSelect(
    `SELECT id, case_number, court, court_level, mahakim_appellate_court
     FROM cases
     WHERE status = 'active'
       AND case_number IS NOT NULL
       AND (last_synced_at IS NULL OR last_synced_at < $1)
     ORDER BY last_synced_at ASC NULLS FIRST
     LIMIT $2`,
    [cutoff, BATCH_LIMIT]
  );

  if (cases.length === 0) {
    console.log("[scheduler/daily] ✅ جميع الملفات محدّثة");
    return { total: 0, synced: 0, failed: 0, skipped: 0 };
  }

  console.log(`[scheduler/daily] 🔄 مزامنة ${cases.length} ملف غير محدّث`);
  let synced = 0, failed = 0, skipped = 0;

  for (let i = 0; i < cases.length; i++) {
    const r = await syncSingleCase(cases[i]);
    if (r === "success") synced++;
    else if (r === "failed") failed++;
    else skipped++;

    if (i < cases.length - 1) await delay(INTER_CASE_DELAY_MS);
  }

  console.log(
    `[scheduler/daily] ✅ يومي: ${synced} نجح | ${failed} فشل | ${skipped} تخطى (من ${cases.length})`
  );
  return { total: cases.length, synced, failed, skipped };
}

// ═══════════════════════════════════════════════════════════════════════════════
// 3. إعادة محاولة الملفات الفاشلة بسبب أخطاء شبكة
// ═══════════════════════════════════════════════════════════════════════════════
export async function retryFailedCases(): Promise<{
  retried: number; succeeded: number;
}> {
  const alive = await pingMahakim();
  if (!alive) return { retried: 0, succeeded: 0 };

  // الملفات التي فشلت منذ أكثر من 20 دقيقة
  const cutoff = new Date(Date.now() - 20 * 60 * 1000).toISOString();

  const failedJobs = await dbSelect(
    `SELECT DISTINCT ON (case_id) case_id, error_message
     FROM mahakim_sync_jobs
     WHERE status = 'failed'
       AND updated_at < $1
     ORDER BY case_id, updated_at DESC`,
    [cutoff]
  );

  // فقط أخطاء شبكة (لا الملفات غير الموجودة في محاكم)
  const networkFailed = failedJobs.filter((j: any) => {
    const msg = (j.error_message || "").toLowerCase();
    return (
      !msg ||
      msg.includes("تعذّر") ||
      msg.includes("timeout") ||
      msg.includes("timed out") ||
      msg.includes("econnrefused") ||
      msg.includes("econnreset") ||
      msg.includes("socket") ||
      msg.includes("الاتصال") ||
      msg.includes("بوابة محاكم")
    );
  });

  if (networkFailed.length === 0) return { retried: 0, succeeded: 0 };

  const ids = networkFailed.slice(0, 5).map((j: any) => j.case_id);
  const cases = await dbSelect(
    `SELECT id, case_number, court, court_level, mahakim_appellate_court
     FROM cases
     WHERE id = ANY($1::uuid[])
       AND status = 'active'
       AND case_number IS NOT NULL`,
    [ids]
  );

  if (cases.length === 0) return { retried: 0, succeeded: 0 };

  let succeeded = 0;
  for (let i = 0; i < cases.length; i++) {
    const r = await syncSingleCase(cases[i]);
    if (r === "success") succeeded++;
    if (i < cases.length - 1) await delay(2000);
  }

  if (cases.length > 0) {
    console.log(`[scheduler/retry] 🔁 ${succeeded}/${cases.length} نجح في إعادة المحاولة`);
  }
  return { retried: cases.length, succeeded };
}
