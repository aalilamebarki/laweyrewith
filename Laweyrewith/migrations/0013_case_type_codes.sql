-- Task #1 — Smart Auto-Fill: single source of truth for case-type codes (rumūz al-malafāt)
CREATE TABLE IF NOT EXISTS case_type_codes (
  code        TEXT PRIMARY KEY,
  label_ar    TEXT NOT NULL,
  label_fr    TEXT,
  category    TEXT,            -- civil | commercial | administrative
  level       TEXT,            -- ابتدائية | استئناف | نقض
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_case_type_codes_category ON case_type_codes(category);
CREATE INDEX IF NOT EXISTS idx_case_type_codes_active   ON case_type_codes(is_active);

-- Normalized phone column on clients to power duplicate detection in O(log n).
ALTER TABLE clients ADD COLUMN IF NOT EXISTS phone_normalized TEXT;
CREATE INDEX IF NOT EXISTS idx_clients_phone_normalized
  ON clients(user_id, phone_normalized)
  WHERE phone_normalized IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_clients_cin
  ON clients(user_id, cin)
  WHERE cin IS NOT NULL AND cin <> '';

-- Backfill phone_normalized from existing phone values (best-effort: keeps E.164 +212 format).
UPDATE clients
   SET phone_normalized = CASE
     WHEN phone ~ '^\+212[0-9]{9}$'  THEN phone
     WHEN phone ~ '^00212[0-9]{9}$'  THEN '+' || substring(phone from 3)
     WHEN phone ~ '^0[5-7][0-9]{8}$' THEN '+212' || substring(phone from 2)
     ELSE NULLIF(regexp_replace(phone, '[^0-9+]', '', 'g'), '')
   END
 WHERE phone IS NOT NULL AND phone <> '' AND phone_normalized IS NULL;
