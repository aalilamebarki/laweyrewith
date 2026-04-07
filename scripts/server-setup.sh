#!/bin/bash
#
# === سكربت إعداد السيرفر (ينفذ مرة واحدة فقط على سيرفر CloudPanel) ===
#
PROJECT_PATH="/home/aaliilambarki/htdocs/lawyerewith.growhubtips.com"
REPO_URL="https://github.com/aalilamebarki/Laweyrewith.git"

echo "=== إعداد المشروع على السيرفر ==="

cd "$PROJECT_PATH" || exit 1

if [ ! -d ".git" ]; then
  echo "1. ربط المجلد بـ Git..."
  git init
  git remote add origin "$REPO_URL"
  git fetch origin
  git checkout -f main
else
  echo "1. Git مربوط مسبقاً، سحب آخر التحديثات..."
  git pull origin main
fi

echo "2. تثبيت المكتبات..."
cd buddy-mail-magic-a52e763e-1
npm install --production

echo "3. تثبيت PM2..."
npm install -g pm2 tsx

echo "4. تشغيل التطبيق..."
PORT=3001 pm2 start --name lawyerewith --interpreter node -- --import tsx server/index.ts
pm2 save
pm2 startup

echo ""
echo "=== تم الإعداد بنجاح! ==="
