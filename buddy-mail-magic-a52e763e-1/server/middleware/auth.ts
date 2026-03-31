/**
 * server/middleware/auth.ts
 *
 * Centralised JWT authentication middleware.
 * Verifies the Bearer token via Supabase Auth, then attaches req.user.
 * DB lookups (profiles, user_roles) use Neon directly.
 */

import type { Request, Response, NextFunction } from "express";
import { dbSelectOne } from "../lib/neonDb.js";

const SUPABASE_URL =
  process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const SUPABASE_ANON =
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  "";

const AUTH_TIMEOUT_MS = 10_000;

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

async function verifySupabaseToken(token: string): Promise<string | null> {
  if (!SUPABASE_URL || !SUPABASE_ANON) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON,
      },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const user = await res.json();
    return user?.id ?? null;
  } catch (err: any) {
    if (err?.name === "AbortError") {
      console.warn("[auth] Supabase token verification timed out");
    }
    return null;
  } finally {
    clearTimeout(timer);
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

  try {
    const userId = await verifySupabaseToken(token);
    if (!userId) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }

    const [profile, roleData] = await Promise.all([
      dbSelectOne(
        `SELECT office_id FROM profiles WHERE user_id=$1 LIMIT 1`,
        [userId]
      ),
      dbSelectOne(
        `SELECT role FROM user_roles WHERE user_id=$1 LIMIT 1`,
        [userId]
      ),
    ]);

    req.user = {
      userId,
      officeId: profile?.office_id ?? null,
      role: roleData?.role ?? null,
    };

    next();
  } catch (err: any) {
    console.error("[auth] requireAuth error:", err.message);
    res.status(401).json({ error: "Unauthorized" });
  }
}
