import { supabaseRequest, sbUpdate, type SupabaseResponse } from "./supabaseAdmin.js";
import { sendPushToUser } from "./pushService.js";

const POLL_INTERVAL_MS = 15_000;

let pushStatusColumnExists = true;

async function processUnsentNotifications(): Promise<number> {
  if (!pushStatusColumnExists) return 0;

  try {
    const res = await supabaseRequest(
      "GET",
      `notifications?select=id,user_id,message,case_id&push_status=eq.pending&limit=50`
    );

    if (!res.ok) {
      const body = res.errorBody || "";
      if (body.includes("push_status") && body.includes("does not exist")) {
        console.warn(
          "[notif-listener] Column 'push_status' missing from notifications table — disabling push polling. " +
          "Run the SQL migration: supabase/migrations/20260330_add_push_status_columns.sql"
        );
        pushStatusColumnExists = false;
        return 0;
      }
      return 0;
    }

    const pending: any[] = await res.json().catch(() => []);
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
          await sbUpdate(
            `notifications?id=eq.${notif.id}`,
            { push_status: "sent", push_sent: new Date().toISOString() }
          );
          sent++;
        } else {
          await sbUpdate(
            `notifications?id=eq.${notif.id}`,
            { push_status: "no_subscription" }
          );
        }
      } catch (err) {
        console.warn(`[notif-listener] Error processing notification ${notif.id}:`, (err as Error).message);
        await sbUpdate(
          `notifications?id=eq.${notif.id}`,
          { push_status: "failed" }
        );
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
