# نِـبـراس - الخبير القانوني | NIBRAS - Elite Juris — Moroccan Legal Practice Management System

## Overview

A comprehensive **bilingual (Arabic RTL + French LTR)** SaaS platform for Moroccan lawyers and law firms. The system provides case management, client tracking, court session scheduling, financial management, AI-powered legal consultation, a legal knowledge blog, automated court data synchronization from the Moroccan courts portal (mahakim.ma), a Digital Vault for secure document storage with OCR, and a professional Expo mobile app with advanced document scanning. The interface supports full RTL (right-to-left) Arabic and LTR French with language switching via `useLanguage` hook, with a role-based access control system. The project aims to streamline legal practice operations, enhance efficiency, and provide intelligent tools for legal professionals in Morocco.

## User Preferences

Preferred communication style: Simple, everyday language.

## Dashboard Design System
- **Theme**: Calm slate-blue — `--primary: 215 55% 44%`; background `210 20% 97%`.
- **Philosophy**: "Simple but powerful, simple but attractive" — white cards with subtle borders (`border-border/40`), no heavy colored backgrounds on cards, generous whitespace, minimal color use (only for status/accents).
- **Sidebar**: `w-60`, nav items `text-[13px]`, active state = thin right border + `bg-primary/10 text-primary`. Collapsible menu groups.
- **PageHeader**: 2xl title, optional icon (text-primary), subtitle below. Used by all dashboard pages.
- **Stat cards**: `bg-background` + `border-border/40`, icon + label above number. No colored card backgrounds.
- **Cards**: `shadow-none bg-background border-border/40`. Clean section headers with small icons.
- **Typography**: IBM Plex Sans Arabic 300-800. Headings tracking-tight.

## Shared Components (DRY Architecture)
**Location:** `src/components/shared/` — Always import from here before creating new components.

| Component | Usage |
|---|---|
| `CaseStatusBadge`, `TaskStatusBadge`, `TaskPriorityBadge`, `SessionStatusBadge`, `PaymentMethodBadge` | All entity status badges — import from `@/components/shared` |
| `EmptyState` | Consistent empty list/page state with icon, title, CTA |
| `LoadingSpinner`, `TableSkeleton`, `CardSkeleton` | Loading states — replace all inline spinners |
| `ConfirmDialog` | Delete/confirm dialogs — replaces AlertDialog boilerplate |
| `ActionMenu`, `QuickActions` | Action dropdowns with edit/delete/view |
| `SectionCard` | Dashboard section card wrapper |
| `PAYMENT_METHOD_META` | Payment method labels & colors (exported object) |

See `ARCHITECTURE.md` for full usage examples and guidelines.

## System Architecture

### Frontend
- **Framework**: React 18 with Vite 5.
- **UI**: shadcn/ui built on Radix UI and Tailwind CSS, configured for RTL Arabic.
- **State Management**: TanStack Query for server state caching.
- **Routing**: React Router v6 with lazy loading.
- **Notifications**: Web Push API.

### Backend
- **Server**: Express.js with TypeScript.
- **Database**: Supabase PostgreSQL, utilizing its REST API for all data operations.
- **Key Features**:
    - **Mahakim Integration**: Syncs court case data from mahakim.ma with AES-256-CBC encryption.
    - **AI Provider System**: Multi-provider support (Google Gemini, OpenAI) for RAG-powered legal consultations and document generation.
    - **Cassation Court Rulings**: Scrapes, OCRs, and manages Court of Cassation decisions, including vector search capabilities.
    - **Document Generation**: Generates PDF and DOCX documents from HTML templates with RTL support.
    - **Authentication & Authorization**: Supabase Auth with a custom role-based access control system.
    - **Google Calendar Integration**: Syncs court sessions to Google Calendar via Supabase Edge Functions.
    - **Session Reminders**: Scheduled push notifications for upcoming court sessions.
    - **Legal Knowledge Base**: Stores and indexes legal PDFs from adala.justice.gov.ma for AI RAG.
    - **Admin Features**: Manual release publishing, license management, and AI provider configuration.

### Deployment & Infrastructure
- **Deployment Target**: Oracle Cloud ARM64 with Ubuntu, managed by CloudPanel.
- **Process Management**: PM2 for both Node.js and optional Python services.
- **CI/CD**: GitHub Actions for automated deployments on push to main branch.

## Court-Based Case Management
- **Endpoint**: `GET /api/crud/cases/by-court` — returns only courts with at least 1 active case (`status = 'active'`).
- **Type Breakdown**: When total active cases > 100, the API returns `type_breakdown` per court (e.g., حوادث السير, مدني, etc.) and `show_types: true`.
- **Frontend**: `CourtGroupedView` shows courts sorted by count/name/next session. When `showTypes` is true, expanding a court shows sub-groups by case type with collapsible sections.
- **Null Court**: Cases without a court use `court_is_null=true` query param for correct filtering.
- **Files**: `crudCases.ts` (backend), `useCases.ts` (hook + CourtSummary/CourtByCourtResult types), `CourtGroupedView.tsx` (UI).

