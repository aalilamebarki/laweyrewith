import { timingSafeEqual } from "node:crypto";

/**
 * Developer key (env DEV_KEY), used by the developer console and to bypass license checks.
 * There is no default: if DEV_KEY is unset or shorter than 16 characters, no key is accepted.
 * Generate one with the "Update server keys (.env)" workflow, which creates it when missing.
 */
export function isDevKey(candidate: unknown): boolean {
  const key = (process.env.DEV_KEY || "").trim();
  if (key.length < 16 || typeof candidate !== "string" || !candidate) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}
