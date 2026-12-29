# محاماة ذكية — Moroccan Legal Practice Management System

## Overview
A comprehensive Arabic-language SaaS platform for Moroccan lawyers. Built with React + Vite on the frontend, Express + Neon PostgreSQL on the backend, and a separate FastAPI scraper service for the Moroccan court portal.

## SEO / GEO Layer (2025)
### New Files
- **`src/lib/contentService.ts`** — CMS-ready API abstraction layer. Swap `VITE_CMS_ADAPTER` env var to `sanity`, `contentful`, or `strapi` to switch backends. In-memory cache (1 min TTL). Exposes `listArticles`, `getArticle`, `getRelated`.
- **`src/lib/articleSchema.ts`** — Dynamic JSON-LD builder. Generates: `Article`, `FAQPage`, `BreadcrumbList`, `Organization`, `WebSite`, `WebPage` schemas per article.
- **`src/components/article/ArticleRenderer.tsx`** — Smart HTML renderer with entity recognition (legal terms → internal/Wikipedia links), image lazy-loading with explicit dimensions (CLS prevention), heading ID injection for ToC.
- **`src/components/article/RelatedArticlesGrid.tsx`** — Semantic related articles with tag-based relevance scoring and proper `<article role="listitem">` markup.
- **`src/components/article/TagsCloud.tsx`** — Tag and entity navigation component. Tags link to `/blog?tag=X`, external entities get `rel="noopener noreferrer"`.

### Updated Files
- **`src/components/SEOHead.tsx`** — Added: `imageWidth/Height/Alt` for OG, `author/section/tags` for article OG, `preloadImage` for LCP, Twitter `image:alt`, expanded robots meta, `twitter:site`.
- **`index.html`** — DNS prefetch for Google Fonts + Unsplash, preload strategy for IBM Plex Sans Arabic (font-display: swap via Google), theme-color for dark mode, inline critical font-family CSS.
- **`src/index.css`** — Entity link styles, GEO lead emphasis, skip-to-content (WCAG 2.2), speakable markers, CLS-safe cover skeleton, improved print styles.
- **`src/pages/BlogArticle.tsx`** — Uses ContentService (not raw apiGet), buildAllArticleSchemas, ArticleRenderer, RelatedArticlesGrid, TagsCloud, preloadImage, skip-to-content link, full article/section/author OG tags.

## Architecture

### Frontend (port 5000)
- **Framework**: React 18 + Vite 5
- **Routing**: React Router v6
- **State**: TanStack Query (React Query)
- **UI**: Shadcn/ui + Tailwind CSS (RTL Arabic layout)
- **Auth**: Custom JWT Auth — `src/lib/authClient.ts` (localStorage token `auth_token`); use `getAuthToken()` / `getAuthHeaders()` directly. `src/integrations/supabase/client.ts` is a no-op stub (auth + storage + functions) — zero real Supabase code remaining.

