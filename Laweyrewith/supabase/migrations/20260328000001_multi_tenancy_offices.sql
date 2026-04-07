-- ═══════════════════════════════════════════════════════════════════════════
-- Multi-Tenancy: offices table + office_id on all tenant tables + RLS
-- ═══════════════════════════════════════════════════════════════════════════

-- 1) Create offices table
CREATE TABLE public.offices (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL DEFAULT 'مكتب محاماة جديد',
  logo_url TEXT,
  address TEXT,
  phone TEXT,
  email TEXT,
  plan TEXT NOT NULL DEFAULT 'free',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
ALTER TABLE public.offices ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER update_offices_updated_at BEFORE UPDATE ON public.offices FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 2) Add office_id to profiles and user_roles
ALTER TABLE public.profiles ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.user_roles ADD COLUMN office_id UUID REFERENCES public.offices(id);

-- 3) Add office_id to all tenant tables
ALTER TABLE public.cases ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.clients ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.court_sessions ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.invoices ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.fee_statements ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.fee_statement_cases ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.fee_statement_items ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.accounting_entries ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.accounting_counters ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.articles ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.generated_documents ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.document_attachments ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.letterheads ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.notifications ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.push_subscriptions ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.case_opponents ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.case_procedures ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.mahakim_sync_jobs ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.reference_documents ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.required_actions ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.session_reminders_sent ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.notification_preferences ADD COLUMN office_id UUID REFERENCES public.offices(id);
ALTER TABLE public.google_calendar_tokens ADD COLUMN office_id UUID REFERENCES public.offices(id);

-- 4) Create indexes for office_id on frequently queried tables
CREATE INDEX idx_profiles_office_id ON public.profiles(office_id);
CREATE INDEX idx_user_roles_office_id ON public.user_roles(office_id);
CREATE INDEX idx_cases_office_id ON public.cases(office_id);
CREATE INDEX idx_clients_office_id ON public.clients(office_id);
CREATE INDEX idx_court_sessions_office_id ON public.court_sessions(office_id);
CREATE INDEX idx_invoices_office_id ON public.invoices(office_id);
CREATE INDEX idx_fee_statements_office_id ON public.fee_statements(office_id);
CREATE INDEX idx_accounting_entries_office_id ON public.accounting_entries(office_id);
CREATE INDEX idx_notifications_office_id ON public.notifications(office_id);

-- 5) get_user_office_id() — returns the office_id for the current authenticated user
CREATE OR REPLACE FUNCTION public.get_user_office_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT office_id FROM public.profiles WHERE user_id = auth.uid() LIMIT 1
$$;

-- 6) Auto-set office_id trigger function for all tenant tables
CREATE OR REPLACE FUNCTION public.set_office_id_on_insert()
RETURNS TRIGGER AS $$
DECLARE
  _caller_office_id UUID;
BEGIN
  _caller_office_id := public.get_user_office_id();
  IF NEW.office_id IS NULL THEN
    NEW.office_id := _caller_office_id;
  ELSIF _caller_office_id IS NOT NULL AND NEW.office_id <> _caller_office_id THEN
    RAISE EXCEPTION 'office_id mismatch: cannot insert data for another office';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Apply auto-set trigger to all tenant tables
CREATE TRIGGER set_office_id_cases BEFORE INSERT ON public.cases FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_clients BEFORE INSERT ON public.clients FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_court_sessions BEFORE INSERT ON public.court_sessions FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_invoices BEFORE INSERT ON public.invoices FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_fee_statements BEFORE INSERT ON public.fee_statements FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_fee_statement_cases BEFORE INSERT ON public.fee_statement_cases FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_fee_statement_items BEFORE INSERT ON public.fee_statement_items FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_accounting_entries BEFORE INSERT ON public.accounting_entries FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_accounting_counters BEFORE INSERT ON public.accounting_counters FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_articles BEFORE INSERT ON public.articles FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_generated_documents BEFORE INSERT ON public.generated_documents FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_document_attachments BEFORE INSERT ON public.document_attachments FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_letterheads BEFORE INSERT ON public.letterheads FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_notifications BEFORE INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_push_subscriptions BEFORE INSERT ON public.push_subscriptions FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_case_opponents BEFORE INSERT ON public.case_opponents FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_case_procedures BEFORE INSERT ON public.case_procedures FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_mahakim_sync_jobs BEFORE INSERT ON public.mahakim_sync_jobs FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_reference_documents BEFORE INSERT ON public.reference_documents FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_required_actions BEFORE INSERT ON public.required_actions FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_session_reminders_sent BEFORE INSERT ON public.session_reminders_sent FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_notification_preferences BEFORE INSERT ON public.notification_preferences FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_google_calendar_tokens BEFORE INSERT ON public.google_calendar_tokens FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();
CREATE TRIGGER set_office_id_user_roles BEFORE INSERT ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.set_office_id_on_insert();

