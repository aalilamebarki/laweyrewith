-- Fix RLS policies for fee_statement_cases and fee_statement_items
-- Issue: When a user has no office, get_user_office_id() returns NULL
-- and NULL = NULL evaluates to FALSE in SQL, blocking all inserts/deletes.
-- Fix: Add fallback condition linking to parent fee_statement's user_id.

-- ── fee_statement_cases ────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "Office members can view fee_statement_cases" ON public.fee_statement_cases;
DROP POLICY IF EXISTS "Office members can insert fee_statement_cases" ON public.fee_statement_cases;
DROP POLICY IF EXISTS "Office members can delete fee_statement_cases" ON public.fee_statement_cases;

CREATE POLICY "Office members can view fee_statement_cases"
ON public.fee_statement_cases FOR SELECT TO authenticated
USING (
  office_id = public.get_user_office_id()
  OR EXISTS (
    SELECT 1 FROM public.fee_statements fs
    WHERE fs.id = fee_statement_cases.fee_statement_id
      AND fs.user_id = auth.uid()
  )
);

CREATE POLICY "Office members can insert fee_statement_cases"
ON public.fee_statement_cases FOR INSERT TO authenticated
WITH CHECK (
  office_id = public.get_user_office_id()
  OR EXISTS (
    SELECT 1 FROM public.fee_statements fs
    WHERE fs.id = fee_statement_cases.fee_statement_id
      AND fs.user_id = auth.uid()
  )
  OR (
    office_id IS NULL
    AND public.get_user_office_id() IS NULL
    AND EXISTS (
      SELECT 1 FROM public.fee_statements fs
      WHERE fs.id = fee_statement_cases.fee_statement_id
        AND fs.user_id = auth.uid()
    )
  )
);

CREATE POLICY "Office members can delete fee_statement_cases"
ON public.fee_statement_cases FOR DELETE TO authenticated
USING (
  office_id = public.get_user_office_id()
  OR EXISTS (
    SELECT 1 FROM public.fee_statements fs
    WHERE fs.id = fee_statement_cases.fee_statement_id
      AND fs.user_id = auth.uid()
  )
);

-- ── fee_statement_items ────────────────────────────────────────────────────────

DROP POLICY IF EXISTS "Office members can view fee_statement_items" ON public.fee_statement_items;
DROP POLICY IF EXISTS "Office members can insert fee_statement_items" ON public.fee_statement_items;
DROP POLICY IF EXISTS "Office members can update fee_statement_items" ON public.fee_statement_items;
DROP POLICY IF EXISTS "Office members can delete fee_statement_items" ON public.fee_statement_items;

CREATE POLICY "Office members can view fee_statement_items"
ON public.fee_statement_items FOR SELECT TO authenticated
USING (
  office_id = public.get_user_office_id()
  OR EXISTS (
    SELECT 1 FROM public.fee_statements fs
    WHERE fs.id = fee_statement_items.fee_statement_id
      AND fs.user_id = auth.uid()
  )
);

CREATE POLICY "Office members can insert fee_statement_items"
ON public.fee_statement_items FOR INSERT TO authenticated
WITH CHECK (
  office_id = public.get_user_office_id()
  OR EXISTS (
    SELECT 1 FROM public.fee_statements fs
    WHERE fs.id = fee_statement_items.fee_statement_id
      AND fs.user_id = auth.uid()
  )
  OR (
    office_id IS NULL
    AND public.get_user_office_id() IS NULL
    AND EXISTS (
      SELECT 1 FROM public.fee_statements fs
      WHERE fs.id = fee_statement_items.fee_statement_id
        AND fs.user_id = auth.uid()
    )
  )
);

CREATE POLICY "Office members can update fee_statement_items"
ON public.fee_statement_items FOR UPDATE TO authenticated
USING (
  office_id = public.get_user_office_id()
  OR EXISTS (
    SELECT 1 FROM public.fee_statements fs
    WHERE fs.id = fee_statement_items.fee_statement_id
      AND fs.user_id = auth.uid()
  )
)
WITH CHECK (
  office_id = public.get_user_office_id()
  OR EXISTS (
    SELECT 1 FROM public.fee_statements fs
    WHERE fs.id = fee_statement_items.fee_statement_id
      AND fs.user_id = auth.uid()
  )
);

CREATE POLICY "Office members can delete fee_statement_items"
ON public.fee_statement_items FOR DELETE TO authenticated
USING (
  office_id = public.get_user_office_id()
  OR EXISTS (
    SELECT 1 FROM public.fee_statements fs
    WHERE fs.id = fee_statement_items.fee_statement_id
      AND fs.user_id = auth.uid()
  )
);

-- ── accounting_entries — same fix ─────────────────────────────────────────────

DROP POLICY IF EXISTS "Office members can insert accounting_entries" ON public.accounting_entries;

CREATE POLICY "Office members can insert accounting_entries"
ON public.accounting_entries FOR INSERT TO authenticated
WITH CHECK (
  office_id = public.get_user_office_id()
  OR user_id = auth.uid()
  OR (office_id IS NULL AND public.get_user_office_id() IS NULL AND user_id = auth.uid())
);
