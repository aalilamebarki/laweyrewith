import { dbQuery } from "./neonDb.js";
import { getProviderConfig, getApiKey, getProviderType } from "./aiProvider.js";

const EMBEDDING_DIM = 768;

function buildGeminiEmbeddingRequest(text: string, apiKey: string) {
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${apiKey}`,
    body: {
      content: { parts: [{ text }] },
    },
  };
}

function buildOpenAIEmbeddingRequest(text: string, apiKey: string) {
  return {
    url: "https://api.openai.com/v1/embeddings",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: {
      model: "text-embedding-3-small",
      input: text,
    },
  };
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error("AI_API_KEY not configured — قم بإعداد مفتاح API من لوحة التحكم ← إعدادات AI");

  const cleanText = text.slice(0, 4000).trim();
  if (!cleanText) return new Array(EMBEDDING_DIM).fill(0);

  const provider = getProviderType();

  if (provider === "openai") {
    const req = buildOpenAIEmbeddingRequest(cleanText, apiKey);
    const response = await fetch(req.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...req.headers },
      body: JSON.stringify(req.body),
    });
    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI Embedding error: ${response.status} ${errText}`);
    }
    const data = await response.json();
    const embedding = data.data?.[0]?.embedding;
    if (!embedding || !Array.isArray(embedding)) throw new Error("Invalid OpenAI embedding response");
    const padded = embedding.slice(0, EMBEDDING_DIM);
    while (padded.length < EMBEDDING_DIM) padded.push(0);
    return padded;
  }

  const req = buildGeminiEmbeddingRequest(cleanText, apiKey);
  const response = await fetch(req.url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req.body),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini Embedding error: ${response.status} ${errText}`);
  }

  const data = await response.json();
  const embedding = data.embedding?.values;
  if (!embedding || !Array.isArray(embedding)) {
    throw new Error("Invalid Gemini embedding response format");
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

  try {
    const vectorStr = `[${queryEmbedding.join(",")}]`;
    const params: any[] = [vectorStr, threshold, fetchLimit];
    const conditions: string[] = [];
    let pidx = 4;

    if (chamber) { conditions.push(`cc.chamber = $${pidx++}`); params.push(chamber); }
    if (year) { conditions.push(`cc.year = $${pidx++}`); params.push(year); }
    if (legalBranch) { conditions.push(`cc.legal_branch = $${pidx++}`); params.push(legalBranch); }

    const whereExtra = conditions.length > 0 ? `AND ${conditions.join(" AND ")}` : "";

    const sql = `
      SELECT
        cc.ruling_id,
        cc.chunk_text,
        cc.chamber,
        cc.legal_branch,
        cc.year,
        1 - (cc.embedding <=> $1::vector) AS similarity,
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
        AND 1 - (cc.embedding <=> $1::vector) >= $2
        ${whereExtra}
      ORDER BY similarity DESC
      LIMIT $3
    `;

    const { rows } = await dbQuery(sql, params);

    const seen = new Set<string>();
    const deduplicated: SemanticSearchResult[] = [];

    for (const row of rows) {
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
  } catch (err: any) {
    console.warn("[embeddingService] semanticSearchDB error:", err.message);
    return [];
  }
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

function buildGeminiChatRequest(
  systemPrompt: string,
  userMessage: string,
  context: string,
  apiKey: string
) {
  const fullUserMsg = context
    ? `السياق القانوني (قرارات محكمة النقض ذات الصلة):\n${context}\n\n---\n\nطلب المستخدم:\n${userMessage}`
    : userMessage;

  const { chatModel } = getProviderConfig();
  return {
    url: `https://generativelanguage.googleapis.com/v1beta/models/${chatModel}:generateContent?key=${apiKey}`,
    body: {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: "user", parts: [{ text: fullUserMsg }] }],
      generationConfig: {
        temperature: 0.3,
        maxOutputTokens: 8000,
      },
    },
  };
}

function buildOpenAIChatRequest(
  systemPrompt: string,
  userMessage: string,
  context: string,
  apiKey: string
) {
  const fullUserMsg = context
    ? `السياق القانوني (قرارات محكمة النقض ذات الصلة):\n${context}\n\n---\n\nطلب المستخدم:\n${userMessage}`
    : userMessage;

  return {
    url: "https://api.openai.com/v1/chat/completions",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: {
      model: "gpt-4o",
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: fullUserMsg },
      ],
      temperature: 0.3,
      max_tokens: 8000,
    },
  };
}

export async function generateAIResponse(
  systemPrompt: string,
  userMessage: string,
  context: string
): Promise<string> {
  const apiKey = getApiKey();
  if (!apiKey) throw new Error("AI_API_KEY not configured — قم بإعداد مفتاح API من لوحة التحكم ← إعدادات AI");

  const provider = getProviderType();

  if (provider === "openai") {
    const req = buildOpenAIChatRequest(systemPrompt, userMessage, context, apiKey);
    const response = await fetch(req.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...req.headers },
      body: JSON.stringify(req.body),
    });
    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`OpenAI API error: ${response.status} ${errText}`);
    }
    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;
    if (!content) throw new Error("Empty OpenAI response");
    return content;
  }

  const req = buildGeminiChatRequest(systemPrompt, userMessage, context, apiKey);
  const response = await fetch(req.url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(req.body),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Gemini API error: ${response.status} ${errText}`);
  }

  const data = await response.json();
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!content) throw new Error("Empty Gemini response");
  return content;
}

export async function formatEmbeddingForStorage(embedding: number[]): Promise<string> {
  return `[${embedding.join(",")}]`;
}

export async function ensurePgvectorExtension(): Promise<void> {
  try {
    await dbQuery("CREATE EXTENSION IF NOT EXISTS vector");
    console.log("[embeddingService] pgvector extension ensured on Neon");
  } catch (err: any) {
    console.warn("[embeddingService] pgvector extension check:", err.message);
  }
}

export { EMBEDDING_DIM };
