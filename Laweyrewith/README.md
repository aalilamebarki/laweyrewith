<div align="center">

# Outlook Genie

### محاماة ذكية — نظام إدارة مكاتب المحاماة المغربية

منصة SaaS شاملة باللغة العربية لإدارة مكاتب المحاماة، مدعومة بالذكاء الاصطناعي ومتكاملة مع بوابة محاكم.

[![React](https://img.shields.io/badge/React-18-61dafb)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6)](https://typescriptlang.org)
[![Express](https://img.shields.io/badge/Express-4-000000)](https://expressjs.com)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-336791)](https://neon.tech)

</div>

---

## المميزات الرئيسية

### إدارة القضايا والجلسات
- تتبع القضايا بجميع مراحلها (ابتدائي، استئناف، نقض)
- جدولة الجلسات مع تنبيهات تلقائية
- ربط المستندات والإجراءات بكل قضية
- تدقيق جلسات الجمعة الأسبوعي التلقائي

### الأرشيف الذكي
- تصنيف ثلاثي: ابتدائي (IBT) / تبليغ (TBL) / تنفيذ (TNF)
- ترقيم تلقائي: `ARCH-YYYY-TYPE-SEQ`
- أرشفة وإلغاء أرشفة مع تتبع كامل

### الذكاء الاصطناعي
- استشارة قانونية ذكية عبر Google Gemini
- نظام RAG للبحث في الاجتهادات القضائية
- بحث في قرارات محكمة النقض عبر Adala Justice

### أتمتة المستندات
- قوالب مخصصة (طلبات، مذكرات، عقود)
- تحويل HTML/DOCX/PDF
- ختم أمان مع باركود QR للتحقق
- بيانات الأتعاب والإيصالات

### الجناح المالي
- إدارة الفواتير والمدفوعات
- بيانات الأتعاب التفصيلية
- إيصالات مطبوعة بـ QR

### بوابة محاكم
- مزامنة تلقائية مع بوابة Mahakim
- جلب بيانات القضايا خلال ساعات العمل (8:00-18:00)
- تحديث حالة الملفات تلقائياً

### الأدوار والصلاحيات
- **مدير** (director) — تحكم كامل
- **محامي** (partner) — إدارة القضايا والموكلين
- **كاتب إجراءات** (clerk) — متابعة الإجراءات والجلسات

### التطبيق المحمول
- React Native / Expo
- مسح الوثائق بالكاميرا (Google Vision OCR)
- إشعارات فورية

---

## المتطلبات

- **Node.js** 18+
- **PostgreSQL** (Neon مُوصى به)
- مفتاح **Google Gemini API** (اختياري)

## التثبيت

```bash
cd Laweyrewith
cp .env.example .env
npm install
```

حرّر `.env` وأضف مفاتيحك (انظر `.env.example`).

## التشغيل

```bash
# الواجهة الأمامية (Vite — المنفذ 5000)
npm run dev

# الخادم الخلفي (Express — المنفذ 3001)
npx tsx --env-file=.env server/index.ts
```

## متغيرات البيئة

| المتغير | مطلوب | الوصف |
|---|---|---|
| `NEON_DATABASE_URL` | نعم | رابط قاعدة بيانات Neon PostgreSQL |
| `JWT_SECRET` | نعم | مفتاح توقيع التوكنات — `openssl rand -hex 64` |
| `AI_API_KEY` | لا | مفتاح Google Gemini أو OpenAI |
| `AI_PROVIDER` | لا | `gemini` أو `openai` |
| `PORT` | لا | منفذ الخادم (افتراضي: 3001) |
| `LICENSE_SECRET` | لا | مفتاح تشفير التراخيص |
| `DEPLOY_SECRET` | لا | مفتاح تحديث الكود عبر GitHub |

## هيكل المشروع

```
Laweyrewith/
├── server/              # Express API (المنفذ 3001)
│   ├── index.ts         # نقطة الدخول + health check
│   ├── routes/          # 30+ مسار API
│   │   ├── auth.ts      # المصادقة JWT
│   │   ├── crudCases.ts # CRUD القضايا
│   │   ├── archive.ts   # الأرشيف الذكي
│   │   ├── mahakim.ts   # ربط بوابة محاكم
│   │   └── ...
│   ├── lib/             # المكتبات (neonDb, aiProvider, jwtUtils)
│   └── middleware/      # auth, securityHeaders, rateLimiter
├── src/                 # React Frontend
│   ├── components/      # المكونات (Sidebar, ErrorBoundary, ...)
│   ├── pages/           # الصفحات (Dashboard, Archive, ...)
│   ├── hooks/           # React hooks (useAuth, useArchive, ...)
│   └── lib/             # أدوات مساعدة
├── shared/              # أنواع TypeScript المشتركة
└── public/              # الملفات الثابتة
```

## API الفحص الصحي

```
GET /api/health
```

```json
{
  "status": "ok",
  "version": "1.0.0",
  "uptime_human": "2h 15m 30s",
  "db": "connected",
  "morocco_time": "14:30",
  "memory_mb": 128
}
```

## الأمان

- JWT مع تجديد تلقائي
- Rate limiting على جميع المسارات الحساسة
- Security headers (CSP, HSTS, X-Frame-Options, X-Content-Type-Options)
- ErrorBoundary عام يحمي الواجهة من الانهيار
- HMAC-SHA256 لتوقيع التراخيص
- PDF مختوم بباركود QR للتحقق من صحة المستندات
- try-catch شامل على جميع مسارات API

## الترخيص

خاص — جميع الحقوق محفوظة.
