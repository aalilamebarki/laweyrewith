const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";

function getServiceKey(): string {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON;
}

export async function triggerGcalSyncForUser(userId: string): Promise<boolean> {
  if (!SUPABASE_URL) {
    console.warn("[gcal-auto] SUPABASE_URL not configured, skipping");
    return false;
  }

  const serviceKey = getServiceKey();
  if (!serviceKey) {
    console.warn("[gcal-auto] No service key available, skipping");
    return false;
  }

  try {
    const tokenRes = await fetch(
      `${SUPABASE_URL}/rest/v1/google_calendar_tokens?user_id=eq.${userId}&select=id`,
      {
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
        },
      }
    );

    if (!tokenRes.ok) {
      console.warn(`[gcal-auto] Token check failed: ${tokenRes.status}`);
      return false;
    }

    const tokens = await tokenRes.json();
    if (!Array.isArray(tokens) || tokens.length === 0) {
      return false;
    }

    const syncRes = await fetch(
      `${SUPABASE_URL}/functions/v1/google-calendar-sync`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceKey}`,
          apikey: SUPABASE_ANON,
          "x-user-id": userId,
        },
        body: JSON.stringify({ userId }),
      }
    );

    if (syncRes.ok) {
      const data = await syncRes.json();
      console.log(`[gcal-auto] مزامنة Google Calendar: ${data.synced || 0} جلسة للمستخدم ${userId.slice(0, 8)}`);
      return true;
    } else {
      const errText = await syncRes.text().catch(() => "");
      console.warn(`[gcal-auto] فشل مزامنة GCal: ${syncRes.status} ${errText.slice(0, 200)}`);
      return false;
    }
  } catch (err) {
    console.warn("[gcal-auto] خطأ:", (err as Error).message);
    return false;
  }
}
