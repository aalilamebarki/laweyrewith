import { db } from "../db.js";
import { notifications, notificationPreferences } from "../../shared/schema.js";
import { eq, and, isNull } from "drizzle-orm";
import { sendPushToUser } from "./pushService.js";

const POLL_INTERVAL_MS = 15_000;

async function getUserPushEnabled(userId: string): Promise<boolean> {
  const rows = await db
    .select({ push_enabled: notificationPreferences.push_enabled })
    .from(notificationPreferences)
    .where(eq(notificationPreferences.user_id, userId))
    .limit(1);
  if (rows.length === 0) return true;
  return rows[0].push_enabled;
}

async function processUnsentNotifications(): Promise<number> {
  try {
    const unread = await db
      .select({
        id: notifications.id,
        user_id: notifications.user_id,
        message: notifications.message,
        case_id: notifications.case_id,
        push_sent: notifications.push_sent,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.is_read, false),
          isNull(notifications.push_sent)
        )
      )
      .limit(50);

    if (unread.length === 0) return 0;

    let sent = 0;
    for (const notif of unread) {
      try {
        const pushEnabled = await getUserPushEnabled(notif.user_id);
        if (pushEnabled) {
          await sendPushToUser(notif.user_id, {
            title: "⚖️ إشعار جديد",
            body: notif.message.length > 200 ? notif.message.slice(0, 197) + "..." : notif.message,
            url: `/dashboard/cases/${notif.case_id}`,
            tag: `notif-${notif.id}`,
          });
        }

        await db
          .update(notifications)
          .set({ push_sent: new Date() })
          .where(eq(notifications.id, notif.id));
        sent++;
      } catch (err) {
        console.warn(`[notif-listener] Error processing notification ${notif.id}:`, (err as Error).message);
        await db
          .update(notifications)
          .set({ push_sent: new Date() })
          .where(eq(notifications.id, notif.id));
      }
    }
    return sent;
  } catch (err) {
    console.error("[notif-listener] Poll error:", (err as Error).message);
    return 0;
  }
}

let intervalId: ReturnType<typeof setInterval> | null = null;

export function startNotificationListener(): void {
  if (intervalId) return;
  console.log(`[notif-listener] بدء مراقبة الإشعارات (كل ${POLL_INTERVAL_MS / 1000} ثانية)`);
  intervalId = setInterval(async () => {
    const sent = await processUnsentNotifications();
    if (sent > 0) {
      console.log(`[notif-listener] تم إرسال ${sent} إشعار push`);
    }
  }, POLL_INTERVAL_MS);
}

export function stopNotificationListener(): void {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