### Backend — Express (port 3001)
- **Server**: Express.js (TypeScript, tsx) — `npm run server`
- **Database**: Neon PostgreSQL (external — `NEON_DATABASE_URL` secret) — direct pg Pool, no RLS
- **DB helper**: `server/lib/neonDb.ts` — `dbSelect, dbSelectOne, dbInsert, dbUpdate, dbDelete, dbUpsert, dbQuery`
- **Schema**: `scripts/neon-schema.sql` — all 30+ tables, applied to Neon, no RLS
- **Auth middleware**: `server/middleware/auth.ts` — verifies JWT locally via `jsonwebtoken` (JWT_SECRET env var), extracts userId+officeId from Neon profiles/user_roles
- **Auth system**: Fully custom JWT — `server/routes/auth.ts` handles login/register/forgot-password/reset/update-password/invite; `server/lib/jwtUtils.ts` signs/verifies 7-day JWTs; `auth_users` table in Neon stores hashed passwords (bcrypt). Zero Supabase.
- **File storage**: Local filesystem via `uploads/` directory — `server/routes/uploads.ts` (multer-based POST/GET/DELETE). Files served at `/api/uploads/:bucket/:filename`.
- **Frontend auth wrapper**: `src/integrations/supabase/client.ts` exports `supabase = { auth: authClient, storage: storageFrom wrapper, functions: stub }` — kept as compatibility shim, all real code now uses `getAuthToken()` / `storageFrom()` directly
- **CRUD API** (`/api/crud/*`): All frontend DB access goes through Express API, not directly to any database
  - `server/routes/crudCases.ts` — cases (excludes archived via `is_archived IS NOT TRUE`), clients, court-sessions, case-opponents, case-procedures, joined cases endpoints (GET/POST/DELETE `/cases/:id/join`, GET `/cases/by-court`)
  - `server/routes/archive.ts` — Judicial Stage Archive System: self-migrating schema (adds `case_category`, `is_archived`, `archived_at`, `archive_ref`, `parent_case_id`, `judgment_text` columns + indexes). Three judicial stages: primary (ابتدائي/IBT), appeal (استئنافي/IST), cassation (نقض/NQD). Features: paginated cases by stage, archive/unarchive, archive-and-escalate (archives current + creates linked case for next stage with judgment text), linked cases chain (parent→child relationships), document import from previous stage, central archive with year+stage+search filters, stats, multi-sheet Excel export. Ref format: `ARCH-YYYY-TYPE-SEQ`
  - `server/routes/crudFinancial.ts` — invoices, fee-statements, accounting-entries, letterheads, invoice-receipts-audit
  - `server/routes/crudDocuments.ts` — generated-documents, document-references, document-attachments, legal-documents, document-templates
  - `server/routes/crudMisc.ts` — articles, comments, notifications, profiles, dashboard-stats, site-settings, notification-preferences, newsletter-subscribers, google-calendar-tokens, user-roles, legal-deadlines, activity/team
- **Frontend API helper**: `src/lib/api.ts` — `apiGet, apiPost, apiPut, apiDelete, apiPublicGet` (auto-attaches Supabase JWT)
- **Data migrated**: 11,251 rows from Supabase → Neon (see `scripts/migrate-supabase-to-neon.ts`)
- **License system**: `server/routes/licenseAdmin.ts` (CRUD), `server/routes/license.ts` (activate/status), `server/routes/setup.ts` (wizard), `server/lib/licenseEngine.ts` (HMAC-SHA256), `server/lib/installFingerprint.ts` (fingerprint)
- **Setup wizard**: `src/pages/Setup.tsx` — 4-step install wizard; checks `/api/setup/status`, redirects to `/auth` if `setup_complete=true`; for new installs walks DB→License→Admin creation
- **License admin panel**: `src/pages/LicenseManager.tsx` — director-only at `/dashboard/licenses`; generates/revokes/renews license keys via `/api/admin/licenses`; uses HMAC-SHA256 signed payload with fingerprint binding
- **DB setup columns**: `site_settings.setup_complete` (bool), `site_settings.install_id` (uuid); `license_keys.fingerprint`, `.domain`, `.grace_until`, `.last_validated_at`, `.validation_failures`
- **Neon functions**: `next_accounting_number(user_id, type)` — sequential accounting numbers
- **Scraper proxy**: `/scraper/*` routes forward to FastAPI on port 8000
- **Mahakim sync API**: `server/routes/mahakim.ts`
  - `POST /api/mahakim/sync/:caseId` — مزامنة ملف واحد
  - `POST /api/mahakim/sync-all` — مزامنة جميع الملفات المسجّلة
  - `GET /api/mahakim/jobs` — سجل مهام المزامنة
  - `GET /api/mahakim/case/:caseId/procedures` — إجراءات ملف
- **Push Notifications API**: `server/routes/push.ts`
  - `GET /api/push/vapid-key` — VAPID public key
  - `POST /api/push/subscribe` — subscribe (auth required)
  - `POST /api/push/unsubscribe` — unsubscribe (auth required)
