-- ═══════════════════════════════════════════════════════════════════════════
-- Add advanced roles: trainee, procedures_clerk, accountant
-- Complete role-based access control with fine-grained RLS
-- ═══════════════════════════════════════════════════════════════════════════

-- 1) Extend app_role enum with new values
ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'trainee';
ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'procedures_clerk';
ALTER TYPE app_role ADD VALUE IF NOT EXISTS 'accountant';

-- 2) Update handle_new_user_office — secure: does NOT trust client metadata for role
-- The server-side invite endpoint (POST /api/users/invite) handles role/office assignment
-- via service-role key. This trigger only handles self-registration (new office + director).
CREATE OR REPLACE FUNCTION public.handle_new_user_office()
RETURNS TRIGGER AS $$
DECLARE
  _office_id UUID;
  _full_name TEXT;
  _invited_office_id UUID;
BEGIN
  _full_name := COALESCE(NEW.raw_user_meta_data ->> 'full_name', 'مستخدم جديد');
  _invited_office_id := (NEW.raw_user_meta_data ->> 'invited_office_id')::UUID;

  IF _invited_office_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.offices WHERE id = _invited_office_id) THEN
    -- Invited user: profile + office assignment done here; role is set by server-side invite endpoint
    -- If no role row exists yet (fallback for admin-created users), skip role insert — server handles it
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = NEW.id) THEN
      INSERT INTO public.profiles (user_id, full_name, office_id)
      VALUES (NEW.id, _full_name, _invited_office_id);
    END IF;
  ELSE
    -- Self-registration: create new office and assign director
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

-- 3) Helper: get_user_role — returns role for current user scoped to their office
CREATE OR REPLACE FUNCTION public.get_user_role()
RETURNS app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT ur.role FROM public.user_roles ur
  WHERE ur.user_id = auth.uid()
    AND ur.office_id = public.get_user_office_id()
  LIMIT 1
$$;

-- ═══════════════════════════════════════════════════════════════════════════
-- 4) user_roles RLS — directors/partners can manage office members
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Users can view their own roles" ON public.user_roles;
CREATE POLICY "Office directors can view all roles" ON public.user_roles FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND (
      public.get_user_role() IN ('director', 'partner')
      OR user_id = auth.uid()
    )
  );

CREATE POLICY "Directors can insert roles" ON public.user_roles FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() = 'director'
  );

CREATE POLICY "Directors can update roles" ON public.user_roles FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() = 'director'
    AND user_id <> auth.uid()
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() = 'director'
  );

CREATE POLICY "Directors can delete roles" ON public.user_roles FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() = 'director'
    AND user_id <> auth.uid()
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 5) profiles RLS — directors/partners can view all office profiles
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
DROP POLICY IF EXISTS "Office members can view profiles" ON public.profiles;
CREATE POLICY "Office members can view profiles" ON public.profiles FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND (
      public.get_user_role() IN ('director', 'partner')
      OR user_id = auth.uid()
    )
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 6) cases — role-aware: trainee sees only assigned, procedures_clerk has read-only, accountant blocked
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view cases" ON public.cases;
CREATE POLICY "Office members can view cases" ON public.cases FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND (
      public.get_user_role() IN ('director', 'partner', 'clerk', 'procedures_clerk')
      OR (public.get_user_role() = 'trainee' AND assigned_to = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Office members can insert cases" ON public.cases;
CREATE POLICY "Office members can insert cases" ON public.cases FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can update cases" ON public.cases;
CREATE POLICY "Office members can update cases" ON public.cases FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can delete cases" ON public.cases;
CREATE POLICY "Office members can delete cases" ON public.cases FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 7) clients — director, partner, clerk only
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view clients" ON public.clients;
CREATE POLICY "Office members can view clients" ON public.clients FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can insert clients" ON public.clients;
CREATE POLICY "Office members can insert clients" ON public.clients FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can update clients" ON public.clients;
CREATE POLICY "Office members can update clients" ON public.clients FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can delete clients" ON public.clients;
CREATE POLICY "Office members can delete clients" ON public.clients FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 8) court_sessions — trainee sees only sessions for their assigned cases
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view court_sessions" ON public.court_sessions;
CREATE POLICY "Office members can view court_sessions" ON public.court_sessions FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND (
      public.get_user_role() IN ('director', 'partner', 'clerk', 'procedures_clerk')
      OR (
        public.get_user_role() = 'trainee'
        AND case_id IN (SELECT id FROM public.cases WHERE assigned_to = auth.uid() AND office_id = public.get_user_office_id())
      )
    )
  );

