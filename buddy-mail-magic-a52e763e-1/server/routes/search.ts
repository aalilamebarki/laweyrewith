import { Router } from "express";
import { db } from "../db.js";
import {
  cases,
  clients,
  courtSessions,
  generatedDocuments,
  userRoles,
} from "../../shared/schema.js";
import { eq, and, or, ilike, sql } from "drizzle-orm";
import { resolveOfficeId } from "../lib/resolveOffice.js";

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

async function getUserRole(userId: string): Promise<string | null> {
  const rows = await db
    .select({ role: userRoles.role })
    .from(userRoles)
    .where(eq(userRoles.user_id, userId))
    .limit(1);
  return rows[0]?.role ?? null;
}

function stripArabicDiacritics(text: string): string {
  return text.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/g, "");
}

const normalizedIlike = (col: unknown, pattern: string) =>
  sql`regexp_replace(${col}::text, '[\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]', '', 'g') ILIKE ${pattern}`;

const MAX = 5;

router.get("/", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const rawQ = (req.query.q as string | undefined)?.trim() ?? "";
    if (rawQ.length < 2) return res.json({ cases: [], clients: [], sessions: [], documents: [] });

    const normalizedQ = stripArabicDiacritics(rawQ);
    const pattern = `%${normalizedQ}%`;

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const role = await getUserRole(user.id);

    const canSeeCases = ["director", "partner", "clerk", "trainee"].includes(role ?? "");
    const canSeeClients = ["director", "partner", "clerk"].includes(role ?? "");
    const canSeeSessions = ["director", "partner", "clerk", "trainee", "procedures_clerk"].includes(role ?? "");
    const canSeeDocs = ["director", "partner", "clerk", "trainee"].includes(role ?? "");

    const [caseRows, clientRows, sessionRows, docRows] = await Promise.all([
      canSeeCases
        ? db
            .select({ id: cases.id, title: cases.title, case_number: cases.case_number, court: cases.court, status: cases.status })
            .from(cases)
            .where(
              and(
                eq(cases.office_id, officeId),
                or(
                  normalizedIlike(cases.title, pattern),
                  normalizedIlike(cases.case_number, pattern),
                  normalizedIlike(cases.court, pattern)
                )
              )
            )
            .limit(MAX)
        : Promise.resolve([]),

      canSeeClients
        ? db
            .select({ id: clients.id, full_name: clients.full_name, phone: clients.phone, email: clients.email })
            .from(clients)
            .where(
              and(
                eq(clients.office_id, officeId),
                or(
                  normalizedIlike(clients.full_name, pattern),
                  normalizedIlike(clients.phone, pattern),
                  normalizedIlike(clients.email, pattern)
                )
              )
            )
            .limit(MAX)
        : Promise.resolve([]),

      canSeeSessions
        ? db
            .select({
              id: courtSessions.id,
              case_id: courtSessions.case_id,
              session_date: courtSessions.session_date,
              required_action: courtSessions.required_action,
              case_title: cases.title,
              case_court: cases.court,
            })
            .from(courtSessions)
            .innerJoin(cases, eq(courtSessions.case_id, cases.id))
            .where(
              and(
                eq(courtSessions.office_id, officeId),
                or(
                  normalizedIlike(cases.title, pattern),
                  normalizedIlike(cases.court, pattern),
                  normalizedIlike(courtSessions.required_action, pattern)
                )
              )
            )
            .limit(MAX)
        : Promise.resolve([]),

      canSeeDocs
        ? db
            .select({ id: generatedDocuments.id, title: generatedDocuments.title, doc_type: generatedDocuments.doc_type, case_id: generatedDocuments.case_id })
            .from(generatedDocuments)
            .where(
              and(
                eq(generatedDocuments.office_id, officeId),
                or(
                  normalizedIlike(generatedDocuments.title, pattern),
                  normalizedIlike(generatedDocuments.doc_type, pattern)
                )
              )
            )
            .limit(MAX)
        : Promise.resolve([]),
    ]);

    return res.json({
      cases: caseRows,
      clients: clientRows,
      sessions: sessionRows,
      documents: docRows,
    });
  } catch (err: unknown) {
    console.error("[search] error:", (err as Error).message);
    return res.status(500).json({ error: "Internal error" });
  }
});

export default router;
