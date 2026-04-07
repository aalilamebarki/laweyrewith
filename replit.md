# محاماة ذكية — Moroccan Legal Practice Management System

## Overview

A comprehensive Arabic-language SaaS platform for Moroccan lawyers and law firms. The system provides case management, client tracking, court session scheduling, financial management, AI-powered legal consultation, a legal knowledge blog, and automated court data synchronization from the Moroccan courts portal (mahakim.ma). The interface is fully RTL (right-to-left) Arabic with a role-based access control system. The project aims to streamline legal practice operations, enhance efficiency, and provide intelligent tools for legal professionals in Morocco.

## User Preferences

Preferred communication style: Simple, everyday language.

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

## External Dependencies

- **Supabase**: PostgreSQL database, Authentication, Storage (for legal PDFs), Edge Functions, Realtime.
- **Neon PostgreSQL**: (Note: Migrated to Supabase PostgreSQL as of March 2026, but historically used).
- **Google Calendar API**: For syncing court sessions.
- **Web Push (VAPID)**: For browser push notifications.
- **mahakim.ma**: Moroccan Courts Portal API for case synchronization.
- **adala.justice.gov.ma**: Moroccan Ministry of Justice Portal for legal documents.
- **Google Fonts**: IBM Plex Sans Arabic and Playfair Display.
- **PM2**: Process manager for production.
- **Cloudflare WARP**: (Optional, for geo-blocked scraping).