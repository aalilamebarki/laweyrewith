/**
 * سكريبت ترحيل البيانات من Supabase إلى Neon PostgreSQL (v2)
 *   cd buddy-mail-magic-a52e763e-1 && npx tsx --env-file=.env scripts/migrate-supabase-to-neon.ts
 */

import pg from "pg";

const { Pool } = pg;

const neonPool = new Pool({
  connectionString: process.env.NEON_DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  max: 5,
});

const SUPABASE_URL = "https://kebtjgedbwqrdqdjoqze.supabase.co";
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

// ── Fetch from Supabase ───────────────────────────────────────────
async function fetchAll(table: string): Promise<any[]> {
  const rows: any[] = [];
  let offset = 0;
  const limit = 1000;
  while (true) {
    const url = `${SUPABASE_URL}/rest/v1/${table}?select=*&offset=${offset}&limit=${limit}`;
    const res = await fetch(url, {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${SUPABASE_KEY}`,
        "Content-Type": "application/json",
      },
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`${res.status} — ${body.slice(0, 200)}`);
    }
    const chunk: any[] = await res.json();
    if (chunk.length === 0) break;
    rows.push(...chunk);
    if (chunk.length < limit) break;
    offset += limit;
  }
  return rows;
}

// ── Get columns that exist in Neon for a given table ─────────────
async function getNeonColumns(table: string): Promise<string[]> {
  const r = await neonPool.query(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position`,
    [table]
  );
  return r.rows.map((row: any) => row.column_name);
}

// ── Convert a value for Neon insert ──────────────────────────────
function coerce(val: any, colType: string): any {
  if (val === null || val === undefined) return null;
  // Handle PostgreSQL arrays (text[], integer[], etc.)
  if (colType.includes("[]") || colType.startsWith("ARRAY")) {
    if (Array.isArray(val)) return val; // pg driver handles JS arrays
    if (typeof val === "string") {
      try { return JSON.parse(val); } catch { return val; }
    }
    return val;
  }
  // Handle JSONB
  if (colType === "jsonb" || colType === "json") {
    if (typeof val === "object") return JSON.stringify(val);
    return val;
  }
  return val;
}

// ── Get column types from Neon ────────────────────────────────────
async function getNeonColumnTypes(table: string): Promise<Record<string, string>> {
  const r = await neonPool.query(
    `SELECT column_name, udt_name, data_type
     FROM information_schema.columns
     WHERE table_schema='public' AND table_name=$1`,
    [table]
  );
  const types: Record<string, string> = {};
  for (const row of r.rows as any[]) {
    types[row.column_name] = row.data_type === "ARRAY" ? `${row.udt_name}[]` : row.data_type;
  }
  return types;
}

// ── Disable / enable triggers on a table ─────────────────────────
async function disableTriggers(table: string): Promise<void> {
  try { await neonPool.query(`ALTER TABLE "${table}" DISABLE TRIGGER ALL`); } catch { /* ignore */ }
}
async function enableTriggers(table: string): Promise<void> {
  try { await neonPool.query(`ALTER TABLE "${table}" ENABLE TRIGGER ALL`); } catch { /* ignore */ }
}

// ── Insert rows into Neon (only columns that exist in Neon) ───────
async function insertRows(table: string, rows: any[]): Promise<number> {
  if (rows.length === 0) return 0;

  const neonCols = await getNeonColumns(table);
  const colTypes = await getNeonColumnTypes(table);
  const neonColSet = new Set(neonCols);

  // Filter to columns that exist in both Supabase data AND Neon
  const sourceCols = Object.keys(rows[0]).filter((c) => neonColSet.has(c));
  if (sourceCols.length === 0) return 0;

  const colList = sourceCols.map((c) => `"${c}"`).join(", ");
  const batchSize = 100;
  let inserted = 0;

  await disableTriggers(table);

  try {
    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      const values: any[] = [];
      const placeholders = batch.map((row, rowIdx) => {
        const ph = sourceCols.map((col, colIdx) => {
          const raw = row[col];
          values.push(coerce(raw, colTypes[col] ?? "text"));
          return `$${rowIdx * sourceCols.length + colIdx + 1}`;
        });
        return `(${ph.join(", ")})`;
      });

      await neonPool.query(
        `INSERT INTO "${table}" (${colList}) VALUES ${placeholders.join(", ")} ON CONFLICT DO NOTHING`,
        values
      );
      inserted += batch.length;
    }
  } finally {
    await enableTriggers(table);
  }

  return inserted;
}

// ── Migration plan ────────────────────────────────────────────────
// Tables in dependency order. offices is SKIPPED (not in Supabase).
const PLAN: Array<{ table: string; skip?: boolean }> = [
  { table: "profiles" },
  { table: "user_roles" },
  { table: "courts" },          // 132 rows already → ON CONFLICT DO NOTHING
  { table: "clients" },
  { table: "cases" },
  { table: "court_sessions" },
  { table: "case_procedures" },
  { table: "case_opponents" },
  { table: "mahakim_sync_jobs" },
  { table: "legal_deadlines" },
  { table: "tasks" },
  { table: "task_automation_rules" },
  { table: "task_comments" },
  { table: "notifications" },
  { table: "push_subscriptions" },
  { table: "fee_statements" },
  { table: "fee_statement_items" },
  { table: "fee_statement_cases" },
  { table: "invoices" },
  { table: "accounting_entries" },
  { table: "accounting_counters" },
  { table: "letterheads" },
  { table: "google_calendar_tokens" },
  { table: "generated_documents" },
  { table: "document_attachments" },
  { table: "reference_documents" },
  { table: "legal_documents" },
  { table: "cassation_rulings" },
  { table: "cassation_chunks" },
  { table: "articles" },
  { table: "comments" },
  { table: "article_reactions" },
  { table: "comment_reactions" },
  { table: "newsletter_subscribers" },
  { table: "required_actions" },
  { table: "site_settings" },
];

// ── Main ──────────────────────────────────────────────────────────
async function main() {
  console.log("🚀 بدء ترحيل البيانات من Supabase إلى Neon (v2)...\n");
  console.log("ℹ️  جدول offices غير موجود في Supabase — سيُتخطى\n");

  const summary: { table: string; fetched: number; inserted: number; error?: string }[] = [];

  for (const { table, skip } of PLAN) {
    if (skip) {
      console.log(`⏭  [${table}] متخطى`);
      continue;
    }

    process.stdout.write(`📥 [${table}] جلب... `);
    let rows: any[] = [];
    try {
      rows = await fetchAll(table);
      process.stdout.write(`${rows.length} صف`);
    } catch (err: any) {
      console.log(` ❌ ${err.message.slice(0, 80)}`);
      summary.push({ table, fetched: 0, inserted: 0, error: err.message });
      continue;
    }

    if (rows.length === 0) {
      console.log(" — فارغ");
      summary.push({ table, fetched: 0, inserted: 0 });
      continue;
    }

    process.stdout.write(" → إدراج... ");
    try {
      const n = await insertRows(table, rows);
      console.log(`✅ ${n}`);
      summary.push({ table, fetched: rows.length, inserted: n });
    } catch (err: any) {
      console.log(`❌ ${err.message.slice(0, 120)}`);
      summary.push({ table, fetched: rows.length, inserted: 0, error: err.message });
    }
  }

  // Summary
  console.log("\n═══════════════════════════════════════════");
  console.log("              ملخص الترحيل");
  console.log("═══════════════════════════════════════════");
  let totalFetched = 0, totalInserted = 0;
  for (const s of summary) {
    const status = s.error ? `❌ ${s.error.slice(0, 60)}` : `✅ ${s.inserted}`;
    if (s.fetched > 0 || s.error) {
      console.log(`  ${s.table.padEnd(30)} ${s.fetched} → ${status}`);
      totalFetched += s.fetched;
      totalInserted += s.inserted;
    }
  }
  console.log("───────────────────────────────────────────");
  console.log(`  المجموع: ${totalFetched} مجلوب → ${totalInserted} مُدرج`);
  console.log("═══════════════════════════════════════════\n");

  await neonPool.end();
  console.log("✅ انتهى!");
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
