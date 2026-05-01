#!/bin/bash
# =====================================================
# NIBRAS - نِبـراس
# سكريبت الإعداد الأول على CloudPanel
# شغّله مرة واحدة فقط من Terminal السيرفر
# =====================================================
set -e

SITE_DIR="/home/aaliilambark/htdocs/laweyrewith.growhubtips.com"
REPO_URL="https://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@github.com/aalilamebarki/laweyrewith.git"
APP_DIR="$SITE_DIR/Laweyrewith"

echo "======================================"
echo "   NIBRAS - بدء الإعداد على السيرفر"
echo "======================================"

# استنساخ المستودع
echo "📥 [1/7] تحميل الكود من GitHub..."
cd "$SITE_DIR"
if [ -d ".git" ]; then
  git remote set-url origin "$REPO_URL"
  git pull origin main
else
  git clone "$REPO_URL" .
fi

# إعداد متغيرات البيئة
echo "⚙️  [2/7] إعداد متغيرات البيئة..."
cat > "$APP_DIR/.env" << 'ENV'
NODE_ENV=production
PORT=3001
NEON_DATABASE_URL=postgresql://neondb_owner:npg_cfRnjQB12YhP@ep-wandering-dawn-ag6xbyos-pooler.c-2.eu-central-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
JWT_SECRET=0aa419645bf43f580a01f9e8d804d0ca5082e6da9d3dcb68f601d0d55bde09fc4c7e52d31af74ddd3026d0b673392f2ecc828a82f8ab53caaaa06fcf8747fbec
AI_API_KEY=AIzaSyBNVJQpvgZylcLtmelz2s0krGtVWfZpEdw
AI_PROVIDER=gemini
INTERNAL_SECRET=7b93c77246b352f8e1b931c8bf6bf761395c42e2305a0b1f6fae57d966121de2
DEPLOY_SECRET=7b93c77246b352f8e1b931c8bf6bf761395c42e2305a0b1f6fae57d966121de2
ENV

# حفظ credentials لـ git pull التلقائي
echo "🔑 [3/7] حفظ بيانات GitHub..."
git config --global credential.helper store
echo "https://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@github.com" > ~/.git-credentials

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
pm2 start ecosystem.config.js --only mahamah-server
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
