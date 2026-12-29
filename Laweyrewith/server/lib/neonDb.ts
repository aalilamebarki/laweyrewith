import pg from "pg";

const { Pool } = pg;

const DB_URL = process.env.NEON_DATABASE_URL ?? process.env.DATABASE_URL ?? "";

if (!DB_URL) {
  console.error(
    "[neon] ⚠️  NEON_DATABASE_URL absent des variables d'environnement — " +
    "les routes de base de données retourneront une erreur 503 jusqu'à l'ajout de la variable et le redémarrage du serveur."
  );
}

export const neonPool = DB_URL
  ? new Pool({
      connectionString: DB_URL,
      ssl: { rejectUnauthorized: false },
      max: 20,
      min: 2,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      statement_timeout: 30_000,
      allowExitOnIdle: true,
    })
  : null;

if (neonPool) {
  neonPool.on("error", (err) => {
    console.error("[neon] Erreur pool :", err.message);
  });
}

const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 500;
const RETRYABLE_CODES = new Set([
  "ECONNRESET", "ECONNREFUSED", "ETIMEDOUT",
  "57P01", "57P03", "08006", "08001", "08003", "08004",
]);

function isRetryable(err: any): boolean {
  return (
    RETRYABLE_CODES.has(err?.code) ||
    /connection terminated|Connection terminated|socket hang up/i.test(err?.message ?? "")
  );
}

function assertPool(): pg.Pool {
  if (!neonPool) {
    throw Object.assign(
      new Error("Base de données indisponible — NEON_DATABASE_URL manquant"),
      { code: "DB_UNAVAILABLE" }
    );
  }
  return neonPool;
}

async function queryWithRetry(sql: string, params: any[] = []) {
  const pool = assertPool();
  let lastErr: any;
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await pool.query(sql, params);
    } catch (err: any) {
      lastErr = err;
      if (attempt < MAX_RETRIES && isRetryable(err)) {
        console.warn(`[neon] retry ${attempt + 1}/${MAX_RETRIES}: ${err.message}`);
        await new Promise<void>((r) => setTimeout(r, RETRY_DELAY_MS * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

export async function dbSelect<T = Record<string, any>>(
  sql: string,
  params: any[] = []
): Promise<T[]> {
  const { rows } = await queryWithRetry(sql, params);
  return rows as T[];
}

export async function dbSelectOne<T = Record<string, any>>(
  sql: string,
  params: any[] = []
): Promise<T | null> {
  const rows = await dbSelect<T>(sql, params);
  return rows[0] ?? null;
}

/**
 * Column names in dbInsert/dbUpdate/dbUpsert/dbDelete come from object keys, often from request bodies.
 * They are inserted into SQL as identifiers, so anything but a plain identifier is rejected.
 */
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
function assertIdentifiers(keys: string[]): void {
  for (const k of keys) {
    if (!IDENTIFIER.test(k)) {
      const err: any = new Error(`Invalid column name`);
      err.status = 400;
      throw err;
    }
  }
}

export async function dbInsert<T = Record<string, any>>(
  table: string,
  data: Record<string, any>
): Promise<T | null> {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  if (keys.length === 0) return null;
  assertIdentifiers(keys);
  const cols = keys.map((k) => `"${k}"`).join(", ");
  const vals = keys.map((_, i) => `$${i + 1}`).join(", ");
  const values = keys.map((k) => data[k]);
  const { rows } = await queryWithRetry(
    `INSERT INTO ${table} (${cols}) VALUES (${vals}) RETURNING *`,
    values
  );
  return (rows[0] as T) ?? null;
}

export async function dbUpdate<T = Record<string, any>>(
  table: string,
  where: Record<string, any>,
  data: Record<string, any>
): Promise<T[]> {
  const dataKeys = Object.keys(data).filter((k) => data[k] !== undefined);
  if (dataKeys.length === 0) return [];
  assertIdentifiers([...dataKeys, ...Object.keys(where)]);
  let idx = 1;
  const setClauses = dataKeys.map((k) => `"${k}" = $${idx++}`).join(", ");
  const setValues = dataKeys.map((k) => data[k]);
  const whereKeys = Object.keys(where);
  const whereClauses = whereKeys.map((k) => `"${k}" = $${idx++}`).join(" AND ");
  const whereValues = whereKeys.map((k) => where[k]);
  const { rows } = await queryWithRetry(
    `UPDATE ${table} SET ${setClauses} WHERE ${whereClauses} RETURNING *`,
    [...setValues, ...whereValues]
  );
  return rows as T[];
}

export async function dbDelete(
  table: string,
  where: Record<string, any>
): Promise<number> {
  const keys = Object.keys(where);
  assertIdentifiers(keys);
  let idx = 1;
  const whereClauses = keys.map((k) => `"${k}" = $${idx++}`).join(" AND ");
  const values = keys.map((k) => where[k]);
  const { rowCount } = await queryWithRetry(
    `DELETE FROM ${table} WHERE ${whereClauses}`,
    values
  );
  return rowCount ?? 0;
}

export async function dbUpsert<T = Record<string, any>>(
  table: string,
  data: Record<string, any>,
  conflictCols: string[]
): Promise<T | null> {
  const keys = Object.keys(data).filter((k) => data[k] !== undefined);
  if (keys.length === 0) return null;
  assertIdentifiers(keys);
  const cols = keys.map((k) => `"${k}"`).join(", ");
  const vals = keys.map((_, i) => `$${i + 1}`).join(", ");
  const values = keys.map((k) => data[k]);
  assertIdentifiers(conflictCols);
  const conflict = conflictCols.map((c) => `"${c}"`).join(", ");
  const updateClauses = keys
    .filter((k) => !conflictCols.includes(k))
    .map((k) => `"${k}" = EXCLUDED."${k}"`)
    .join(", ");
  const onConflict = updateClauses
    ? `ON CONFLICT (${conflict}) DO UPDATE SET ${updateClauses}`
    : `ON CONFLICT (${conflict}) DO NOTHING`;
  const { rows } = await queryWithRetry(
    `INSERT INTO ${table} (${cols}) VALUES (${vals}) ${onConflict} RETURNING *`,
    values
  );
  return (rows[0] as T) ?? null;
}

export async function dbTransaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>
): Promise<T> {
  const pool = assertPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function dbQuery(sql: string, params: any[] = []) {
  return queryWithRetry(sql, params);
}

export function isDbAvailable(): boolean {
  return neonPool !== null;
}

export async function shutdownPool(): Promise<void> {
  if (!neonPool) return;
  try {
    await neonPool.end();
    console.log("[neon] pool closed gracefully");
  } catch (err: any) {
    console.error("[neon] pool close error:", err.message);
  }
}
