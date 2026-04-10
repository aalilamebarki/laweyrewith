import { Router, Request, Response } from "express";
import bcrypt from "bcrypt";
import crypto from "crypto";
import { dbSelectOne, dbInsert, dbUpdate, dbUpsert, dbQuery } from "../lib/neonDb.js";
import { signToken, verifyToken } from "../lib/jwtUtils.js";

const router = Router();

const SALT_ROUNDS = 10;
const ALLOWED_INVITE_ROLES = ["partner", "clerk", "content_writer", "trainee", "procedures_clerk", "accountant"];

// POST /api/auth/login
router.post("/login", async (req: Request, res: Response) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "L'email et le mot de passe sont requis" });
  }

  try {
    const user = await dbSelectOne<any>(
      `SELECT id, email, hashed_password, full_name FROM auth_users WHERE email=$1 LIMIT 1`,
      [email.toLowerCase().trim()]
    );

    if (!user) {
      return res.status(401).json({ error: "Email ou mot de passe incorrect" });
    }

    const valid = await bcrypt.compare(password, user.hashed_password);
    if (!valid) {
      return res.status(401).json({ error: "Email ou mot de passe incorrect" });
    }

    const token = signToken({ userId: user.id, email: user.email });
    return res.json({
      token,
      user: { id: user.id, email: user.email, full_name: user.full_name },
    });
  } catch (err: any) {
    console.error("[auth/login]", err.message);
    return res.status(500).json({ error: "Erreur interne du serveur" });
  }
});

// POST /api/auth/register
router.post("/register", async (req: Request, res: Response) => {
  const { email, password, fullName } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "L'email et le mot de passe sont requis" });
  }

  try {
    const existing = await dbSelectOne(
      `SELECT id FROM auth_users WHERE email=$1 LIMIT 1`,
      [email.toLowerCase().trim()]
    );
    if (existing) {
      return res.status(409).json({ error: "Cet email est déjà utilisé" });
    }

    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    const user = await dbInsert<any>("auth_users", {
      email: email.toLowerCase().trim(),
      hashed_password: hashed,
      full_name: fullName || null,
    });

    if (!user) {
      return res.status(500).json({ error: "Échec de la création du compte" });
    }

    await dbInsert("profiles", {
      user_id: user.id,
      full_name: fullName || "",
      office_id: null,
    });

    const token = signToken({ userId: user.id, email: user.email });
    return res.json({
      token,
      user: { id: user.id, email: user.email, full_name: user.full_name },
    });
  } catch (err: any) {
    console.error("[auth/register]", err.message);
    return res.status(500).json({ error: "Erreur interne du serveur" });
  }
});

// POST /api/auth/logout (client-side — just acknowledge)
router.post("/logout", (_req: Request, res: Response) => {
  return res.json({ success: true });
});

// POST /api/auth/forgot-password
router.post("/forgot-password", async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email) {
    return res.status(400).json({ error: "L'email est requis" });
  }

  try {
    const user = await dbSelectOne<any>(
      `SELECT id FROM auth_users WHERE email=$1 LIMIT 1`,
      [email.toLowerCase().trim()]
    );

    if (user) {
      const resetToken = crypto.randomBytes(32).toString("hex");
      const expires = new Date(Date.now() + 3600 * 1000);
      await dbUpdate(
        "auth_users",
        { id: user.id },
        { reset_token: resetToken, reset_token_expires: expires }
      );
      console.log(`[auth] Token de réinitialisation pour ${email} : ${resetToken}`);
    }

    return res.json({
      success: true,
      message: "Si cet email est enregistré, vous recevrez un message de réinitialisation du mot de passe",
    });
  } catch (err: any) {
    console.error("[auth/forgot-password]", err.message);
    return res.status(500).json({ error: "Erreur interne du serveur" });
  }
});