- **Court Map API**: `server/routes/courts.ts`
  - `GET /api/courts/stats` — court case/session stats (auth required)
  - `GET /api/courts/analytics` — court analytics: by type, top courts, monthly trend, financials (auth required)
- **Adala Portal API**: `server/routes/adala.ts` (public — no auth)
  - `GET /api/adala/rulings` — cached cassation rulings (1h TTL); tries adala.justice.gov.ma, falls back to static notable rulings; used by CourtNaqd.tsx AdalaSection component
- **Task Management API**: `server/routes/tasks.ts`
  - `GET /api/tasks` — list tasks (filtered by status, assignee, priority, case)
  - `GET /api/tasks/my` — user's pending/overdue tasks
  - `GET /api/tasks/stats` — task counts by status
  - `POST /api/tasks` — create task (auto-notifies assignee)
  - `PUT /api/tasks/:id` — update task
  - `DELETE /api/tasks/:id` — delete task
  - `GET /api/tasks/:id/comments` — task comments
  - `POST /api/tasks/:id/comments` — add comment
  - `GET /api/tasks/deadlines` — legal deadlines with case info
  - `POST /api/tasks/deadlines` — create deadline (auto-calculates end date)
  - `PUT /api/tasks/deadlines/:id` — update deadline
  - `DELETE /api/tasks/deadlines/:id` — delete deadline
  - `GET /api/tasks/automation-rules` — automation rules
  - `POST /api/tasks/automation-rules` — create rule
  - `PUT /api/tasks/automation-rules/:id` — update rule
  - `DELETE /api/tasks/automation-rules/:id` — delete rule
  - `GET /api/tasks/team-members` — office team members
- **Case Opponents Batch Role API**: `server/routes/crudCases.ts`
  - `PUT /api/crud/case-opponents/batch-role` — batch update `lawyer_role` for multiple parties (client/opponent/joined_party_by_lawyer/null)
  - DB column: `case_opponents.lawyer_role` (migration: `0008_case_opponents_lawyer_role.sql`)
  - `lawyer_role` is separate from `party_type` (court-assigned role preserved from mahakim.ma)
- **Custom Request Templates API**: `server/routes/customTemplates.ts`
  - `GET /api/custom-templates` — list user's saved templates
  - `POST /api/custom-templates` — create template (name, recipient_title, subject, body_text, attachments)
  - `PUT /api/custom-templates/:id` — update template
  - `DELETE /api/custom-templates/:id` — delete template
  - DB table: `custom_request_templates` (migration: `0007_custom_request_templates.sql`)
- **Cron jobs**: Session reminders (every 30min), Auto sync (hourly), Retry sync (every 30min), Task reminders & deadline checks (every 60min)
- **Key libs**: `server/lib/pushService.ts`, `server/lib/sessionReminders.ts`, `server/lib/gcalAutoSync.ts`, `server/lib/notificationDispatcher.ts`, `server/lib/embeddingService.ts`, `server/lib/taskAutomation.ts`, `server/lib/taskReminders.ts`
- **DB tables**: `push_subscriptions`, `session_reminders_sent`, `notification_preferences`, `tasks`, `task_comments`, `legal_deadlines`, `task_automation_rules`
- **RAG System API**: `server/routes/rag.ts`
  - `POST /api/rag/embed/start` — start batch embedding pipeline (admin only)
  - `POST /api/rag/embed/stop` — stop embedding job (admin only)
  - `GET /api/rag/embed/progress` — embedding job progress
  - `GET /api/rag/embed/stats` — embedding statistics
  - `POST /api/rag/search` — semantic search in cassation rulings (pgvector cosine similarity)
  - `POST /api/rag/consult` — AI consultation with RAG context
  - `POST /api/rag/generate-doc` — document generation with RAG context
  - `POST /api/rag/rag-context` — fetch RAG context (used by AIConsultation & DocumentGenerator)
