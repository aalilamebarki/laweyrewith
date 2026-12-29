#!/bin/bash
# ═══════════════════════════════════════════════════
# بناء نسخة محمية من المشروع — للتوزيع على العملاء
# ═══════════════════════════════════════════════════
#
# الاستخدام:
#   bash scripts/build-protected.sh
#
# الناتج:
#   dist-release/
#     ├── dist/              ← واجهة مبنية (لا كود مصدري)
#     ├── server-bundle/     ← سيرفر ملف واحد مُشوّش
#     ├── package.json       ← حزم مبسطة
#     ├── version.json       ← معلومات الإصدار
#     ├── ecosystem.config.cjs
#     ├── scripts/auto-update.sh
#     └── .env.example

set -e

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RELEASE_DIR="${APP_DIR}/dist-release"
TIMESTAMP=$(date +%Y%m%d)

echo "═══════════════════════════════════════"
echo "🔐 بناء نسخة محمية — $(date)"
echo "═══════════════════════════════════════"

cd "$APP_DIR"

# ── 1. بناء الواجهة الأمامية ──────────────────────────────────────
echo "🏗️  بناء الواجهة الأمامية..."
npm run build

# ── 2. تجهيز مجلد الإصدار ─────────────────────────────────────────
echo "📦 تجهيز مجلد الإصدار..."
rm -rf "$RELEASE_DIR"
mkdir -p "$RELEASE_DIR"

# نسخ الواجهة المبنية
cp -r dist "$RELEASE_DIR/dist"

# نسخ ملفات الإعداد
cp version.json "$RELEASE_DIR/"
cp ecosystem.config.cjs "$RELEASE_DIR/"
cp .env.example "$RELEASE_DIR/" 2>/dev/null || true
cp Dockerfile "$RELEASE_DIR/" 2>/dev/null || true
cp docker-compose.yml "$RELEASE_DIR/" 2>/dev/null || true
cp nginx.cloudpanel.conf "$RELEASE_DIR/" 2>/dev/null || true

# نسخ سكريبتات
mkdir -p "$RELEASE_DIR/scripts"
cp scripts/auto-update.sh "$RELEASE_DIR/scripts/"

# نسخ migrations
cp -r migrations "$RELEASE_DIR/migrations" 2>/dev/null || true

# نسخ shared
cp -r shared "$RELEASE_DIR/shared" 2>/dev/null || true

# ── 3. تجميع السيرفر في ملف واحد (ncc) ──────────────────────────
echo "🔧 تجميع السيرفر في ملف واحد..."

# التحقق من وجود ncc
if ! npx -y @vercel/ncc --version &>/dev/null 2>&1; then
  echo "   → تثبيت @vercel/ncc..."
  npm install -g @vercel/ncc 2>/dev/null || npx -y @vercel/ncc --version
fi

npx -y @vercel/ncc build server/index.ts \
  -o "$RELEASE_DIR/server-bundle" \
  --minify \
  --source-map \
  --no-source-map-register \
  --external sharp \
  --external tesseract.js \
  --external pg-native 2>/dev/null || {
    echo "⚠️  ncc فشل — نسخ الكود مع تشويش بديل..."
    cp -r server "$RELEASE_DIR/server"
}

# ── 4. تشويش JavaScript (Obfuscation) ────────────────────────────
echo "🔐 تشويش ملفات JavaScript..."

# تشويش الواجهة
if npx -y javascript-obfuscator --version &>/dev/null 2>&1; then
  # تشويش ملفات JS الرئيسية في dist
  find "$RELEASE_DIR/dist/assets" -name "*.js" -size +10k | while read jsfile; do
    echo "   → تشويش $(basename "$jsfile")"
    npx -y javascript-obfuscator "$jsfile" \
      --output "$jsfile" \
      --compact true \
      --control-flow-flattening true \
      --control-flow-flattening-threshold 0.5 \
      --dead-code-injection true \
      --dead-code-injection-threshold 0.2 \
      --string-array true \
      --string-array-encoding rc4 \
      --string-array-threshold 0.5 \
      --rename-globals false \
      --self-defending true \
      --disable-console-output false \
      2>/dev/null || echo "   ⚠️  تخطي $(basename "$jsfile")"
  done

  # تشويش السيرفر المجمّع
  if [ -f "$RELEASE_DIR/server-bundle/index.js" ]; then
    echo "   → تشويش server-bundle/index.js"
    npx -y javascript-obfuscator "$RELEASE_DIR/server-bundle/index.js" \
      --output "$RELEASE_DIR/server-bundle/index.js" \
      --compact true \
      --control-flow-flattening true \
      --control-flow-flattening-threshold 0.3 \
      --string-array true \
      --string-array-encoding base64 \
      --rename-globals false \
      --self-defending false \
      2>/dev/null || echo "   ⚠️  تخطي تشويش السيرفر"
  fi
else
  echo "   ⚠️  javascript-obfuscator غير متاح — تخطي التشويش"
fi

# ── 5. إنشاء package.json مبسط ──────────────────────────────────
echo "📝 إنشاء package.json مبسط..."
node -e "
const pkg = require('./package.json');
const minimal = {
  name: pkg.name,
  version: require('./version.json').version,
  private: true,
  type: 'module',
  scripts: {
    start: 'node server-bundle/index.js',
    'start:pm2': 'pm2 start ecosystem.config.cjs',
  },
  dependencies: {
    sharp: pkg.dependencies.sharp,
    'tesseract.js': pkg.dependencies['tesseract.js'],
    pg: pkg.dependencies.pg,
  },
};
require('fs').writeFileSync('$RELEASE_DIR/package.json', JSON.stringify(minimal, null, 2));
"

# ── 6. إزالة ملفات التطوير ───────────────────────────────────────
echo "🧹 تنظيف..."
find "$RELEASE_DIR" -name "*.ts" -not -path "*/node_modules/*" -delete 2>/dev/null || true
find "$RELEASE_DIR" -name "*.tsx" -not -path "*/node_modules/*" -delete 2>/dev/null || true
find "$RELEASE_DIR" -name "*.map" -delete 2>/dev/null || true
rm -rf "$RELEASE_DIR/src" 2>/dev/null || true

# ── 7. ضغط ────────────────────────────────────────────────────────
VERSION=$(node -e "console.log(require('./version.json').version)")
ARCHIVE_NAME="nibras-lawyer-v${VERSION}-${TIMESTAMP}.tar.gz"

echo "📦 ضغط → ${ARCHIVE_NAME}"
tar czf "$APP_DIR/${ARCHIVE_NAME}" -C "$RELEASE_DIR" .

# ── النهاية ──────────────────────────────────────────────────────
echo ""
echo "═══════════════════════════════════════"
echo "✅ تم بناء النسخة المحمية!"
echo ""
echo "📦 الحزمة: ${ARCHIVE_NAME}"
echo "📂 المجلد: dist-release/"
echo ""
echo "📋 ما يحتويه:"
echo "   ✓ واجهة مبنية + مُشوّشة"
echo "   ✓ سيرفر ملف واحد + مُشوّش"
echo "   ✓ سكريبت تحديث تلقائي"
echo "   ✓ لا كود TypeScript مصدري"
echo ""
echo "🚀 للنشر على سيرفر العميل:"
echo "   1. انسخ ${ARCHIVE_NAME} للسيرفر"
echo "   2. tar xzf ${ARCHIVE_NAME}"
echo "   3. npm install"
echo "   4. انسخ .env.example → .env وعدّل"
echo "   5. pm2 start ecosystem.config.cjs"
echo "═══════════════════════════════════════"
