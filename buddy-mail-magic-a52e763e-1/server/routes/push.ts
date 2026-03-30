import { Router, Request, Response } from "express";
import { sbGet, sbGetOne, sbInsert, sbUpdate, sbDelete, SUPABASE_URL, SUPABASE_ANON } from "../lib/supabaseAdmin.js";
import { getVapidPublicKey } from "../lib/pushService.js";
import { resolveOfficeId } from "../lib/resolveOffice.js";

async function resolveUserId(req: Request): Promise<string | null> {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);
  if (!SUPABASE_URL || !token) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        apikey: SUPABASE_ANON,
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id || null;
  } catch {
    return null;
  }
}

const router = Router();

router.get("/vapid-key", (_req: Request, res: Response) => {
  const key = getVapidPublicKey();
  if (!key) {
    return res.status(503).json({ error: "VAPID keys not configured" });
  }
  res.json({ publicKey: key });
});

router.post("/subscribe", async (req: Request, res: Response) => {
  try {
    const userId = await resolveUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { subscription } = req.body;
    if (!subscription?.endpoint) {
      return res.status(400).json({ error: "subscription required" });
    }

    const existing = await sbGet(
      `push_subscriptions?user_id=eq.${userId}&endpoint=eq.${encodeURIComponent(subscription.endpoint)}`
    );

    if (existing.length > 0) {
      await sbUpdate(
        `push_subscriptions?id=eq.${existing[0].id}`,
        { subscription, updated_at: new Date().toISOString() }
      );
    } else {
      const officeId = await resolveOfficeId(userId);
      await sbInsert("push_subscriptions", {
        user_id: userId,
        endpoint: subscription.endpoint,
        subscription,
        office_id: officeId,
      });
    }

    res.json({ ok: true });
  } catch (err) {
    console.error("[push] subscribe error:", err);
    res.status(500).json({ error: "Internal error" });
  }
});

router.post("/unsubscribe", async (req: Request, res: Response) => {
  try {
    const userId = await resolveUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const { endpoint } = req.body;
    if (!endpoint) {
      return res.status(400).json({ error: "endpoint required" });
    }

    await sbDelete(
      `push_subscriptions?user_id=eq.${userId}&endpoint=eq.${encodeURIComponent(endpoint)}`
    );

    res.json({ ok: true });
  } catch (err) {
    console.error("[push] unsubscribe error:", err);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/preferences", async (req: Request, res: Response) => {
  try {
    const userId = await resolveUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const row = await sbGetOne(
      `notification_preferences?user_id=eq.${userId}&limit=1`
    );

    if (row) {
      return res.json(row);
    }

    const officeId = await resolveOfficeId(userId);
    const defaults = {
      user_id: userId,
      push_enabled: true,
      session_reminder_24h: true,
      session_reminder_1h: true,
      case_status_updates: true,
      new_procedures: true,
      gcal_auto_sync: true,
      office_id: officeId,
    };
    const created = await sbInsert("notification_preferences", defaults);
    res.json(created || defaults);
  } catch (err) {
    console.error("[push] preferences get error:", err);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/preferences", async (req: Request, res: Response) => {
  try {
    const userId = await resolveUserId(req);
    if (!userId) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    const allowedFields = [
      "push_enabled",
      "session_reminder_24h",
      "session_reminder_1h",
      "case_status_updates",
      "new_procedures",
      "gcal_auto_sync",
    ] as const;

    const updates: Record<string, any> = { updated_at: new Date().toISOString() };
    for (const field of allowedFields) {
      if (typeof req.body[field] === "boolean") {
        updates[field] = req.body[field];
      }
    }

    const existing = await sbGetOne(
      `notification_preferences?select=id&user_id=eq.${userId}&limit=1`
    );

    if (existing) {
      const updated = await sbUpdate(
        `notification_preferences?user_id=eq.${userId}`,
        updates
      );
      return res.json(updated);
    }

    const officeId = await resolveOfficeId(userId);
    const defaults = {
      user_id: userId,
      push_enabled: true,
      session_reminder_24h: true,
      session_reminder_1h: true,
      case_status_updates: true,
      new_procedures: true,
      gcal_auto_sync: true,
      office_id: officeId,
      ...updates,
    };
    const created = await sbInsert("notification_preferences", defaults);
    res.json(created || defaults);
  } catch (err) {
    console.error("[push] preferences update error:", err);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
