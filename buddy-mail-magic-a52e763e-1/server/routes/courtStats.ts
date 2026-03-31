import { Router, Request, Response } from "express";
import { dbSelect } from "../lib/neonDb.js";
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

router.get("/", async (req: Request, res: Response) => {
  const userId = await resolveUserId(req);
  if (!userId) {
    return res.status(401).json({ error: "غير مصرح" });
  }

  try {
    const officeId = await resolveOfficeId(userId);
    if (!officeId) {
      return res.status(403).json({ error: "لم يتم العثور على المكتب" });
    }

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