DROP POLICY IF EXISTS "Office members can insert court_sessions" ON public.court_sessions;
CREATE POLICY "Office members can insert court_sessions" ON public.court_sessions FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can update court_sessions" ON public.court_sessions;
CREATE POLICY "Office members can update court_sessions" ON public.court_sessions FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can delete court_sessions" ON public.court_sessions;
CREATE POLICY "Office members can delete court_sessions" ON public.court_sessions FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 9) case_procedures — procedures_clerk can view/insert/update
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view case_procedures" ON public.case_procedures;
CREATE POLICY "Office members can view case_procedures" ON public.case_procedures FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND (
      public.get_user_role() IN ('director', 'partner', 'clerk', 'procedures_clerk')
      OR (
        public.get_user_role() = 'trainee'
        AND case_id IN (SELECT id FROM public.cases WHERE assigned_to = auth.uid() AND office_id = public.get_user_office_id())
      )
    )
  );

DROP POLICY IF EXISTS "Office members can insert case_procedures" ON public.case_procedures;
CREATE POLICY "Office members can insert case_procedures" ON public.case_procedures FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk', 'procedures_clerk')
  );

DROP POLICY IF EXISTS "Office members can update case_procedures" ON public.case_procedures;
CREATE POLICY "Office members can update case_procedures" ON public.case_procedures FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk', 'procedures_clerk')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk', 'procedures_clerk')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 10) Financial tables — director, partner, accountant only
-- ═══════════════════════════════════════════════════════════════════════════

-- Invoices
DROP POLICY IF EXISTS "Office members can view invoices" ON public.invoices;
CREATE POLICY "Office members can view invoices" ON public.invoices FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can insert invoices" ON public.invoices;
CREATE POLICY "Office members can insert invoices" ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can update invoices" ON public.invoices;
CREATE POLICY "Office members can update invoices" ON public.invoices FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

-- Fee statements
DROP POLICY IF EXISTS "Office members can view fee_statements" ON public.fee_statements;
CREATE POLICY "Office members can view fee_statements" ON public.fee_statements FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can insert fee_statements" ON public.fee_statements;
CREATE POLICY "Office members can insert fee_statements" ON public.fee_statements FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can update fee_statements" ON public.fee_statements;
CREATE POLICY "Office members can update fee_statements" ON public.fee_statements FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

-- Fee statement cases
DROP POLICY IF EXISTS "Office members can view fee_statement_cases" ON public.fee_statement_cases;
CREATE POLICY "Office members can view fee_statement_cases" ON public.fee_statement_cases FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can insert fee_statement_cases" ON public.fee_statement_cases;
CREATE POLICY "Office members can insert fee_statement_cases" ON public.fee_statement_cases FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can delete fee_statement_cases" ON public.fee_statement_cases;
CREATE POLICY "Office members can delete fee_statement_cases" ON public.fee_statement_cases FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

-- Fee statement items
DROP POLICY IF EXISTS "Office members can view fee_statement_items" ON public.fee_statement_items;
CREATE POLICY "Office members can view fee_statement_items" ON public.fee_statement_items FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can insert fee_statement_items" ON public.fee_statement_items;
CREATE POLICY "Office members can insert fee_statement_items" ON public.fee_statement_items FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can update fee_statement_items" ON public.fee_statement_items;
CREATE POLICY "Office members can update fee_statement_items" ON public.fee_statement_items FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can delete fee_statement_items" ON public.fee_statement_items;
CREATE POLICY "Office members can delete fee_statement_items" ON public.fee_statement_items FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

-- Accounting entries
DROP POLICY IF EXISTS "Office members can view accounting_entries" ON public.accounting_entries;
CREATE POLICY "Office members can view accounting_entries" ON public.accounting_entries FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can insert accounting_entries" ON public.accounting_entries;
CREATE POLICY "Office members can insert accounting_entries" ON public.accounting_entries FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can update accounting_entries" ON public.accounting_entries;
CREATE POLICY "Office members can update accounting_entries" ON public.accounting_entries FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

-- Accounting counters
DROP POLICY IF EXISTS "Office members can view accounting_counters" ON public.accounting_counters;
CREATE POLICY "Office members can view accounting_counters" ON public.accounting_counters FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can insert accounting_counters" ON public.accounting_counters;
CREATE POLICY "Office members can insert accounting_counters" ON public.accounting_counters FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

DROP POLICY IF EXISTS "Office members can update accounting_counters" ON public.accounting_counters;
CREATE POLICY "Office members can update accounting_counters" ON public.accounting_counters FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'accountant')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 11) generated_documents — director, partner, clerk, trainee
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view generated_documents" ON public.generated_documents;
CREATE POLICY "Office members can view generated_documents" ON public.generated_documents FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND (
      public.get_user_role() IN ('director', 'partner', 'clerk')
      OR (public.get_user_role() = 'trainee' AND user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Office members can insert generated_documents" ON public.generated_documents;
CREATE POLICY "Office members can insert generated_documents" ON public.generated_documents FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk', 'trainee')
  );

DROP POLICY IF EXISTS "Office members can update generated_documents" ON public.generated_documents;
CREATE POLICY "Office members can update generated_documents" ON public.generated_documents FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND (
      public.get_user_role() IN ('director', 'partner', 'clerk')
      OR (public.get_user_role() = 'trainee' AND user_id = auth.uid())
    )
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND (
      public.get_user_role() IN ('director', 'partner', 'clerk')
      OR (public.get_user_role() = 'trainee' AND user_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "Office members can delete generated_documents" ON public.generated_documents;
CREATE POLICY "Office members can delete generated_documents" ON public.generated_documents FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 12) document_attachments — follows generated_documents access
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view document_attachments" ON public.document_attachments;
CREATE POLICY "Office members can view document_attachments" ON public.document_attachments FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk', 'trainee')
  );

DROP POLICY IF EXISTS "Office members can insert document_attachments" ON public.document_attachments;
CREATE POLICY "Office members can insert document_attachments" ON public.document_attachments FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk', 'trainee')
  );

