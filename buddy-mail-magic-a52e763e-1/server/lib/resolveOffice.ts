import { db } from "../db.js";
import { profiles } from "../../shared/schema.js";
import { eq } from "drizzle-orm";

export async function resolveOfficeId(userId: string): Promise<string | null> {
  const rows = await db
    .select({ office_id: profiles.office_id })
    .from(profiles)
    .where(eq(profiles.user_id, userId))
    .limit(1);

  return rows[0]?.office_id ?? null;
}
