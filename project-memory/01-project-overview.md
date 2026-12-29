# 01 — نظرة عامة على المشروع

## ما هو المشروع

**نبراس - الخبير القانوني / NIBRAS - Elite Juris**: منصة ويب ثنائية اللغة (عربية RTL + فرنسية LTR)
للمحامين ومكاتب المحاماة في المغرب، مع موقع عام (مقالات قانونية، أدوات مجانية) ولوحة تحكم للمكتب.

- الموقع المنشور: `https://laweyrewith.growhubtips.com`
- المستودع: `github.com/aalilamebarki/laweyrewith` (**عام / public**)
- بدأ على Replit، ثم انتقل إلى سيرفر خاص يُدار بـ CloudPanel (انظر `02-infrastructure-and-deployment.md`).

## مجلدات المستودع

| المسار | ما فيه | الحالة |
|---|---|---|
| `Laweyrewith/` | **التطبيق الرئيسي**: واجهة React + سيرفر Express في نفس المجلد | يعمل ومنشور |
| `Laweyrewith/src/` | الواجهة (React 18 + Vite 5 + Tailwind + shadcn/ui + TanStack Query + React Router v6) | |
| `Laweyrewith/server/` | السيرفر (Express + TypeScript، يُشغَّل مباشرة بـ `tsx` دون بناء) | |
| `Laweyrewith/server/routes/` | ~45 ملف API تحت `/api/...` | |
| `Laweyrewith/server/lib/` | منطق مشترك: `neonDb.ts` (اتصال القاعدة)، `aiProvider.ts`، `embeddingService.ts`، `mahakim.ts`، `cassationScraper.ts`... | |
| `Laweyrewith/migrations/` | ملفات SQL مرقمة (0000 → 0016) | |
| `Laweyrewith/shared/` | أنواع TypeScript مشتركة | |
| `Laweyrewith/data/` | ملفات بيانات تُكتب أثناء التشغيل (مثل `licenses.json`) — **لا تُستبدل عند النشر** | |
| `LaweyrewithMobile/` | تطبيق هاتف Expo SDK 54 (ماسح وثائق) | غير منشور عبر هذا السيرفر |
| `blog-nextjs/` | بقايا مشروع Next.js (فيه `.next` فقط) | غير مستعمل |
| `server/`, `main.py`, `pyproject.toml` في الجذر | بقايا من Replit | غير مستعملة في الإنتاج |
| `stitch_nibras_legal_design_system/`, `attached_assets/` | مرجع تصميم وملفات مرفوعة قديمة | مرجع فقط |
| `.github/workflows/` | النشر والفحص (انظر 02) | |
| `project-memory/` | هذه الذاكرة | |

## التقنيات الأساسية

- **قاعدة البيانات**: PostgreSQL على **Neon**، عبر مكتبة `pg` في `server/lib/neonDb.ts` بالمتغير `NEON_DATABASE_URL`.
  ملاحظة: `replit.md` القديم يذكر Supabase كقاعدة أساسية؛ السيرفر الحالي يستعمل Neon. مجلد `supabase/` بقايا.
- **المصادقة**: JWT خاص (`server/lib/jwtUtils.ts`, المتغير `JWT_SECRET`)، مع أدوار: `director`, `partner`, `clerk`, `procedures_clerk`, `trainee`, `client`.
- **الذكاء الاصطناعي**: `server/lib/aiProvider.ts` يدعم Gemini (افتراضي، `AI_PROVIDER=gemini`, `AI_API_KEY`) و OpenAI.
- **التراخيص**: `server/lib/licenseEngine.ts` (المتغيرات `LICENSE_SECRET`, `DEV_KEY`). تنبيه: إن لم يُضبط `DEV_KEY` يُستعمل مفتاح افتراضي مكتوب في الكود العام ويفتح كل الميزات.
- **توليد المستندات**: PDF و DOCX من HTML مع دعم RTL (`htmlToPdf.ts`, `htmlToDocx.ts` يحتاج `jsdom`).

## الميزات الرئيسية

- إدارة الملفات/القضايا، الموكلين، الجلسات، المهام والآجال، الفواتير، كشوف الأتعاب والتصفية.
- مزامنة الملفات من بوابة المحاكم `mahakim.ma` (تشفير AES-256-CBC) — `server/lib/mahakim.ts`, `mahakimScheduler.ts`.
- خزنة وثائق مع OCR (`vault.ts`, `ocr.ts`).
- استشارة ذكية وتوليد مستندات مدعوم بالبحث في المصادر (RAG) — `server/routes/rag.ts`
  (`/api/rag/search`, `/consult`, `/rag-context`, `/generate-doc`).
- **قرارات محكمة النقض (~29,000 قرار)**: ملف SQLite `Laweyrewith/data/cassation.db` مع فهرس FTS5 للعربية
  (توحيد الحروف أ/إ/آ→ا، ة→ه، ى→ي، حذف "ال"…). يُبنى بـ `scripts/build-cassation-db.ts` من مجموعة بيانات Hugging Face
  ويُنقل بالـ workflow `import-cassation.yml`. البحث في `server/lib/cassationStore.ts` (`searchRulings`, `buildContext`, `findByDecisionNumber`).
  تستعمله: صفحة البحث في القرارات (`/api/rag/search`)، الاستشارة (`/consult`)، توليد الوثائق (`/generate-doc`, `/rag-context`)،
  والمولّد المرتبط بالملف (مقال افتتاحي، مذكرة جوابية، **مذكرة تعقيبية**، مطالب مدنية، دفاع). كلها عبر `findRulingsContext()` في `rag.ts`،
  التي ترجع إلى البحث الدلالي القديم في Neon (`cassation_chunks`) إن لم يوجد الملف.
  الذكاء الاصطناعي مُلزم بالاستشهاد بهذه القرارات فقط، بنقل رقمها وتاريخها وغرفتها حرفياً.
  **صفحات عامة** `/cassation` و`/cassation/:slug` (رابط = رقم الملف بشرطات) عبر `server/routes/cassationPublic.ts` (API عام + HTML مملوء من السيرفر + `/sitemap-cassation.xml`).
  الجداول القديمة `cassation_rulings`/`cassation_chunks` وأداة `cassationScraper.ts` باقية لكن غير مستعملة لهذا.
- الموقع العام: الرئيسية، المقالات (`/blog`)، حاسبة الرسوم القضائية، الخريطة القضائية، النماذج، المستشار الذكي، تتبع الملف.
- إشعارات Push (VAPID)، مزامنة Google Calendar.

## قواعد برمجية موجودة مسبقاً (ملزمة)

- `GUIDELINES.md`: كل نص واجهة عبر `t()` بالعربية والفرنسية، اتجاه RTL/LTR، تخزين الأرقام بصيغة قياسية.
- `ARCHITECTURE.md`: استعمل المكونات المشتركة في `src/components/shared/` قبل كتابة مكون جديد.
- الهيدر العام `src/components/landing/Navbar.tsx` لاصق (`sticky`) وبخلفية **غير شفافة** (طلب المالك). الصفحات تحته لا تضيف `pt-20`.
