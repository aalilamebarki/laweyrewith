-- Joined cases: allows linking multiple cases together as "joined" (ملفات منضمة)
-- Different from parent_case_id (archive escalation) and linked_case_id (mahakim linking)
ALTER TABLE cases ADD COLUMN IF NOT EXISTS joined_to_case_id uuid REFERENCES cases(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_cases_joined_to ON cases(joined_to_case_id) WHERE joined_to_case_id IS NOT NULL;
