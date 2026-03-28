const LOVABLE_GATEWAY = "https://ai.gateway.lovable.dev/v1/chat/completions";
const EMBEDDING_DIM = 768;

function getLovableKey(): string {
  return process.env.LOVABLE_API_KEY || "";
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const apiKey = getLovableKey();
  if (!apiKey) throw new Error("LOVABLE_API_KEY not configured");

  const cleanText = text.slice(0, 4000).trim();
  if (!cleanText) return new Array(EMBEDDING_DIM).fill(0);

  const response = await fetch(LOVABLE_GATEWAY, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "google/gemini-2.5-flash-lite",
      messages: [
        {
          role: "system",
          content: `You are an embedding generator. Output ONLY a JSON array of exactly ${EMBEDDING_DIM} floating-point numbers between -1 and 1 representing the semantic embedding of the input text. Focus on legal concepts, judicial themes, and Moroccan law. No explanation, no markdown, just the raw JSON array.`,
        },
        { role: "user", content: cleanText },
      ],
      temperature: 0,
      max_tokens: 16000,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Embedding API error: ${response.status} ${err}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content?.trim() || "";

  const jsonMatch = content.match(/\[[\s\S]*\]/);
  if (!jsonMatch) {
    console.warn("[embedding] Failed to parse embedding, using hash fallback");
    return generateHashEmbedding(cleanText);
  }

  try {
    const parsed = JSON.parse(jsonMatch[0]);
    if (!Array.isArray(parsed) || parsed.length < 100) {
      return generateHashEmbedding(cleanText);
    }
    const embedding = parsed.slice(0, EMBEDDING_DIM).map((v: any) => {
      const n = Number(v);
      return isNaN(n) ? 0 : Math.max(-1, Math.min(1, n));
    });
    while (embedding.length < EMBEDDING_DIM) embedding.push(0);
    return embedding;
  } catch {
    return generateHashEmbedding(cleanText);
  }
}

function generateHashEmbedding(text: string): number[] {
  const embedding = new Array(EMBEDDING_DIM).fill(0);
  for (let i = 0; i < text.length; i++) {
    const charCode = text.charCodeAt(i);
    const idx = (charCode * 31 + i * 17) % EMBEDDING_DIM;
    embedding[idx] = Math.sin(charCode * 0.1 + i * 0.01);
  }
  const norm = Math.sqrt(embedding.reduce((s: number, v: number) => s + v * v, 0));
  if (norm > 0) {
    for (let i = 0; i < EMBEDDING_DIM; i++) embedding[i] /= norm;
  }
  return embedding;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dotProduct = 0;
  let normA = 0;
  let normB = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dotProduct / denom : 0;
}

export async function generateAIResponse(
  systemPrompt: string,
  userMessage: string,
  context: string
): Promise<string> {
  const apiKey = getLovableKey();
  if (!apiKey) throw new Error("LOVABLE_API_KEY not configured");

  const response = await fetch(LOVABLE_GATEWAY, {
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
    throw new Error(`AI API error: ${response.status}`);
  }

  const data = await response.json();
  return data.choices?.[0]?.message?.content || "";
}

export { EMBEDDING_DIM };
