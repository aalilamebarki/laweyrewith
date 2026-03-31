import { dbSelectOne, dbInsert, dbUpdate } from "./neonDb.js";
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
  const row = await dbSelectOne(
    "SELECT * FROM notification_preferences WHERE user_id=$1 LIMIT 1",
    [userId]
  );

  if (row) return row;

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

async function insertNotification(data: Record<string, any>): Promise<any> {
  try {
    return await dbInsert("notifications", data);
  } catch (err: any) {
    if (err.message?.includes("push_status") && err.message?.includes("does not exist")) {
      const { push_status, ...dataWithout } = data;
      return await dbInsert("notifications", dataWithout);
    }
    return null;
  }
}

export async function dispatchNotification(opts: DispatchOptions): Promise<boolean> {
  const { userId, caseId, sessionId, message, type, pushTitle, pushUrl, pushTag, triggerGcalSync } = opts;

  try {
    const prefs = await getUserPreferences(userId);
    const shouldPush = isTypeEnabled(prefs, type);

    const officeId = await resolveOfficeId(userId);
    const notifData: Record<string, any> = {
      user_id: userId,
      case_id: caseId,
      session_id: sessionId || null,
      message,
      office_id: officeId,
      push_status: shouldPush ? "pending" : "skipped",
    };

    const inserted = await insertNotification(notifData);
    if (!inserted) return false;

    if (shouldPush) {
      try {
        const sentCount = await sendPushToUser(userId, {
          title: pushTitle,
          body: message,
          url: pushUrl || `/dashboard/cases/${caseId}`,
          tag: pushTag || `${type}-${caseId}`,
        });

        if (sentCount > 0) {
          await dbUpdate("notifications", { id: inserted.id }, {
            push_status: "sent",
            push_sent: new Date().toISOString(),
          });
        } else {
          await dbUpdate("notifications", { id: inserted.id }, {
            push_status: "no_subscription",
          });
        }
      } catch (e) {
        console.warn(`[dispatch] push error for ${userId.slice(0, 8)}:`, e);
        await dbUpdate("notifications", { id: inserted.id }, {
          push_status: "failed",
        });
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
