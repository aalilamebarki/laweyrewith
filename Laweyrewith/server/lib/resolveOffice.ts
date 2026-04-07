import { dbSelectOne } from "./neonDb.js";

export async function resolveOfficeId(userId: string): Promise<string | null> {
  const row = await dbSelectOne(
    "SELECT office_id FROM profiles WHERE user_id=$1 LIMIT 1",
    [userId]
  );
  return row?.office_id ?? null;
}
