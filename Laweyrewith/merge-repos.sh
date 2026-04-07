#!/bin/bash
echo "------------------------------------------"
echo "🔄 دمج مستودع Laweyrewith مع مستودع Lovable"
echo "------------------------------------------"

# 1. استنسخ المستودع المربوط بـ Lovable
git clone https://github.com/aalilamebarki/buddy-mail-magic-0cd43787.git
cd buddy-mail-magic-0cd43787

# 2. أضف مستودع Laweyrewith كمصدر
git remote add source https://github.com/aalilamebarki/Laweyrewith.git

# 3. اجلب الكود منه
git fetch source

# 4. ادمج الكود
git merge source/main --allow-unrelated-histories

# 5. حل أي تعارضات إن وُجدت، ثم ادفع
git push origin main
