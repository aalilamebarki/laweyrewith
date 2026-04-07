import { Router, Request, Response } from "express";
import { requireAuth } from "../middleware/auth.js";
import { dbSelectOne, dbInsert, dbDelete } from "../lib/neonDb.js";

const router = Router();

router.get("/status", requireAuth, async (req: Request, res: Response) => {
  try {
    const token = await dbSelectOne(
      `SELECT id, calendar_id, connected_at FROM google_calendar_tokens WHERE user_id=$1 LIMIT 1`,
      [req.user!.userId]
    );
    res.json({ connected: !!token, token: token ?? null });
  } catch (err: any) {
    console.error("[gcal/status]", err.message);
    res.status(500).json({ error: "خطأ داخلي" });
  }
});

router.get("/auth", requireAuth, async (_req: Request, res: Response) => {
  res.status(503).json({
    error: "ميزة ربط Google Calendar تحتاج إعداداً إضافياً من المطور (Google OAuth credentials).",
  });
});

router.post("/auth", requireAuth, async (_req: Request, res: Response) => {
  res.status(503).json({
    error: "ميزة ربط Google Calendar تحتاج إعداداً إضافياً من المطور (Google OAuth credentials).",
  });
});

router.post("/sync", requireAuth, async (req: Request, res: Response) => {
  try {
    const token = await dbSelectOne(
      `SELECT id FROM google_calendar_tokens WHERE user_id=$1 LIMIT 1`,
      [req.user!.userId]
    );
    if (!token) {
      return res.status(400).json({ error: "لم يتم ربط Google Calendar بعد." });
    }
    res.status(503).json({
      error: "ميزة المزامنة مع Google Calendar تحتاج إعداداً إضافياً من المطور.",
    });
  } catch (err: any) {
    console.error("[gcal/sync]", err.message);
    res.status(500).json({ error: "خطأ داخلي" });
  }
});

router.delete("/disconnect", requireAuth, async (req: Request, res: Response) => {
  try {
    await dbDelete("google_calendar_tokens", { user_id: req.user!.userId });
    res.json({ success: true });
  } catch (err: any) {
    console.error("[gcal/disconnect]", err.message);
    res.status(500).json({ error: "خطأ داخلي" });
  }
});

export default router;
