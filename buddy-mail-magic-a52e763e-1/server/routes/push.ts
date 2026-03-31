import { Router, Request, Response } from "express";
import { dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete } from "../lib/neonDb.js";
import { getVapidPublicKey } from "../lib/pushService.js";
import { resolveOfficeId } from "../lib/resolveOffice.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.get("/vapid-key", (_req: Request, res: Response) => {
  const key = getVapidPublicKey();
  if (!key) {
    return res.status(503).json({ error: "VAPID keys not configured" });
  }
  res.json({ publicKey: key });
});

router.post("/subscribe", requireAuth, async (req: Request, res: Response) => {
  try {
    const { userId, officeId: userOfficeId } = req.user!;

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
      const officeId = userOfficeId || await resolveOfficeId(userId);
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

router.post("/unsubscribe", requireAuth, async (req: Request, res: Response) => {
  try {
    const { userId } = req.user!;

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

router.get("/preferences", requireAuth, async (req: Request, res: Response) => {
  try {
    const { userId, officeId: userOfficeId } = req.user!;

    const row = await dbSelectOne(
      "SELECT * FROM notification_preferences WHERE user_id=$1 LIMIT 1",
      [userId]
    );

    if (row) {
      return res.json(row);
    }

    const officeId = userOfficeId || await resolveOfficeId(userId);
    const defaults = {
      user_id: userId,
      push_notifications: true,
      session_reminders: true,
      sync_notifications: true,
      office_id: officeId,
    };
    const created = await dbInsert("notification_preferences", defaults);
    res.json(created || defaults);
  } catch (err) {
    console.error("[push] preferences get error:", err);
    res.status(500).json({ error: "Internal error" });
  }
});

router.put("/preferences", requireAuth, async (req: Request, res: Response) => {
  try {
    const { userId, officeId: userOfficeId } = req.user!;

    const allowedFields = [
      "push_notifications",
      "session_reminders",
      "sync_notifications",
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

    const officeId = userOfficeId || await resolveOfficeId(userId);
    const defaults = {
      user_id: userId,
      push_notifications: true,
      session_reminders: true,
      sync_notifications: true,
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
