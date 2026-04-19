import { dbQuery } from "./neonDb.js";
import { CASE_CODE_MAP, getCategoryFromCode, isAppellateLevelCode } from "../../src/lib/court-mapping.js";

/**
 * Seed (idempotent upsert) the canonical CASE_CODE_MAP into the
 * `case_type_codes` table so that web + mobile + server all read from
 * the same source of truth.
 *
 * Runs at server startup. Insert-only: existing rows are NEVER touched, so
 * any admin edits made through the CRUD API survive restarts. To force a
 * refresh, edit through the API or run a dedicated migration.
 */
export async function seedCaseTypeCodes(): Promise<void> {
  const entries = Object.entries(CASE_CODE_MAP);
  if (entries.length === 0) return;

  // Build a single bulk INSERT with parameterized rows for efficiency.
  const valuesParts: string[] = [];
  const params: any[] = [];
  let i = 1;
  for (const [code, labelAr] of entries) {
    const category = getCategoryFromCode(code);
    const level = isAppellateLevelCode(code) ? "استئناف" : "ابتدائية";
    valuesParts.push(`($${i++}, $${i++}, $${i++}, $${i++})`);
    params.push(code, labelAr, category, level);
  }

  // Insert-only: protect admin edits. Existing rows are left untouched.
  const sql = `
    INSERT INTO case_type_codes (code, label_ar, category, level)
    VALUES ${valuesParts.join(",")}
    ON CONFLICT (code) DO NOTHING
  `;

  const { rowCount } = await dbQuery(sql, params);
  console.log(
    `[seedCaseTypeCodes] inserted ${rowCount ?? 0} new code(s); ` +
    `${entries.length - (rowCount ?? 0)} already present`,
  );
}
