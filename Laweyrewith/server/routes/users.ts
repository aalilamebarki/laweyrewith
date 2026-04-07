import { Router, Request, Response } from "express";
import bcrypt from "bcrypt";
import { v4 as uuidv4 } from "uuid";
import { dbSelectOne, dbInsert, dbUpsert } from "../lib/neonDb.js";
import { requireAuth } from "../middleware/auth.js";

const router = Router();

const ALLOWED_INVITE_ROLES = ["partner", "clerk", "content_writer", "trainee", "procedures_clerk", "accountant"];

router.post("/invite", requireAuth, async (req: Request, res: Response) => {
  try {
    const { userId: callerId, officeId: callerOfficeId } = req.user!;

    const roleData = await dbSelectOne(
      "SELECT role FROM user_roles WHERE user_id=$1 LIMIT 1",
      [callerId]
    );

    if (roleData?.role !== "director") {
      return res.status(403).json({ error: "Only directors can invite users" });
    }

    if (!callerOfficeId) {
      return res.status(400).json({ error: "Caller has no office" });
    }

    const { email, password, fullName, role } = req.body;
    if (!email || !password || !fullName || !role) {
      return res.status(400).json({ error: "Missing required fields: email, password, fullName, role" });
    }

    if (!ALLOWED_INVITE_ROLES.includes(role)) {
      return res.status(400).json({ error: `Invalid role: ${role}. Allowed: ${ALLOWED_INVITE_ROLES.join(", ")}` });
    }

    const existing = await dbSelectOne(
      "SELECT id FROM auth_users WHERE email=$1 LIMIT 1",
      [email.toLowerCase().trim()]
    );
    if (existing) {
      return res.status(400).json({ error: "Email already registered" });
    }

    const newUserId = uuidv4();
    const hashedPassword = await bcrypt.hash(password, 12);

    await dbInsert("auth_users", {
      id: newUserId,
      email: email.toLowerCase().trim(),
      hashed_password: hashedPassword,
      full_name: fullName,
    });

    await dbUpsert("profiles", {
      user_id: newUserId,
      full_name: fullName,
      office_id: callerOfficeId,
    }, ["user_id"]);

    await dbUpsert("user_roles", {
      user_id: newUserId,
      role,
      office_id: callerOfficeId,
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
