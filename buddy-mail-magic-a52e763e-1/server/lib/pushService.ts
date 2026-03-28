import webpush from "web-push";
import { db } from "../db.js";
import { pushSubscriptions } from "../../shared/schema.js";
import { eq } from "drizzle-orm";

const VAPID_PUBLIC = process.env.VAPID_PUBLIC_KEY || "";
const VAPID_PRIVATE = process.env.VAPID_PRIVATE_KEY || "";
const VAPID_EMAIL = process.env.VAPID_EMAIL || "mailto:admin@mahakimapp.com";

let configured = false;

function ensureConfigured() {
  if (configured) return true;
  if (!VAPID_PUBLIC || !VAPID_PRIVATE) {
    return false;
  }
  try {
    webpush.setVapidDetails(VAPID_EMAIL, VAPID_PUBLIC, VAPID_PRIVATE);
    configured = true;
    return true;
  } catch (err) {
    console.warn("[push] فشل ضبط VAPID:", (err as Error).message);
    return false;
  }
}

export function getVapidPublicKey(): string {
  return VAPID_PUBLIC;
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<number> {
  if (!ensureConfigured()) return 0;

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.user_id, userId));

  if (subs.length === 0) return 0;

  let sent = 0;
  const jsonPayload = JSON.stringify(payload);

  for (const sub of subs) {
    try {
      const subscription = sub.subscription as {
        endpoint: string;
        keys: { p256dh: string; auth: string };
      };
      await webpush.sendNotification(subscription, jsonPayload);
      sent++;
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 410 || statusCode === 404) {
        await db
          .delete(pushSubscriptions)
          .where(eq(pushSubscriptions.id, sub.id));
      } else {
        console.warn("[push] خطأ إرسال:", (err as Error).message);
      }
    }
  }

  return sent;
}

export async function sendPushToAllUsers(
  payload: { title: string; body: string; url?: string; tag?: string }
): Promise<number> {
  if (!ensureConfigured()) return 0;

  const subs = await db.select().from(pushSubscriptions);
  if (subs.length === 0) return 0;

  let sent = 0;
  const jsonPayload = JSON.stringify(payload);

  for (const sub of subs) {
    try {
      const subscription = sub.subscription as {
        endpoint: string;
        keys: { p256dh: string; auth: string };
      };
      await webpush.sendNotification(subscription, jsonPayload);
      sent++;
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 410 || statusCode === 404) {
        await db
          .delete(pushSubscriptions)
          .where(eq(pushSubscriptions.id, sub.id));
      }
    }
  }

  return sent;
}
