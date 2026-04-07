import { dbSelect, dbInsert } from "./neonDb.js";
import { dispatchNotification } from "./notificationDispatcher.js";
import { resolveOfficeId } from "./resolveOffice.js";

const MOROCCO_TZ = "Africa/Casablanca";

function getMoroccoDateParts(): { year: string; month: string; day: string; hour: number; minute: number } {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: MOROCCO_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: parseInt(get("hour"), 10),
    minute: parseInt(get("minute"), 10),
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

  for (const session of sessions) {
    try {
      const sessionDate = session.session_date;
      const sessionTimeParts = (session.session_time || "09:00").split(":");
      const sessionHour = parseInt(sessionTimeParts[0], 10) || 9;
      const sessionMinute = parseInt(sessionTimeParts[1], 10) || 0;

      const caseLabel = session.case_number
        ? `${session.case_title} (${session.case_number})`
        : session.case_title || "";

      if (sessionDate === tomorrowStr) {
        const key24h = `${session.id}:24h`;
        if (!sentSet.has(key24h)) {
          const message = `تذكير: لديك جلسة غداً في الملف "${caseLabel}" — ${session.court || ""} الساعة ${session.session_time || "09:00"}`;

          await dispatchNotification({
            userId: session.user_id,
            caseId: session.case_id,
            sessionId: session.id,
            message,
            type: "session_reminder_24h",
            pushTitle: "⚖️ تذكير بجلسة غداً",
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