// POST /api/auth/reset-password (via token from forgot-password)
router.post("/reset-password", async (req: Request, res: Response) => {
  const { token, password } = req.body;
  if (!token || !password) {
    return res.status(400).json({ error: "Le token et le mot de passe sont requis" });
  }

  try {
    const user = await dbSelectOne<any>(
      `SELECT id FROM auth_users WHERE reset_token=$1 AND reset_token_expires > NOW() LIMIT 1`,
      [token]
    );
    if (!user) {
      return res.status(400).json({ error: "Token invalide ou expiré" });
    }

    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    await dbUpdate(
      "auth_users",
      { id: user.id },
      { hashed_password: hashed, reset_token: null, reset_token_expires: null }
    );

    return res.json({ success: true });
  } catch (err: any) {
    console.error("[auth/reset-password]", err.message);
    return res.status(500).json({ error: "Erreur interne du serveur" });
  }
});

// POST /api/auth/update-profile (requires Bearer token)
router.post("/update-profile", async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Non autorisé" });
  }
  const token = authHeader.slice(7);
  try {
    const payload = verifyToken(token) as any;
    if (!payload?.userId) return res.status(401).json({ error: "Token invalide" });

    const { full_name } = req.body;
    if (!full_name) return res.status(400).json({ error: "Le nom est requis" });

    await dbUpdate("auth_users", { id: payload.userId }, { full_name });

    return res.json({ success: true, message: "Profil mis à jour" });
  } catch (err: any) {
    console.error("[auth/update-profile]", err.message);
    return res.status(500).json({ error: "Erreur interne" });
  }
});

// POST /api/auth/update-password (requires Bearer token)
router.post("/update-password", async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Non autorisé" });
  }

  const decoded = verifyToken(authHeader.slice(7));
  if (!decoded) {
    return res.status(401).json({ error: "Non autorisé" });
  }

  const { password } = req.body;
  if (!password) {
    return res.status(400).json({ error: "Le mot de passe est requis" });
  }

  try {
    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    await dbUpdate("auth_users", { id: decoded.userId }, { hashed_password: hashed });
    return res.json({ success: true });
  } catch (err: any) {
    console.error("[auth/update-password]", err.message);
    return res.status(500).json({ error: "Erreur interne du serveur" });
  }
});

// PUT /api/auth/update-profile (alias for POST)
router.put("/update-profile", async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Non autorisé" });
  }
  const token = authHeader.slice(7);
  try {
    const payload = verifyToken(token) as any;
    if (!payload?.userId) return res.status(401).json({ error: "Token invalide" });

    const { full_name } = req.body;
    if (!full_name) return res.status(400).json({ error: "Le nom est requis" });

    await dbUpdate("auth_users", { id: payload.userId }, { full_name });

    return res.json({ success: true, message: "Profil mis à jour" });
  } catch (err: any) {
    console.error("[auth/update-profile]", err.message);
    return res.status(500).json({ error: "Erreur interne" });
  }
});

// PUT /api/auth/update-password (alias for POST)
router.put("/update-password", async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Non autorisé" });
  }

  const decoded = verifyToken(authHeader.slice(7));
  if (!decoded) {
    return res.status(401).json({ error: "Non autorisé" });
  }

  const { password } = req.body;
  if (!password) {
    return res.status(400).json({ error: "Le mot de passe est requis" });
  }

  try {
    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    await dbUpdate("auth_users", { id: decoded.userId }, { hashed_password: hashed });
    return res.json({ success: true });
  } catch (err: any) {
    console.error("[auth/update-password]", err.message);
    return res.status(500).json({ error: "Erreur interne du serveur" });
  }
});

// GET /api/auth/me
router.get("/me", async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Non autorisé" });
  }

  const decoded = verifyToken(authHeader.slice(7));
  if (!decoded) {
    return res.status(401).json({ error: "Non autorisé" });
  }

  try {
    const user = await dbSelectOne<any>(
      `SELECT id, email, full_name FROM auth_users WHERE id=$1 LIMIT 1`,
      [decoded.userId]
    );
    return res.json(user || { id: decoded.userId, email: decoded.email });
  } catch (err: any) {
    console.error("[auth/me]", err.message);
    return res.status(500).json({ error: "Erreur interne du serveur" });
  }
});

