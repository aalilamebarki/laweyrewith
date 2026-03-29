/**
 * server/middleware/auth.ts
 *
 * Centralised JWT authentication middleware.
 * Verifies the Bearer token via Supabase, then attaches req.user to the request.
 *
 * Usage:
 *   import { requireAuth } from '../middleware/auth.js';
 *   router.post('/', requireAuth, handler);
 */

import type { Request, Response, NextFunction } from 'express';
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL  = process.env.VITE_SUPABASE_URL  || process.env.SUPABASE_URL  || '';
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';

export interface AuthUser {
  userId:   string;
  officeId: string | null;
  role:     string | null;
}

// Augment Express request type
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
    const client = createClient(SUPABASE_URL, SUPABASE_ANON, {
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const { data: { user }, error } = await client.auth.getUser(token);
    if (error || !user) {
      res.status(401).json({ error: 'Unauthorized' });
      return;
    }

    const [profileRes, roleRes] = await Promise.all([
      client.from('profiles').select('office_id').eq('user_id', user.id).limit(1).maybeSingle(),
      client.from('user_roles').select('role').eq('user_id', user.id).limit(1).maybeSingle(),
    ]);

    req.user = {
      userId:   user.id,
      officeId: profileRes.data?.office_id ?? null,
      role:     roleRes.data?.role ?? null,
    };

    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized' });
  }
}
