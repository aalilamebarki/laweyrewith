import { db } from "../db.js";
import {
  courtSessions,
  cases,
  notifications,
  sessionRemindersSent,
} from "../../shared/schema.js";
import { eq, and, gte, lte } from "drizzle-orm";
import { sendPushToUser } from "./pushService.js";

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

  const sessions = await db
    .select({
      session_id: courtSessions.id,
      session_date: courtSessions.session_date,
      session_time: courtSessions.session_time,
      user_id: courtSessions.user_id,
      case_id: courtSessions.case_id,
      case_title: cases.title,
      case_number: cases.case_number,
      court: cases.court,
    })
    .from(courtSessions)
    .innerJoin(cases, eq(courtSessions.case_id, cases.id))
    .where(
      and(
        gte(courtSessions.session_date, todayStr),
        lte(courtSessions.session_date, tomorrowStr),
        eq(courtSessions.status, "scheduled")
      )
    );

  if (sessions.length === 0) return { sent: 0 };

  const existingReminders = await db
    .select({
      session_id: sessionRemindersSent.session_id,
      reminder_type: sessionRemindersSent.reminder_type,
    })
    .from(sessionRemindersSent);

  const sentSet = new Set(
    existingReminders.map((r) => `${r.session_id}:${r.reminder_type}`)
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
        : session.case_title;

      if (sessionDate === tomorrowStr) {
        const key24h = `${session.session_id}:24h`;
        if (!sentSet.has(key24h)) {
          const message = `تذكير: لديك جلسة غداً في الملف "${caseLabel}" — ${session.court || ""} الساعة ${session.session_time || "09:00"}`;

          await db.insert(notifications).values({
            user_id: session.user_id,
            case_id: session.case_id,
            session_id: session.session_id,
            message,
          });

          await sendPushToUser(session.user_id, {
            title: "⚖️ تذكير بجلسة غداً",
            body: message,
            url: `/dashboard/cases/${session.case_id}`,
            tag: `session-24h-${session.session_id}`,
          }).catch((e) => console.warn(`[reminders] push send error for session ${session.session_id}:`, e));

          await db.insert(sessionRemindersSent).values({
            session_id: session.session_id,
            user_id: session.user_id,
            reminder_type: "24h",
          });

          sentSet.add(key24h);
          sent++;
        }
      }

      if (sessionDate === todayStr) {
        const minutesUntil =
          (sessionHour - currentHour) * 60 + (sessionMinute - currentMinute);

        if (minutesUntil > 0 && minutesUntil <= 75) {
          const key1h = `${session.session_id}:1h`;
          if (!sentSet.has(key1h)) {
            const message = `تذكير عاجل: جلستك في الملف "${caseLabel}" بعد أقل من ساعة — ${session.court || ""} الساعة ${session.session_time || "09:00"}`;

            await db.insert(notifications).values({
              user_id: session.user_id,
              case_id: session.case_id,
              session_id: session.session_id,
              message,
            });

            await sendPushToUser(session.user_id, {
              title: "🔔 جلسة بعد أقل من ساعة!",
              body: message,
              url: `/dashboard/cases/${session.case_id}`,
              tag: `session-1h-${session.session_id}`,
            }).catch((e) => console.warn(`[reminders] push send error for session ${session.session_id}:`, e));

            await db.insert(sessionRemindersSent).values({
              session_id: session.session_id,
              user_id: session.user_id,
              reminder_type: "1h",
            });

            sentSet.add(key1h);
            sent++;
          }
        }
      }
    } catch (err) {
      console.error(`[reminders] Error processing session ${session.session_id}:`, (err as Error).message);
    }
  }

  return { sent };
}
