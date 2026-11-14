import { dbSelect, dbInsert } from "./neonDb.js";
import { dispatchNotification } from "./notificationDispatcher.js";
import { resolveOfficeId } from "./resolveOffice.js";
import { enqueueCaseSync } from "./mahakimScheduler.js";

const MOROCCO_TZ = "Africa/Casablanca";

function getMoroccoDateParts(): { year: string; month: string; day: string; hour: number; minute: number; weekday: number } {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: MOROCCO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    weekday: "short",
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const weekdayMap: Record<string, number> = {
    Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
  };
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: parseInt(get("hour"), 10),
    minute: parseInt(get("minute"), 10),
    weekday: weekdayMap[get("weekday")] ?? new Date().getDay(),
  };
}

function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + 1);
  const yy = String(dt.getFullYear());
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function subtractDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d - days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

/** حساب رقم أسبوع السنة (ISO) لمنع إعادة الإشعار في نفس الأسبوع */
function isoWeekKey(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const dayOfWeek = (dt.getDay() + 6) % 7; // الاثنين = 0
  const thursday = new Date(dt);
  thursday.setDate(dt.getDate() - dayOfWeek + 3);
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  const weekNum = 1 + Math.round(
    (thursday.getTime() - firstThursday.getTime()) / (7 * 24 * 60 * 60 * 1000)
  );
  return `${thursday.getFullYear()}-W${String(weekNum).padStart(2, "0")}`;
}

export async function runSessionReminders(): Promise<{ sent: number }> {
  const { year, month, day, hour: currentHour, minute: currentMinute } = getMoroccoDateParts();
  const todayStr = `${year}-${month}-${day}`;
  const tomorrowStr = addOneDay(todayStr);

  const sessions = await dbSelect(
    `SELECT cs.id, cs.session_date::text, cs.session_time, cs.user_id, cs.case_id,
            c.title AS case_title, c.case_number, c.court
     FROM court_sessions cs
     LEFT JOIN cases c ON c.id = cs.case_id
     WHERE cs.session_date >= $1 AND cs.session_date <= $2 AND cs.status = 'scheduled'`,
    [todayStr, tomorrowStr]
  );

  if (sessions.length === 0) return { sent: 0 };

  const existingReminders = await dbSelect(
    "SELECT session_id, reminder_type FROM session_reminders_sent"
  );

  const sentSet = new Set(
    existingReminders.map((r: any) => `${r.session_id}:${r.reminder_type}`)
  );

  let sent = 0;

  const toArCaseNum = (raw?: string | null) => {
    if (!raw) return "";
    const parts = String(raw).trim().split("/");
    if (parts.length === 3 && /^\d{4}$/.test(parts[2].trim())) {
      return `${parts[2].trim()}/${parts[1].trim()}/${parts[0].trim()}`;
    }
    return String(raw).trim();
  };

  for (const session of sessions) {
    try {
      const sessionDate = session.session_date;
      const sessionTimeParts = (session.session_time || "09:00").split(":");
      const sessionHour = parseInt(sessionTimeParts[0], 10) || 9;
      const sessionMinute = parseInt(sessionTimeParts[1], 10) || 0;

      const caseLabel = session.case_number
        ? `${session.case_title} (${toArCaseNum(session.case_number)})`
        : session.case_title || "";

      if (sessionDate === tomorrowStr) {
        const key24h = `${session.id}:24h`;
        if (!sentSet.has(key24h)) {
          const message = `تذكير: لديك جلسة غدا في الملف "${caseLabel}" — ${session.court || ""} الساعة ${session.session_time || "09:00"}`;

          await dispatchNotification({
            userId: session.user_id,
            caseId: session.case_id,
            sessionId: session.id,
            message,
            type: "session_reminder_24h",
            pushTitle: "⚖️ تذكير بجلسة غدا",
            pushUrl: `/dashboard/cases/${session.case_id}`,
            pushTag: `session-24h-${session.id}`,
            triggerGcalSync: true,
          });

          const officeId24 = await resolveOfficeId(session.user_id);
          await dbInsert("session_reminders_sent", {
            session_id: session.id,
            user_id: session.user_id,
            reminder_type: "24h",
            office_id: officeId24,
          });

          sentSet.add(key24h);
          sent++;
        }
      }

      if (sessionDate === todayStr) {
        const minutesUntil =
          (sessionHour - currentHour) * 60 + (sessionMinute - currentMinute);

        if (minutesUntil > 0 && minutesUntil <= 75) {
          const key1h = `${session.id}:1h`;
          if (!sentSet.has(key1h)) {
            const message = `تذكير عاجل: جلستك في الملف "${caseLabel}" بعد أقل من ساعة — ${session.court || ""} الساعة ${session.session_time || "09:00"}`;

            await dispatchNotification({
              userId: session.user_id,
              caseId: session.case_id,
              sessionId: session.id,
              message,
              type: "session_reminder_1h",
              pushTitle: "🔔 جلسة بعد أقل من ساعة!",
              pushUrl: `/dashboard/cases/${session.case_id}`,
              pushTag: `session-1h-${session.id}`,
            });

            const officeId1h = await resolveOfficeId(session.user_id);
            await dbInsert("session_reminders_sent", {
              session_id: session.id,
              user_id: session.user_id,
              reminder_type: "1h",
              office_id: officeId1h,
            });

            sentSet.add(key1h);
            sent++;
          }
        }
      }
    } catch (err) {
      console.error(`[reminders] Error processing session ${session.id}:`, (err as Error).message);
    }
  }

  return { sent };
}

