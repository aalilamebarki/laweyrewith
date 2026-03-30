import { sbGetOne } from "./supabaseAdmin.js";

export async function resolveOfficeId(userId: string): Promise<string | null> {
  const row = await sbGetOne(
    `profiles?select=office_id&user_id=eq.${userId}&limit=1`
  );
  return row?.office_id ?? null;
}
