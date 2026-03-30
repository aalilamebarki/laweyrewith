import { sbRpc } from "./supabaseAdmin.js";

const EMBEDDING_DIM = 768;

const LOVABLE_GATEWAY_BASE = "https://ai.gateway.lovable.dev/v1";

function getLovableKey(): string {
  return process.env.LOVABLE_API_KEY || "";
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const apiKey = getLovableKey();
  if (!apiKey) throw new Error("LOVABLE_API_KEY not configured");

  const cleanText = text.slice(0, 4000).trim();
  if (!cleanText) return new Array(EMBEDDING_DIM).fill(0);

  const response = await fetch(`${LOVABLE_GATEWAY_BASE}/embeddings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "text-embedding-004",
      input: cleanText,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Embedding API error: ${response.status} ${errText}`);
  }

  const data: EmbeddingResponse = await response.json();
  const embedding = data.data?.[0]?.embedding;
  if (!embedding || !Array.isArray(embedding)) {
    throw new Error("Invalid embedding response format");
  }

  if (embedding.length !== EMBEDDING_DIM) {
    const padded = embedding.slice(0, EMBEDDING_DIM);
    while (padded.length < EMBEDDING_DIM) padded.push(0);
    return padded;
  }

  return embedding;
}

interface EmbeddingResponse {
  data: Array<{ embedding: number[]; index: number }>;
  model: string;
  usage: { prompt_tokens: number; total_tokens: number };
}

export async function semanticSearchDB(
  queryEmbedding: number[],
  options: {
    chamber?: string;
    year?: number;
    legalBranch?: string;
    limit?: number;
    threshold?: number;
  } = {}
): Promise<SemanticSearchResult[]> {
  const { chamber, year, legalBranch, limit = 15, threshold = 0.3 } = options;
  const fetchLimit = Math.min(limit * 3, 100);

  const result = await sbRpc("match_cassation_chunks", {
    query_embedding: `[${queryEmbedding.join(",")}]`,
    match_threshold: threshold,
    match_count: fetchLimit,
    filter_chamber: chamber || null,
    filter_year: year || null,
    filter_legal_branch: legalBranch || null,
  });

  if (!result || !Array.isArray(result)) {
    console.warn("[embeddingService] RPC match_cassation_chunks returned no results — function may not exist in Supabase yet");
    return [];
  }

  const seen = new Set<string>();
  const deduplicated: SemanticSearchResult[] = [];

  for (const row of result) {
    const sim = parseFloat(row.similarity);
    if (sim < threshold) continue;
    if (seen.has(row.ruling_id)) continue;
    seen.add(row.ruling_id);
    deduplicated.push({
      ruling_id: row.ruling_id,
      similarity: sim,
      matched_text: row.chunk_text,
      ruling_number: row.ruling_number,
      file_number: row.file_number,
      ruling_date: row.ruling_date,
      chamber: row.chamber,
      legal_branch: row.legal_branch,
      subject: row.subject,
      ai_summary: row.ai_summary,
      year: row.year ? parseInt(row.year) : null,
      pdf_url: row.pdf_url,
      source_url: row.source_url,
    });
    if (deduplicated.length >= limit) break;
  }

  return deduplicated;
}

export interface SemanticSearchResult {
  ruling_id: string;
  similarity: number;
  matched_text: string;
  ruling_number: string | null;
  file_number: string | null;
  ruling_date: string | null;
  chamber: string | null;
  legal_branch: string | null;
  subject: string | null;
  ai_summary: string | null;
  year: number | null;
  pdf_url: string | null;
  source_url: string | null;
}

export async function generateAIResponse(
  systemPrompt: string,
  userMessage: string,
  context: string
): Promise<string> {
  const apiKey = getLovableKey();
  if (!apiKey) throw new Error("LOVABLE_API_KEY not configured");

  const response = await fetch(`${LOVABLE_GATEWAY_BASE}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "google/gemini-2.5-pro",
      messages: [
        { role: "system", content: systemPrompt },
        {
          role: "user",
          content: context
            ? `السياق القانوني (قرارات محكمة النقض ذات الصلة):\n${context}\n\n---\n\nطلب المستخدم:\n${userMessage}`
            : userMessage,
        },
      ],
      temperature: 0.3,
      max_tokens: 8000,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`AI API error: ${response.status} ${errText}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error("Empty AI response");
  return content;
}

export async function formatEmbeddingForStorage(embedding: number[]): Promise<string> {
  return `[${embedding.join(",")}]`;
}

export async function ensurePgvectorExtension(): Promise<void> {
  console.log("[embeddingService] pgvector extension is managed by Supabase — no action needed");
}

export { EMBEDDING_DIM };
