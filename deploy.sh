#!/bin/bash
# =====================================================
# NIBRAS - نِبـراس
# سكريبت الإعداد الأول على CloudPanel
# شغّله مرة واحدة فقط من Terminal السيرفر
# =====================================================
set -e

SITE_DIR="${SITE_DIR:-$HOME/htdocs/laweyrewith.growhubtips.com}"
REPO_URL="https://github.com/aalilamebarki/laweyrewith.git"
APP_DIR="$SITE_DIR/Laweyrewith"

echo "======================================"
echo "   NIBRAS - بدء الإعداد على السيرفر"
echo "======================================"

# استنساخ المستودع (يُفضّل مفتاح SSH بدل التوكن)
echo "📥 [1/7] تحميل الكود من GitHub..."
cd "$SITE_DIR"
if [ -d ".git" ]; then
  git remote set-url origin "$REPO_URL"
  git pull origin main
else
  git clone "$REPO_URL" .
fi

# إعداد متغيرات البيئة: لا تُكتب الأسرار في المستودع أبداً
echo "⚙️  [2/7] التحقق من ملف .env..."
if [ ! -f "$APP_DIR/.env" ]; then
  cat > "$APP_DIR/.env" << 'ENV'
NODE_ENV=production
PORT=3001
NEON_DATABASE_URL=ضع_رابط_قاعدة_البيانات_الجديد
JWT_SECRET=ضع_سراً_عشوائياً_طويلاً
AI_API_KEY=ضع_مفتاح_Gemini_الجديد
AI_PROVIDER=gemini
INTERNAL_SECRET=ضع_سراً_عشوائياً
DEPLOY_SECRET=ضع_سراً_عشوائياً
ENV
  echo "❗ تم إنشاء $APP_DIR/.env بقيم فارغة. عدّله بالقيم الحقيقية ثم أعد تشغيل السكربت."
  exit 1
fi
echo "🔑 [3/7] (لم يعد السكربت يحفظ توكن GitHub على السيرفر)"

# تثبيت الحزم
echo "📦 [4/7] تثبيت حزم Node.js..."
cd "$APP_DIR"
npm install --legacy-peer-deps

# بناء الواجهة
echo "🏗️  [5/7] بناء الواجهة الأمامية..."
npm run build

# إنشاء مجلد اللوقات
mkdir -p logs

# تشغيل PM2
echo "🚀 [6/7] تشغيل السيرفر بـ PM2..."
pm2 delete mahamah-server 2>/dev/null || true
pm2 start ecosystem.config.cjs --only mahamah-server
pm2 save
pm2 startup | tail -1 | bash || true

echo ""
echo "======================================"
echo "✅ [7/7] تم الإعداد بنجاح!"
echo "======================================"
echo "🌐 الموقع: https://laweyrewith.growhubtips.com"
echo "🔌 API Port: 3001"
echo "📊 PM2 Status:"
pm2 status
echo ""
echo "💡 من الآن، كل تحديث على Replit"
echo "   ينشر تلقائياً عبر GitHub Actions!"
echo "======================================"
