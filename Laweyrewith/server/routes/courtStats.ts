import { Router, Request, Response } from "express";
import { dbSelect } from "../lib/neonDb.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

router.get("/", requireAuth, async (req: Request, res: Response) => {
  const { userId, officeId } = req.user!;
  if (!officeId) {
    return res.status(403).json({ error: "لم يتم العثور على المكتب" });
  }

  try {

    const todayStr = new Date().toISOString().split("T")[0];

    const [activeCases, scheduledSessions] = await Promise.all([
      dbSelect(
        "SELECT court FROM cases WHERE status='active' AND office_id=$1",
        [officeId]
      ),
      dbSelect(
        `SELECT cs.case_id, c.court
         FROM court_sessions cs
         JOIN cases c ON c.id = cs.case_id
         WHERE cs.status='scheduled' AND cs.session_date >= $1 AND cs.office_id=$2`,
        [todayStr, officeId]
      ),
    ]);

    const result: Record<string, { cases: number; sessions: number }> = {};

    for (const row of activeCases) {
      if (row.court) {
        if (!result[row.court]) result[row.court] = { cases: 0, sessions: 0 };
        result[row.court].cases++;
      }
    }

    for (const row of scheduledSessions) {
      if (row.court) {
        if (!result[row.court]) result[row.court] = { cases: 0, sessions: 0 };
        result[row.court].sessions++;
      }
    }

    res.json(result);
  } catch (err: any) {
    console.error("[court-stats] Error:", err.message);
    res.status(500).json({ error: "خطأ في جلب الإحصائيات" });
  }
});

export default router;
