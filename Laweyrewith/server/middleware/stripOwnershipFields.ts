import type { Request, Response, NextFunction } from "express";

/**
 * Ownership columns are set by the server from the authenticated user (req.user), never by the client.
 * Many routes spread req.body into dbInsert/dbUpdate, so a body carrying office_id or user_id could move
 * a record (or the user's own profile) into another office. This removes those keys from every write body.
 * Routes that need them (setup, admin, auth, users) are mounted on paths excluded in index.ts.
 */
const OWNERSHIP_FIELDS = ["office_id", "user_id", "hashed_password"];

function strip(value: unknown): void {
  if (Array.isArray(value)) {
    for (const v of value) strip(v);
  } else if (value && typeof value === "object") {
    for (const f of OWNERSHIP_FIELDS) delete (value as Record<string, unknown>)[f];
  }
}

export function stripOwnershipFields(req: Request, _res: Response, next: NextFunction) {
  if (req.method !== "GET" && req.method !== "HEAD" && req.body) strip(req.body);
  next();
}