-- 7) Handle new user registration — auto-create office + assign director role
CREATE OR REPLACE FUNCTION public.handle_new_user_office()
RETURNS TRIGGER AS $$
DECLARE
  _office_id UUID;
  _full_name TEXT;
  _invited_office_id UUID;
  _invited_role TEXT;
BEGIN
  _full_name := COALESCE(NEW.raw_user_meta_data ->> 'full_name', 'مستخدم جديد');
  _invited_office_id := (NEW.raw_user_meta_data ->> 'invited_office_id')::UUID;
  _invited_role := COALESCE(NEW.raw_user_meta_data ->> 'invited_role', 'clerk');

  IF _invited_role NOT IN ('director', 'partner', 'clerk', 'content_writer', 'client') THEN
    _invited_role := 'clerk';
  END IF;

  IF _invited_office_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.offices WHERE id = _invited_office_id) THEN
    _office_id := _invited_office_id;

    INSERT INTO public.profiles (user_id, full_name, office_id)
    VALUES (NEW.id, _full_name, _office_id)
    ON CONFLICT (user_id) DO UPDATE SET office_id = _office_id;

    INSERT INTO public.user_roles (user_id, role, office_id)
    VALUES (NEW.id, _invited_role, _office_id)
    ON CONFLICT (user_id, role) DO NOTHING;
  ELSE
    _office_id := gen_random_uuid();
    INSERT INTO public.offices (id, name)
    VALUES (_office_id, 'مكتب ' || _full_name);

    INSERT INTO public.profiles (user_id, full_name, office_id)
    VALUES (NEW.id, _full_name, _office_id)
    ON CONFLICT (user_id) DO UPDATE SET office_id = _office_id;

    INSERT INTO public.user_roles (user_id, role, office_id)
    VALUES (NEW.id, 'director', _office_id)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_office();

-- 8) Migrate existing data: create an office for existing users who don't have one
DO $$
DECLARE
  _profile RECORD;
  _office_id UUID;
BEGIN
  FOR _profile IN
    SELECT p.id, p.user_id, p.full_name
    FROM public.profiles p
    WHERE p.office_id IS NULL
  LOOP
    _office_id := gen_random_uuid();
    INSERT INTO public.offices (id, name)
    VALUES (_office_id, 'مكتب ' || COALESCE(_profile.full_name, 'محاماة'));

    UPDATE public.profiles SET office_id = _office_id WHERE id = _profile.id;
    UPDATE public.user_roles SET office_id = _office_id WHERE user_id = _profile.user_id AND office_id IS NULL;

    UPDATE public.cases SET office_id = _office_id WHERE office_id IS NULL AND assigned_to = _profile.user_id;
    UPDATE public.clients SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.court_sessions SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.invoices SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.fee_statements SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.accounting_entries SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.accounting_counters SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.generated_documents SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.letterheads SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.notifications SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.push_subscriptions SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.mahakim_sync_jobs SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.reference_documents SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.required_actions SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.notification_preferences SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.google_calendar_tokens SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.session_reminders_sent SET office_id = _office_id WHERE office_id IS NULL AND user_id = _profile.user_id;
    UPDATE public.articles SET office_id = _office_id WHERE office_id IS NULL AND author_id = _profile.user_id;
  END LOOP;

  UPDATE public.case_opponents co SET office_id = c.office_id FROM public.cases c WHERE co.case_id = c.id AND co.office_id IS NULL;
  UPDATE public.case_procedures cp SET office_id = c.office_id FROM public.cases c WHERE cp.case_id = c.id AND cp.office_id IS NULL;
  UPDATE public.fee_statement_cases fsc SET office_id = fs.office_id FROM public.fee_statements fs WHERE fsc.fee_statement_id = fs.id AND fsc.office_id IS NULL;
  UPDATE public.fee_statement_items fsi SET office_id = fs.office_id FROM public.fee_statements fs WHERE fsi.fee_statement_id = fs.id AND fsi.office_id IS NULL;
  UPDATE public.document_attachments da SET office_id = gd.office_id FROM public.generated_documents gd WHERE da.document_id = gd.id AND da.office_id IS NULL;
