#!/bin/bash
echo "------------------------------------------"
echo "🚀 نظام تحديث المشروع (Replit -> GitHub -> Lovable)"
echo "------------------------------------------"

# 1. تحديث رقم الإصدار والمعلومات
read -p "🔢 رقم الإصدار الجديد (مثلاً 1.1.0): " VERSION
read -p "📝 وصف التحديث (ماذا فعلت؟): " CHANGELOG
read -p "✨ الميزات الجديدة (افصل بينها بفاصلة): " FEATURES

# 2. إنشاء أو تحديث ملف version.json باستخدام Node.js (لأنه متاح لديك)
node -e "
const fs = require('fs');
const data = {
  version: '$VERSION',
  changelog: '$CHANGELOG',
  date: new Date().toISOString().split('T')[0],
  features: '$FEATURES'.split(',').map(f => f.trim())
};
fs.writeFileSync('version.json', JSON.stringify(data, null, 2));
"

echo "✅ تم تحديث ملف الإصدار version.json"

# 3. أوامر Git للرفع
echo "📤 جاري رفع الكود إلى المستودع..."
git add .
git commit -m "Update v$VERSION: $CHANGELOG"
git push origin main

echo "------------------------------------------"
echo "🎉 تم بنجاح! الآن اذهب لـ Lovable واعمل Sync"
echo "------------------------------------------"