- **DB tables (RAG)**: `cassation_chunks` (chunk text + `vector(768)` embedding via pgvector, linked to `cassation_rulings`, HNSW index)
- **AI Gateway**: Uses LOVABLE_API_KEY with Lovable AI gateway — `/v1/embeddings` for text-embedding-004, `/v1/chat/completions` for Gemini
- **RAG Integration**: AIConsultation.tsx and DocumentGenerator.tsx automatically fetch RAG context from `/api/rag/rag-context` before calling Supabase edge functions

### Mahakim Scraper — TypeScript/Node.js (integrated in Express 3001)
- **Engine**: Playwright + Chromium (NixOS bundled at `/nix/store/*/bin/chromium`)
- **Integration**: `server/scraper/mahakim.ts` — direct `runSearch()` import (no HTTP overhead)
- **Router**: `server/routes/scraperNode.ts` — `/scraper/api/search`, `/scraper/api/health`, `/scraper/api/diagnose`
- **Python scraper (port 8000)**: Still running as optional fallback (not used by default)
- **Chromium detection**: `which chromium` → cached in `_chromiumPathCache` (no blocking /nix/store glob)

## Multi-Tenancy (نظام المكاتب المتعدد)
- **Architecture**: Each law office is fully isolated via `office_id` on all tenant tables + Supabase RLS policies
- **Office table**: `offices` stores name, address, phone, email, logo_url per office
- **Auto-assignment**: DB trigger `set_office_id_on_insert()` auto-sets `office_id` on every insert using `get_user_office_id()` (SECURITY DEFINER function)
- **Auto-registration**: `handle_new_user_office()` trigger fires AFTER INSERT on `auth.users`, creates an office and assigns user as `director`
- **RLS policies**: All table policies filter by `office_id = get_user_office_id()` — frontend queries need no explicit office_id filters
- **Server-side**: Express routes use `resolveOfficeId()` helper from `server/lib/resolveOffice.ts` to filter by office
- **Settings**: Office info (name, address, etc.) managed in Settings page from `offices` table; restricted to director/partner roles
- **Migration**: `supabase/migrations/20260328000001_multi_tenancy_offices.sql`
- **Affected tables**: profiles, user_roles, cases, clients, court_sessions, invoices, fee_statements, accounting_entries, articles, generated_documents, letterheads, notifications, push_subscriptions, case_opponents, case_procedures, accounting_counters, mahakim_sync_jobs, document_attachments, reference_documents, required_actions, notification_preferences, session_reminders_sent, google_calendar_tokens, site_settings, tasks, task_comments, legal_deadlines, task_automation_rules

## Features
- Case management (ملفات القضايا) with court-centric view and joined cases system
- Court-centric view: cases grouped by court with expandable cards, sort by count/alpha/session, quick filter
- Joined cases (ملفات منضمة): link related cases together via `joined_to_case_id`, view/manage in CaseDetail tab
- Client management (إدارة الموكلين)
- Court session tracking with Google Calendar integration
- AI legal chat (RAG with Moroccan law corpus)
- AI document generation (letters, motions, fee statements)
- Automated court data scraping from mahakime.justice.gov.ma
- Legal document scraping from adala.justice.gov.ma
- Task management (Kanban + list view, task assignment, priority, due dates)
- Legal deadlines tracker (appeal 30d, cassation 30d, opposition 10d — auto-calculated from notification date)
- Task automation engine (auto-create tasks on events: new session, mahakim update, new case)
- Financial management (invoices, fee statements, accounting entries)
- Multi-channel smart notifications:
  - Push notifications (web-push with VAPID keys, service worker)
  - Auto Google Calendar sync after mahakim sync
  - Smart session reminders (24h + 1h before, cron every 30min)
  - In-app notifications with real-time bell indicator
