# محاماة ذكية — Moroccan Legal Practice Management System

## Overview

A comprehensive Arabic-language SaaS platform for Moroccan lawyers and law firms. The system provides case management, client tracking, court session scheduling, financial management (invoices and fee statements), AI-powered legal consultation, a legal knowledge blog, and automated court data synchronization from the Moroccan courts portal (mahakim.ma). The interface is fully RTL (right-to-left) Arabic with a role-based access control system.

The main application lives in the `Laweyrewith/` subdirectory (renamed from `buddy-mail-magic-a52e763e-1`). The root `main.py` is a placeholder and not part of the main application.

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Frontend (Vite + React, port 5000)

- **Framework**: React 18 with Vite 5 as the build tool
- **Routing**: React Router v6 with lazy-loaded secondary pages to reduce initial bundle size
- **State Management**: TanStack Query (React Query) for server state caching and real-time invalidation
- **UI Components**: shadcn/ui built on Radix UI primitives + Tailwind CSS configured for RTL Arabic layout
- **Rich Text Editing**: TipTap editor for blog articles and legal document authoring
- **Notifications**: Web Push API via service worker (`/public/sw.js`) with VAPID keys
- **Theme**: Light/dark mode toggle persisted in localStorage
- **Error Handling**: Custom `ErrorBoundary` component with auto-reload for chunk load failures (common after deployments)

The Vite dev server proxies `/api` and `/scraper` paths to the Express backend on port 3001.

### Backend (Express + TypeScript, port 3001)

- **Server**: Express.js running via `tsx` (TypeScript execution without compile step)
- **Database**: Supabase PostgreSQL — all server code uses Supabase REST API (PostgREST) via shared helper module `server/lib/supabaseAdmin.ts`
- **Database migration (completed March 2026)**: Migrated from dual-database (Neon + Supabase) to Supabase-only. All 14 server files that used Drizzle ORM now use the Supabase REST API helpers (`sbGet`, `sbInsert`, `sbUpdate`, `sbDelete`, `sbCount`, `sbRpc`). The old `db.ts` (Drizzle/Neon) is no longer imported by any file.
- **Schema**: Table definitions in `shared/schema.ts` (used for reference; runtime queries use REST API)
- **Vector Search**: Semantic search for cassation rulings uses Supabase RPC function `match_cassation_chunks`. The SQL for this function is in `supabase/migrations/20260330_vector_rpc_functions.sql` and must be applied via Supabase SQL Editor for vector search to work.
- **Key route groups**:
  - `/api/mahakim/*` — court case sync from mahakim.ma portal
  - `/api/cassation/*` — Court of Cassation rulings scraping, OCR, and management
  - `/api/admin/*` — manual release publishing system with developer panel, license-based update deployment (developer publishes releases via `POST /publish-release` with `DEV_KEY`, users see update notification only after publish, apply update via `POST /deploy` with license key → git pull + build + PM2 restart), release CRUD, license CRUD management. Key files: `data/releases.json` (published releases), `data/installed_version.json` (current version), `data/licenses.json` (licenses)
  - `/api/push/*` — Web Push subscription management
  - `/api/tasks/*` — task management, deadlines, automation rules
  - `/api/rag/*` — AI-powered legal consultation with RAG (Retrieval-Augmented Generation)
  - `/api/ai-settings/*` — AI provider configuration (status, test-key, update-key, remove-key) — director role only
  - `/api/search` — global search across cases, clients, sessions, documents
  - `/api/court-stats` — court statistics (case/session counts per court)
  - `/api/health` — health check with Morocco business hours awareness

### AI Provider System

- **Multi-provider**: Supports Google Gemini (default) and OpenAI — configurable from the dashboard at `/dashboard/ai-settings`
- **Provider module**: `server/lib/aiProvider.ts` — centralized config, env management, key testing
- **Embedding service**: `server/lib/embeddingService.ts` — calls Gemini `text-embedding-004` or OpenAI `text-embedding-3-small` for semantic search
- **Chat models**: Gemini `gemini-2.5-pro` or OpenAI `gpt-4o` — used for consultations, document generation, translations
- **Env vars**: `AI_PROVIDER` (`gemini`|`openai`), `AI_API_KEY` — set via dashboard or `.env` file
- **Backward compat**: Falls back to `LOVABLE_API_KEY` if `AI_API_KEY` is not set (legacy support)
- **Dashboard page**: `src/pages/dashboard/AISettings.tsx` — provider selection cards, key management, connection status, affected services list

