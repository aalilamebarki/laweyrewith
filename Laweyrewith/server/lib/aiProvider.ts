import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ENV_PATH = path.resolve(__dirname, "../../.env");

export type AIProviderType = "gemini" | "openai";

export interface AIProviderConfig {
  provider: AIProviderType;
  apiKey: string;
  chatModel: string;
  embeddingModel: string;
  baseUrl: string;
}

const PROVIDER_DEFAULTS: Record<AIProviderType, Omit<AIProviderConfig, "apiKey">> = {
  gemini: {
    provider: "gemini",
    chatModel: "gemini-2.5-pro",
    embeddingModel: "text-embedding-004",
    baseUrl: "https://generativelanguage.googleapis.com",
  },
  openai: {
    provider: "openai",
    chatModel: "gpt-4o",
    embeddingModel: "text-embedding-3-small",
    baseUrl: "https://api.openai.com/v1",
  },
};

export function getProviderType(): AIProviderType {
  return (process.env.AI_PROVIDER as AIProviderType) || "gemini";
}

export function getApiKey(): string {
  return process.env.AI_API_KEY || process.env.LOVABLE_API_KEY || "";
}

export function getProviderConfig(): AIProviderConfig {
  const provider = getProviderType();
  return {
    ...PROVIDER_DEFAULTS[provider],
    apiKey: getApiKey(),
  };
}

export function getProviderDefaults(provider: AIProviderType) {
  return PROVIDER_DEFAULTS[provider];
}

export function updateEnvVar(key: string, value: string): void {
  let envContent = "";
  try {
    envContent = fs.readFileSync(ENV_PATH, "utf8");
  } catch {}

  const lines = envContent.split("\n");
  let found = false;
  const updatedLines = lines.map((line) => {
    if (line.startsWith(`${key}=`)) {
      found = true;
      return `${key}=${value}`;
    }
    return line;
  });
  if (!found) updatedLines.push(`${key}=${value}`);
  fs.writeFileSync(ENV_PATH, updatedLines.join("\n"), "utf8");
  process.env[key] = value;
}

export function removeEnvVar(key: string): void {
  let envContent = "";
  try {
    envContent = fs.readFileSync(ENV_PATH, "utf8");
  } catch {
    return;
  }
  const lines = envContent.split("\n").filter((l) => !l.startsWith(`${key}=`));
  fs.writeFileSync(ENV_PATH, lines.join("\n"), "utf8");
  delete process.env[key];
}

export async function testGeminiKey(apiKey: string): Promise<{ valid: boolean; message: string }> {
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
      { signal: AbortSignal.timeout(10000) }
    );
    if (resp.ok) return { valid: true, message: "مفتاح Google Gemini صالح — الاتصال ناجح" };
    if (resp.status === 400 || resp.status === 403)
      return { valid: false, message: "مفتاح API غير صالح — تأكد من تفعيل Gemini API في Google Cloud Console" };
    const errText = await resp.text().catch(() => "");
    return { valid: false, message: `خطأ: ${resp.status} ${errText.slice(0, 200)}` };
  } catch (err: any) {
    if (err.name === "TimeoutError") return { valid: false, message: "انتهت مهلة الاتصال — تحقق من الإنترنت" };
    return { valid: false, message: `فشل الاتصال: ${err.message}` };
  }
}

export async function testOpenAIKey(apiKey: string): Promise<{ valid: boolean; message: string }> {
  try {
    const resp = await fetch("https://api.openai.com/v1/models", {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    if (resp.ok) return { valid: true, message: "مفتاح OpenAI صالح — الاتصال ناجح" };
    if (resp.status === 401) return { valid: false, message: "مفتاح API غير صالح أو منتهي الصلاحية" };
    if (resp.status === 429) return { valid: false, message: "تم تجاوز حد الطلبات — جرب لاحقاً" };
    return { valid: false, message: `خطأ: ${resp.status}` };
  } catch (err: any) {
    if (err.name === "TimeoutError") return { valid: false, message: "انتهت مهلة الاتصال" };
    return { valid: false, message: `فشل الاتصال: ${err.message}` };
  }
}

export async function testApiKey(provider: AIProviderType, apiKey: string) {
  if (provider === "openai") return testOpenAIKey(apiKey);
  return testGeminiKey(apiKey);
}
