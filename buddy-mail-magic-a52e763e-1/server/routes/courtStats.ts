import { Router, Request, Response } from "express";
import { db } from "../db.js";
import { cases, courtSessions } from "../../shared/schema.js";
import { eq, and, gte, sql } from "drizzle-orm";
import { resolveOfficeId } from "../lib/resolveOffice.js";

const SUPABASE_URL = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";

if (!SUPABASE_URL || !SUPABASE_ANON) {
  console.warn("[court-stats] Missing SUPABASE_URL or SUPABASE_ANON_KEY env vars — auth will always fail");
}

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

    const caseCounts = await db
      .select({
        court: cases.court,
        count: sql<number>`count(*)::int`,
      })
      .from(cases)
      .where(
        and(
          eq(cases.status, "active"),
          eq(cases.office_id, officeId)
        )
      )
      .groupBy(cases.court);

    const sessionCounts = await db
      .select({
        court: cases.court,
        count: sql<number>`count(*)::int`,
      })
      .from(courtSessions)
      .innerJoin(cases, eq(courtSessions.case_id, cases.id))
      .where(
        and(
          eq(courtSessions.status, "scheduled"),
          gte(courtSessions.session_date, todayStr),
          eq(courtSessions.office_id, officeId)
        )
      )
      .groupBy(cases.court);

    const result: Record<string, { cases: number; sessions: number }> = {};

    for (const row of caseCounts) {
      if (row.court) {
        result[row.court] = { cases: row.count, sessions: 0 };
      }
    }

    for (const row of sessionCounts) {
      if (row.court) {
        if (!result[row.court]) {
          result[row.court] = { cases: 0, sessions: 0 };
        }
        result[row.court].sessions = row.count;
      }
    }

    res.json(result);
  } catch (err: any) {
    console.error("[court-stats] Error:", err.message);
    res.status(500).json({ error: "خطأ في جلب الإحصائيات" });
  }
});

export default router;