### Database (Supabase PostgreSQL)

Key tables in `shared/schema.ts`:
- `profiles` — user profile data
- `user_roles` — role assignments (`director`, `partner`, `clerk`, `content_writer`, `client`, `trainee`, `procedures_clerk`, `accountant`)
- `clients` — law firm clients
- `cases` — legal cases with Mahakim sync fields
- `case_procedures` — court procedures fetched from mahakim.ma
- `court_sessions` — scheduled hearing dates
- `notifications` — in-app notifications
- `push_subscriptions` — Web Push subscriber endpoints
- `mahakim_sync_jobs` — background sync job tracking
- `accounting_entries`, `invoices`, `fee_statements` — financial records
- `cassation_rulings` — Court of Cassation decisions with full text, OCR flag, metadata, and text chunks
- `cassation_scraping_jobs` — scraping job tracking (status, progress, error logs)

### Authentication & Authorization

- **Auth Provider**: Supabase Auth (JWT-based, client-side)
- **Role System**: Custom `user_roles` table queried after login; roles control UI visibility via `RoleGuard` component and route access via `ProtectedRoute`
- **Five roles**: `director` > `partner` > `clerk` > `content_writer` > `client`

### Mahakim Court Portal Integration

The most complex integration — connects to `mahakim.ma` to fetch case status and procedures:

- **Encryption**: All API parameters are AES-256-CBC encrypted before sending; responses are decrypted. Keys are hardcoded in `server/lib/mahakim.ts`
- **API Base**: `https://www.mahakim.ma/middleware/api/` with `Authorization: Bearer test`
- **Sync Flow**: Frontend triggers `POST /api/mahakim/sync/:caseId` → Express parses the case number, looks up the court hierarchy, calls mahakim API, stores procedures in DB, sends push notification
- **Business Hours Guard**: Sync only runs during Morocco business hours (08:00–18:00 Africa/Casablanca)
- **Sync Queue**: `useSyncQueue` hook manages background batch sync (currently disabled via `SYNC_ENABLED = false` flag)
- **Alternative proxy**: `public/gas-mahakim-proxy.js` — a Google Apps Script bridge for environments where direct calls are blocked (Cloud IP blocking by mahakim.ma)

### Google Calendar Integration

Sessions can be synced to Google Calendar via Supabase Edge Functions. The `gcalAutoSync.ts` lib calls a `google-calendar-sync` Supabase function when cases are updated.

### Session Reminders

`server/lib/sessionReminders.ts` runs a scheduled job checking upcoming court sessions and sends push notifications via Web Push and stores entries in the `notifications` table.

### Python Scraper (FastAPI, port 8000) — Optional

- Scripts in `scripts/` use Playwright + playwright-stealth to scrape mahakim.ma and adala.justice.gov.ma
- Requires Cloudflare WARP proxy (`socks5://127.0.0.1:4000`) to bypass cloud IP blocks
- Currently optional/fallback — Express handles mahakim sync directly without the Python service
- PM2 `ecosystem.config.js` manages both Node and Python processes in production

### Cassation Court Rulings Scraper

- Scrapes Court of Cassation decisions from `juriscassation.cspj.ma`
- **⚠️ Geo-block**: The site is only accessible from Moroccan IPs — use WARP proxy (`socks5://127.0.0.1:4000`) or a Moroccan VPN
- **Primary Scraper (Python)**: `scripts/cassation_scraper.py` — `requests` + BeautifulSoup, multi-strategy (JSON API → HTML listing → form submit → detail enrichment), output JSON to stdout
  - Args: `--page N --limit N --chamber civil|criminal|commercial|social|administrative --year YYYY --proxy URL --no-enrich --test`
  - Called by Node.js via `child_process.spawn` on `POST /api/cassation/python-scrape` and `GET /api/cassation/python-test`
