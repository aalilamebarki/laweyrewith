import { sbGetOne, sbUpdate, supabaseRequest } from "./supabaseAdmin.js";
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

let hasPushStatusColumn = true;

async function getUserPreferences(userId: string) {
  const row = await sbGetOne(
    `notification_preferences?user_id=eq.${userId}&limit=1`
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
  const res = await supabaseRequest("POST", "notifications", data, undefined, {
    Prefer: "return=representation",
  });
  if (!res.ok) {
    if (hasPushStatusColumn && res.errorBody?.includes("push_status") && res.errorBody?.includes("does not exist")) {
      hasPushStatusColumn = false;
      const { push_status, ...dataWithout } = data;
      const retryRes = await supabaseRequest("POST", "notifications", dataWithout, undefined, {
        Prefer: "return=representation",
      });
      if (!retryRes.ok) return null;
      const retryResult = await retryRes.json().catch(() => null);
      return Array.isArray(retryResult) ? retryResult[0] : retryResult;
    }
    return null;
  }
  const result = await res.json().catch(() => null);
  return Array.isArray(result) ? result[0] : result;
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
    };

    if (hasPushStatusColumn) {
      notifData.push_status = shouldPush ? "pending" : "skipped";
    }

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

        if (hasPushStatusColumn) {
          if (sentCount > 0) {
            await sbUpdate(
              `notifications?id=eq.${inserted.id}`,
              { push_status: "sent", push_sent: new Date().toISOString() }
            );
          } else {
            await sbUpdate(
              `notifications?id=eq.${inserted.id}`,
              { push_status: "no_subscription" }
            );
          }
        }
      } catch (e) {
        console.warn(`[dispatch] push error for ${userId.slice(0, 8)}:`, e);
        if (hasPushStatusColumn) {
          await sbUpdate(
            `notifications?id=eq.${inserted.id}`,
            { push_status: "failed" }
          );
        }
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
