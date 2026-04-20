-- Task #8 — بيان التصفية (Liquidation statement)
-- Single-case settlement document mirroring بيان الأتعاب pattern.

ALTER TABLE accounting_counters
  ADD COLUMN IF NOT EXISTS last_liquidation_statement_number INTEGER NOT NULL DEFAULT 0;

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
  ELSIF _type = 'liquidation' THEN
    UPDATE accounting_counters
       SET last_liquidation_statement_number = last_liquidation_statement_number + 1
     WHERE user_id = _user_id AND fiscal_year = _year
     RETURNING last_liquidation_statement_number INTO _seq;
  ELSE
    RAISE EXCEPTION 'Unknown type: %', _type;
  END IF;

  RETURN _year || '-' || LPAD(_seq::TEXT, 4, '0');
END;
$$;

CREATE TABLE IF NOT EXISTS liquidation_statements (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id               UUID NOT NULL,
  office_id             UUID,
  client_id             UUID REFERENCES clients(id) ON DELETE SET NULL,
  case_id               UUID REFERENCES cases(id) ON DELETE SET NULL,
  letterhead_id         UUID REFERENCES letterheads(id) ON DELETE SET NULL,
  statement_number      TEXT NOT NULL,
  signature_uuid        UUID NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  office_reference      TEXT,
  execution_file_number TEXT,
  lawyer_fees           NUMERIC(14,2) NOT NULL DEFAULT 0,
  court_fees            NUMERIC(14,2) NOT NULL DEFAULT 0,
  travel_fees           NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax_rate              NUMERIC(5,2)  NOT NULL DEFAULT 0,
  tax_amount            NUMERIC(14,2) NOT NULL DEFAULT 0,
  total_amount          NUMERIC(14,2) NOT NULL DEFAULT 0,
  deposit_amount        NUMERIC(14,2) NOT NULL DEFAULT 0,
  balance_to_client     NUMERIC(14,2) NOT NULL DEFAULT 0,
  bank_account_postal   TEXT,
  bank_account_general  TEXT,
  signatory_name        TEXT,
  signatory_cin         TEXT,
  pdf_path              TEXT,
  status                TEXT NOT NULL DEFAULT 'issued',
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_liquidation_user      ON liquidation_statements(user_id);
CREATE INDEX IF NOT EXISTS idx_liquidation_client    ON liquidation_statements(client_id);
CREATE INDEX IF NOT EXISTS idx_liquidation_case      ON liquidation_statements(case_id);
CREATE INDEX IF NOT EXISTS idx_liquidation_signature ON liquidation_statements(signature_uuid);