## GitHub Push (Portable)
- **Token**: Stored as `GITHUB_PAT` environment variable (Replit Secrets)
- **Script**: `bash Laweyrewith/scripts/git-push.sh` — automatically uses the saved token
- **Manual**: `git push https://x-access-token:$GITHUB_PAT@github.com/aalilamebarki/laweyrewith.git main`
- **Migration**: When moving to a new Replit account, set the `GITHUB_PAT` secret with your token and pushes will work immediately

## External Dependencies

- **Supabase**: PostgreSQL database, Authentication, Storage (for legal PDFs), Edge Functions, Realtime.
- **Neon PostgreSQL**: Primary database via `NEON_DATABASE_URL` env var (secrets stored in Replit Secrets, not .env).
- **Google Calendar API**: For syncing court sessions.
- **Web Push (VAPID)**: For browser push notifications.
- **mahakim.ma**: Moroccan Courts Portal API for case synchronization.
- **adala.justice.gov.ma**: Moroccan Ministry of Justice Portal for legal documents.
- **Google Fonts**: IBM Plex Sans Arabic and Playfair Display.
- **PM2**: Process manager for production.
- **Cloudflare WARP**: (Optional, for geo-blocked scraping).

## Bilingual Translation System (Arabic + French)

### Architecture
- **LanguageContext** (`src/context/LanguageContext.tsx`): Central translation registry with `ar` and `fr` translation maps + dual-mode `t()` function.
- **Default language**: French (`'fr'`), persisted in `localStorage` as `app_lang`.
- **Pattern**: `t('عربي', 'Français')` for inline translations (Arabic first, French second).
- **Dynamic strings**: `lang === 'ar' ? ... : ...` for interpolated variables and toast messages.
- **RTL support**: Use `ms-*`/`me-*`/`ps-*`/`pe-*` instead of `ml-*`/`mr-*`/`pl-*`/`pr-*`; `start-*`/`end-*` instead of `left-*`/`right-*`.
- **Sub-components**: Each sub-component outside the main component needs its own `useLanguage()` hook call.
- **Constant arrays**: Arrays with translatable text (e.g. `bentoItems`, `timeline`) must be defined INSIDE the component body to access `t()`.
- **Form inputs**: Email/password inputs keep `dir="ltr"` regardless of language.

### Coverage (Complete)
- **34 dashboard pages**: All translated with `useLanguage` hook
- **6 landing components**: Footer, BentoGrid, DomainsSection, StatsStrip, ToolsSection, TrustSection
- **3 public pages**: Auth, ForgotPassword, About
- **Date formatting**: `toLocaleString(lang === 'ar' ? 'ar-MA' : 'fr-FR')`

## Security Hardening (April 2026)
- **Secrets Management**: `NEON_DATABASE_URL`, `JWT_SECRET`, `AI_API_KEY` moved from `.env` to Replit Secrets. `.env` no longer contains plaintext credentials.
- **`.gitignore`**: Root and project-level `.gitignore` files exclude `.env`, `uploads/`, `node_modules/`, build output, and reports.
- **Insecure Fallbacks Removed**: `CHANGE_THIS_TO_RANDOM_SECRET_IN_PRODUCTION` replaced with JWT_SECRET-derived keys in `licenseEngine.ts`, `installFingerprint.ts`, `licenseAdmin.ts`.
- **Error Handling**: All API routes now wrapped in try-catch: `adala.ts` (search), `admin.ts` (releases + licenses CRUD), `uploads.ts` (file serve).
- **Health Check**: Enhanced `/api/health` returns status, version, uptime, memory, db status, Morocco time.
- **ErrorBoundary**: Global React ErrorBoundary in `App.tsx` catches render errors with Arabic UI and chunk-reload logic.
- **README.md**: Comprehensive bilingual documentation in `Laweyrewith/README.md`.

## Document Automation & Security System

### Request Seals (request_seals table)
- Stores security seals for every generated legal request document (Word/PDF).
- Columns: id (UUID), user_id, case_id, case_number, request_type, request_label, client_name, opponents, seal_code, format, created_at.
- Unique constraint: (user_id, case_id, request_type, client_name, opponents, format).

### Deduplication
- Before generating a document, the system checks `request_seals` for an existing record with the same case + parties + type + format.
- If a duplicate is found, a 409 response is returned with the existing seal info. The user can choose to force-regenerate.

### QR Code Verification
- Word and PDF documents contain two QR codes in the security footer: one encoding the seal code, one linking to `/verify-request/:sealCode`.
- `/verify-request/:sealCode` is a public React page that calls `/api/verify-seal/:sealCode` (public, no auth required) to check if the seal exists in the database.
- Verified seals show document metadata (case number, request type, client, date). Unverified seals show a warning.

