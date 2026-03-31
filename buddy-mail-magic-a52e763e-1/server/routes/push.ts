import { Router, Request, Response } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete } from "../lib/neonDb.js";
import { getVapidPublicKey } from "../lib/pushService.js";
import { resolveOfficeId } from "../lib/resolveOffice.js";

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";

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

    const existing = await dbSelect(
      "SELECT * FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2",
      [userId, subscription.endpoint]
    );

    if (existing.length > 0) {
      await dbUpdate("push_subscriptions", { id: existing[0].id }, {
        subscription: JSON.stringify(subscription),
        updated_at: new Date().toISOString(),
      });
    } else {
      const officeId = await resolveOfficeId(userId);
      await dbInsert("push_subscriptions", {
        user_id: userId,
        endpoint: subscription.endpoint,
        subscription: JSON.stringify(subscription),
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

    const rows = await dbSelect(
      "SELECT id FROM push_subscriptions WHERE user_id=$1 AND endpoint=$2",
      [userId, endpoint]
    );
    for (const row of rows) {
      await dbDelete("push_subscriptions", { id: row.id });
    }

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

    const row = await dbSelectOne(
      "SELECT * FROM notification_preferences WHERE user_id=$1 LIMIT 1",
      [userId]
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
    const created = await dbInsert("notification_preferences", defaults);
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

    const existing = await dbSelectOne(
      "SELECT id FROM notification_preferences WHERE user_id=$1 LIMIT 1",
      [userId]
    );

    if (existing) {
      const rows = await dbUpdate("notification_preferences", { user_id: userId }, updates);
      return res.json(rows[0] || existing);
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
    const created = await dbInsert("notification_preferences", defaults);
    res.json(created || defaults);
  } catch (err) {
    console.error("[push] preferences update error:", err);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
