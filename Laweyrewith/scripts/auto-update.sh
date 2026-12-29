#!/bin/bash
# ════════════════════════════════════════════════
# سكريبت التحديث التلقائي — يعمل على سيرفر العميل
# يُستدعى من /api/updates/apply أو يدوياً
# ════════════════════════════════════════════════

set -e

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_DIR="${APP_DIR}/../backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
LOG_FILE="${APP_DIR}/logs/update_${TIMESTAMP}.log"

# إنشاء مجلدات مطلوبة
mkdir -p "${BACKUP_DIR}" "${APP_DIR}/logs"

echo "═══════════════════════════════════════" | tee -a "$LOG_FILE"
echo "🚀 بدء التحديث — $(date)" | tee -a "$LOG_FILE"
echo "═══════════════════════════════════════" | tee -a "$LOG_FILE"

cd "$APP_DIR"

# ── 1. قراءة الإصدار الحالي ──────────────────────────────────────────
OLD_VERSION="unknown"
if [ -f version.json ]; then
  OLD_VERSION=$(node -e "console.log(JSON.parse(require('fs').readFileSync('version.json','utf8')).version)" 2>/dev/null || echo "unknown")
fi
echo "📌 الإصدار الحالي: $OLD_VERSION" | tee -a "$LOG_FILE"

# ── 2. نسخة احتياطية ─────────────────────────────────────────────────
echo "💾 إنشاء نسخة احتياطية..." | tee -a "$LOG_FILE"
BACKUP_NAME="backup_${OLD_VERSION}_${TIMESTAMP}"

# نسخ فقط الملفات المهمة (لا node_modules)
tar czf "${BACKUP_DIR}/${BACKUP_NAME}.tar.gz" \
  --exclude='node_modules' \
  --exclude='.git' \
  --exclude='dist' \
  --exclude='uploads' \
  --exclude='logs' \
  -C "${APP_DIR}" . 2>>"$LOG_FILE"

echo "✅ نسخة احتياطية: ${BACKUP_DIR}/${BACKUP_NAME}.tar.gz" | tee -a "$LOG_FILE"

# ── 3. تنزيل التحديث من GitHub ──────────────────────────────────────
echo "📥 تنزيل التحديث من GitHub..." | tee -a "$LOG_FILE"

# حفظ التغييرات المحلية إن وجدت
git stash --quiet 2>/dev/null || true

# تنزيل أحدث نسخة
git fetch origin main 2>>"$LOG_FILE"
git reset --hard origin/main 2>>"$LOG_FILE"

echo "✅ تم تنزيل الكود" | tee -a "$LOG_FILE"

# ── 4. تثبيت الحزم ──────────────────────────────────────────────────
echo "📦 تثبيت الحزم..." | tee -a "$LOG_FILE"

if command -v pnpm &>/dev/null; then
  pnpm install --frozen-lockfile 2>>"$LOG_FILE" || pnpm install 2>>"$LOG_FILE"
else
  npm ci --production 2>>"$LOG_FILE" || npm install 2>>"$LOG_FILE"
fi

echo "✅ تم تثبيت الحزم" | tee -a "$LOG_FILE"

# ── 5. تطبيق Migrations (إن وجدت) ───────────────────────────────────
if [ -d "migrations" ]; then
  echo "🗄️ تطبيق migrations..." | tee -a "$LOG_FILE"
  MIGRATION_FAILED=0
  for migration in migrations/*.sql; do
    if [ -f "$migration" ]; then
      echo "  → $(basename "$migration")" | tee -a "$LOG_FILE"
      # تطبيق migration — نخرج بـ exit code 1 عند الفشل
      node -e "
        const fs = require('fs');
        const { Pool } = require('pg');
        const pool = new Pool({ connectionString: process.env.DATABASE_URL });
        const sql = fs.readFileSync('$migration', 'utf8');
        pool.query(sql)
          .then(() => { console.log('OK'); pool.end(); })
          .catch(e => { console.error('FAIL:', e.message); pool.end(); process.exit(1); });
      " 2>>"$LOG_FILE" || {
        echo "  ⚠️  فشل تطبيق $(basename "$migration")" | tee -a "$LOG_FILE"
        MIGRATION_FAILED=1
      }
    fi
  done
  if [ "$MIGRATION_FAILED" -eq 0 ]; then
    echo "✅ تم تطبيق migrations" | tee -a "$LOG_FILE"
  else
    echo "❌ بعض migrations فشلت — يرجى مراجعة السجل" | tee -a "$LOG_FILE"
    exit 1
  fi
fi

# ── 6. بناء الواجهة الأمامية ─────────────────────────────────────────
echo "🏗️ بناء الواجهة الأمامية..." | tee -a "$LOG_FILE"

if command -v pnpm &>/dev/null; then
  pnpm run build 2>>"$LOG_FILE"
else
  npm run build 2>>"$LOG_FILE"
fi

echo "✅ تم بناء الواجهة" | tee -a "$LOG_FILE"

# ── 7. قراءة الإصدار الجديد ──────────────────────────────────────────
NEW_VERSION="unknown"
if [ -f version.json ]; then
  NEW_VERSION=$(node -e "console.log(JSON.parse(require('fs').readFileSync('version.json','utf8')).version)" 2>/dev/null || echo "unknown")
fi

echo "📌 الإصدار الجديد: $NEW_VERSION" | tee -a "$LOG_FILE"

# ── 8. إعادة تشغيل السيرفر ──────────────────────────────────────────
echo "🔄 إعادة تشغيل السيرفر..." | tee -a "$LOG_FILE"

if command -v pm2 &>/dev/null; then
  pm2 restart ecosystem.config.cjs 2>>"$LOG_FILE"
  echo "✅ تم إعادة التشغيل عبر PM2" | tee -a "$LOG_FILE"
elif command -v systemctl &>/dev/null; then
  sudo systemctl restart mahamah-server 2>>"$LOG_FILE" || true
  echo "✅ تم إعادة التشغيل عبر systemctl" | tee -a "$LOG_FILE"
else
  echo "⚠️  يرجى إعادة تشغيل السيرفر يدوياً" | tee -a "$LOG_FILE"
fi

# ── 9. حذف النسخ الاحتياطية القديمة (أبقِ آخر 5) ────────────────────
echo "🧹 تنظيف النسخ القديمة..." | tee -a "$LOG_FILE"
ls -t "${BACKUP_DIR}/"*.tar.gz 2>/dev/null | tail -n +6 | xargs rm -f 2>/dev/null || true

# ── النهاية ──────────────────────────────────────────────────────────
echo "" | tee -a "$LOG_FILE"
echo "═══════════════════════════════════════" | tee -a "$LOG_FILE"
echo "✅ التحديث اكتمل بنجاح!" | tee -a "$LOG_FILE"
echo "   $OLD_VERSION → $NEW_VERSION" | tee -a "$LOG_FILE"
echo "   $(date)" | tee -a "$LOG_FILE"
echo "═══════════════════════════════════════" | tee -a "$LOG_FILE"
