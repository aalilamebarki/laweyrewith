/**
 * اتصال مباشر بـ Neon PostgreSQL
 * يستبدل Supabase REST API — لا RLS، لا مشاكل jwt
 */
import pg from "pg";

const { Pool } = pg;

if (!process.env.NEON_DATABASE_URL) {
  throw new Error("NEON_DATABASE_URL غير موجود في متغيرات البيئة");
}

export const neonPool = new Pool({
  connectionString: process.env.NEON_DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 10,
  idleTimeoutMillis: 60000,
  connectionTimeoutMillis: 15000,
});

neonPool.on("error", (err) => {
  console.error("[neon] خطأ في pool:", err.message);
});

// ── helpers ─────────────────────────────────────────────────────────

/** SELECT — يُرجع مصفوفة */
export async function dbSelect<T = Record<string, any>>(
  sql: string,
  params: any[] = []
): Promise<T[]> {
  const { rows } = await neonPool.query(sql, params);
  return rows as T[];
}

/** SELECT أول صف — يُرجع null إذا لم يوجد */
export async function dbSelectOne<T = Record<string, any>>(
  sql: string,
  params: any[] = []
): Promise<T | null> {
  const rows = await dbSelect<T>(sql, params);
  return rows[0] ?? null;
}

/** INSERT مع RETURNING * — يُرجع الصف المُدرج */
export async function dbInsert<T = Record<string, any>>(
  table: string,
  data: Record<string, any>
): Promise<T | null> {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  if (keys.length === 0) return null;
  const cols = keys.map((k) => `"${k}"`).join(", ");
  const vals = keys.map((_, i) => `$${i + 1}`).join(", ");
  const values = keys.map((k) => data[k]);
  const { rows } = await neonPool.query(
    `INSERT INTO ${table} (${cols}) VALUES (${vals}) RETURNING *`,
    values
  );
  return (rows[0] as T) ?? null;
}

/** UPDATE مع RETURNING * */
export async function dbUpdate<T = Record<string, any>>(
  table: string,
  where: Record<string, any>,
  data: Record<string, any>
): Promise<T[]> {
  const dataKeys = Object.keys(data).filter((k) => data[k] !== undefined);
  if (dataKeys.length === 0) return [];
  let idx = 1;
  const setClauses = dataKeys.map((k) => `"${k}" = $${idx++}`).join(", ");
  const setValues = dataKeys.map((k) => data[k]);
  const whereKeys = Object.keys(where);
  const whereClauses = whereKeys.map((k) => `"${k}" = $${idx++}`).join(" AND ");
  const whereValues = whereKeys.map((k) => where[k]);
  const { rows } = await neonPool.query(
    `UPDATE ${table} SET ${setClauses} WHERE ${whereClauses} RETURNING *`,
    [...setValues, ...whereValues]
  );
  return rows as T[];
}

/** DELETE */
export async function dbDelete(
  table: string,
  where: Record<string, any>
): Promise<number> {
  const keys = Object.keys(where);
  let idx = 1;
  const whereClauses = keys.map((k) => `"${k}" = $${idx++}`).join(" AND ");
  const values = keys.map((k) => where[k]);
  const { rowCount } = await neonPool.query(
    `DELETE FROM ${table} WHERE ${whereClauses}`,
    values
  );
  return rowCount ?? 0;
}

/** UPSERT بمفتاح conflict */
export async function dbUpsert<T = Record<string, any>>(
  table: string,
  data: Record<string, any>,
  conflictCols: string[]
): Promise<T | null> {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  if (keys.length === 0) return null;
  const cols = keys.map((k) => `"${k}"`).join(", ");
  const vals = keys.map((_, i) => `$${i + 1}`).join(", ");
  const values = keys.map((k) => data[k]);
  const conflict = conflictCols.map((c) => `"${c}"`).join(", ");
  const updateClauses = keys
    .filter((k) => !conflictCols.includes(k))
    .map((k) => `"${k}" = EXCLUDED."${k}"`)
    .join(", ");
  const onConflict = updateClauses
    ? `ON CONFLICT (${conflict}) DO UPDATE SET ${updateClauses}`
    : `ON CONFLICT (${conflict}) DO NOTHING`;
  const { rows } = await neonPool.query(
    `INSERT INTO ${table} (${cols}) VALUES (${vals}) ${onConflict} RETURNING *`,
    values
  );
  return (rows[0] as T) ?? null;
}

/** تشغيل query مُخصص */
export async function dbQuery(sql: string, params: any[] = []) {
  return neonPool.query(sql, params);
}
