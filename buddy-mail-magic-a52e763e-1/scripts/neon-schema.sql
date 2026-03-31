-- ================================================================
-- Neon Schema - محاماة ذكية
-- مستخرج من types.ts (source of truth للقاعدة الحية)
-- بدون RLS / auth.uid() — الأمان يُدار بالـ backend
-- ================================================================

-- Extensions
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enum
DO $$ BEGIN
  CREATE TYPE app_role AS ENUM (
    'director','partner','clerk','content_writer',
    'client','trainee','procedures_clerk','accountant'
  );
EXCEPTION WHEN duplicate_object THEN null; END $$;

-- updated_at trigger
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = now(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

-- next_accounting_number(user_id, type) — إنشاء رقم تسلسلي للمحاسبة
CREATE OR REPLACE FUNCTION next_accounting_number(_user_id UUID, _type TEXT)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
  _year INT := EXTRACT(YEAR FROM now());
  _seq  INT;
BEGIN
  INSERT INTO accounting_counters (user_id, fiscal_year)
  VALUES (_user_id, _year)
  ON CONFLICT (user_id, fiscal_year) DO NOTHING;

  IF _type = 'fee_statement' THEN
    UPDATE accounting_counters
       SET last_fee_statement_number = last_fee_statement_number + 1
     WHERE user_id = _user_id AND fiscal_year = _year
     RETURNING last_fee_statement_number INTO _seq;
  ELSIF _type = 'invoice' THEN
    UPDATE accounting_counters
       SET last_invoice_number = last_invoice_number + 1
     WHERE user_id = _user_id AND fiscal_year = _year
     RETURNING last_invoice_number INTO _seq;
  ELSE
    RAISE EXCEPTION 'Unknown type: %', _type;
  END IF;

  RETURN _year || '-' || LPAD(_seq::TEXT, 4, '0');
END;
$$;

-- ── offices ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS offices (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL DEFAULT 'مكتب محاماة',
  email      TEXT,
  phone      TEXT,
  address    TEXT,
  logo_url   TEXT,
  plan       TEXT NOT NULL DEFAULT 'free',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_offices_updated_at
  BEFORE UPDATE ON offices FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── profiles ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS profiles (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL UNIQUE,
  full_name  TEXT,
  phone      TEXT,
  avatar_url TEXT,
  office_id  UUID REFERENCES offices(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON profiles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE INDEX IF NOT EXISTS idx_profiles_user_id ON profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_profiles_office_id ON profiles(office_id);

-- ── user_roles ───────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS user_roles (
  id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id   UUID NOT NULL,
  role      app_role NOT NULL,
  office_id UUID REFERENCES offices(id) ON DELETE CASCADE,
  UNIQUE (user_id, role)
);
CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON user_roles(user_id);

-- ── clients ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS clients (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name     TEXT NOT NULL,
  full_name_fr  TEXT,
  email         TEXT,
  phone         TEXT,
  address       TEXT,
  cin           TEXT,
  notes         TEXT,
  user_id       UUID,
  office_id  UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_clients_updated_at
  BEFORE UPDATE ON clients FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE INDEX IF NOT EXISTS idx_clients_office_id ON clients(office_id);

-- ── cases ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS cases (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title                     TEXT NOT NULL,
  case_number               TEXT,
  case_type                 TEXT,
  court                     TEXT,
  court_level               TEXT NOT NULL DEFAULT 'first',
  status                    TEXT NOT NULL DEFAULT 'active',
  description               TEXT,
  client_id                 UUID REFERENCES clients(id) ON DELETE SET NULL,
  assigned_to               UUID,
  opposing_party            TEXT,
  opposing_party_phone      TEXT,
  opposing_party_address    TEXT,
  mahakim_department        TEXT,
  mahakim_judge             TEXT,
  mahakim_status            TEXT,
  mahakim_appellate_court   TEXT,
  mahakim_case_type         TEXT,
  mahakim_subject           TEXT,
  mahakim_registration_date TEXT,
  mahakim_participation_type TEXT,
  mahakim_national_number   TEXT,
  last_synced_at            TIMESTAMPTZ,
  last_sync_result          JSONB,
  office_id                 UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_cases_updated_at
  BEFORE UPDATE ON cases FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE INDEX IF NOT EXISTS idx_cases_office_id ON cases(office_id);
CREATE INDEX IF NOT EXISTS idx_cases_client_id ON cases(client_id);
CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status);
CREATE INDEX IF NOT EXISTS idx_cases_mahakim_status ON cases(mahakim_status);

-- ── courts ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS courts (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name       TEXT NOT NULL,
  city       TEXT NOT NULL,
  court_type TEXT NOT NULL DEFAULT 'first_instance',
  address    TEXT,
  addressee  TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── court_sessions ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS court_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id         UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL,
  session_date    DATE NOT NULL,
  session_time    TIME,
  court_room      TEXT,
  required_action TEXT NOT NULL DEFAULT 'attend',
  status          TEXT NOT NULL DEFAULT 'scheduled',
  notes           TEXT,
  gcal_event_id   TEXT,
  office_id       UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_court_sessions_updated_at
  BEFORE UPDATE ON court_sessions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE INDEX IF NOT EXISTS idx_court_sessions_case_id ON court_sessions(case_id);
CREATE INDEX IF NOT EXISTS idx_court_sessions_user_id ON court_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_court_sessions_session_date ON court_sessions(session_date);
CREATE INDEX IF NOT EXISTS idx_court_sessions_office_id ON court_sessions(office_id);

-- ── case_procedures ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS case_procedures (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id           UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  action_type       TEXT NOT NULL,
  action_date       DATE,
  decision          TEXT,
  next_session_date DATE,
  source            TEXT NOT NULL DEFAULT 'manual',
  is_manual         BOOLEAN NOT NULL DEFAULT true,
  conflict_log      JSONB,
  office_id         UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_case_procedures_case_id ON case_procedures(case_id);

-- ── case_opponents ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS case_opponents (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id    UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  party_type TEXT NOT NULL DEFAULT 'opponent',
  phone      TEXT,
  address    TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  office_id  UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_case_opponents_case_id ON case_opponents(case_id);

-- ── notifications ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS notifications (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL,
  case_id     UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  session_id  UUID REFERENCES court_sessions(id) ON DELETE SET NULL,
  message     TEXT NOT NULL,
  is_read     BOOLEAN NOT NULL DEFAULT false,
  office_id   UUID REFERENCES offices(id) ON DELETE CASCADE,
  push_status TEXT DEFAULT 'pending',
  push_sent   TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_is_read ON notifications(is_read);

-- ── mahakim_sync_jobs ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS mahakim_sync_jobs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id         UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  user_id         UUID NOT NULL,
  case_number     TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'pending',
  retry_count     INTEGER NOT NULL DEFAULT 0,
  max_retries     INTEGER NOT NULL DEFAULT 3,
  error_message   TEXT,
  next_session_date DATE,
  request_payload JSONB,
  result_data     JSONB,
  office_id       UUID REFERENCES offices(id) ON DELETE CASCADE,
  completed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_sync_jobs_updated_at
  BEFORE UPDATE ON mahakim_sync_jobs FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE INDEX IF NOT EXISTS idx_sync_jobs_case_id ON mahakim_sync_jobs(case_id);
CREATE INDEX IF NOT EXISTS idx_sync_jobs_status ON mahakim_sync_jobs(status);
CREATE INDEX IF NOT EXISTS idx_sync_jobs_office_id ON mahakim_sync_jobs(office_id);

-- ── letterheads ──────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS letterheads (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL,
  lawyer_name         TEXT NOT NULL,
  name_fr             TEXT,
  title_ar            TEXT,
  title_fr            TEXT,
  bar_name_ar         TEXT,
  bar_name_fr         TEXT,
  phone               TEXT,
  email               TEXT,
  address             TEXT,
  city                TEXT,
  header_image_path   TEXT,
  footer_image_path   TEXT,
  template_path       TEXT,
  header_data         JSONB,
  office_id           UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_letterheads_updated_at
  BEFORE UPDATE ON letterheads FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── fee_statements ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fee_statements (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                UUID NOT NULL,
  case_id                UUID REFERENCES cases(id) ON DELETE SET NULL,
  client_id              UUID REFERENCES clients(id) ON DELETE SET NULL,
  letterhead_id          UUID REFERENCES letterheads(id) ON DELETE SET NULL,
  statement_number       TEXT NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'draft',
  lawyer_fees            NUMERIC NOT NULL DEFAULT 0,
  subtotal               NUMERIC NOT NULL DEFAULT 0,
  tax_rate               NUMERIC NOT NULL DEFAULT 0,
  tax_amount             NUMERIC NOT NULL DEFAULT 0,
  total_amount           NUMERIC NOT NULL DEFAULT 0,
  notes                  TEXT,
  pdf_path               TEXT,
  signature_uuid         TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  power_of_attorney_date DATE,
  office_id              UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_fee_statements_updated_at
  BEFORE UPDATE ON fee_statements FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── fee_statement_items ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fee_statement_items (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fee_statement_id UUID NOT NULL REFERENCES fee_statements(id) ON DELETE CASCADE,
  case_id          UUID REFERENCES cases(id) ON DELETE SET NULL,
  description      TEXT NOT NULL,
  amount           NUMERIC NOT NULL DEFAULT 0,
  sort_order       INTEGER NOT NULL DEFAULT 0,
  office_id        UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── fee_statement_cases ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS fee_statement_cases (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  fee_statement_id UUID NOT NULL REFERENCES fee_statements(id) ON DELETE CASCADE,
  case_id          UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  lawyer_fees      NUMERIC NOT NULL DEFAULT 0,
  subtotal         NUMERIC NOT NULL DEFAULT 0,
  tax_rate         NUMERIC NOT NULL DEFAULT 0,
  tax_amount       NUMERIC NOT NULL DEFAULT 0,
  total_amount     NUMERIC NOT NULL DEFAULT 0,
  office_id        UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── invoices ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS invoices (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL,
  client_id        UUID REFERENCES clients(id) ON DELETE SET NULL,
  case_id          UUID REFERENCES cases(id) ON DELETE SET NULL,
  fee_statement_id UUID REFERENCES fee_statements(id) ON DELETE SET NULL,
  letterhead_id    UUID REFERENCES letterheads(id) ON DELETE SET NULL,
  invoice_number   TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'draft',
  amount           NUMERIC NOT NULL DEFAULT 0,
  description      TEXT,
  payment_method   TEXT,
  pdf_path         TEXT,
  signature_uuid   TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  office_id        UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON invoices FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── accounting_entries ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS accounting_entries (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id        UUID NOT NULL,
  client_id      UUID REFERENCES clients(id) ON DELETE SET NULL,
  reference_id   TEXT NOT NULL,
  entry_number   TEXT NOT NULL,
  entry_type     TEXT NOT NULL,
  entry_date     DATE NOT NULL DEFAULT CURRENT_DATE,
  description    TEXT,
  amount_ht      NUMERIC NOT NULL DEFAULT 0,
  tax_amount     NUMERIC NOT NULL DEFAULT 0,
  amount_ttc     NUMERIC NOT NULL DEFAULT 0,
  payment_method TEXT,
  fiscal_year    INTEGER NOT NULL DEFAULT EXTRACT(YEAR FROM now())::integer,
  office_id      UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_accounting_entries_user_id ON accounting_entries(user_id);

-- ── accounting_counters ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS accounting_counters (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID NOT NULL,
  fiscal_year              INTEGER NOT NULL,
  last_invoice_number      INTEGER NOT NULL DEFAULT 0,
  last_fee_statement_number INTEGER NOT NULL DEFAULT 0,
  office_id                UUID REFERENCES offices(id) ON DELETE CASCADE,
  UNIQUE (user_id, fiscal_year)
);

-- ── generated_documents ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS generated_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL,
  case_id         UUID REFERENCES cases(id) ON DELETE SET NULL,
  client_id       UUID REFERENCES clients(id) ON DELETE SET NULL,
  parent_id       UUID REFERENCES generated_documents(id) ON DELETE SET NULL,
  doc_type        TEXT NOT NULL,
  title           TEXT NOT NULL,
  content         TEXT,
  status          TEXT NOT NULL DEFAULT 'draft',
  thread_id       TEXT,
  step_number     INTEGER,
  case_number     TEXT,
  client_name     TEXT,
  court           TEXT,
  opposing_party  TEXT,
  opponent_memo   TEXT,
  next_court      TEXT,
  metadata        JSONB,
  office_id       UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_generated_documents_updated_at
  BEFORE UPDATE ON generated_documents FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── document_attachments ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS document_attachments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES generated_documents(id) ON DELETE CASCADE,
  file_name   TEXT NOT NULL,
  file_path   TEXT NOT NULL,
  file_type   TEXT,
  office_id   UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── reference_documents ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS reference_documents (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL,
  title      TEXT NOT NULL,
  content    TEXT NOT NULL,
  doc_type   TEXT NOT NULL DEFAULT 'template',
  file_name  TEXT,
  office_id  UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ
);

-- ── legal_documents ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS legal_documents (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title                  TEXT NOT NULL,
  content                TEXT NOT NULL,
  doc_type               TEXT NOT NULL DEFAULT 'law',
  source                 TEXT,
  category               TEXT,
  subject                TEXT,
  reference_number       TEXT,
  year_issued            INTEGER,
  signing_date           DATE,
  decision_date          DATE,
  official_gazette_date  DATE,
  official_gazette_number TEXT,
  issuing_authority      TEXT,
  court_chamber          TEXT,
  resource_page_id       INTEGER,
  local_pdf_path         TEXT,
  pdf_url                TEXT,
  embedding              TEXT,
  ai_summary             TEXT,
  ai_classification      JSONB,
  metadata               JSONB,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_legal_documents_doc_type ON legal_documents(doc_type);

-- ── google_calendar_tokens ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS google_calendar_tokens (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id          UUID NOT NULL UNIQUE,
  access_token     TEXT NOT NULL,
  refresh_token    TEXT NOT NULL,
  token_expires_at TIMESTAMPTZ NOT NULL,
  calendar_id      TEXT NOT NULL DEFAULT 'primary',
  office_id        UUID REFERENCES offices(id) ON DELETE CASCADE,
  connected_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_gcal_updated_at
  BEFORE UPDATE ON google_calendar_tokens FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── articles ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS articles (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id       UUID,
  slug            TEXT NOT NULL UNIQUE,
  title           TEXT NOT NULL,
  content         TEXT,
  excerpt         TEXT,
  cover_image     TEXT,
  status          TEXT NOT NULL DEFAULT 'draft',
  category        TEXT,
  tags            TEXT[],
  reading_time    INTEGER,
  seo_title       TEXT,
  seo_description TEXT,
  schema_type     TEXT,
  published_at    TIMESTAMPTZ,
  office_id       UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_articles_updated_at
  BEFORE UPDATE ON articles FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── comments ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS comments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL,
  parent_id  UUID REFERENCES comments(id) ON DELETE CASCADE,
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── article_reactions / comment_reactions ─────────────────────────
CREATE TABLE IF NOT EXISTS article_reactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  article_id    UUID NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL,
  reaction_type TEXT NOT NULL DEFAULT 'like',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (article_id, user_id)
);

CREATE TABLE IF NOT EXISTS comment_reactions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id    UUID NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  user_id       UUID NOT NULL,
  reaction_type TEXT NOT NULL DEFAULT 'like',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── newsletter_subscribers ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email      TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── required_actions ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS required_actions (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL,
  label      TEXT NOT NULL,
  office_id  UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── site_settings ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS site_settings (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_name     TEXT,
  office_email    TEXT,
  office_phone    TEXT,
  office_address  TEXT,
  sender_name     TEXT,
  sender_email    TEXT,
  email_domain    TEXT,
  domain_verified BOOLEAN DEFAULT false,
  notify_signup   BOOLEAN DEFAULT true,
  notify_case     BOOLEAN DEFAULT true,
  notify_reset    BOOLEAN DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── tasks ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS tasks (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id         UUID NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  description       TEXT,
  status            TEXT NOT NULL DEFAULT 'new',
  priority          TEXT NOT NULL DEFAULT 'medium',
  assigned_to       UUID,
  created_by        UUID,
  case_id           UUID REFERENCES cases(id) ON DELETE SET NULL,
  due_date          DATE,
  is_automated      BOOLEAN DEFAULT false,
  automation_source TEXT,
  comments_count    INTEGER DEFAULT 0,
  created_at        TIMESTAMPTZ DEFAULT now(),
  updated_at        TIMESTAMPTZ DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_tasks_updated_at
  BEFORE UPDATE ON tasks FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE INDEX IF NOT EXISTS idx_tasks_office_id ON tasks(office_id);
CREATE INDEX IF NOT EXISTS idx_tasks_case_id ON tasks(case_id);

-- ── legal_deadlines ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS legal_deadlines (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id         UUID NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
  case_id           UUID REFERENCES cases(id) ON DELETE CASCADE,
  deadline_type     TEXT NOT NULL,
  deadline_date     DATE NOT NULL,
  notification_date DATE,
  days_total        INTEGER,
  status            TEXT NOT NULL DEFAULT 'active',
  notes             TEXT,
  created_by        UUID,
  created_at        TIMESTAMPTZ DEFAULT now(),
  updated_at        TIMESTAMPTZ DEFAULT now()
);

-- ── task_automation_rules ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS task_automation_rules (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  office_id               UUID NOT NULL REFERENCES offices(id) ON DELETE CASCADE,
  name                    TEXT NOT NULL,
  trigger_event           TEXT NOT NULL,
  task_title_template     TEXT NOT NULL,
  task_description_template TEXT,
  assign_to_role          TEXT,
  priority                TEXT DEFAULT 'medium',
  due_days                INTEGER DEFAULT 3,
  is_active               BOOLEAN DEFAULT true,
  created_by              UUID,
  created_at              TIMESTAMPTZ DEFAULT now(),
  updated_at              TIMESTAMPTZ DEFAULT now()
);

-- ── task_comments ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS task_comments (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id    UUID NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL,
  content    TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_task_comments_task_id ON task_comments(task_id);

-- ── document_templates ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS document_templates (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    UUID NOT NULL,
  title      TEXT NOT NULL,
  content    TEXT,
  doc_type   TEXT NOT NULL DEFAULT 'template',
  category   TEXT,
  office_id  UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_document_templates_updated_at
  BEFORE UPDATE ON document_templates FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── notification_preferences ───────────────────────────────────
CREATE TABLE IF NOT EXISTS notification_preferences (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id             UUID NOT NULL UNIQUE,
  email_notifications BOOLEAN DEFAULT true,
  push_notifications  BOOLEAN DEFAULT true,
  sms_notifications   BOOLEAN DEFAULT false,
  session_reminders   BOOLEAN DEFAULT true,
  deadline_reminders  BOOLEAN DEFAULT true,
  sync_notifications  BOOLEAN DEFAULT true,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_notification_preferences_updated_at
  BEFORE UPDATE ON notification_preferences FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ── push_subscriptions ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      UUID NOT NULL,
  endpoint     TEXT NOT NULL,
  subscription JSONB NOT NULL,
  office_id    UUID REFERENCES offices(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER trg_push_subscriptions_updated_at
  BEFORE UPDATE ON push_subscriptions FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON push_subscriptions(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_push_subscriptions_user_endpoint ON push_subscriptions(user_id, endpoint);

-- ── invoice_receipts_audit ─────────────────────────────────────
CREATE TABLE IF NOT EXISTS invoice_receipts_audit (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id UUID REFERENCES invoices(id) ON DELETE CASCADE,
  user_id    UUID NOT NULL,
  action     TEXT NOT NULL,
  metadata   JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
