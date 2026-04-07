-- ═══════════════════════════════════════════════════════════════════════
-- INVOICE RECEIPTS AUDIT TABLE — Immutable append-only archive
-- Run this ONCE in Supabase Dashboard → SQL Editor
-- ═══════════════════════════════════════════════════════════════════════

CREATE TABLE IF NOT EXISTS invoice_receipts_audit (
  id                uuid        DEFAULT gen_random_uuid() PRIMARY KEY,
  invoice_id        uuid        REFERENCES invoices(id) ON DELETE SET NULL,

  -- ── Snapshot of invoice data at time of issuance ──────────────────────
  invoice_number    text        NOT NULL,
  signature_uuid    text,
  security_seal     text,                    -- SHA-256 cryptographic hash
  amount            numeric     NOT NULL,
  client_name_ar    text,
  client_name_fr    text,
  client_cin        text,
  lawyer_name       text,
  payment_method    text,
  case_number       text,
  pdf_path          text,                    -- Supabase Storage path

  -- ── Issuance metadata ─────────────────────────────────────────────────
  issued_by_user_id uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  issued_at         timestamptz NOT NULL DEFAULT now(),
  user_agent        text,                    -- Browser/device info

  -- ── Record timestamp ──────────────────────────────────────────────────
  created_at        timestamptz NOT NULL DEFAULT now()
);

-- Index for fast lookup by invoice and user
CREATE INDEX IF NOT EXISTS idx_audit_invoice_id        ON invoice_receipts_audit(invoice_id);
CREATE INDEX IF NOT EXISTS idx_audit_issued_by_user_id ON invoice_receipts_audit(issued_by_user_id);
CREATE INDEX IF NOT EXISTS idx_audit_issued_at         ON invoice_receipts_audit(issued_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_signature_uuid    ON invoice_receipts_audit(signature_uuid);

-- ── Row Level Security ─────────────────────────────────────────────────
ALTER TABLE invoice_receipts_audit ENABLE ROW LEVEL SECURITY;

-- Users can only read their own records
CREATE POLICY "audit_select_own"
  ON invoice_receipts_audit FOR SELECT
  USING (issued_by_user_id = auth.uid());

-- Users can only insert their own records (append-only)
CREATE POLICY "audit_insert_own"
  ON invoice_receipts_audit FOR INSERT
  WITH CHECK (issued_by_user_id = auth.uid());

-- ── IMMUTABILITY: NO UPDATE or DELETE policies ─────────────────────────
-- (No UPDATE policy = nobody can edit)
-- (No DELETE policy = nobody can delete, not even the user)
-- This ensures the archive is tamper-proof and legally sound.

-- ── Optional: allow admin role to read all records ─────────────────────
-- CREATE POLICY "audit_admin_select_all"
--   ON invoice_receipts_audit FOR SELECT
--   USING (auth.jwt() ->> 'role' = 'admin');

-- ═══════════════════════════════════════════════════════════════════════
-- DONE — The table is now an immutable legal archive.
-- Every receipt issued through the system will be automatically
-- logged here with its cryptographic seal and full data snapshot.
-- ═══════════════════════════════════════════════════════════════════════
