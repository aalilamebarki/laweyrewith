import { db } from "../db.js";
import { notifications, notificationPreferences } from "../../shared/schema.js";
import { eq } from "drizzle-orm";
import { sendPushToUser } from "./pushService.js";
import { triggerGcalSyncForUser } from "./gcalAutoSync.js";
import { resolveOfficeId } from "./resolveOffice.js";

export type NotificationType =
  | "session_reminder_24h"
  | "session_reminder_1h"
  | "case_status_update"
  | "new_procedure"
  | "task_assigned"
  | "task_overdue"
  | "task_due_soon"
  | "deadline_warning"
  | "deadline_expired";

interface DispatchOptions {
  userId: string;
  caseId: string;
  sessionId?: string;
  message: string;
  type: NotificationType;
  pushTitle: string;
  pushUrl?: string;
  pushTag?: string;
  triggerGcalSync?: boolean;
}

async function getUserPreferences(userId: string) {
  const rows = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.user_id, userId))
    .limit(1);

  if (rows.length > 0) return rows[0];

  return {
    push_enabled: true,
    session_reminder_24h: true,
    session_reminder_1h: true,
    case_status_updates: true,
    new_procedures: true,
    gcal_auto_sync: true,
  };
}

function isTypeEnabled(
  prefs: Awaited<ReturnType<typeof getUserPreferences>>,
  type: NotificationType
): boolean {
  if (!prefs.push_enabled) return false;
  switch (type) {
    case "session_reminder_24h":
      return prefs.session_reminder_24h;
    case "session_reminder_1h":
      return prefs.session_reminder_1h;
    case "case_status_update":
      return prefs.case_status_updates;
    case "new_procedure":
      return prefs.new_procedures;
    default:
      return true;
  }
}

export async function dispatchNotification(opts: DispatchOptions): Promise<boolean> {
  const { userId, caseId, sessionId, message, type, pushTitle, pushUrl, pushTag, triggerGcalSync } = opts;

  try {
    const prefs = await getUserPreferences(userId);
    const shouldPush = isTypeEnabled(prefs, type);

    const officeId = await resolveOfficeId(userId);
    const [inserted] = await db.insert(notifications).values({
      user_id: userId,
      case_id: caseId,
      session_id: sessionId || null,
      message,
      push_status: shouldPush ? "pending" : "skipped",
      office_id: officeId,
    }).returning({ id: notifications.id });

    if (shouldPush) {
      try {
        const sentCount = await sendPushToUser(userId, {
          title: pushTitle,
          body: message,
          url: pushUrl || `/dashboard/cases/${caseId}`,
          tag: pushTag || `${type}-${caseId}`,
        });

        if (sentCount > 0) {
          await db
            .update(notifications)
            .set({ push_status: "sent", push_sent: new Date() })
            .where(eq(notifications.id, inserted.id));
        } else {
          await db
            .update(notifications)
            .set({ push_status: "no_subscription" })
            .where(eq(notifications.id, inserted.id));
        }
      } catch (e) {
        console.warn(`[dispatch] push error for ${userId.slice(0, 8)}:`, e);
        await db
          .update(notifications)
          .set({ push_status: "failed" })
          .where(eq(notifications.id, inserted.id));
      }
    }

    if (triggerGcalSync && prefs.gcal_auto_sync) {
      await triggerGcalSyncForUser(userId).catch((e) =>
        console.warn(`[dispatch] gcal sync error for ${userId.slice(0, 8)}:`, e)
      );
    }

    return true;
  } catch (err) {
    console.error(`[dispatch] Error dispatching ${type} for user ${userId.slice(0, 8)}:`, (err as Error).message);
    return false;
  }
}