- Comprehensive court map (خريطة المحاكم):
  - Interactive hierarchy: محكمة النقض → 32 appellate courts → 120+ primary courts
  - 4 view modes (tree/cards/table/map), 3 tabs (civil/commercial/administrative)
  - Interactive Leaflet map with OpenStreetMap tiles, colored markers by court category, marker clustering
  - GPS navigation: one-click directions (deep-link on mobile, Google Maps on desktop) + copy address
  - 163 individual court detail pages at `/court-map/:courtSlug` with:
    - Mini Leaflet map, address, postal code, GPS button
    - JSON-LD (GovernmentBuilding + BreadcrumbList), per-page meta tags
    - Related courts sidebar: parent, children, siblings, same-city courts
  - All court pages included in XML sitemap (163 URLs)
  - Search/filter, smart badges for logged-in users, SEO meta + JSON-LD
  - Court analytics: pie chart by type, top courts bar chart, monthly trend, financial table
  - Dashboard court-type distribution cards and case-type badges
  - Key packages: leaflet@1.9.4, react-leaflet@4.2.1, react-leaflet-cluster
- Pre-litigation auto-deadlines: when an إنذار or صلح document is created, the system auto-creates a legal deadline (15 days for notices, 30 days for conciliation) with notifications
- Knowledge base of Moroccan laws and rulings

## Scraper API Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Server health check |
| GET | `/api/diagnose` | Test connection to mahakim.ma + screenshot |
| POST | `/api/search` | Synchronous case search |
| POST | `/api/search/async` | Async search with webhook callback |
| GET | `/api/screenshots` | List saved screenshots |
| GET | `/api/screenshot/{name}` | View a saved screenshot |

### POST /api/search — Request Body
```json
{
  "numero": "123",
  "code": "1401",
  "annee": "2024",
  "court": "الدار البيضاء",
  "webhook_url": "https://...",
  "case_id": "uuid",
  "use_proxy": false
}
```

### Response
```json
{
  "status": "success|no_results|blocked|error|no_data_extracted",
  "case_number": "123/1401/2024",
  "case_info": { "القاضي": "...", "الشعبة": "..." },
  "procedures": [{ "التاريخ": "...", "الإجراء": "..." }],
  "next_session_date": "2025-03-15",
  "screenshots": ["/tmp/..."]
}
```

## Project Structure
```
├── src/               # React frontend
│   ├── components/    # UI components (incl. InteractiveCourtMap, DirectionsButton)
│   ├── hooks/         # React Query data hooks
│   ├── pages/         # Route pages (incl. CourtDetail.tsx for /court-map/:slug)
│   ├── lib/           # Utilities (PDF, DOCX, formatters, handle-error, court-mapping.ts with geo data)
│   │   ├── formatters.ts  # Central currency/date/phone formatters — formatAmount (UI), fmtMoney (docs), formatCurrency, etc.
│   │   └── handle-error.ts # getErrorMessage(err) — safe error message extraction
│   └── integrations/supabase/  # Supabase auth client
├── server/            # Express backend
│   ├── index.ts       # Server entry + scraper proxy
│   └── (removed)      # Database connection (migrated to Supabase REST)
├── scraper/           # Python FastAPI scraper service
│   ├── main.py        # FastAPI app (Playwright + stealth)
│   └── requirements.txt  # Python dependencies
├── shared/
│   └── schema.ts      # TypeScript type definitions (all tables)
├── scripts/           # Python scraping scripts (CLI tools)
│   ├── mahakim_scraper.py   # Core scraper (CLI)
│   ├── sync_mahakim.py      # Selenium-based sync
│   ├── scrape_adala.py      # Adala.ma scraper
│   ├── download_legal_pdfs.py
│   └── setup.sh       # One-shot server setup (Ubuntu/Debian)
├── supabase/
│   ├── functions/     # Original Edge Functions (reference)
│   └── migrations/    # Original SQL migrations (reference)
├── .env.example       # All required env vars with comments
├── ecosystem.config.cjs  # PM2 config (production)
├── (removed drizzle.config.ts)
└── vite.config.ts
```

