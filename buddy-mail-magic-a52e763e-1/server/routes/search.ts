import { Router } from "express";
import { dbSelect } from "../lib/neonDb.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

function stripArabicDiacritics(text: string): string {
  return text.replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E4\u06E7\u06E8\u06EA-\u06ED]/g, "");
}

const MAX = 5;

router.get("/", requireAuth, async (req, res) => {
  try {
    const { userId, officeId, role } = req.user!;
    if (!officeId) return res.status(403).json({ error: "No office found" });

    const rawQ = (req.query.q as string | undefined)?.trim() ?? "";
    if (rawQ.length < 2) return res.json({ cases: [], clients: [], sessions: [], documents: [] });

    const normalizedQ = stripArabicDiacritics(rawQ);
    const pattern = `%${normalizedQ}%`;

    const isDirectorOrPartner = role === "director" || role === "partner";
    const isClerk = role === "clerk";
    const isTrainee = role === "trainee";
    const isProceduresClerk = role === "procedures_clerk";

    const canSeeCases = isDirectorOrPartner || isClerk || isTrainee;
    const canSeeClients = isDirectorOrPartner || isClerk;
    const canSeeSessions = isDirectorOrPartner || isClerk || isTrainee || isProceduresClerk;
    const canSeeDocs = isDirectorOrPartner || isClerk || isTrainee;

    const [caseRows, clientRows, sessionRows, docRows] = await Promise.all([
      canSeeCases
        ? dbSelect(
            `SELECT id, title, case_number, court, status FROM cases
             WHERE office_id=$1
             ${isTrainee ? "AND assigned_to=$3" : ""}
             AND (title ILIKE $2 OR case_number ILIKE $2 OR court ILIKE $2)
             LIMIT ${MAX}`,
            isTrainee ? [officeId, pattern, userId] : [officeId, pattern]
          )
        : Promise.resolve([]),

      canSeeClients
        ? dbSelect(
            `SELECT id, full_name, phone, email FROM clients
             WHERE office_id=$1
             AND (full_name ILIKE $2 OR phone ILIKE $2 OR email ILIKE $2)
             LIMIT ${MAX}`,
            [officeId, pattern]
          )
        : Promise.resolve([]),

      canSeeSessions
        ? dbSelect(
            `SELECT cs.id, cs.case_id, cs.session_date::text, cs.required_action,
                    c.title AS case_title, c.court AS case_court
             FROM court_sessions cs
             JOIN cases c ON c.id = cs.case_id
             WHERE cs.office_id=$1
             AND (c.title ILIKE $2 OR c.court ILIKE $2 OR cs.required_action ILIKE $2)
             LIMIT ${MAX}`,
            [officeId, pattern]
          )
        : Promise.resolve([]),

      canSeeDocs
        ? dbSelect(
            `SELECT id, title, doc_type, case_id FROM generated_documents
             WHERE office_id=$1
             ${isTrainee ? "AND user_id=$3" : ""}
             AND (title ILIKE $2 OR doc_type ILIKE $2)
             LIMIT ${MAX}`,
            isTrainee ? [officeId, pattern, userId] : [officeId, pattern]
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
