/**
 * Read-only diagnostic for the Mahakim (court portal) sync. Changes nothing.
 * Runs the app's own fetching code (server/lib/mahakim.ts + callMahakimAPI) exactly as the app does,
 * and summarises the sync history from the database.
 *
 * Run from the app folder:  node --env-file=.env --import tsx/esm scripts/probe-mahakim.ts
 * Used by .github/workflows/probe-mahakim.yml. The output goes to a PUBLIC GitHub log:
 * it prints no case number, name or id, and long digit runs are masked.
 */
import { getAppealCourts, getFirstInstanceCourts } from "../server/lib/mahakim.ts";
import { dbSelect } from "../server/lib/neonDb.ts";
import { isMahakimSyncHours } from "../server/lib/mahakimScheduler.ts";
import { callMahakimAPI, buildSearchPayload } from "../server/routes/mahakim.ts";
import { completeCertificateChain } from "../server/lib/tlsChainFix.ts";

const mask = (s: unknown) => String(s ?? "").replace(/\d{3,}/g, "###").slice(0, 300);
const line = (t: string) => console.log(`\n===== ${t} =====`);

async function timed<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
  const t0 = Date.now();
  try {
    const r = await fn();
    console.log(`${label}: OK in ${Date.now() - t0} ms`);
    return r;
  } catch (e: any) {
    console.log(`${label}: FAILED in ${Date.now() - t0} ms -> ${e?.code || ""} ${mask(e?.message)}`);
    return undefined;
  }
}

async function main() {
  line("1. Server clock");
  console.log("UTC now:", new Date().toISOString());
  console.log("Morocco time:", new Date().toLocaleString("en-GB", { timeZone: "Africa/Casablanca" }));
  console.log("Inside portal sync hours (Mon-Fri 06:00-19:00 Morocco):", isMahakimSyncHours());

  line("2a. Certificate chain (same fix the app applies at startup)");
  console.log(JSON.stringify(await completeCertificateChain("www.mahakim.ma").catch((e) => ({ error: e.message }))));

  line("2. Reach the portal with the app's own code (court lists)");
  for (const mark of ["1101", "8201", "7101"]) {
    const courts: any = await timed(`getAppealCourts(${mark})`, () => getAppealCourts(mark));
    if (courts !== undefined) {
      console.log(`  -> type=${Array.isArray(courts) ? "array" : typeof courts} count=${Array.isArray(courts) ? courts.length : "-"} sample=${mask(JSON.stringify(Array.isArray(courts) ? courts[0] : courts))}`);
      if (mark === "1101" && Array.isArray(courts) && courts[0]?.idJuridiction) {
        const fi: any = await timed("getFirstInstanceCourts(1101, first appeal court)", () => getFirstInstanceCourts("1101", String(courts[0].idJuridiction)));
        if (fi !== undefined) console.log(`  -> count=${Array.isArray(fi) ? fi.length : "-"}`);
      }
    }
  }

  line("3. Sync history in the database (last 30 days)");
  const byStatus = await dbSelect(
    `SELECT status, COALESCE(error_type,'-') AS error_type, COUNT(*)::int AS n, MAX(created_at) AS last
       FROM mahakim_sync_jobs WHERE created_at > now() - interval '30 days'
      GROUP BY 1,2 ORDER BY n DESC`
  ).catch((e) => { console.log("query failed:", mask(e.message)); return []; });
  for (const r of byStatus) console.log(`  ${r.status} / ${r.error_type}: ${r.n} (last ${new Date(r.last).toISOString()})`);
  if (!byStatus.length) console.log("  (no sync jobs in the last 30 days)");

  const errs = await dbSelect(
    `SELECT error_message, COUNT(*)::int AS n FROM mahakim_sync_jobs
      WHERE status='failed' AND created_at > now() - interval '30 days'
      GROUP BY 1 ORDER BY n DESC LIMIT 12`
  ).catch(() => []);
  if (errs.length) console.log("Most frequent error messages:");
  for (const r of errs) console.log(`  [${r.n}x] ${mask(r.error_message)}`);

  const pending = await dbSelect(
    `SELECT COUNT(*)::int AS n, MIN(scheduled_after) AS first_due FROM mahakim_sync_jobs WHERE status IN ('queued','running')`
  ).catch(() => []);
  console.log("Jobs waiting/running now:", pending[0]?.n ?? "?", "first due:", pending[0]?.first_due ?? "-");

  line("4. Case numbers the sync can read (num/code/year)");
  const fmt = await dbSelect(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE case_number ~ '^\\s*\\d+\\s*/\\s*\\d{4}\\s*/\\s*\\d{4}\\s*$')::int AS readable,
            COUNT(*) FILTER (WHERE court IS NULL OR court = '')::int AS no_court
       FROM cases WHERE status='active' AND case_number IS NOT NULL AND case_number <> ''`
  ).catch((e) => { console.log("query failed:", mask(e.message)); return []; });
  if (fmt[0]) console.log(`  active cases with a number: ${fmt[0].total}, readable format: ${fmt[0].readable}, without court: ${fmt[0].no_court}`);
  const shapes = await dbSelect(
    `SELECT regexp_replace(regexp_replace(case_number,'\\d','9','g'),'9+','N','g') AS shape, COUNT(*)::int AS n
       FROM cases WHERE status='active' AND case_number IS NOT NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 8`
  ).catch(() => []);
  for (const r of shapes) console.log(`  shape "${r.shape}": ${r.n}`);

  line("5. Full search with the app's pipeline on up to 3 real cases (no data saved)");
  const cases = await dbSelect(
    `SELECT id, case_number, court, court_level, mahakim_appellate_court FROM cases
      WHERE status='active' AND case_number IS NOT NULL AND case_number <> ''
      ORDER BY updated_at DESC NULLS LAST LIMIT 3`
  ).catch(() => []);
  let i = 0;
  for (const c of cases) {
    i++;
    const payload = buildSearchPayload(c);
    if (!payload) { console.log(`  case #${i}: could not build a search (court="${mask(c.court)}" level=${c.court_level || "-"})`); continue; }
    console.log(`  case #${i}: court="${mask(c.court)}" -> appeal court used="${mask(payload.court)}" first-instance=${payload.search_primary ? `"${mask(payload.primary_court)}"` : "no"} code=${payload.code}`);
    const r: any = await timed(`  case #${i} callMahakimAPI`, () => callMahakimAPI(payload as any));
    if (r) console.log(`  -> status=${r.status} ${r.error ? "error=" + mask(r.error) : ""} sessions=${r.sessions?.length ?? r.procedures?.length ?? "-"}`);
    await new Promise((res) => setTimeout(res, 3500)); // same pause as the scheduler
  }
  if (!cases.length) console.log("  (no active case with a number)");
}

main()
  .catch((e) => console.log("probe crashed:", mask(e?.stack || e?.message)))
  .finally(() => setTimeout(() => process.exit(0), 200));