END $$;

-- 9) RLS Policies for offices table
CREATE POLICY "Users can view their own office"
  ON public.offices FOR SELECT
  USING (id = public.get_user_office_id());

CREATE POLICY "Directors can update their office"
  ON public.offices FOR UPDATE
  USING (id = public.get_user_office_id() AND public.has_role(auth.uid(), 'director'));

CREATE POLICY "Partners can update their office"
  ON public.offices FOR UPDATE
  USING (id = public.get_user_office_id() AND public.has_role(auth.uid(), 'partner'));

-- 10) Drop ALL legacy RLS policies on tenant tables before creating office-scoped ones

-- Cases
DROP POLICY IF EXISTS "Authenticated users can view cases" ON public.cases;
DROP POLICY IF EXISTS "Authenticated users can insert cases" ON public.cases;
DROP POLICY IF EXISTS "Authenticated users can update cases" ON public.cases;
DROP POLICY IF EXISTS "Authenticated users can delete cases" ON public.cases;

-- Clients
DROP POLICY IF EXISTS "Authenticated users can view clients" ON public.clients;
DROP POLICY IF EXISTS "Authenticated users can insert clients" ON public.clients;
DROP POLICY IF EXISTS "Authenticated users can update clients" ON public.clients;
DROP POLICY IF EXISTS "Authenticated users can delete clients" ON public.clients;

-- Court sessions
DROP POLICY IF EXISTS "Authenticated users can view court sessions" ON public.court_sessions;
DROP POLICY IF EXISTS "Authenticated users can insert court sessions" ON public.court_sessions;
DROP POLICY IF EXISTS "Authenticated users can update court sessions" ON public.court_sessions;
DROP POLICY IF EXISTS "Authenticated users can delete court sessions" ON public.court_sessions;
DROP POLICY IF EXISTS "Users can manage their court sessions" ON public.court_sessions;

-- Generated documents
DROP POLICY IF EXISTS "Users can view own documents" ON public.generated_documents;
DROP POLICY IF EXISTS "Users can insert own documents" ON public.generated_documents;
DROP POLICY IF EXISTS "Users can update own documents" ON public.generated_documents;
DROP POLICY IF EXISTS "Users can delete own documents" ON public.generated_documents;
DROP POLICY IF EXISTS "Directors can view all documents" ON public.generated_documents;
DROP POLICY IF EXISTS "Users can manage their generated documents" ON public.generated_documents;
DROP POLICY IF EXISTS "Authenticated users can view generated_documents" ON public.generated_documents;
DROP POLICY IF EXISTS "Authenticated users can insert generated_documents" ON public.generated_documents;
DROP POLICY IF EXISTS "Authenticated users can update generated_documents" ON public.generated_documents;

-- Document attachments
DROP POLICY IF EXISTS "Users can view attachments of own documents" ON public.document_attachments;
DROP POLICY IF EXISTS "Users can view own document attachments" ON public.document_attachments;
DROP POLICY IF EXISTS "Users can insert attachments" ON public.document_attachments;
DROP POLICY IF EXISTS "Users can delete own attachments" ON public.document_attachments;
DROP POLICY IF EXISTS "Users can delete own document attachments" ON public.document_attachments;
DROP POLICY IF EXISTS "Users can manage document attachments" ON public.document_attachments;
DROP POLICY IF EXISTS "Authenticated users can upload document attachments" ON public.document_attachments;

-- Letterheads
DROP POLICY IF EXISTS "Authenticated users can view letterheads" ON public.letterheads;
DROP POLICY IF EXISTS "Authenticated users can insert letterheads" ON public.letterheads;
DROP POLICY IF EXISTS "Users can update own letterheads" ON public.letterheads;
DROP POLICY IF EXISTS "Users can delete own letterheads" ON public.letterheads;
DROP POLICY IF EXISTS "Users can manage their letterheads" ON public.letterheads;

