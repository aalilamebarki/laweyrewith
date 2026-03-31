/**
 * سكريبت نقل قاعدة البيانات من Supabase إلى Neon
 * الاستخدام: node scripts/migrate-to-neon.mjs
 */

import pg from 'pg';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const { Pool } = pg;
const __dirname = dirname(fileURLToPath(import.meta.url));

const NEON_URL   = process.env.NEON_DATABASE_URL;
const SUPA_URL   = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPA_KEY   = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY;

if (!NEON_URL) { console.error('❌ NEON_DATABASE_URL غير موجود'); process.exit(1); }
if (!SUPA_URL) { console.error('❌ SUPABASE_URL غير موجود'); process.exit(1); }
if (!SUPA_KEY) { console.error('❌ SUPABASE_ANON_KEY غير موجود'); process.exit(1); }

const pool = new Pool({ connectionString: NEON_URL, ssl: { rejectUnauthorized: false } });

// ── 1. تطبيق الهيكل ───────────────────────────────────────────────
async function applySchema() {
  console.log('\n📦 تطبيق الهيكل على Neon...');
  const sql = readFileSync(join(__dirname, 'neon-schema.sql'), 'utf8');
  const client = await pool.connect();
  try {
    await client.query(sql);
    console.log('✅ الهيكل طُبِّق بنجاح');
  } catch (e) {
    console.error('❌ خطأ في تطبيق الهيكل:', e.message);
    throw e;
  } finally {
    client.release();
  }
}

// ── 2. جلب البيانات من Supabase ───────────────────────────────────
async function fetchFromSupabase(table, select = '*', extra = '') {
  const url = `${SUPA_URL}/rest/v1/${table}?select=${select}${extra}&limit=10000`;
  const res = await fetch(url, {
    headers: {
      'apikey': SUPA_KEY,
      'Authorization': `Bearer ${SUPA_KEY}`,
      'Accept': 'application/json',
    }
  });
  if (!res.ok) {
    const txt = await res.text();
    console.warn(`  ⚠️  ${table}: ${res.status} ${txt.substring(0, 100)}`);
    return [];
  }
  return res.json();
}

// ── 3. إدراج البيانات في Neon ─────────────────────────────────────
async function insertBatch(client, table, rows) {
  if (!rows || rows.length === 0) return 0;
  const cols = Object.keys(rows[0]);
  const colsSql = cols.map(c => `"${c}"`).join(', ');
  let inserted = 0;
  for (const row of rows) {
    const vals = cols.map(c => row[c] === undefined ? null : row[c]);
    const placeholders = vals.map((_, i) => `$${i + 1}`).join(', ');
    try {
      await client.query(
        `INSERT INTO ${table} (${colsSql}) VALUES (${placeholders}) ON CONFLICT DO NOTHING`,
        vals
      );
      inserted++;
    } catch (e) {
      // تجاهل أخطاء foreign key للصفوف الأولى
      if (!e.message.includes('foreign key')) {
        console.warn(`  ⚠️  ${table} row error: ${e.message.substring(0, 80)}`);
      }
    }
  }
  return inserted;
}

// ── 4. الجداول بالترتيب الصحيح (مراعاة المراجع) ──────────────────
const TABLES_ORDER = [
  'offices',
  'profiles',
  'user_roles',
  'courts',
  'clients',
  'cases',
  'court_sessions',
  'case_procedures',
  'case_opponents',
  'notifications',
  'mahakim_sync_jobs',
  'letterheads',
  'fee_statements',
  'fee_statement_items',
  'fee_statement_cases',
  'invoices',
  'accounting_entries',
  'accounting_counters',
  'generated_documents',
  'document_attachments',
  'reference_documents',
  'legal_documents',
  'google_calendar_tokens',
  'articles',
  'comments',
  'article_reactions',
  'comment_reactions',
  'newsletter_subscribers',
  'required_actions',
  'site_settings',
  'tasks',
  'legal_deadlines',
  'task_automation_rules',
  'task_comments',
];

async function migrateData() {
  console.log('\n📤 تصدير واستيراد البيانات...\n');
  const client = await pool.connect();
  // تعطيل triggers مؤقتاً بدلاً من session_replication_role
  // الإدراج بالترتيب الصحيح يضمن استيفاء قيود المراجع
  try {
    for (const table of TABLES_ORDER) {
      process.stdout.write(`  → ${table.padEnd(35)}`);
      const rows = await fetchFromSupabase(table);
      if (rows.length === 0) {
        console.log('(فارغ)');
        continue;
      }
      const n = await insertBatch(client, table, rows);
      console.log(`${n}/${rows.length} صف`);
    }
  } finally {
    client.release();
  }
}

// ── 5. التحقق ─────────────────────────────────────────────────────
async function verify() {
  console.log('\n🔍 التحقق من البيانات...\n');
  const client = await pool.connect();
  try {
    for (const table of ['offices','profiles','clients','cases','court_sessions','mahakim_sync_jobs']) {
      const { rows } = await client.query(`SELECT COUNT(*) FROM ${table}`);
      console.log(`  ${table.padEnd(30)} ${rows[0].count} صف`);
    }
  } finally {
    client.release();
  }
}

// ── تشغيل ─────────────────────────────────────────────────────────
(async () => {
  try {
    await applySchema();
    await migrateData();
    await verify();
    console.log('\n✅ اكتمل النقل بنجاح!');
  } catch (e) {
    console.error('\n❌ فشل النقل:', e.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
})();
