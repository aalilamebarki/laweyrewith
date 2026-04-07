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