### Security Footer Colors
- **Word (.docx)**: BLACK AND WHITE ONLY (hex: 000000, 666666, 999999). User explicitly rejected colors in Word documents.
- **PDF**: Keeps the designed colored layout (ACCENT=#5b7fa6, DARK=#2c3e50, etc.). PDF colors must NOT be changed.

### Excel Export
- GET `/api/requests/seals/export` returns a proper `.xlsx` file (using the `xlsx` package) with all request seals for the authenticated user.

### Key Files
- `Laweyrewith/server/routes/requests.ts` — DOCX generation, security footer, seal DB operations, Excel export.
- `Laweyrewith/src/lib/generate-request-html.ts` — PDF HTML generation with colored security footer.
- `Laweyrewith/src/pages/VerifyRequest.tsx` — Public verification page.
- `Laweyrewith/src/components/cases/CaseRequestsTab.tsx` — Frontend request generation with dedup handling.

## Mobile Application (LaweyrewithMobile/)

### Tech Stack
- **Framework**: Expo SDK 52 with Expo Router v4 (file-based routing)
- **Design**: Netflix-style luxury Black & White (`#000000` background, white CTAs, Readex Pro font)
- **Font**: `@expo-google-fonts/readex-pro` — 5 weights: Light/Regular/Medium/SemiBold/Bold. Always use `fonts.bold` etc. from `@/constants/colors`
- **Language**: Full Arabic RTL support, French LTR support where needed

### Design System
- Background: `#000000`, Surface: `#0c0c0c`, SurfaceElevated: `#181818`
- Primary CTA: white button (`backgroundColor: c.white`) with black text (`color: c.black`)
- Status colors: active=#00c853, pending=#448aff, suspended=#ffab00, closed=#555555
- **Never use `fontWeight`** — always use `fontFamily: fonts.bold` (etc.) from `constants/colors`

### Key Screens
- `app/(app)/scanner.tsx` — Multi-page document scanner; gallery import; server-side enhancement; PDF generation with Base64 images (critical: use `uriToBase64DataUri()`); OCR extraction; case linking; actions bottom sheet
- `app/(app)/review.tsx` — Document review: vault vs documents upload, category picker, OCR field, security strip preview, QR code on success
- `app/(app)/index.tsx` — Case list with filter tabs (الكل/نشطة/معلقة/موقوفة/مغلقة), counts, search, pull-to-refresh
- `app/(app)/clients.tsx` — Client list with avatar initials, phone/CIN metadata
- `app/(app)/add-case.tsx` — New case: title, case number, court picker, type picker, status toggle, description
- `app/(app)/add-client.tsx` — New client: individual/company toggle, Arabic+French name, 2 phones, email, CIN, address, notes
- `app/(app)/case-detail.tsx` — Case details: status card, info rows, documents list, "استيراد من بوابة المحكمة" modal (preview + import), scan button
- `app/(app)/client-detail.tsx` — Client profile with avatar, French name, notes, phone2, linked cases
- `app/(app)/settings.tsx` — Account, license status, office name editor, app info, logout with confirmation
- `app/login.tsx` — Login with server URL modal, connection indicator

### Data Flow (Scanner → Crop → Review)
1. Scanner captures photo → navigates to `crop.tsx` with URI, filter, and image dimensions
2. Crop screen user adjusts 4 corners → on confirm crops image → stores result in `lib/cropStore.ts` (singleton) → navigates back
3. Scanner reads result via `useFocusEffect` + `consumeCropResult()` → adds page to multi-page array → user can continue scanning more pages
4. When done → navigates to `review.tsx` with all page URIs → generates PDF, runs OCR, uploads to server

### Image Processing
- `expo-image-manipulator` for crop + resize + quality compression
- Filter modes: original (no-op), magic (2000px), bw/grayscale (1800px), shadow (2200px max quality)

### Key Libraries
- `react-native-qrcode-svg` + `react-native-svg` — QR code per vault document
- `expo-sharing` — PDF preview before upload (opens native share sheet)
- `expo-print` — PDF generation from HTML with RTL support
- `@react-navigation/native` — `useFocusEffect` for crop result consumption
- `expo-camera`, `expo-image-manipulator`, `expo-image-picker`, `expo-document-picker`

### Backend Integration
- Auth: Bearer token stored in `expo-secure-store`
- Cases: `GET /api/mobile/cases` — list with search/filter
- Case detail: `GET /api/mobile/cases/:id` — single case with client_name
- Case documents: `GET /api/mobile/cases/:id/documents` — scanned docs list (last 30)
- Upload to vault: `POST /api/cases/:caseId/vault` (multipart)
- Upload to documents: `POST /api/mobile/upload-document` (multipart, title includes case_number)
- OCR: `POST /api/mobile/ocr` (multipart image — Google Vision first, Tesseract.js fallback)
- Mahakim preview: `POST /api/mobile/mahakim/preview` — search court portal, return parties/session/status
- Mahakim import: `POST /api/mobile/mahakim/import` — import/update case from court portal, create court_sessions

### Scanner Navigation Params
When navigating to scanner from case-detail, pass: `{ case_id, case_title, case_number }` — scanner auto-selects the case and uses case_number in document title.
When navigating to review from scanner, pass: `{ case_id, case_title, case_number, pages }` — review generates smart title: `مسح ضوئي — ملف ${case_number} — ${date}`.