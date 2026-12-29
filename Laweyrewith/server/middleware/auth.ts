/**
 * server/middleware/auth.ts
 *
 * JWT authentication middleware — fully custom, no Supabase.
 * Tokens are verified locally using JWT_SECRET.
 */

import type { Request, Response, NextFunction } from "express";
import { verifyToken } from "../lib/jwtUtils.js";
import { dbSelectOne } from "../lib/neonDb.js";

export interface AuthUser {
  userId: string;
  officeId: string | null;
  role: string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith("Bearer ")) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  const token = authHeader.slice(7);
  const decoded = verifyToken(token);

  if (!decoded) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }

  try {
    const [profile, roleData] = await Promise.all([
      dbSelectOne(
        `SELECT office_id FROM profiles WHERE user_id=$1 LIMIT 1`,
        [decoded.userId]
      ),
      dbSelectOne(
        `SELECT role FROM user_roles WHERE user_id=$1 LIMIT 1`,
        [decoded.userId]
      ),
    ]);

    req.user = {
      userId: decoded.userId,
      officeId: profile?.office_id ?? null,
      role: roleData?.role ?? null,
    };

    next();
  } catch (err: any) {
    console.error("[auth] requireAuth error:", err.message);
    res.status(401).json({ error: "Unauthorized" });
  }
}

/** Roles that manage the office (users, licenses, office-wide operations). */
export const MANAGER_ROLES = ["director", "admin"];

/** Requires requireAuth before it: only directors (and the platform admin role) pass. */
export function requireManager(req: Request, res: Response, next: NextFunction): void {
  if (!req.user || !MANAGER_ROLES.includes(req.user.role || "")) {
    res.status(403).json({ error: "Forbidden" });
    return;
  }
  next();
}

/** A case is accessible to the user it is assigned to, and to members of the office it belongs to. */
export async function canAccessCase(user: AuthUser, caseId: string): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/i.test(caseId)) return false;
  const row = await dbSelectOne(
    `SELECT 1 FROM cases WHERE id = $1 AND (assigned_to = $2 OR ($3::uuid IS NOT NULL AND office_id = $3::uuid)) LIMIT 1`,
    [caseId, user.userId, user.officeId],
  );
  return !!row;
}