- **Fallback Scraper**: `server/lib/cassationScraper.ts` — Playwright-based (broken due to geo-block)
- **PDF Extraction**: `server/lib/pdfExtractor.ts` — uses `pdf-parse` for digital PDFs; detects OCR-only PDFs (image-based)
- **Metadata Extraction**: Auto-detects ruling number, file number, date, chamber, legal branch, subject from Arabic text
- **Text Chunking**: Smart paragraph-based chunking (1500 chars, 200 overlap) for future RAG integration
- **API Routes**: `server/routes/cassation.ts` — start/stop/progress/retry + python-scrape/python-test endpoints
- **Dashboard**: `/dashboard/cassation` — stats overview, live progress tracking, ruling browser with filters, job history
- **DB Tables**: `cassation_rulings` (rulings), `cassation_scraping_jobs` (job tracking)
- **Dependencies**: `pip install requests beautifulsoup4 lxml` (already installed)

### Document Generation (PDF & DOCX)

- **PDF**: Generated via Playwright (headless Chromium) from HTML templates in `server/routes/htmlToPdf.ts`
- **DOCX**: Generated via `html-to-docx` library in `server/routes/htmlToDocx.ts`
  - **Important**: The `html-to-docx` library crashes on HTML comments inside `<tr>` elements and on inline SVG. The `normaliseTables()` function strips these before conversion:
    1. Removes all SVG elements (replaced with empty `<span>`)
    2. Removes all HTML comment nodes via TreeWalker
    3. Expands `colspan` into extra cells, strips `rowspan`, equalizes row column counts
    4. Regex safety net strips remaining `colspan`/`rowspan`/`width`/`cellspacing`/`cellpadding` attributes
  - RTL patching: `patchDocx()` post-processes the DOCX ZIP to inject `w:bidi` for Arabic RTL support
- **Fee statement HTML**: `src/lib/generate-fee-statement-html.ts` — bilingual AR/FR layout with QR codes
- **Receipt DOCX**: Uses `docx` library directly (template approach) in `src/lib/generate-receipt-docx.ts`
- **Download triggers**: `src/lib/dynamic-pdf-downloads.ts` — client-side functions that POST to `/api/html-to-pdf` or `/api/html-to-docx`

### Legal Knowledge Base

- PDFs scraped from `adala.justice.gov.ma` (Moroccan Ministry of Justice portal)
- Stored in Supabase Storage bucket `legal-pdfs`
- Indexed for AI-powered RAG (Retrieval-Augmented Generation) legal consultation

## External Dependencies

### Supabase
- **Auth**: User authentication and session management
- **Database** (secondary): Some data (articles, blog, knowledge base) may use Supabase Postgres directly via the JS client
- **Storage**: `legal-pdfs` bucket for legal document PDFs
- **Edge Functions**: `google-calendar-sync` for Calendar integration
- **Realtime**: Used in hooks (`useClients`, `useSessions`, etc.) for live data updates via `postgres_changes`
- Required env vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`

### Neon PostgreSQL
- Primary database for Express backend
- Required env var: `DATABASE_URL`

### Google Calendar API
- OAuth tokens stored in `google_calendar_tokens` Supabase table
- Sync triggered via Supabase Edge Function

### Web Push (VAPID)
- Browser push notifications for court session reminders and sync completions
- Required env vars: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_EMAIL`

### mahakim.ma (Moroccan Courts Portal)
- External API at `https://www.mahakim.ma/middleware/api/`
- AES-256-CBC encrypted communication
- No API key required beyond `Authorization: Bearer test`
- Subject to IP blocking for cloud environments

### adala.justice.gov.ma (Ministry of Justice Portal)
- Source for legal PDF documents (laws, decrees, rulings)
- Scraped via Python scripts

### Google Fonts
- IBM Plex Sans Arabic (primary UI font)
- Playfair Display (headings)
- Loaded non-blocking via `<link>` tags in `index.html`

### PM2
- Process manager for production deployment of both Express and Python scraper
- Config in `ecosystem.config.cjs` (CommonJS format required due to `"type": "module"` in package.json)

