import AsyncStorage from "@react-native-async-storage/async-storage";
import { Platform } from "react-native";
import { apiRequest } from "./api";

export interface CaseTypeCode {
  code: string;
  label_ar: string;
  label_fr?: string | null;
  category: "civil" | "commercial" | "administrative";
  level?: "ابتدائية" | "استئناف" | string | null;
}

const CACHE_KEY = "lw_case_type_codes_v1";
const TTL_MS = 7 * 24 * 60 * 60 * 1000;

interface CacheEnvelope {
  fetchedAt: number;
  data: CaseTypeCode[];
}

async function storageGet(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    return typeof localStorage !== "undefined" ? localStorage.getItem(key) : null;
  }
  return AsyncStorage.getItem(key);
}

async function storageSet(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    if (typeof localStorage !== "undefined") localStorage.setItem(key, value);
    return;
  }
  await AsyncStorage.setItem(key, value);
}

async function readCache(): Promise<CacheEnvelope | null> {
  try {
    const raw = await storageGet(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEnvelope;
    if (!parsed?.data || !Array.isArray(parsed.data)) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function writeCache(data: CaseTypeCode[]): Promise<void> {
  try {
    const env: CacheEnvelope = { fetchedAt: Date.now(), data };
    await storageSet(CACHE_KEY, JSON.stringify(env));
  } catch {}
}

/**
 * Fetch the case-type codes catalog. Uses a fresh AsyncStorage cache when
 * available (within TTL); otherwise hits the server. On network failure,
 * falls back to any stale cached copy so the form still works offline.
 */
export async function getCaseTypeCodes(opts: { forceRefresh?: boolean } = {}): Promise<CaseTypeCode[]> {
  const cache = await readCache();
  const isFresh = cache && Date.now() - cache.fetchedAt < TTL_MS;
  if (cache && isFresh && !opts.forceRefresh) return cache.data;

  try {
    const res = await apiRequest<{ data: CaseTypeCode[] }>("/api/mobile/case-type-codes");
    const data = res?.data ?? [];
    if (data.length > 0) await writeCache(data);
    return data;
  } catch (err) {
    if (cache?.data?.length) return cache.data;
    throw err;
  }
}

/**
 * Look up a 4-digit code in the catalog. Returns null when not found.
 */
export function findCodeEntry(catalog: CaseTypeCode[], code: string): CaseTypeCode | null {
  if (!code || code.length !== 4) return null;
  return catalog.find(c => c.code === code) ?? null;
}

/**
 * Mirror of the server-side `inferCourtLevel` logic so the form can populate
 * `court_level` immediately after a code is typed (no extra round-trip).
 */
export function inferCourtLevel(code: string, entry?: CaseTypeCode | null): "ابتدائية" | "استئناف" | "" {
  if (entry?.level === "استئناف" || entry?.level === "ابتدائية") return entry.level;
  if (!code || code.length !== 4) return "";
  const n = Number(code);
  if (!Number.isFinite(n)) return "";
  // Same rule used by isAppellateLevelCode on the server: trailing-50+ ranges
  // mark appellate codes (e.g. 1251, 1351, 2601-29xx, 28xx, 27xx).
  const last2 = n % 100;
  const prefix = code.substring(0, 2);
  if (["26", "27", "28"].includes(prefix)) return "استئناف";
  if (last2 >= 50) return "استئناف";
  return "ابتدائية";
}
