import { dbSelect, dbUpdate } from "./neonDb.js";
import { sendPushToUser } from "./pushService.js";

const POLL_INTERVAL_MS = 15_000;

async function processUnsentNotifications(): Promise<number> {
  try {
    const pending = await dbSelect(
      "SELECT id, user_id, message, case_id FROM notifications WHERE push_status='pending' LIMIT 50"
    );

    if (pending.length === 0) return 0;

    let sent = 0;
    for (const notif of pending) {
      try {
        const sentCount = await sendPushToUser(notif.user_id, {
          title: "⚖️ Nouvelle notification",
          body: notif.message.length > 200 ? notif.message.slice(0, 197) + "..." : notif.message,
          url: `/dashboard/cases/${notif.case_id}`,
          tag: `notif-${notif.id}`,
        });

        const newStatus = sentCount > 0 ? "sent" : "no_subscription";
        const updateData: any = { push_status: newStatus };
        if (sentCount > 0) updateData.push_sent = new Date().toISOString();

        await dbUpdate("notifications", { id: notif.id }, updateData);

        if (sentCount > 0) sent++;
      } catch (err) {
        console.warn(`[notif-listener] Error processing notification ${notif.id}:`, (err as Error).message);
        await dbUpdate("notifications", { id: notif.id }, { push_status: "failed" });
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
  console.log(`[notif-listener] Démarrage surveillance des notifications (toutes les ${POLL_INTERVAL_MS / 1000} secondes)`);
  intervalId = setInterval(async () => {
    const sent = await processUnsentNotifications();
    if (sent > 0) {
      console.log(`[notif-listener] ${sent} notification(s) push envoyée(s)`);
    }
  }, POLL_INTERVAL_MS);
}

export function stopNotificationListener(): void {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