### CloudPanel Deployment (laweyrewith.growhubtips.com)
- **Server**: Oracle Cloud ARM64 (aarch64), Ubuntu 24.04, IP `141.147.32.195`
- **SSH User**: `aaliilambarki`, port 22
- **Project Path**: `/home/aaliilambarki/htdocs/laweyrewith.growhubtips.com/Laweyrewith/`
- **Node.js**: v22 via nvm (`~/.nvm/versions/node/v22.22.1/`)
- **Process Manager**: PM2 with `ecosystem.config.cjs` reading `.env` vars
- **App Port**: 3001 (CloudPanel reverse proxy handles HTTPS → port 3001)
- **GitHub Repo**: `https://github.com/aalilamebarki/Laweyrewith.git` (branch: main)
- **Auto-deploy**: GitHub Actions workflow (`.github/workflows/deploy.yml`) — triggers on push to main, SSHes into server, pulls code, installs deps with `--legacy-peer-deps`, builds frontend with Vite, restarts PM2
- **GitHub Secrets**: `SERVER_HOST`, `SERVER_USER`, `SERVER_SSH_KEY` configured for Actions
- **Important**: Server is ARM64 — `node_modules` must be installed on the server (not copied from x86); use `--legacy-peer-deps` for npm install due to react-leaflet peer conflicts
- **Alternative deploy**: Webhook script at `scripts/deploy-webhook.js` (port 9000) for GitHub webhook-based deployments

### Court Map Page (`/court-map`)
- **Public interactive page** showing the full Moroccan judicial hierarchy
- Three view modes: Tree (hierarchical), Cards (grid), and Table
- Filters: by specialization (civil/commercial/administrative), city, and text search
- Click appellate court to expand/collapse primary courts with animation
- Click any court to see detail card with info and Mahakim portal link
- For logged-in users: badges showing active case count and upcoming sessions per court
- Stats bar at top showing court counts by type
- SEO optimized with meta tags and JSON-LD structured data
- API endpoint: `GET /api/court-stats` returns case/session counts grouped by court name
- Navigation: linked from Navbar, DashboardSidebar footer, and Blog-style nav

### Document Templates System

- **Page**: `/dashboard/document-templates` — Template library with auto-fill and export
- **Built-in Templates**: 10 Moroccan legal templates (مقال افتتاحي, مذكرة جوابية, مذكرة تعقيبية, مقال استئنافي, عريضة نقض, إنذار بالإفراغ, إنذار بالأداء, شكاية, توكيل, طلب تأجيل)
- **Auto-fill Engine**: `src/lib/template-autofill.ts` — replaces `{{PLACEHOLDER}}` tokens with client/case/court data
- **Template Definitions**: `src/lib/legal-templates.ts` — all built-in template content and metadata
- **PDF Export**: `src/lib/generate-legal-pdf.ts` — generates legal document PDFs using shared pdf-utils
- **Word Export**: Uses existing `docx-template-engine.ts` for letterhead-aware Word export
- **AI Enhancement**: Optional "تحسين بالذكاء الاصطناعي" button sends content to Gemini for legal rephrasing
- **Custom Templates**: Admin can create/edit/delete custom templates stored in `document_templates` table
- **Case Integration**: Documents tab in CaseDetail links directly to template system with pre-selected case/client
- **Schema**: `document_templates` table defined in `shared/schema.ts`

### Key npm Packages
- `drizzle-orm` + `drizzle-kit` — ORM and migrations
- `@supabase/supabase-js` — Supabase client
- `@tanstack/react-query` — server state management
- `@tiptap/*` — rich text editor
- `framer-motion` — animations
- `web-push` — Web Push notifications (server-side)
- `date-fns` — date formatting with Arabic locale
- `react-helmet-async` — SEO meta tags per page

### Navigation & SEO Components
- **SmartLink** (`src/components/SmartLink.tsx`) — Drop-in Link replacement that prefetches lazy-loaded route chunks on hover/focus for instant navigation
- **PageTransition** (`src/components/PageTransition.tsx`) — Wraps routes with framer-motion AnimatePresence for smooth fade+slide transitions between pages
- **SEOHead** (`src/components/SEOHead.tsx`) — Unified SEO component used by all public pages. Sets canonical URL, OG tags, Twitter Cards, and JSON-LD structured data
- **AutoBreadcrumb** (`src/components/AutoBreadcrumb.tsx`) — Automatic breadcrumb navigation that reads the current path and generates Arabic-labeled breadcrumbs with JSON-LD BreadcrumbList schema. Used in the Dashboard layout
- **Navbar active indicator** — The landing Navbar uses framer-motion `layoutId` for an animated underline that smoothly follows the active link
- **Sitemap XML** — Dynamic sitemap endpoint at `/sitemap.xml` (server route `server/routes/sitemap.ts`) that includes static pages, published articles, and legal documents from the database
- **robots.txt** — Updated with Sitemap directive and dashboard/auth Disallow rules