CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS cassation_chunks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ruling_id UUID NOT NULL REFERENCES cassation_rulings(id) ON DELETE CASCADE,
  chunk_index INTEGER NOT NULL,
  chunk_text TEXT NOT NULL,
  embedding vector(768),
  chamber TEXT,
  legal_branch TEXT,
  year INTEGER,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_cassation_chunks_ruling_id ON cassation_chunks(ruling_id);
CREATE INDEX IF NOT EXISTS idx_cassation_chunks_chamber ON cassation_chunks(chamber);
CREATE INDEX IF NOT EXISTS idx_cassation_chunks_year ON cassation_chunks(year);
CREATE INDEX IF NOT EXISTS idx_cassation_chunks_legal_branch ON cassation_chunks(legal_branch);
CREATE INDEX IF NOT EXISTS idx_cassation_chunks_embedding ON cassation_chunks USING hnsw (embedding vector_cosine_ops);
