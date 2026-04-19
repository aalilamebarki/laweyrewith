-- Add OCR confidence and engine tracking to vault_documents
ALTER TABLE vault_documents
  ADD COLUMN IF NOT EXISTS ocr_confidence NUMERIC(4,3),
  ADD COLUMN IF NOT EXISTS ocr_engine     TEXT,
  ADD COLUMN IF NOT EXISTS ocr_lang       TEXT,
  ADD COLUMN IF NOT EXISTS scanner_source TEXT;