## Environment Variables
- `NEON_DATABASE_URL` — Neon PostgreSQL connection string (required)
- `JWT_SECRET` — Secret for signing JWT tokens (required)
- `LOVABLE_API_KEY` — API key for Lovable AI Gateway (optional — AI/RAG features return 503 if absent)
- `PORT` — Express server port (default: 3001)
- `SCRAPER_URL` — FastAPI scraper URL (default: http://localhost:8000)
- `CHROMIUM_PATH` — Override Chrome path (auto-detected if empty)
- `USE_PROXY` — `false` (set to `true` + WARP for Cloud IP bypass)
- `WARP_PROXY` — `socks5://127.0.0.1:4000` (Cloudflare WARP address)

## Chromium Detection (priority order)
1. `CHROMIUM_PATH` env var (explicit override)
2. `google-chrome-stable` / `chromium-browser` from PATH
3. Fixed paths: `/usr/bin/google-chrome`, `/opt/google/chrome/…`
4. Playwright bundled Chromium (`~/.cache/ms-playwright/`)
5. Replit NixOS dynamic glob (no hardcoded version hash)

## Workflows
1. **Start application** — `npm run dev` (Vite on port 5000)
2. **Express API Server** — `npm run server` (Express on port 3001)
3. **Mahakim Scraper API** — `python3 scraper/main.py` (FastAPI on port 8000)

## Development Commands
- `npm run dev` — Start Vite frontend dev server
- `npm run server` — Start Express API server
- (removed: db:push, db:studio — migrated to Supabase)
- `npm run build` — Build frontend to `dist/`

## Court Map — Public Legal Guide Pages
Static informational pages at `/court-map/*` — fully SEO-optimized with JSON-LD structured data (Article + BreadcrumbList + FAQPage), Helmet meta tags, canonical URLs, and OG/Twitter cards. All use `CourtSubpageLayout` shared shell.

| Route | Page | Content |
|---|---|---|
| `/court-map` | CourtMap.tsx | Main map — interactive tree/cards/table/map views + الدليل القانوني links |
| `/court-map/محكمة-النقض` | CourtNaqd.tsx | 7 chambers (corrected), conditions + KAFALA exemptions, DIC note, grounds, deadlines, Adala portal section, FAQ |
| `/court-map/درجات-التقاضي` | CourtDegrees.tsx | 3 degrees, deadlines table (penal cassation=10d الفصل528, social appeal=15d), suspensive effects, FAQ |
| `/court-map/الاختصاص-القضائي` | CourtJurisdiction.tsx | Material/local/value jurisdiction; commercial court threshold corrected (طبيعة التجارية لا القيمة — م.5 ق.53-95) |
| `/court-map/المحاكم-التجارية` | CourtCommercial.tsx | 8 cities, jurisdiction, composition, procedure, file codes |
| `/court-map/المحاكم-الادارية` | CourtAdministrative.tsx | 7 cities, jurisdiction, annulment procedure, deadlines table enhanced (وقف التنفيذ الاستعجالي م.24), file codes |
| `/court-map/رموز-الملفات-القضائية` | CourtFileCodes.tsx | Interactive searchable/filterable table: civil+family(51xx/52xx)+penal+commercial+administrative+land; new 'قضاء الأسرة' filter category |
| `/court-map/صعوبات-المقاولة` | CourtDifficulties.tsx | 3 procedures with distinct codes (83xx/84xx/85xx corrected), legal refs مدونة التجارة, actors, deadlines |
| `/court-map/:courtSlug` | CourtDetail.tsx | Individual court pages (dynamic, from COURT_HIERARCHY) |

**Shared component**: `src/components/CourtSubpageLayout.tsx` — nav, breadcrumbs, footer with subpage navigation grid.
**Route priority**: Static Arabic-slug routes are registered BEFORE `:courtSlug` in App.tsx.
**SITE_URL**: `https://www.mouhami-ma.com` (canonical base for all court pages).

## Production Deployment (Ubuntu/Debian VPS)
```bash
# First time only:
sudo bash scripts/setup.sh

# Start all services:
npm run start:prod

# Monitor:
npm run logs
npm run restart
```

## WARP Proxy Setup (for production scraping)
If mahakim.ma blocks Cloud IPs, enable Cloudflare WARP:
```bash
curl -fsSL https://pkg.cloudflareclient.com/install.sh | sudo bash
warp-cli connect
# Then set USE_PROXY=true in environment variables
```

## Security Architecture
- **Auth middleware**: `server/middleware/auth.ts` — `requireAuth` verifies JWT (custom, signed with JWT_SECRET) and attaches `req.user` (userId, officeId) to all protected routes
- **Protected routes**: All `/api/*` routes except public endpoints require `Authorization: Bearer <token>` header
- **Public PDF routes**: `/api/invoice-pdf/:uuid`, `/api/fee-statement-pdf/:uuid` — intentionally auth-free (UUID-based security) but rate-limited
- **Rate limiting**: `server/middleware/rateLimits.ts` — global (100 req/15min), PDF generation (10 req/min), save operations (30 req/min)
- **Security headers**: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY` on all responses
- **JWT system**: 7-day tokens, stored in localStorage as `auth_token` + `auth_user`. Use `getAuthToken()` / `getAuthHeaders()` (sync) from `src/lib/authClient.ts`

## Key Data (Production Neon DB)
- **Default office**: `dc5a9843-6fd3-4171-985f-bf0d3bf6d3fa` — "مكتب محاماة ذكية"
- **Admin user**: `admin@admin.com` / `Admin2026!` — UUID `585e61b5-6cdb-485c-bece-e53132e2cb55`, role: director
- **All users** must have `profiles.office_id` + `user_roles.office_id` set — else they get 403 on most endpoints
- **Cassation tables**: `cassation_rulings`, `cassation_chunks` (pgvector 768-dim), `cassation_scraping_jobs` — created with `CREATE EXTENSION IF NOT EXISTS vector`
- **AI features** (RAG consult / doc generation / semantic search): require `LOVABLE_API_KEY` env var; return 503 gracefully when absent

## Internationalization Rules (i18n — قواعد ثابتة لا تتغير)

### Language System
- Default language: **Arabic (`ar`)** — stored in `localStorage` under key `app_lang`
- Translation helper: `const { t, lang } = useLanguage()` — `t('عربي', 'Français')`
- Always use `useLanguage()` in every component that displays text, toasts, or error messages
- `index.html` MUST have `lang="ar" dir="rtl"` as the default (Arabic is the default language). The LanguageContext updates these dynamically, but the HTML default ensures correct initial render on mobile.

### Logo Direction Rule (IMPORTANT)
- Logo links/containers (`<Link>` or `<div>` containing Scale icon + text) must NOT have a forced `dir` attribute
- The natural RTL/LTR behavior is the CORRECT behavior:
  - **Arabic (RTL):** icon (first DOM child) appears on the RIGHT of text ✓
  - **French (LTR):** icon (first DOM child) appears on the LEFT of text ✓
- DOM order is always: `[Scale icon div]` then `[span text]` — let flex + page direction handle visual placement
- Do NOT add `dir="ltr"` to logo elements (this was reverted — it forced icon always on left which is wrong for Arabic)

### Direction Rules (RTL/LTR)
| Context | Arabic (ar) | French (fr) |
|---|---|---|
| Page/dialog container | `dir="rtl"` | `dir="ltr"` |
| General text inputs | `dir="rtl"` | `dir="ltr"` |
| **Case number inputs (رقم الملف)** | `dir="ltr"` always (structured numeric code) | `dir="ltr"` |
| Toast notifications | Arabic text | French text |
| Date locales | `ar-MA` | `fr-MA` |
| date-fns locale | `ar` (import from `date-fns/locale`) | `fr` |

### Number / Case-Number Display Rule
- **Case number input** (`CaseNumberInput.tsx`):
  - Arabic: `dir="rtl"`, `textAlign: 'right'` — cursor on the RIGHT, placeholder on the RIGHT
  - French: `dir="ltr"`, `textAlign: 'left'` — cursor on the LEFT, placeholder on the LEFT
  - Uses native `placeholder` prop (no custom overlay div) — the parent component passes the localized placeholder
  - Numbers still display LTR within RTL context (Unicode bidi algorithm handles this automatically)
  - DO NOT force `dir="ltr"` on the input — the direction must follow the active language

### Toast / Notification Rules
- ALL `toast.success()`, `toast.error()`, `toast.warning()` calls **must** use `t('ar text', 'fr text')` or `lang === 'ar' ? 'ar text' : 'fr text'`
- NEVER hardcode French-only or Arabic-only strings in toasts
- `SyncBanners.tsx` uses `useLanguage()` and formats dates with `lang === 'ar' ? 'ar-MA' : 'fr-MA'` locale

### Arrows & Direction in RTL context
- Back/navigation arrows: use `ArrowLeft` in Arabic UI, `ArrowRight` in French — `lang === 'ar' ? <ArrowLeft /> : <ArrowRight />`
- Calendar navigation: in RTL, ChevronLeft = next (+1), ChevronRight = prev (-1)
- Breadcrumb separators: use `ChevronLeft` in Arabic, `ChevronRight` in French
- Icon margins: use `me-*` (margin-end) not `mr-*`/`ml-*` — `me` adapts to RTL/LTR automatically
- Side borders: use `border-s-*` (border-inline-start) not `border-l-*` — adapts to RTL/LTR
- Indentation: use `ms-*`/`ps-*` (margin/padding-inline-start) not `ml-*`/`pl-*`
- Sidebar sheet: opens from RIGHT in Arabic (RTL), LEFT in French (LTR) — `useDirection().sheetSide`
- Notification sheet: opens from LEFT in Arabic (RTL), RIGHT in French (LTR) — opposite of sidebar
- Stat cards: use vertical stack (label above, count below) not horizontal flex to avoid RTL confusion

### Sheet Component (IMPORTANT)
- `sheet.tsx` uses **physical** CSS positioning (`left-0`/`right-0`) NOT logical (`start-0`/`end-0`)
- This is intentional: the slide animations (`slide-in-from-left`/`slide-in-from-right`) are physical
- `useDirection()` handles the flipping: `sheetSide = isRTL ? 'right' : 'left'` for sidebar
- DO NOT convert Sheet to logical CSS — it will break animations in RTL

### Public Page Layout (IMPORTANT)
- All public pages use `PublicLayout.tsx` (`src/layouts/PublicLayout.tsx`) which provides shared Navbar + Footer + dynamic `dir`
- Layout route in App.tsx: `<Route element={<PublicLayout />}>` wraps all public content pages
- Individual pages do NOT include their own Navbar or Footer — the layout provides them
- Pages add `pt-20` to their outer div to account for the fixed Navbar height (`h-16 md:h-20`)
- `Index.tsx` is also wrapped by `PublicLayout` — it renders only its sections (HeroSection, BentoGrid, etc.)
- Standalone routes (auth, setup, verify, invoice-preview) are NOT wrapped in PublicLayout
- `BlogArticle.tsx` has a secondary toolbar strip for article actions (print, PDF, bookmark, focus, share)
- `AIConsultation.tsx` shows a "استشارة جديدة" button inline when in chat mode
- NEVER add inline `<nav>` to public pages — use the shared Navbar via layout
- Landing page components (BentoGrid, ToolsSection, DomainsSection, etc.) use `flex justify-between` which auto-adapts with RTL
- Top bar position: use `inset-x-0` not `left-0 right-0` for decorative overlays

## Migration Notes
- Migrated from Lovable (Supabase-only) to Replit (Neon + Express + FastAPI)
- `lovable-tagger` removed; `@vitejs/plugin-react` only
- Database types defined as TypeScript interfaces in `shared/schema.ts` (migrated from Drizzle ORM)
- Supabase Edge Functions preserved as reference in `supabase/functions/`
- Chromium installed at `/tmp/playwright` (persistent across restarts with env var)
