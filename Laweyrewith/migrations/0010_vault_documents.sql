CREATE TABLE IF NOT EXISTS vault_documents (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id     UUID NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  office_id   UUID REFERENCES offices(id) ON DELETE CASCADE,
  uploaded_by UUID NOT NULL,
  title       TEXT NOT NULL,
  category    TEXT NOT NULL DEFAULT 'عام',
  file_name   TEXT NOT NULL,
  file_path   TEXT NOT NULL,
  file_type   TEXT NOT NULL,
  file_size   INTEGER,
  ocr_text    TEXT,
  security_id TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS vault_documents_case_id_idx ON vault_documents(case_id);
CREATE INDEX IF NOT EXISTS vault_documents_office_id_idx ON vault_documents(office_id);
