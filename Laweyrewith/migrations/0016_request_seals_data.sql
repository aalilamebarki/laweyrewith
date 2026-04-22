-- 0016_request_seals_data.sql
-- Persist the full RequestHtmlData payload alongside each request seal so the
-- public verify page can regenerate the document (Word) on demand.

ALTER TABLE request_seals
  ADD COLUMN IF NOT EXISTS request_data JSONB;
