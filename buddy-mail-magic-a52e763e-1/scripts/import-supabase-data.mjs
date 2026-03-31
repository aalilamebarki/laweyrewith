#!/usr/bin/env node
/**
 * استيراد بيانات Supabase إلى Neon
 * يقرأ ملف 02_data.sql ويستورد جميع البيانات مع تجاهل التعارضات
 */
import { readFileSync } from 'fs';
import pg from 'pg';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));

const NEON_URL = process.env.NEON_DATABASE_URL;
if (!NEON_URL) {
  console.error('❌ NEON_DATABASE_URL غير موجود في .env');
  process.exit(1);
}

const DATA_FILE = join(__dirname, '../../attached_assets/02_data_1774993432900.sql');

const client = new pg.Client({
  connectionString: NEON_URL,
  ssl: { rejectUnauthorized: false }
});

function extractInsertStatements(sql) {
  const lines = sql.split('\n');
  const statements = [];
  let current = [];
  let inInsert = false;

  for (const line of lines) {
    const trimmed = line.trim();

    // تجاهل السطر الأول \restrict وغيره من psql commands
    if (trimmed.startsWith('\\') || trimmed.startsWith('--') || trimmed === '') {
      if (inInsert && current.length > 0) {
        // لا نوقف الـ INSERT من أجل التعليقات
      }
      continue;
    }

    // تجاهل SET statements
    if (trimmed.startsWith('SET ') || trimmed.startsWith('SELECT pg_catalog')) {
      continue;
    }

    if (trimmed.toUpperCase().startsWith('INSERT INTO')) {
      inInsert = true;
      current = [line];
    } else if (inInsert) {
      current.push(line);
    }

    if (inInsert && trimmed.endsWith(';')) {
      statements.push(current.join('\n'));
      current = [];
      inInsert = false;
    }
  }

  return statements;
}

async function main() {
  console.log('🔌 الاتصال بـ Neon...');
  await client.connect();
  console.log('✅ متصل!\n');

  console.log(`📖 قراءة ملف البيانات...`);
  const sql = readFileSync(DATA_FILE, 'utf-8');
  console.log(`   حجم الملف: ${(sql.length / 1024 / 1024).toFixed(2)} MB`);

  const statements = extractInsertStatements(sql);
  console.log(`   عدد أوامر INSERT: ${statements.length}\n`);

  let success = 0;
  let skipped = 0;
  let errors = 0;
  const errorLog = [];

  console.log('⏳ بدء الاستيراد...\n');

  for (let i = 0; i < statements.length; i++) {
    const stmt = statements[i];

    // استخراج اسم الجدول للعرض
    const tableMatch = stmt.match(/INSERT INTO public\.(\w+)/i);
    const tableName = tableMatch ? tableMatch[1] : 'unknown';

    try {
      await client.query(stmt);
      success++;
    } catch (err) {
      const msg = err.message || '';
      if (msg.includes('duplicate key') || msg.includes('already exists') || msg.includes('unique')) {
        skipped++;
      } else if (msg.includes('does not exist') || msg.includes('relation')) {
        // جدول غير موجود - تجاهل
        skipped++;
      } else {
        errors++;
        if (errorLog.length < 20) {
          errorLog.push(`[${tableName}] ${msg.split('\n')[0].substring(0, 100)}`);
        }
      }
    }

    // عرض التقدم كل 200 أمر
    if ((i + 1) % 200 === 0) {
      const pct = Math.round(((i + 1) / statements.length) * 100);
      console.log(`   📊 ${i + 1}/${statements.length} (${pct}%) — نجح: ${success} | مكرر: ${skipped} | خطأ: ${errors}`);
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log('📊 نتيجة الاستيراد:');
  console.log(`   ✅ نجح:    ${success}`);
  console.log(`   ⏭️  مكرر:   ${skipped}`);
  console.log(`   ❌ أخطاء:  ${errors}`);
  console.log('='.repeat(60));

  if (errorLog.length > 0) {
    console.log('\n⚠️  أخطاء غير متوقعة:');
    errorLog.forEach(e => console.log('   -', e));
  }

  // عرض إحصائيات الجداول المهمة
  console.log('\n📋 إحصائيات الجداول:');
  const tables = ['clients', 'cases', 'court_sessions', 'invoices', 'articles', 'comments', 'tasks', 'legal_deadlines', 'accounting_entries'];
  for (const t of tables) {
    try {
      const res = await client.query(`SELECT COUNT(*) FROM public.${t}`);
      console.log(`   ${t}: ${res.rows[0].count} صف`);
    } catch (e) {
      console.log(`   ${t}: خطأ`);
    }
  }

  await client.end();
  console.log('\n🎉 انتهى الاستيراد!');
}

main().catch(err => {
  console.error('❌ خطأ فادح:', err.message);
  process.exit(1);
});
