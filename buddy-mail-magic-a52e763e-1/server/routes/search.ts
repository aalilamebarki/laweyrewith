import { Router } from "express";
import { sbGet } from "../lib/supabaseAdmin.js";
import { resolveOfficeId } from "../lib/resolveOffice.js";

const router = Router();

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";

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

async function getUserRoleForOffice(userId: string, officeId: string): Promise<string | null> {
  const rows = await sbGet(
    `user_roles?select=role&user_id=eq.${userId}&office_id=eq.${officeId}&limit=1`
  );
  return rows[0]?.role ?? null;
}

function stripArabicDiacritics(text: string): string {
  return text.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/g, "");
}

const MAX = 5;

router.get("/", async (req, res) => {
  try {
    const user = await verifyUser(req.headers.authorization);
    if (!user) return res.status(401).json({ error: "Unauthorized" });

    const rawQ = (req.query.q as string | undefined)?.trim() ?? "";
    if (rawQ.length < 2) return res.json({ cases: [], clients: [], sessions: [], documents: [] });

    const normalizedQ = stripArabicDiacritics(rawQ);
    const pattern = `%${normalizedQ}%`;
    const encodedPattern = encodeURIComponent(pattern);

    const officeId = await resolveOfficeId(user.id);
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const role = await getUserRoleForOffice(user.id, officeId);

    const isDirectorOrPartner = role === "director" || role === "partner";
    const isClerk = role === "clerk";
    const isTrainee = role === "trainee";
    const isProceduresClerk = role === "procedures_clerk";

    const canSeeCases = isDirectorOrPartner || isClerk || isTrainee;
    const canSeeClients = isDirectorOrPartner || isClerk;
    const canSeeSessions = isDirectorOrPartner || isClerk || isTrainee || isProceduresClerk;
    const canSeeDocs = isDirectorOrPartner || isClerk || isTrainee;

    const traineeFilter = isTrainee ? `&assigned_to=eq.${user.id}` : "";
    const traineeDocFilter = isTrainee ? `&user_id=eq.${user.id}` : "";

    const [caseRows, clientRows, sessionRows, docRows] = await Promise.all([
      canSeeCases
        ? sbGet(
            `cases?select=id,title,case_number,court,status&office_id=eq.${officeId}${traineeFilter}&or=(title.ilike.${encodedPattern},case_number.ilike.${encodedPattern},court.ilike.${encodedPattern})&limit=${MAX}`
          )
        : Promise.resolve([]),

      canSeeClients
        ? sbGet(
            `clients?select=id,full_name,phone,email&office_id=eq.${officeId}&or=(full_name.ilike.${encodedPattern},phone.ilike.${encodedPattern},email.ilike.${encodedPattern})&limit=${MAX}`
          )
        : Promise.resolve([]),

      canSeeSessions
        ? sbGet(
            `court_sessions?select=id,case_id,session_date,required_action,cases(title,court)&office_id=eq.${officeId}&or=(cases.title.ilike.${encodedPattern},cases.court.ilike.${encodedPattern},required_action.ilike.${encodedPattern})&limit=${MAX}`
          ).then(rows => rows.map((r: any) => ({
            id: r.id,
            case_id: r.case_id,
            session_date: r.session_date,
            required_action: r.required_action,
            case_title: r.cases?.title,
            case_court: r.cases?.court,
          })))
        : Promise.resolve([]),

      canSeeDocs
        ? sbGet(
            `generated_documents?select=id,title,doc_type,case_id&office_id=eq.${officeId}${traineeDocFilter}&or=(title.ilike.${encodedPattern},doc_type.ilike.${encodedPattern})&limit=${MAX}`
          )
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
