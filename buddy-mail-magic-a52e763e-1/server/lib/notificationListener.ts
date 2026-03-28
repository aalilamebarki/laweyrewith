import { db } from "../db.js";
import { notifications } from "../../shared/schema.js";
import { eq } from "drizzle-orm";
import { sendPushToUser } from "./pushService.js";

const POLL_INTERVAL_MS = 15_000;

async function processUnsentNotifications(): Promise<number> {
  try {
    const pending = await db
      .select({
        id: notifications.id,
        user_id: notifications.user_id,
        message: notifications.message,
        case_id: notifications.case_id,
      })
      .from(notifications)
      .where(eq(notifications.push_status, "pending"))
      .limit(50);

    if (pending.length === 0) return 0;

    let sent = 0;
    for (const notif of pending) {
      try {
        const sentCount = await sendPushToUser(notif.user_id, {
          title: "⚖️ إشعار جديد",
          body: notif.message.length > 200 ? notif.message.slice(0, 197) + "..." : notif.message,
          url: `/dashboard/cases/${notif.case_id}`,
          tag: `notif-${notif.id}`,
        });

        if (sentCount > 0) {
          await db
            .update(notifications)
            .set({ push_status: "sent", push_sent: new Date() })
            .where(eq(notifications.id, notif.id));
          sent++;
        } else {
          await db
            .update(notifications)
            .set({ push_status: "no_subscription" })
            .where(eq(notifications.id, notif.id));
        }
      } catch (err) {
        console.warn(`[notif-listener] Error processing notification ${notif.id}:`, (err as Error).message);
        await db
          .update(notifications)
          .set({ push_status: "failed" })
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
