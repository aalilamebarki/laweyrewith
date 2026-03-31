/**
 * server/middleware/auth.ts
 *
 * Centralised JWT authentication middleware.
 * Verifies the Bearer token via Supabase Auth, then attaches req.user.
 * DB lookups (profiles, user_roles) use Neon directly.
 */

import type { Request, Response, NextFunction } from 'express';
import { dbSelectOne } from '../lib/neonDb.js';

const SUPABASE_URL  = process.env.VITE_SUPABASE_URL  || process.env.SUPABASE_URL  || '';
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

export interface AuthUser {
  userId:   string;
  officeId: string | null;
  role:     string | null;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const token = authHeader.slice(7);

  try {
    const userRes = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
      headers: {
        Authorization: `Bearer ${token}`,
        apikey: SUPABASE_ANON,
      },
    });

    if (!userRes.ok) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const user = await userRes.json();
    if (!user?.id) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const [profile, roleData] = await Promise.all([
      dbSelectOne(`SELECT office_id FROM profiles WHERE user_id=$1 LIMIT 1`, [user.id]),
      dbSelectOne(`SELECT role FROM user_roles WHERE user_id=$1 LIMIT 1`, [user.id]),
    ]);

    req.user = {
      userId:   user.id,
      officeId: profile?.office_id ?? null,
      role:     roleData?.role ?? null,
    };

    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized' });
  }
}
