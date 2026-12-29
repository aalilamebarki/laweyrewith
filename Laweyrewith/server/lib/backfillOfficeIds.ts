import { dbQuery } from "./neonDb.js";

/**
 * Records created before office_id was set on insert (clients, court sessions, some cases) have
 * office_id NULL and are invisible to the rest of the office. Fill it from the creator's profile.
 * Idempotent: touches only rows still NULL whose creator belongs to an office.
 */
export async function backfillOfficeIds(): Promise<void> {
  const jobs: Array<[string, string]> = [
    ["clients", "user_id"],
    ["court_sessions", "user_id"],
    ["cases", "assigned_to"],
  ];
  for (const [table, owner] of jobs) {
    try {
      const r = await dbQuery(
        `UPDATE ${table} t SET office_id = p.office_id
         FROM profiles p
         WHERE t.office_id IS NULL AND p.user_id = t.${owner} AND p.office_id IS NOT NULL`,
      );
      if (r.rowCount) console.log(`[backfill] ${table}: office_id set on ${r.rowCount} row(s)`);
    } catch (err: any) {
      console.warn(`[backfill] ${table}:`, err.message);
    }
  }
  // case numbers saved as "year/code/number" → "number/code/year" (the storage format)
  try {
    const r = await dbQuery(
      `UPDATE cases SET case_number = split_part(case_number, '/', 3) || '/' || split_part(case_number, '/', 2) || '/' || split_part(case_number, '/', 1)
       WHERE case_number ~ '^(19|20)[0-9]{2}/[0-9]+/[0-9]+$' AND split_part(case_number, '/', 3) !~ '^(19|20)[0-9]{2}$'`,
    );
    if (r.rowCount) console.log(`[backfill] cases: case_number normalized on ${r.rowCount} row(s)`);
  } catch (err: any) {
    console.warn("[backfill] case_number:", err.message);
  }
}
