#!/bin/bash
echo "------------------------------------------"
echo "🚀 نظام تحديث المشروع (Replit -> GitHub x2)"
echo "------------------------------------------"

# 1. تحديث رقم الإصدار والمعلومات
read -p "🔢 رقم الإصدار الجديد (مثلاً 1.1.0): " VERSION
read -p "📝 وصف التحديث (ماذا فعلت؟): " CHANGELOG
read -p "✨ الميزات الجديدة (افصل بينها بفاصلة): " FEATURES

# 2. إنشاء أو تحديث ملف version.json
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

# 3. أوامر Git - تجميع التغييرات
echo "📦 جاري تجميع التغييرات..."
git add .
git commit -m "Update v$VERSION: $CHANGELOG"

# 4. الرفع إلى المستودع الأول (Laweyrewith)
echo ""
echo "📤 جاري الرفع إلى المستودع الأول (Laweyrewith)..."
git push origin main
if [ $? -eq 0 ]; then
  echo "✅ تم الرفع إلى Laweyrewith بنجاح"
else
  echo "❌ فشل الرفع إلى Laweyrewith"
fi

# 5. الرفع إلى المستودع الثاني (buddy-mail-magic-c9b09b8a)
echo ""
echo "📤 جاري الرفع إلى المستودع الثاني (buddy-mail-magic)..."
git push target main
if [ $? -eq 0 ]; then
  echo "✅ تم الرفع إلى buddy-mail-magic بنجاح"
else
  echo "❌ فشل الرفع إلى buddy-mail-magic"
fi

echo ""
echo "------------------------------------------"
echo "🎉 اكتملت عملية الرفع إلى المستودعين!"
echo "   - https://github.com/aalilamebarki/Laweyrewith"
echo "   - https://github.com/aalilamebarki/buddy-mail-magic-c9b09b8a"
echo "------------------------------------------"