-- Case opponents
DROP POLICY IF EXISTS "Authenticated users can view case opponents" ON public.case_opponents;
DROP POLICY IF EXISTS "Authenticated users can insert case opponents" ON public.case_opponents;
DROP POLICY IF EXISTS "Authenticated users can update case opponents" ON public.case_opponents;
DROP POLICY IF EXISTS "Authenticated users can delete case opponents" ON public.case_opponents;
DROP POLICY IF EXISTS "Authenticated users can manage case opponents" ON public.case_opponents;

-- Case procedures
DROP POLICY IF EXISTS "Authenticated users can view case_procedures" ON public.case_procedures;
DROP POLICY IF EXISTS "Authenticated users can view case procedures" ON public.case_procedures;
DROP POLICY IF EXISTS "Authenticated users can insert case procedures" ON public.case_procedures;
DROP POLICY IF EXISTS "Authenticated users can update case procedures" ON public.case_procedures;
DROP POLICY IF EXISTS "Authenticated users can delete case procedures" ON public.case_procedures;
DROP POLICY IF EXISTS "Authenticated users can manage case procedures" ON public.case_procedures;

-- Notifications
DROP POLICY IF EXISTS "Users can view own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can update own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can delete own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can view their own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Users can update their own notifications" ON public.notifications;
DROP POLICY IF EXISTS "Service can insert notifications" ON public.notifications;

-- Push subscriptions
DROP POLICY IF EXISTS "Users can manage their push subscriptions" ON public.push_subscriptions;

-- Invoices
DROP POLICY IF EXISTS "Users can manage their invoices" ON public.invoices;
DROP POLICY IF EXISTS "Authenticated users can view invoices" ON public.invoices;
DROP POLICY IF EXISTS "Authenticated users can insert invoices" ON public.invoices;
DROP POLICY IF EXISTS "Authenticated users can update invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can view their own invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can create their own invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can update their own invoices" ON public.invoices;
DROP POLICY IF EXISTS "Users can delete their own invoices" ON public.invoices;

-- Fee statements
DROP POLICY IF EXISTS "Users can manage their fee statements" ON public.fee_statements;
DROP POLICY IF EXISTS "Authenticated users can view fee_statements" ON public.fee_statements;
DROP POLICY IF EXISTS "Authenticated users can insert fee_statements" ON public.fee_statements;
DROP POLICY IF EXISTS "Authenticated users can update fee_statements" ON public.fee_statements;
DROP POLICY IF EXISTS "Users can view their own fee statements" ON public.fee_statements;
DROP POLICY IF EXISTS "Users can create their own fee statements" ON public.fee_statements;
DROP POLICY IF EXISTS "Users can update their own fee statements" ON public.fee_statements;
DROP POLICY IF EXISTS "Users can delete their own fee statements" ON public.fee_statements;

-- Fee statement cases
DROP POLICY IF EXISTS "Users can manage fee statement cases" ON public.fee_statement_cases;
DROP POLICY IF EXISTS "Users can manage own statement cases" ON public.fee_statement_cases;
DROP POLICY IF EXISTS "Anyone can view fee statement cases" ON public.fee_statement_cases;

-- Fee statement items
DROP POLICY IF EXISTS "Users can manage fee statement items" ON public.fee_statement_items;
DROP POLICY IF EXISTS "Users can manage items of own statements" ON public.fee_statement_items;
DROP POLICY IF EXISTS "Anyone can view fee statement items" ON public.fee_statement_items;

-- Accounting entries
DROP POLICY IF EXISTS "Users can manage their accounting entries" ON public.accounting_entries;
DROP POLICY IF EXISTS "Authenticated users can view accounting_entries" ON public.accounting_entries;
DROP POLICY IF EXISTS "Authenticated users can insert accounting_entries" ON public.accounting_entries;
DROP POLICY IF EXISTS "Users can view own accounting entries" ON public.accounting_entries;
DROP POLICY IF EXISTS "Users can insert own accounting entries" ON public.accounting_entries;
DROP POLICY IF EXISTS "Users can delete own accounting entries" ON public.accounting_entries;

-- Accounting counters
DROP POLICY IF EXISTS "Users can manage their accounting counters" ON public.accounting_counters;
DROP POLICY IF EXISTS "Authenticated users can view accounting_counters" ON public.accounting_counters;
DROP POLICY IF EXISTS "Authenticated users can insert accounting_counters" ON public.accounting_counters;
DROP POLICY IF EXISTS "Authenticated users can update accounting_counters" ON public.accounting_counters;
DROP POLICY IF EXISTS "Users can manage own counters" ON public.accounting_counters;

