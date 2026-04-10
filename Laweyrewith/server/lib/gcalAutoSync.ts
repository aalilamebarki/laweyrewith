import { dbSelectOne } from "./neonDb.js";

export async function triggerGcalSyncForUser(userId: string): Promise<boolean> {
  try {
    const tokenRow = await dbSelectOne(
      "SELECT id FROM google_calendar_tokens WHERE user_id=$1 LIMIT 1",
      [userId]
    );

    if (!tokenRow) {
      return false;
    }

    console.log(`[gcal-auto] Google Calendar auto-sync not available (Edge Functions removed). User: ${userId.slice(0, 8)}`);
    return false;
  } catch (err) {
    console.warn("[gcal-auto] Erreur :", (err as Error).message);
    return false;
  }
}