// ═══════════════════════════════════════════════════════════════════════════════
// مراجعة الجمعة (كل جمعة الساعة 2م بتوقيت المغرب)
//
// الهدف: فحص جميع الملفات التي كان لها جلسة هذا الأسبوع (الاثنين→الجمعة).
//   • إن كان الملف لديه جلسة قادمة مجدولة   → لا شيء (الوضع طبيعي)
//   • إن لم تحدث الجلسة القادمة            → إشعار فوري + إعادة مزامنة فورية
//
// يستدعى تلقائيا من index.ts كل 5 دقائق، ولا ينفذ إلا حين:
//   weekday === Friday && 14:00 <= hour < 15:00 (المغرب)
// وتخزن مفاتيح الأسبوع في session_reminders_sent لمنع التكرار.
// ═══════════════════════════════════════════════════════════════════════════════
export async function runFridaySessionAudit(): Promise<{
  checked: number;
  notified: number;
  requeued: number;
  skipped: number;
}> {
  const { year, month, day, hour, weekday } = getMoroccoDateParts();

  // تشغيل فقط يوم الجمعة (weekday=5) بين 14:00 و 14:55
  if (weekday !== 5 || hour < 14 || hour >= 15) {
    return { checked: 0, notified: 0, requeued: 0, skipped: 0 };
  }

  const todayStr = `${year}-${month}-${day}`;
  const weekKey = isoWeekKey(todayStr);

  // بداية الأسبوع (الاثنين): اطرح 4 أيام من الجمعة
  const mondayStr = subtractDays(todayStr, 4);

  // جميع الملفات النشطة التي كانت لها جلسة هذا الأسبوع (الاثنين→الجمعة)
  const casesWithSessionsThisWeek = await dbSelect(
    `SELECT DISTINCT
       c.id AS case_id, c.title, c.case_number, c.court,
       c.assigned_to AS user_id,
       (SELECT MIN(cs2.session_date::text)
        FROM court_sessions cs2
        WHERE cs2.case_id = c.id
          AND cs2.session_date::text BETWEEN $1 AND $2
       ) AS this_week_session_date
     FROM cases c
     JOIN court_sessions cs ON cs.case_id = c.id
     WHERE c.status = 'active'
       AND cs.session_date::text BETWEEN $1 AND $2
       AND cs.status IN ('scheduled', 'completed', 'postponed')
     ORDER BY this_week_session_date`,
    [mondayStr, todayStr]
  );

  if (casesWithSessionsThisWeek.length === 0) {
    console.log(`[friday-audit] ${weekKey}: لا توجد ملفات بجلسات هذا الأسبوع`);
    return { checked: 0, notified: 0, requeued: 0, skipped: 0 };
  }

  // الإشعارات المرسلة هذا الأسبوع (لمنع التكرار)
  const auditReminderType = `friday_audit_${weekKey}`;
  const alreadySent = await dbSelect(
    "SELECT session_id FROM session_reminders_sent WHERE reminder_type = $1",
    [auditReminderType]
  );
  const alreadySentCaseIds = new Set(alreadySent.map((r: any) => r.session_id));

  let notified = 0, requeued = 0, skipped = 0;

  for (const caseRow of casesWithSessionsThisWeek) {
    try {
      const caseId = caseRow.case_id;

      // تحقق: هل يوجد جلسة مستقبلية مجدولة (بعد اليوم) لهذا الملف؟
      const futureSession = await dbSelect(
        `SELECT id FROM court_sessions
         WHERE case_id = $1
           AND session_date > CURRENT_DATE
           AND status = 'scheduled'
         LIMIT 1`,
        [caseId]
      );

      if (futureSession.length > 0) {
        // الجلسة القادمة موجودة → ممتاز، لا شيء
        skipped++;
        continue;
      }

      // الجلسة القادمة غير محددة
      if (alreadySentCaseIds.has(caseId)) {
        // أرسل الإشعار هذا الأسبوع بالفعل
        skipped++;
        continue;
      }

      const caseLabel = caseRow.case_number
        ? `${caseRow.title} (${caseRow.case_number})`
        : caseRow.title || `ملف #${caseId}`;

      const sessionDateFormatted = caseRow.this_week_session_date
        ? new Date(caseRow.this_week_session_date + "T00:00:00").toLocaleDateString("ar-MA", {
            weekday: "long", year: "numeric", month: "long", day: "numeric",
          })
        : "هذا الأسبوع";

      const message =
        `⚠️ لم يتم تحديد الجلسة القادمة للملف "${caseLabel}" — ` +
        `آخر جلسة كانت ${sessionDateFormatted}. ` +
        `سيعاد جلب البيانات من محاكم.ما تلقائيا.`;

      // أرسل الإشعار
      await dispatchNotification({
        userId: caseRow.user_id,
        caseId,
        sessionId: null as any,
        message,
        type: "session_next_missing",
        pushTitle: "⚠️ الجلسة القادمة غير محددة",
        pushUrl: `/dashboard/cases/${caseId}`,
        pushTag: `friday-audit-${caseId}-${weekKey}`,
      });

      // سجل الإشعار لمنع التكرار
      const officeId = await resolveOfficeId(caseRow.user_id);
      await dbInsert("session_reminders_sent", {
        session_id: caseId,
        user_id: caseRow.user_id,
        reminder_type: auditReminderType,
        office_id: officeId,
      });
      alreadySentCaseIds.add(caseId);
      notified++;

      // أعد المزامنة الفورية لمحاولة جلب الجلسة القادمة من محاكم.ما
      if (caseRow.case_number) {
        await enqueueCaseSync(
          caseId,
          caseRow.user_id || "00000000-0000-0000-0000-000000000000",
          caseRow.case_number,
        );
        requeued++;
      }
    } catch (err: any) {
      console.error(`[friday-audit] خطأ في ملف ${caseRow.case_id}:`, err.message);
    }
  }

  const checked = casesWithSessionsThisWeek.length;
  console.log(
    `[friday-audit] ${weekKey}: فحص ${checked} ملف | ` +
    `${notified} إشعار | ${requeued} إعادة مزامنة | ${skipped} طبيعي`
  );
  return { checked, notified, requeued, skipped };
}
