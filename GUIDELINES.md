# دستور البرمجة — نبراس - الخبير القانوني
# Constitution de Développement — NIBRAS - Elite Juris

> **هذا الملف دستور برمجي ملزم. يجب الرجوع إليه قبل تنفيذ أي ميزة جديدة.**
> **Ce fichier est une constitution de développement contraignante. À consulter avant toute nouvelle fonctionnalité.**

---

## هوية المشروع / Identité du projet

| اللغة / Langue | الاسم الرسمي / Nom officiel |
|---|---|
| العربية (ar) | نبراس - الخبير القانوني |
| الفرنسية (fr) | NIBRAS - Elite Juris |

**مفتاح الترجمة / Clé de traduction :** `t('app.name')`  
**موقع الترجمات / Fichier des traductions :** `Laweyrewith/src/context/LanguageContext.tsx`

---

## القاعدة الأولى — الترجمة الفورية
## Règle 1 — Traduction immédiate

- **كل ميزة** تضاف للوحة التحكم يجب أن تبرمج فورا بنسختين: عربية وفرنسية.
- **Toute fonctionnalité** ajoutée au tableau de bord doit être immédiatement programmée en deux versions : arabe et français.
- يضاف كل نص جديد كمفتاح ترجمة في `LanguageContext.tsx` ضمن قسمي `ar` و `fr`.
- يستدعى النص دائما عبر : `const { t } = useLanguage();` ثم `t('key')`.
- **محظور** تضمين نصوص واجهة مستخدم مباشرة (Hardcoded UI strings).

```tsx
// ✅ صحيح / Correct
const { t } = useLanguage();
<span>{t('app.name')}</span>

// ❌ خطأ / Incorrect
<span>نظام محاماة</span>
<span>Système juridique</span>
```

---

## القاعدة الثانية — منطق الأرقام والاتجاهات
## Règle 2 — Logique des nombres et des directions

### الاتجاه البصري / Direction visuelle
- **العربية (ar):** `dir="rtl"` على مستوى `<html>` وكل المكونات.
- **الفرنسية (fr):** `dir="ltr"` على مستوى `<html>` وكل المكونات.
- يتولى `LanguageContext` تطبيق الاتجاه تلقائيا عبر `document.documentElement.dir`.

### الأرقام والمدخلات / Nombres et inputs
- **العرض البصري للأرقام:** استخدم `dir` المحلي للمكون وفق اللغة الحالية.
- **تخزين البيانات في السيرفر:** يجب أن يظل دائما بالصيغة القياسية (LTR / Standard Format) بصرف النظر عن لغة الواجهة.
- **قاعدة ذهبية:** غير طريقة **العرض البصري** فقط، لا قيمة البيانات المرسلة للخادم.

```tsx
// ✅ صحيح — تغيير اتجاه العرض فقط
<input
  type="number"
  dir={lang === 'ar' ? 'rtl' : 'ltr'}
  value={value}                       // القيمة الحقيقية دائما أرقام عادية
  onChange={e => setValue(e.target.value)}
/>

// ❌ خطأ — تحويل قيمة الرقم نفسها
setValue(convertToArabicNumerals(e.target.value))
```

### محاذاة حقول الإدخال / Alignement des champs (2026-12-29)
- كل الحقول ترث اتجاه الواجهة: **يمين بالعربية، يسار بالفرنسية** (القاعدة في `src/index.css` و`ui/input.tsx` و`ui/textarea.tsx`؛ لا تضع `text-left` ولا `style={{textAlign}}` على حقل).
- المحتوى اللاتيني دائماً (بريد، كلمة مرور، رابط، هاتف، رقم، رقم الملف، البطاقة الوطنية): ضع `dir="ltr"` على الحقل؛ يبقى ترتيب حروفه سليماً ويُحاذى مع الواجهة تلقائياً.
- حقل محتواه عربي دائماً (الاسم بالعربية في صفحة فرنسية): `dir="rtl"`.
- أيقونة داخل حقل (بحث، مسح، عين كلمة المرور): `start-3`/`end-3` و`ps-9`/`pe-9`، لا `left-`/`right-`/`pl-`/`pr-`.
  استثناء: حقل يحمل `dir="ltr"` → استعمل `rtl:`/`ltr:` بدل `ps`/`pe` (الخصائص المنطقية تُحسب باتجاه الحقل نفسه) ولا تضع `dir` على الحقل نفسه.
- مكونات Radix (القوائم، التبويبات، المفاتيح) تأخذ الاتجاه من `DirectionProvider` في `LanguageContext`.
- **الجداول على الهاتف**: لا تضع `touch-action: pan-x` (أو `touch-pan-x`) وحده على حاوية جدول: يمنع النزول بالصفحة حين
  يبدأ الإصبع فوق الجدول. المكون `ui/table.tsx` يستعمل `pan-x pan-y`.
