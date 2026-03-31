import { Router, Request, Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { dbSelectOne, dbUpsert } from "../lib/neonDb.js";

const router = Router();

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const ALLOWED_INVITE_ROLES = ["partner", "clerk", "content_writer", "trainee", "procedures_clerk", "accountant"];

async function getCallerInfo(authHeader: string | undefined) {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);

  if (!supabaseUrl) return null;

  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${token}`, apikey: process.env.VITE_SUPABASE_ANON_KEY || "" },
  });
  if (!res.ok) return null;
  const user = await res.json();
  if (!user?.id) return null;

  const profile = await dbSelectOne(
    `SELECT office_id FROM profiles WHERE user_id=$1 LIMIT 1`, [user.id]
  );
  const roleData = await dbSelectOne(
    `SELECT role FROM user_roles WHERE user_id=$1 LIMIT 1`, [user.id]
  );

  return {
    userId: user.id,
    officeId: profile?.office_id as string | null,
    role: roleData?.role as string | null,
  };
}

router.post("/invite", async (req: Request, res: Response) => {
  try {
    if (!supabaseUrl || !supabaseServiceKey) {
      return res.status(500).json({ error: "Server not configured for admin operations" });
    }

    const caller = await getCallerInfo(req.headers.authorization);
    if (!caller) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    if (caller.role !== "director") {
      return res.status(403).json({ error: "Only directors can invite users" });
    }

    if (!caller.officeId) {
      return res.status(400).json({ error: "Caller has no office" });
    }

    const { email, password, fullName, role } = req.body;
    if (!email || !password || !fullName || !role) {
      return res.status(400).json({ error: "Missing required fields: email, password, fullName, role" });
    }

    if (!ALLOWED_INVITE_ROLES.includes(role)) {
      return res.status(400).json({ error: `Invalid role: ${role}. Allowed: ${ALLOWED_INVITE_ROLES.join(", ")}` });
    }

    const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name: fullName,
        invited_office_id: caller.officeId,
        invited_role: role,
      },
    });

    if (createError) {
      return res.status(400).json({ error: createError.message });
    }

    if (!newUser?.user) {
      return res.status(500).json({ error: "Failed to create user" });
    }

    const newUserId = newUser.user.id;

    await dbUpsert("profiles", {
      user_id: newUserId,
      full_name: fullName,
      office_id: caller.officeId,
    }, ["user_id"]);

    await dbUpsert("user_roles", {
      user_id: newUserId,
      role,
      office_id: caller.officeId,
    }, ["user_id", "role"]);

    return res.json({
      success: true,
      userId: newUserId,
      email,
      role,
    });
  } catch (err) {
    console.error("[users/invite] Error:", err);
    return res.status(500).json({ error: "Internal server error" });
  }
});

export default router;
