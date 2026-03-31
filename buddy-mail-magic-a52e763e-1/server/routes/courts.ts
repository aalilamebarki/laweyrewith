import { Router } from "express";
import { dbSelect } from "../lib/neonDb.js";

const router = Router();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_ANON_KEY || "";

async function verifyUser(authHeader: string | undefined): Promise<{ id: string } | null> {
  if (!authHeader?.startsWith("Bearer ") || !SUPABASE_URL) return null;
  const token = authHeader.slice(7);
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON },
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id ? { id: user.id } : null;
  } catch { return null; }
}

function classifyCourtName(name: string): string {
  if (!name) return "civil";
  if (name.includes("التجاري") || name.includes("تجاري")) return "commercial";
  if (name.includes("الإداري") || name.includes("إداري")) return "administrative";
  return "civil";
}

function classifyCaseType(caseType: string | null, courtName: string | null): string {
  if (caseType) {
    const t = caseType.toLowerCase();
    if (t.includes("تجاري") || t.includes("commercial")) return "commercial";
    if (t.includes("إداري") || t.includes("administrative")) return "administrative";
  }
  if (courtName) return classifyCourtName(courtName);
  return "civil";
}

router.get("/stats", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.json({ stats: [], authenticated: false });

    const uid = user.id;
    const today = new Date().toISOString().slice(0, 10);

    const [cases, sessions] = await Promise.all([
      dbSelect(`SELECT court, case_type, status FROM cases WHERE status='active' AND assigned_to=$1`, [uid]),
      dbSelect(
        `SELECT c.court, c.case_type
         FROM court_sessions cs
         JOIN cases c ON c.id = cs.case_id
         WHERE cs.session_date >= $1 AND cs.user_id = $2`, [today, uid]
      ),
    ]);

    const courtStats: Record<string, { cases: number; sessions: number; caseType: string }> = {};

    for (const c of cases) {
      if (!c.court) continue;
      if (!courtStats[c.court]) courtStats[c.court] = { cases: 0, sessions: 0, caseType: c.case_type || "" };
      courtStats[c.court].cases++;
    }

    for (const s of sessions) {
      const court = s.court;
      if (!court) continue;
      if (!courtStats[court]) courtStats[court] = { cases: 0, sessions: 0, caseType: s.case_type || "" };
      courtStats[court].sessions++;
    }

    const stats = Object.entries(courtStats).map(([court, data]) => ({
      court,
      cases: data.cases,
      sessions: data.sessions,
      caseType: data.caseType,
    }));

    res.json({ stats, authenticated: true });
  } catch (err: any) {
    console.error("[courts/stats]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

router.get("/analytics", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const uid = user.id;

    const [cases, accounting] = await Promise.all([
      dbSelect(`SELECT court, case_type, status, created_at FROM cases WHERE assigned_to=$1`, [uid]),
      dbSelect(
        `SELECT ae.amount_ht, ae.tax_amount, ae.amount_ttc, ae.entry_type, ae.created_at,
                ae.case_id, c.court, c.case_type
         FROM accounting_entries ae
         LEFT JOIN cases c ON c.id = ae.case_id
         WHERE ae.user_id = $1`, [uid]
      ),
    ]);

    const byType: Record<string, number> = { civil: 0, commercial: 0, administrative: 0, other: 0 };
    const byCourt: Record<string, number> = {};
    const byMonth: Record<string, { civil: number; commercial: number; administrative: number }> = {};

    for (const c of cases) {
      const type = classifyCaseType(c.case_type, c.court);
      byType[type] = (byType[type] || 0) + 1;

      if (c.court) {
        byCourt[c.court] = (byCourt[c.court] || 0) + 1;
      }

      if (c.created_at) {
        const month = c.created_at.toISOString?.() ? c.created_at.toISOString().slice(0, 7) : String(c.created_at).slice(0, 7);
        if (!byMonth[month]) byMonth[month] = { civil: 0, commercial: 0, administrative: 0 };
        const m = byMonth[month];
        if (type === "civil") m.civil++;
        else if (type === "commercial") m.commercial++;
        else if (type === "administrative") m.administrative++;
      }
    }

    const financialByType: Record<string, { revenue: number; tax: number; total: number; count: number }> = {};
    for (const a of accounting) {
      const type = classifyCaseType(a.case_type, a.court);
      if (!financialByType[type]) financialByType[type] = { revenue: 0, tax: 0, total: 0, count: 0 };
      financialByType[type].revenue += Number(a.amount_ht) || 0;
      financialByType[type].tax += Number(a.tax_amount) || 0;
      financialByType[type].total += Number(a.amount_ttc) || 0;
      financialByType[type].count++;
    }

    const topCourts = Object.entries(byCourt)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([court, count]) => ({ court, count, type: classifyCourtName(court) }));

    const monthlyTrend = Object.entries(byMonth)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([month, counts]) => ({ month, ...counts }));

    res.json({
      byType,
      topCourts,
      monthlyTrend,
      financialByType,
      totalCases: cases.length,
      activeCases: cases.filter((c: any) => c.status === "active").length,
    });
  } catch (err: any) {
    console.error("[courts/analytics]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

export default router;