DROP POLICY IF EXISTS "Office members can delete document_attachments" ON public.document_attachments;
CREATE POLICY "Office members can delete document_attachments" ON public.document_attachments FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 13) letterheads — director, partner only
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view letterheads" ON public.letterheads;
CREATE POLICY "Office members can view letterheads" ON public.letterheads FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

DROP POLICY IF EXISTS "Office members can insert letterheads" ON public.letterheads;
CREATE POLICY "Office members can insert letterheads" ON public.letterheads FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

DROP POLICY IF EXISTS "Office members can update letterheads" ON public.letterheads;
CREATE POLICY "Office members can update letterheads" ON public.letterheads FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

DROP POLICY IF EXISTS "Office members can delete letterheads" ON public.letterheads;
CREATE POLICY "Office members can delete letterheads" ON public.letterheads FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 14) case_opponents — follows cases access (not for accountant/procedures_clerk)
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view case_opponents" ON public.case_opponents;
CREATE POLICY "Office members can view case_opponents" ON public.case_opponents FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND (
      public.get_user_role() IN ('director', 'partner', 'clerk')
      OR (
        public.get_user_role() = 'trainee'
        AND case_id IN (SELECT id FROM public.cases WHERE assigned_to = auth.uid() AND office_id = public.get_user_office_id())
      )
    )
  );

DROP POLICY IF EXISTS "Office members can insert case_opponents" ON public.case_opponents;
CREATE POLICY "Office members can insert case_opponents" ON public.case_opponents FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can update case_opponents" ON public.case_opponents;
CREATE POLICY "Office members can update case_opponents" ON public.case_opponents FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can delete case_opponents" ON public.case_opponents;
CREATE POLICY "Office members can delete case_opponents" ON public.case_opponents FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 15) articles — director, partner, content_writer only
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can manage articles" ON public.articles;
CREATE POLICY "Office members can manage articles" ON public.articles FOR ALL TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'content_writer')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'content_writer')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 16) mahakim_sync_jobs — director, partner, clerk only
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view mahakim_sync_jobs" ON public.mahakim_sync_jobs;
CREATE POLICY "Office members can view mahakim_sync_jobs" ON public.mahakim_sync_jobs FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can insert mahakim_sync_jobs" ON public.mahakim_sync_jobs;
CREATE POLICY "Office members can insert mahakim_sync_jobs" ON public.mahakim_sync_jobs FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can update mahakim_sync_jobs" ON public.mahakim_sync_jobs;
CREATE POLICY "Office members can update mahakim_sync_jobs" ON public.mahakim_sync_jobs FOR UPDATE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  )
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 17) reference_documents — director, partner, clerk, trainee
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view reference_documents" ON public.reference_documents;
CREATE POLICY "Office members can view reference_documents" ON public.reference_documents FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk', 'trainee')
  );

DROP POLICY IF EXISTS "Office members can insert reference_documents" ON public.reference_documents;
CREATE POLICY "Office members can insert reference_documents" ON public.reference_documents FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk', 'trainee')
  );

DROP POLICY IF EXISTS "Office members can delete reference_documents" ON public.reference_documents;
CREATE POLICY "Office members can delete reference_documents" ON public.reference_documents FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );

-- ═══════════════════════════════════════════════════════════════════════════
-- 18) required_actions — director, partner, clerk
-- ═══════════════════════════════════════════════════════════════════════════
DROP POLICY IF EXISTS "Office members can view required_actions" ON public.required_actions;
CREATE POLICY "Office members can view required_actions" ON public.required_actions FOR SELECT TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can insert required_actions" ON public.required_actions;
CREATE POLICY "Office members can insert required_actions" ON public.required_actions FOR INSERT TO authenticated
  WITH CHECK (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner', 'clerk')
  );

DROP POLICY IF EXISTS "Office members can delete required_actions" ON public.required_actions;
CREATE POLICY "Office members can delete required_actions" ON public.required_actions FOR DELETE TO authenticated
  USING (
    office_id = public.get_user_office_id()
    AND public.get_user_role() IN ('director', 'partner')
  );