// POST /api/auth/invite — director invites a new team member (replaces Supabase Admin SDK)
router.post("/invite", async (req: Request, res: Response) => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Non autorisé" });
  }

  const decoded = verifyToken(authHeader.slice(7));
  if (!decoded) {
    return res.status(401).json({ error: "Non autorisé" });
  }

  try {
    const callerRole = await dbSelectOne<any>(
      `SELECT role FROM user_roles WHERE user_id=$1 LIMIT 1`,
      [decoded.userId]
    );
    if (callerRole?.role !== "director") {
      return res.status(403).json({ error: "Seul le directeur peut inviter des utilisateurs" });
    }

    const callerProfile = await dbSelectOne<any>(
      `SELECT office_id FROM profiles WHERE user_id=$1 LIMIT 1`,
      [decoded.userId]
    );
    if (!callerProfile?.office_id) {
      return res.status(400).json({ error: "L'appelant n'a pas de cabinet défini" });
    }

    const { email, password, fullName, role } = req.body;
    if (!email || !password || !fullName || !role) {
      return res.status(400).json({ error: "Champs requis : email, password, fullName, role" });
    }
    if (!ALLOWED_INVITE_ROLES.includes(role)) {
      return res.status(400).json({ error: `Rôle invalide. Autorisés : ${ALLOWED_INVITE_ROLES.join(", ")}` });
    }

    const existing = await dbSelectOne(
      `SELECT id FROM auth_users WHERE email=$1 LIMIT 1`,
      [email.toLowerCase().trim()]
    );
    if (existing) {
      return res.status(409).json({ error: "Cet email est déjà utilisé" });
    }

    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    const newUser = await dbInsert<any>("auth_users", {
      email: email.toLowerCase().trim(),
      hashed_password: hashed,
      full_name: fullName,
    });

    if (!newUser) {
      return res.status(500).json({ error: "Échec de la création de l'utilisateur" });
    }

    await dbUpsert("profiles", {
      user_id: newUser.id,
      full_name: fullName,
      office_id: callerProfile.office_id,
    }, ["user_id"]);

    await dbUpsert("user_roles", {
      user_id: newUser.id,
      role,
      office_id: callerProfile.office_id,
    }, ["user_id", "role"]);

    return res.json({ success: true, userId: newUser.id, email, role });
  } catch (err: any) {
    console.error("[auth/invite]", err.message);
    return res.status(500).json({ error: "Erreur interne du serveur" });
  }
});

// POST /api/auth/admin-create-user — for migrating existing Supabase users
// Protected by X-Admin-Key header matching ADMIN_SEED_KEY env var
router.post("/admin-create-user", async (req: Request, res: Response) => {
  const adminKey = req.headers["x-admin-key"];
  const expectedKey = process.env.ADMIN_SEED_KEY;

  if (!expectedKey || adminKey !== expectedKey) {
    return res.status(403).json({ error: "Forbidden" });
  }

  const { email, password, fullName, userId } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "L'email et le mot de passe sont requis" });
  }

  try {
    const hashed = await bcrypt.hash(password, SALT_ROUNDS);
    const id = userId || crypto.randomUUID();

    const result = await dbQuery(
      `INSERT INTO auth_users (id, email, hashed_password, full_name)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE SET hashed_password=$3, full_name=COALESCE($4, auth_users.full_name)
       RETURNING id, email, full_name`,
      [id, email.toLowerCase().trim(), hashed, fullName || null]
    );

    const newUser = result.rows[0];
    const token = signToken({ userId: newUser.id, email: newUser.email });

    return res.json({ success: true, userId: newUser.id, token });
  } catch (err: any) {
    console.error("[auth/admin-create-user]", err.message);
    return res.status(500).json({ error: "Erreur interne du serveur" });
  }
});

export default router;
