CREATE TABLE IF NOT EXISTS cassation_rulings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ruling_number TEXT,
  file_number TEXT,
  ruling_date TEXT,
  chamber TEXT,
  legal_branch TEXT,
  subject TEXT,
  full_text TEXT,
  text_chunks JSONB,
  ai_summary TEXT,
  pdf_url TEXT,
  pdf_storage_path TEXT,
  source_url TEXT,
  year INTEGER,
  is_ocr BOOLEAN DEFAULT false,
  metadata JSONB,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_cassation_rulings_chamber ON cassation_rulings(chamber);
CREATE INDEX IF NOT EXISTS idx_cassation_rulings_year ON cassation_rulings(year);
CREATE INDEX IF NOT EXISTS idx_cassation_rulings_source_url ON cassation_rulings(source_url);
CREATE INDEX IF NOT EXISTS idx_cassation_rulings_ruling_number ON cassation_rulings(ruling_number);

CREATE TABLE IF NOT EXISTS cassation_scraping_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  status TEXT NOT NULL DEFAULT 'pending',
  chamber TEXT,
  year INTEGER,
  total_found INTEGER DEFAULT 0,
  total_scraped INTEGER DEFAULT 0,
  total_failed INTEGER DEFAULT 0,
  total_ocr INTEGER DEFAULT 0,
  batch_size INTEGER DEFAULT 50,
  current_page INTEGER DEFAULT 1,
  error_log JSONB,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);
