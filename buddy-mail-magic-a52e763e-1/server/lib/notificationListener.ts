import { adminProxyRequest, supabaseRequest, sbUpdate, type SupabaseResponse } from "./supabaseAdmin.js";
import { sendPushToUser } from "./pushService.js";

const POLL_INTERVAL_MS = 15_000;

let pushStatusColumnExists = true;
let useAdminProxy: boolean | null = null; // null = لم يُحدَّد بعد

async function processUnsentNotifications(): Promise<number> {
  if (!pushStatusColumnExists) return 0;

  try {
    let pending: any[] = [];

    if (useAdminProxy !== false) {
      // محاولة عبر admin-proxy أولاً (لبيئات Lovable Cloud)
      const r = await adminProxyRequest(
        "GET",
        `notifications?select=id,user_id,message,case_id&push_status=eq.pending&limit=50`
      );
      if (r.ok) {
        useAdminProxy = true;
        pending = Array.isArray(r.data) ? r.data : [];
      } else if (r.status === 404 || r.status === 0) {
        // admin-proxy غير مُفعَّل — نرجع للطريقة المباشرة
        if (useAdminProxy === null) {
          console.log("[notif-listener] admin-proxy غير متاح — يُستخدم supabaseRequest مباشرةً");
        }
        useAdminProxy = false;
      } else {
        // خطأ مؤقت — نتخطى هذه الدورة
        return 0;
      }
    }

    if (useAdminProxy === false) {
      const res = await supabaseRequest(
        "GET",
        `notifications?select=id,user_id,message,case_id&push_status=eq.pending&limit=50`
      );
      if (!res.ok) {
        const body = (res as any).errorBody || "";
        if (body.includes("push_status") && body.includes("does not exist")) {
          console.warn("[notif-listener] Column 'push_status' missing — disabling push polling");
          pushStatusColumnExists = false;
        }
        return 0;
      }
      pending = await res.json().catch(() => []);
    }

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

        const newStatus = sentCount > 0 ? "sent" : "no_subscription";
        const updateData: any = { push_status: newStatus };
        if (sentCount > 0) updateData.push_sent = new Date().toISOString();

        if (useAdminProxy) {
          await adminProxyRequest("PATCH", `notifications?id=eq.${notif.id}`, updateData);
        } else {
          await sbUpdate(`notifications?id=eq.${notif.id}`, updateData);
        }

        if (sentCount > 0) sent++;
      } catch (err) {
        console.warn(`[notif-listener] Error processing notification ${notif.id}:`, (err as Error).message);
        if (useAdminProxy) {
          await adminProxyRequest("PATCH", `notifications?id=eq.${notif.id}`, { push_status: "failed" });
        } else {
          await sbUpdate(`notifications?id=eq.${notif.id}`, { push_status: "failed" });
        }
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