- **النص الإرشادي داخل الحقل (placeholder) بلغتين دائماً**: `placeholder={t('ابحث...', 'Rechercher...')}`، لا `placeholder="ابحث..."`.
  ينطبق أيضاً على `SelectValue` و`SearchableSelect` و`RichTextEditor` (المحرر يتبع اتجاه الواجهة إن لم يُمرَّر `dir`).

---

## القاعدة الثالثة — استدامة الكود (DRY)
## Règle 3 — Durabilité du code (DRY)

- **قبل برمجة أي ميزة:** ابحث في الكود الموجود عن مكونات أو hooks مشابهة.
- **اكتب الميزة مرة واحدة** في ملفات مشتركة:
  - مكونات مشتركة: `Laweyrewith/src/components/`
  - Hooks مشتركة: `Laweyrewith/src/hooks/`
  - مرافق مشتركة: `Laweyrewith/src/lib/`
- **استدع** المكون/Hook في أي مكان آخر يحتاجه.
- **محظور** نسخ ولصق كتل كود متطابقة أو متشابهة في أكثر من ملف.

```
قبل برمجة ميزة جديدة، اسأل نفسك:
Avant de coder une fonctionnalité, demandez-vous :

  1. هل يوجد hook مشابه في src/hooks/ ؟
  2. هل يوجد مكون مشابه في src/components/ ؟
  3. هل يمكن تعميم مكون موجود بدلا من إنشاء جديد؟
```

---

## القاعدة الرابعة — انقلاب المنطق البصري
## Règle 4 — Inversion visuelle automatique

- **السايد بار (Sidebar):** ينقلب تلقائيا يمين/يسار مع تغيير اللغة.
- **كل المكونات الجديدة** يجب أن تدعم كلا الاتجاهين بدون تعديل يدوي.
- استخدم Tailwind RTL utilities: `rtl:mr-2`, `ltr:ml-2`, إلخ.
- أو استخدم `dir={dir}` من `useLanguage()` مباشرة على المكون.
- **الوظائف البرمجية** (state، API calls، event handlers) يجب أن تبقى ثابتة بصرف النظر عن الاتجاه.

```tsx
// ✅ صحيح
const { dir, lang } = useLanguage();
<div dir={dir} className="flex gap-4">
  <Sidebar className="rtl:right-0 ltr:left-0" />
  <main>...</main>
</div>
```

---

## القاعدة الخامسة — الخطوط والهوية البصرية
## Règle 5 — Polices et identité visuelle

### الخطوط / Polices
| الاستخدام / Usage | الخط / Police |
|---|---|
| العربية — النصوص | IBM Plex Sans Arabic (300–800) |
| الواجهة العامة | Readex Pro / Netflix Style |
| العناوين | أوزان عريضة (700–800) |

- **يمنع** استخدام خطوط مختلفة خارج هذه القائمة بدون موافقة.

### الألوان / Couleurs
- الالتزام التام بمتغيرات CSS المعرفة في `tailwind.config.ts` و `src/index.css`.
- استخدم دائما: `bg-primary`, `text-foreground`, `text-muted-foreground`, إلخ.
- **محظور** تضمين ألوان Hex مباشرة في المكونات (إلا في حالات استثنائية موثقة).

### النمط البصري العام
- نمط فاخر داكن (Dark Luxury) مستوحى من Netflix.
- حواف ناعمة `rounded-lg`, مسافات متسقة, ظلال خفيفة.

---

## ملاحظات تقنية إضافية — بوابة محاكم
## Notes techniques — Portail Mahakim

- نظام مزامنة **محاكم** (`server/lib/mahakim.ts`) يعمل بصيغ بيانات قياسية.
- **يمنع** تغيير صيغة البيانات المرسلة لـ API السيرفر بناء على اللغة.
- أي تغيير في شكل عرض الأرقام يجب أن يكون في طبقة **العرض (View)** فقط، لا في طبقة **البيانات (Model)**.
- أرقام الملفات القضائية تخزن وترسل دائما بأرقام لاتينية (0-9).

---

## قائمة التحقق قبل كل ميزة جديدة
## Checklist avant toute nouvelle fonctionnalité

```
[ ] هل أضفت مفاتيح ترجمة (ar + fr) لكل نص جديد؟
[ ] هل تحققت من عدم وجود كود مشابه يمكن إعادة استخدامه؟
[ ] هل الواجهة تعمل بشكل صحيح في كلا الاتجاهين (RTL + LTR)؟
[ ] هل البيانات المرسلة للسيرفر بصيغة قياسية بصرف النظر عن اللغة؟
[ ] هل الخطوط والألوان متوافقة مع هوية المشروع؟
[ ] هل السايد بار والمكونات تنقلب تلقائيا مع تغيير اللغة؟
```

---

*آخر تحديث / Dernière mise à jour : Avril 2026*  
*المشروع / Projet : نبراس - الخبير القانوني | NIBRAS - Elite Juris*
