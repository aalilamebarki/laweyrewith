import { Router } from "express";

const router = Router();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_ANON_KEY || "";

function getServiceKey() {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON;
}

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

async function supabaseQuery(path: string, token?: string) {
  const key = token || getServiceKey();
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: SUPABASE_ANON,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
  });
  if (!res.ok) return [];
  return res.json();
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
      supabaseQuery(
        `cases?select=court,case_type,status&status=eq.active&or=(assigned_to.eq.${uid},assigned_to.is.null)`,
        req.headers.authorization?.slice(7)
      ),
      supabaseQuery(
        `court_sessions?select=cases(court,case_type)&session_date=gte.${today}&or=(user_id.eq.${uid},user_id.is.null)`,
        req.headers.authorization?.slice(7)
      ),
    ]);

    const courtStats: Record<string, { cases: number; sessions: number; caseType: string }> = {};

    for (const c of cases) {
      if (!c.court) continue;
      if (!courtStats[c.court]) courtStats[c.court] = { cases: 0, sessions: 0, caseType: c.case_type || "" };
      courtStats[c.court].cases++;
    }

    for (const s of sessions) {
      const court = s.cases?.court;
      if (!court) continue;
      if (!courtStats[court]) courtStats[court] = { cases: 0, sessions: 0, caseType: s.cases?.case_type || "" };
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
    const token = req.headers.authorization?.slice(7);

    const [cases, accounting] = await Promise.all([
      supabaseQuery(
        `cases?select=court,case_type,status,created_at&or=(assigned_to.eq.${uid},assigned_to.is.null)`,
        token
      ),
      supabaseQuery(
        `accounting_entries?select=amount_ht,tax_amount,amount_ttc,entry_type,created_at,case_id,cases(court,case_type)&user_id=eq.${uid}`,
        token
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
        const month = c.created_at.slice(0, 7);
        if (!byMonth[month]) byMonth[month] = { civil: 0, commercial: 0, administrative: 0 };
        const m = byMonth[month];
        if (type === "civil") m.civil++;
        else if (type === "commercial") m.commercial++;
        else if (type === "administrative") m.administrative++;
      }
    }

    const financialByType: Record<string, { revenue: number; tax: number; total: number; count: number }> = {};
    for (const a of accounting) {
      const courtName = a.cases?.court || "";
      const caseType = a.cases?.case_type || "";
      const type = classifyCaseType(caseType, courtName);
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
