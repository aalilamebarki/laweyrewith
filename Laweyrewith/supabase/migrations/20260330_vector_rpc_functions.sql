-- RPC functions for vector search (used by embeddingService.ts and rag.ts)
-- Run this migration in Supabase SQL Editor if vector search is needed

-- 1. Semantic search function for cassation chunks
CREATE OR REPLACE FUNCTION match_cassation_chunks(
  query_embedding text,
  match_threshold float DEFAULT 0.3,
  match_count int DEFAULT 45,
  filter_chamber text DEFAULT NULL,
  filter_year int DEFAULT NULL,
  filter_legal_branch text DEFAULT NULL
)
RETURNS TABLE (
  chunk_id uuid,
  ruling_id uuid,
  chunk_text text,
  chamber text,
  legal_branch text,
  year int,
  similarity float,
  ruling_number text,
  file_number text,
  ruling_date text,
  subject text,
  ai_summary text,
  pdf_url text,
  source_url text
)
LANGUAGE plpgsql
AS $$
BEGIN
  RETURN QUERY
  SELECT
    cc.id AS chunk_id,
    cc.ruling_id,
    cc.chunk_text,
    cc.chamber,
    cc.legal_branch,
    cc.year,
    (1 - (cc.embedding <=> query_embedding::vector))::float AS similarity,
    cr.ruling_number,
    cr.file_number,
    cr.ruling_date,
    cr.subject,
    cr.ai_summary,
    cr.pdf_url,
    cr.source_url
  FROM cassation_chunks cc
  JOIN cassation_rulings cr ON cr.id = cc.ruling_id
  WHERE cc.embedding IS NOT NULL
    AND (filter_chamber IS NULL OR cc.chamber = filter_chamber)
    AND (filter_year IS NULL OR cc.year = filter_year)
    AND (filter_legal_branch IS NULL OR cc.legal_branch = filter_legal_branch)
  ORDER BY cc.embedding <=> query_embedding::vector ASC
  LIMIT match_count;
END;
$$;

-- 2. Count distinct embedded rulings
CREATE OR REPLACE FUNCTION count_embedded_rulings()
RETURNS int
LANGUAGE sql
AS $$
  SELECT COUNT(DISTINCT ruling_id)::int
  FROM cassation_chunks
  WHERE embedding IS NOT NULL;
$$;
