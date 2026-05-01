#!/bin/bash
  # ===================================================
  # NIBRAS - نِبـراس — سكريبت النشر التلقائي
  # السيرفر: laweyrewith.growhubtips.com
  # ===================================================
  set -e

  APP_DIR="/home/aaliilambark/htdocs/laweyrewith.growhubtips.com/Laweyrewith"
  REPO="https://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@github.com/aalilamebarki/laweyrewith.git"

  echo "🚀 بدء النشر..."

  # إذا لم يكن المجلد موجوداً، clone من GitHub
  if [ ! -d "$APP_DIR/.git" ]; then
    echo "📥 استنساخ المستودع..."
    cd /home/aaliilambark/htdocs/laweyrewith.growhubtips.com
    git clone $REPO .
  fi

  cd "$APP_DIR"

  # سحب آخر التغييرات
  echo "🔄 سحب التحديثات من GitHub..."
  git pull origin main

  # تثبيت الحزم
  echo "📦 تثبيت الحزم..."
  npm install --legacy-peer-deps

  # بناء الواجهة
  echo "🏗️  بناء الواجهة الأمامية..."
  npm run build

  # إنشاء مجلد اللوقات
  mkdir -p logs

  # إعادة تشغيل PM2
  echo "♻️  إعادة تشغيل السيرفر..."
  if pm2 list | grep -q "mahamah-server"; then
    pm2 reload mahamah-server
  else
    pm2 start ecosystem.config.js --only mahamah-server
  fi

  pm2 save
  echo "✅ تم النشر بنجاح! $(date)"
  