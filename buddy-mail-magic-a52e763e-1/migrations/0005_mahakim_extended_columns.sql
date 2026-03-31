-- Migration 0005: إضافة أعمدة mahakim الموسّعة إلى جدول cases
-- تُطبَّق هذه الأعمدة اختيارياً — البيانات محفوظة مؤقتاً في last_sync_result

ALTER TABLE cases
  ADD COLUMN IF NOT EXISTS mahakim_case_type text,
  ADD COLUMN IF NOT EXISTS mahakim_subject text,
  ADD COLUMN IF NOT EXISTS mahakim_registration_date text,
  ADD COLUMN IF NOT EXISTS mahakim_participation_type text,
  ADD COLUMN IF NOT EXISTS mahakim_national_number text;

-- إضافة office_id إلى profiles إذا لم تكن موجودة
ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS office_id uuid REFERENCES offices(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_profiles_office_id ON profiles(office_id);
CREATE INDEX IF NOT EXISTS idx_cases_mahakim_case_type ON cases(mahakim_case_type);