-- Articles
DROP POLICY IF EXISTS "Authenticated users can manage articles" ON public.articles;

-- Mahakim sync jobs
DROP POLICY IF EXISTS "Users can manage their sync jobs" ON public.mahakim_sync_jobs;
DROP POLICY IF EXISTS "Authenticated users can view mahakim_sync_jobs" ON public.mahakim_sync_jobs;
DROP POLICY IF EXISTS "Authenticated users can insert mahakim_sync_jobs" ON public.mahakim_sync_jobs;
DROP POLICY IF EXISTS "Authenticated users can update mahakim_sync_jobs" ON public.mahakim_sync_jobs;
DROP POLICY IF EXISTS "Users can view own sync jobs" ON public.mahakim_sync_jobs;
DROP POLICY IF EXISTS "Users can create own sync jobs" ON public.mahakim_sync_jobs;
DROP POLICY IF EXISTS "Allow service role to update sync jobs" ON public.mahakim_sync_jobs;
DROP POLICY IF EXISTS "Service role can insert scraping data" ON public.mahakim_sync_jobs;
DROP POLICY IF EXISTS "Service role can read scraping data" ON public.mahakim_sync_jobs;

-- Reference documents
DROP POLICY IF EXISTS "Users can manage their reference documents" ON public.reference_documents;
DROP POLICY IF EXISTS "Users can manage own reference docs" ON public.reference_documents;

-- Required actions
DROP POLICY IF EXISTS "Users can manage their required actions" ON public.required_actions;
DROP POLICY IF EXISTS "Authenticated users can view required actions" ON public.required_actions;
DROP POLICY IF EXISTS "Authenticated users can insert required actions" ON public.required_actions;

-- Session reminders sent
DROP POLICY IF EXISTS "Users can view their session reminders" ON public.session_reminders_sent;

-- Notification preferences
DROP POLICY IF EXISTS "Users can manage their notification preferences" ON public.notification_preferences;

-- Google calendar tokens
DROP POLICY IF EXISTS "Users can manage their calendar tokens" ON public.google_calendar_tokens;
DROP POLICY IF EXISTS "Users can view own tokens" ON public.google_calendar_tokens;
DROP POLICY IF EXISTS "Users can insert own tokens" ON public.google_calendar_tokens;
DROP POLICY IF EXISTS "Users can update own tokens" ON public.google_calendar_tokens;
DROP POLICY IF EXISTS "Users can delete own tokens" ON public.google_calendar_tokens;
DROP POLICY IF EXISTS "Users can view their calendar tokens" ON public.google_calendar_tokens;
DROP POLICY IF EXISTS "Users can insert their calendar tokens" ON public.google_calendar_tokens;
DROP POLICY IF EXISTS "Users can update their calendar tokens" ON public.google_calendar_tokens;
DROP POLICY IF EXISTS "Users can delete their calendar tokens" ON public.google_calendar_tokens;

-- 11) Create new office-scoped RLS policies

-- Cases
CREATE POLICY "Office members can view cases" ON public.cases FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert cases" ON public.cases FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update cases" ON public.cases FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete cases" ON public.cases FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Clients
CREATE POLICY "Office members can view clients" ON public.clients FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert clients" ON public.clients FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update clients" ON public.clients FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete clients" ON public.clients FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Court sessions
CREATE POLICY "Office members can view court_sessions" ON public.court_sessions FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert court_sessions" ON public.court_sessions FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update court_sessions" ON public.court_sessions FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete court_sessions" ON public.court_sessions FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Invoices
CREATE POLICY "Office members can view invoices" ON public.invoices FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert invoices" ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update invoices" ON public.invoices FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());

-- Fee statements
CREATE POLICY "Office members can view fee_statements" ON public.fee_statements FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert fee_statements" ON public.fee_statements FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update fee_statements" ON public.fee_statements FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());

-- Fee statement cases
CREATE POLICY "Office members can view fee_statement_cases" ON public.fee_statement_cases FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert fee_statement_cases" ON public.fee_statement_cases FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete fee_statement_cases" ON public.fee_statement_cases FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Fee statement items
CREATE POLICY "Office members can view fee_statement_items" ON public.fee_statement_items FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert fee_statement_items" ON public.fee_statement_items FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update fee_statement_items" ON public.fee_statement_items FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete fee_statement_items" ON public.fee_statement_items FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Accounting entries
CREATE POLICY "Office members can view accounting_entries" ON public.accounting_entries FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert accounting_entries" ON public.accounting_entries FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update accounting_entries" ON public.accounting_entries FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());

