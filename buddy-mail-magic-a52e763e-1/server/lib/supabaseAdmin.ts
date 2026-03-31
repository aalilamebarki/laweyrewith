const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";

// التحقق أن المفتاح بصيغة JWT صالحة (3 أجزاء مفصولة بنقاط)
// مفاتيح Lovable الداخلية (sb_secret_...) لا تعمل خارج Edge Functions
function isValidJwt(key: string | undefined): boolean {
  if (!key) return false;
  return key.split(".").length === 3;
}
const _rawServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SUPABASE_SERVICE_KEY = isValidJwt(_rawServiceKey) ? _rawServiceKey! : SUPABASE_ANON;
if (_rawServiceKey && !isValidJwt(_rawServiceKey)) {
  console.warn("[supabaseAdmin] SUPABASE_SERVICE_ROLE_KEY ليس JWT صالح — يُستخدم مفتاح anon");
}

export class MissingTableError extends Error {
  table: string;
  constructor(table: string, detail?: string) {
    super(`Table '${table}' not found in Supabase${detail ? `: ${detail}` : ""}`);
    this.name = "MissingTableError";
    this.table = table;
  }
}

function detectMissingTable(path: string, body: string): void {
  if (body.includes("PGRST204") || body.includes("Could not find") || body.includes("relation") && body.includes("does not exist")) {
    const table = path.split("?")[0];
    throw new MissingTableError(table, body.slice(0, 200));
  }
}

if (!SUPABASE_URL) {
  console.error("[supabaseAdmin] VITE_SUPABASE_URL is not set!");
}

export interface SupabaseResponse extends Response {
  errorBody?: string;
}

export async function supabaseRequest(
  method: string,
  path: string,
  body: any = null,
  accessToken?: string,
  extra: Record<string, string> = {}
): Promise<SupabaseResponse> {
  const token = accessToken || SUPABASE_SERVICE_KEY;
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    apikey: SUPABASE_ANON,
    Authorization: `Bearer ${token}`,
    ...extra,
  };
  if (method !== "GET" && !extra["Prefer"]) {
    headers["Prefer"] = "return=minimal";
  }
  const res: SupabaseResponse = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.clone().text().catch(() => "");
    res.errorBody = text;
    console.warn(`[supabase] ${method} ${path} → ${res.status}: ${text}`);
  }
  return res;
}

export async function sbGet(path: string): Promise<any[]> {
  const res = await supabaseRequest("GET", path);
  if (!res.ok) {
    detectMissingTable(path, res.errorBody || "");
    return [];
  }
  return res.json().catch(() => []);
}

export async function sbGetOne(path: string): Promise<any | null> {
  const rows = await sbGet(path);
  return rows[0] ?? null;
}

export async function sbInsert(table: string, data: any): Promise<any> {
  const res = await supabaseRequest("POST", table, data, undefined, {
    Prefer: "return=representation",
  });
  if (!res.ok) {
    const text = res.errorBody || await res.text().catch(() => "");
    detectMissingTable(table, text);
    console.error(`[sbInsert] ${table} → ${res.status}: ${text}`);
    return null;
  }
  const result = await res.json().catch(() => null);
  return Array.isArray(result) ? result[0] : result;
}

export async function sbUpdate(path: string, data: any): Promise<any | null> {
  const res = await supabaseRequest("PATCH", path, data, undefined, {
    Prefer: "return=representation",
  });
  if (!res.ok) {
    detectMissingTable(path, res.errorBody || "");
    console.error(`[sbUpdate] ${path} → ${res.status}`);
    return null;
  }
  const result = await res.json().catch(() => null);
  return Array.isArray(result) ? result[0] : result;
}

export async function sbDelete(path: string): Promise<boolean> {
  const res = await supabaseRequest("DELETE", path);
  if (!res.ok) {
    detectMissingTable(path, res.errorBody || "");
    console.error(`[sbDelete] ${path} → ${res.status}`);
  }
  return res.ok;
}

export async function sbCount(path: string): Promise<number> {
  const res = await supabaseRequest("GET", path, null, undefined, {
    Prefer: "count=exact",
    "Range-Unit": "items",
    Range: "0-0",
  });
  const contentRange = res.headers.get("content-range");
  if (contentRange) {
    const total = contentRange.split("/")[1];
    return total === "*" ? 0 : parseInt(total, 10);
  }
  return 0;
}

export async function sbRpc(fnName: string, params: any = {}): Promise<any> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON,
      Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
    },
    body: JSON.stringify(params),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.error(`[sbRpc] ${fnName} → ${res.status}: ${text}`);
    return null;
  }
  return res.json().catch(() => null);
}

// ─── admin-proxy: بديل عن service_role JWT لبيئات Lovable Cloud ─────────────
const ADMIN_PROXY_URL = (() => {
  const base = SUPABASE_URL || "https://kebtjgedbwqrdqdjoqze.supabase.co";
  return `${base}/functions/v1/admin-proxy`;
})();
const INTERNAL_SECRET = process.env.INTERNAL_SECRET || "";

/**
 * يُرسل طلباً إلى admin-proxy Edge Function بدلاً من Supabase REST API مباشرةً.
 * يعمل دون الحاجة إلى JWT service_role (يستخدم INTERNAL_SECRET للمصادقة).
 */
export async function adminProxyRequest(
  method: string,
  path: string,
  body: any = null,
  extra: Record<string, string> = {}
): Promise<{ ok: boolean; status: number; data: any }> {
  if (!INTERNAL_SECRET) {
    return { ok: false, status: 500, data: { error: "INTERNAL_SECRET not set" } };
  }
  try {
    const res = await fetch(ADMIN_PROXY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-internal-secret": INTERNAL_SECRET,
        "apikey": SUPABASE_ANON,
        "Authorization": `Bearer ${SUPABASE_ANON}`,
      },
      body: JSON.stringify({ path, method, body, extra }),
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text().catch(() => "");
    let data: any;
    try { data = JSON.parse(text); } catch { data = text; }
    if (!res.ok) {
      console.warn(`[adminProxy] ${method} ${path} → ${res.status}: ${text.slice(0, 200)}`);
    }
    return { ok: res.ok, status: res.status, data };
  } catch (err: any) {
    console.warn(`[adminProxy] ${method} ${path} → Error: ${err.message}`);
    return { ok: false, status: 0, data: { error: err.message } };
  }
}

export { SUPABASE_URL, SUPABASE_ANON, SUPABASE_SERVICE_KEY };
