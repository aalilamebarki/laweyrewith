/*
  admin-proxy — Edge Function وسيط للعمليات الإدارية على قاعدة البيانات
  يُستخدم من Replit للوصول إلى Supabase بصلاحيات Admin عبر INTERNAL_SECRET
  يقبل: { path, method, body, headers? }
  يُعيد: نفس استجابة Supabase REST API
*/

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-internal-secret",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const internalSecret = req.headers.get("x-internal-secret");
  const expectedSecret = Deno.env.get("INTERNAL_SECRET");

  if (!expectedSecret || internalSecret !== expectedSecret) {
    return new Response(
      JSON.stringify({ error: "Unauthorized" }),
      { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");

  if (!serviceKey || !supabaseUrl) {
    return new Response(
      JSON.stringify({ error: "Supabase credentials not available" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  let payload: { path: string; method?: string; body?: any; extra?: Record<string, string> };
  try {
    payload = await req.json();
  } catch {
    return new Response(
      JSON.stringify({ error: "Invalid JSON body" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const { path, method = "GET", body, extra = {} } = payload;

  if (!path) {
    return new Response(
      JSON.stringify({ error: "Missing 'path' field" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const reqHeaders: Record<string, string> = {
    "Content-Type": "application/json",
    "apikey": serviceKey,
    "Authorization": `Bearer ${serviceKey}`,
    "Prefer": method !== "GET" ? "return=representation" : "",
    ...extra,
  };
  if (!reqHeaders["Prefer"]) delete reqHeaders["Prefer"];

  try {
    const upstream = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
      method,
      headers: reqHeaders,
      body: body ? JSON.stringify(body) : undefined,
    });

    const responseText = await upstream.text();
    const status = upstream.status;

    return new Response(responseText, {
      status,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json",
        "x-proxy-status": String(status),
      },
    });
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err.message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
