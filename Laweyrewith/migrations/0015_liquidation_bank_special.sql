-- 0015_liquidation_bank_special.sql
-- Rename bank_account_postal → bank_account_special on liquidation_statements
-- to better reflect the "compte spécial / حساب خاص بالموكل (CARPA)" semantics.
-- Idempotent: safe to re-run.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'liquidation_statements'
      AND column_name = 'bank_account_postal'
  )
  AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'liquidation_statements'
      AND column_name = 'bank_account_special'
  )
  THEN
    EXECUTE 'ALTER TABLE liquidation_statements
             RENAME COLUMN bank_account_postal TO bank_account_special';
  END IF;
END $$;

-- Make sure the column exists (in case the table was created fresh post-rename).
ALTER TABLE liquidation_statements
  ADD COLUMN IF NOT EXISTS bank_account_special TEXT;
