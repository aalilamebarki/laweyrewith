-- ملفات تبليغية مرتبطة بملفات أصلية
ALTER TABLE cases ADD COLUMN IF NOT EXISTS linked_case_id UUID REFERENCES cases(id) ON DELETE SET NULL;
-- فهرس للبحث السريع
CREATE INDEX IF NOT EXISTS idx_cases_linked_case_id ON cases(linked_case_id);
