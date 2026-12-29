# 02 — البنية التحتية والنشر

## السيرفر

- يُدار بـ **CloudPanel** (حسب `replit.md`: Oracle Cloud ARM64, Ubuntu).
- الموقع: موقع Node.js في CloudPanel للنطاق `laweyrewith.growhubtips.com`، Nginx يمرّر إلى المنفذ `3001`.
- مسار التطبيق على السيرفر: `~/htdocs/laweyrewith.growhubtips.com/Laweyrewith/`
  (المستخدم هو مستخدم الموقع في CloudPanel؛ يمكن فرض المسار بالـ secret `SERVER_SITE_DIR`).
- Node عبر nvm لمستخدم الموقع. العملية تُدار بـ **PM2** باسم `mahamah-server`،
  إعدادها في `Laweyrewith/ecosystem.config.cjs` (امتداد `.cjs` إلزامي لأن `package.json` فيه `"type": "module"`).
- PM2 يشغّل: `node --env-file=.env --import tsx/esm server/index.ts` — أي أن `.env` يُقرأ عند كل إعادة تشغيل.
- السيرفر نفسه يخدم ملفات الواجهة المبنية من `Laweyrewith/dist/`.
- **لا صلاحيات root** عبر GitHub (الدخول بمستخدم الموقع فقط): لا يمكن تثبيت حزم نظام مثل PostgreSQL من الـ workflow.

## النشر (GitHub Actions) — `.github/workflows/deploy.yml`

- **عند كل push إلى `main`** يمس `Laweyrewith/**`: بناء فقط على GitHub (`npm ci` + `vite build`) كفحص. **لا يلمس السيرفر.**
- **النشر الفعلي فقط بزر "Run workflow"** (workflow_dispatch) — هذا هو "التأكيد" الذي طلبه المالك لتخفيف الضغط على السيرفر.
- خطوات النشر:
  1. البناء على GitHub وتغليف `Laweyrewith/` في `release.tar.gz`
     (يُستثنى: `node_modules`, `.env`, `uploads`, `logs`, `data`, `attached_assets`, `supabase`, `docs`).
  2. رفعه بـ `appleboy/scp-action` إلى `/tmp/nibras-release` على السيرفر.
  3. على السيرفر بـ `appleboy/ssh-action`: فك الضغط فوق التطبيق، `data/` يُنسخ فقط إن لم يكن موجوداً،
     `npm ci --omit=dev` **فقط إن تغيّر `package-lock.json`** (بأولوية `nice`)، ثم `pm2 reload mahamah-server`
     (أو `pm2 start ecosystem.config.cjs` أول مرة)، ثم فحص أن `http://127.0.0.1:$PORT/` يرد، وإلا يطبع آخر سجلات PM2 ويفشل.
  4. إن لم يوجد `.env` يُنشأ ملف أدنى (`NODE_ENV`, `PORT`) مع تحذير.
- `concurrency: deploy-${{ github.event_name }}`: البناء التلقائي لا يلغي نشراً يدوياً.
- **تنبيه**: بما أن السيرفر يثبّت `--omit=dev`، أي مكتبة يستوردها السيرفر يجب أن تكون في `dependencies` لا `devDependencies`
  (حدث ذلك مع `jsdom`).

### GitHub Secrets المطلوبة (Settings → Secrets and variables → Actions)

| الاسم | إلزامي | المعنى |
|---|---|---|
| `SERVER_HOST` | نعم | IP السيرفر |
| `SERVER_USER` | نعم | مستخدم SSH للموقع في CloudPanel |
| `SERVER_PASSWORD` أو `SERVER_SSH_KEY` | واحد منهما | المالك أضاف كلمة مرور |
| `SERVER_PORT` | لا | افتراضي 22 |
| `SERVER_SITE_DIR` | لا | مسار الموقع إن لم يكن الافتراضي |

### Workflows أخرى

- `.github/workflows/probe-cassation.yml` (يدوي): يفحص هل يصل GitHub والسيرفر إلى بوابة محكمة النقض، ويطبع الصفحة مضغوطة base64 في السجل.

## متغيرات البيئة — `Laweyrewith/.env` على السيرفر فقط

لا تُرفع للمستودع أبداً (موجودة في `.gitignore`). تُعدَّل من File Manager في CloudPanel، ثم "Run workflow" لإعادة التشغيل.

| المتغير | الاستعمال |
|---|---|
| `NODE_ENV`, `PORT` (3001) | أساسي |
| `PUBLIC_URL`, `PUBLIC_DOMAIN` | روابط التحقق من الطلبات/الفواتير (الافتراضي في الكود `https://avocat.ma`) |
| `NEON_DATABASE_URL` | قاعدة البيانات. بدونه يعمل الموقع والـ API يرد 503 |
| `JWT_SECRET` | تسجيل الدخول |
| `AI_PROVIDER`, `AI_API_KEY` | Gemini |
| `LICENSE_SECRET`, `DEV_KEY`, `ADMIN_SECRET`, `ADMIN_SEED_KEY`, `INTERNAL_SECRET`, `DEPLOY_SECRET` | التراخيص والإدارة |
| اختيارية: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_EMAIL`, `GOOGLE_VISION_API_KEY`, `LIBREOFFICE_BIN`, `CHROMIUM_PATH`, `LICENSE_VALIDATION_URL`, `UPDATE_SERVER_URL`, `GITHUB_OWNER/REPO/BRANCH` | ميزات إضافية |

## ملفات قديمة متعلقة بالنشر

- `deploy.sh` في الجذر: سكربت إعداد أول قديم (يدوي عبر SSH). لم يعد ضرورياً مع الـ workflow. أُزيلت منه الأسرار.
- `Laweyrewith/nginx.cloudpanel.conf`: مثال إعداد Nginx.
- `scripts/`, `Laweyrewith/update.sh`, `Laweyrewith/scripts/auto-update.sh`: أدوات من مرحلة Replit.