-- Accounting counters
CREATE POLICY "Office members can view accounting_counters" ON public.accounting_counters FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert accounting_counters" ON public.accounting_counters FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update accounting_counters" ON public.accounting_counters FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());

-- Articles (keep public read for published, but restrict management to office)
CREATE POLICY "Office members can manage articles" ON public.articles FOR ALL TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());

-- Generated documents
CREATE POLICY "Office members can view generated_documents" ON public.generated_documents FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert generated_documents" ON public.generated_documents FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update generated_documents" ON public.generated_documents FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete generated_documents" ON public.generated_documents FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Document attachments
CREATE POLICY "Office members can view document_attachments" ON public.document_attachments FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert document_attachments" ON public.document_attachments FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete document_attachments" ON public.document_attachments FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Letterheads
CREATE POLICY "Office members can view letterheads" ON public.letterheads FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert letterheads" ON public.letterheads FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update letterheads" ON public.letterheads FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete letterheads" ON public.letterheads FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Notifications (personal: scoped to office + user)
CREATE POLICY "Office members can view notifications" ON public.notifications FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Office members can insert notifications" ON public.notifications FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Office members can update notifications" ON public.notifications FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid())
  WITH CHECK (office_id = public.get_user_office_id() AND user_id = auth.uid());

-- Push subscriptions (personal: scoped to office + user)
CREATE POLICY "Office members can view push_subscriptions" ON public.push_subscriptions FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Office members can insert push_subscriptions" ON public.push_subscriptions FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Office members can update push_subscriptions" ON public.push_subscriptions FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid())
  WITH CHECK (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Office members can delete push_subscriptions" ON public.push_subscriptions FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid());

-- Case opponents
CREATE POLICY "Office members can view case_opponents" ON public.case_opponents FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert case_opponents" ON public.case_opponents FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update case_opponents" ON public.case_opponents FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete case_opponents" ON public.case_opponents FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Case procedures
CREATE POLICY "Office members can view case_procedures" ON public.case_procedures FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert case_procedures" ON public.case_procedures FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update case_procedures" ON public.case_procedures FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());

-- Mahakim sync jobs
CREATE POLICY "Office members can view mahakim_sync_jobs" ON public.mahakim_sync_jobs FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert mahakim_sync_jobs" ON public.mahakim_sync_jobs FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can update mahakim_sync_jobs" ON public.mahakim_sync_jobs FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id())
  WITH CHECK (office_id = public.get_user_office_id());

-- Reference documents
CREATE POLICY "Office members can view reference_documents" ON public.reference_documents FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert reference_documents" ON public.reference_documents FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete reference_documents" ON public.reference_documents FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Required actions
CREATE POLICY "Office members can view required_actions" ON public.required_actions FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert required_actions" ON public.required_actions FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());
CREATE POLICY "Office members can delete required_actions" ON public.required_actions FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id());

-- Session reminders sent
CREATE POLICY "Office members can view session_reminders_sent" ON public.session_reminders_sent FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id());
CREATE POLICY "Office members can insert session_reminders_sent" ON public.session_reminders_sent FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id());

-- Notification preferences (personal: scoped to office + user)
CREATE POLICY "Office members can view notification_preferences" ON public.notification_preferences FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Office members can insert notification_preferences" ON public.notification_preferences FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Office members can update notification_preferences" ON public.notification_preferences FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid())
  WITH CHECK (office_id = public.get_user_office_id() AND user_id = auth.uid());

-- Google calendar tokens (personal: scoped to office + user)
CREATE POLICY "Users can view their calendar tokens" ON public.google_calendar_tokens FOR SELECT TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Users can insert their calendar tokens" ON public.google_calendar_tokens FOR INSERT TO authenticated
  WITH CHECK (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Users can update their calendar tokens" ON public.google_calendar_tokens FOR UPDATE TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid())
  WITH CHECK (office_id = public.get_user_office_id() AND user_id = auth.uid());
CREATE POLICY "Users can delete their calendar tokens" ON public.google_calendar_tokens FOR DELETE TO authenticated
  USING (office_id = public.get_user_office_id() AND user_id = auth.uid());
