/**
 * Read-only access to data/cassation.db: ~29,000 Court of Cassation decisions
 * (dataset OpenDataMoroccanLaw/morocco-cassation-court-decisions, CC-BY-4.0).
 * Built by scripts/build-cassation-db.ts, shipped by .github/workflows/import-cassation.yml.
 * If the file is absent, isAvailable() is false and callers fall back to the old Neon search.
 */
import Database from "better-sqlite3";
import { existsSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ftsExpression, normalizeArabic, queryTerms, tokenize } from "./arabicSearch.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DB_PATH = process.env.CASSATION_DB_PATH || path.resolve(__dirname, "../../data/cassation.db");

export const CASSATION_SOURCE = "juriscassation.cspj.ma";
export const CASSATION_ATTRIBUTION =
  "المصدر: بوابة محكمة النقض (juriscassation.cspj.ma) عبر مجموعة بيانات OpenDataMoroccanLaw – رخصة CC-BY-4.0";

/** UI chamber keys (RulingSearch.tsx) → chamber names stored in the dataset. */
const CHAMBER_KEYS: Record<string, string> = {
  civil: "الغرفة المدنية",
  family: "غرفة الأحوال الشخصية والميراث",
  commercial: "الغرفة التجارية",
  administrative: "الغرفة الإدارية",
  social: "الغرفة الاجتماعية",
  criminal: "الغرفة الجنائية",
  real_estate: "الغرفة العقارية",
};

export interface StoredRuling {
  id: number;
  docket_number: string | null;
  decision_number: string | null;
  date: string | null;
  year: number | null;
  chamber: string | null;
  bench: string | null;
}

export interface RulingHit extends StoredRuling {
  /** Most relevant passage(s) of the decision for the query. */
  excerpt: string;
  /** 0..1, relative to the best hit of this search. */
  score: number;
}

let db: Database.Database | null = null;
let openedMtime = 0;

function getDb(): Database.Database | null {
  if (!existsSync(DB_PATH)) return null;
  const mtime = statSync(DB_PATH).mtimeMs;
  if (db && mtime !== openedMtime) { db.close(); db = null; } // file replaced by a new import
  if (!db) {
    db = new Database(DB_PATH, { readonly: true, fileMustExist: true });
    openedMtime = mtime;
  }
  return db;
}

export function isAvailable(): boolean {
  try { return getDb() !== null; } catch { return false; }
}

export function getStats(): { available: boolean; count: number; builtAt: string | null; byChamber: Record<string, number> } {
  const d = getDb();
  if (!d) return { available: false, count: 0, builtAt: null, byChamber: {} };
  const meta = Object.fromEntries((d.prepare("SELECT key, value FROM meta").all() as any[]).map((r) => [r.key, r.value]));
  const byChamber = Object.fromEntries(
    (d.prepare("SELECT chamber, COUNT(*) n FROM rulings GROUP BY chamber").all() as any[]).map((r) => [r.chamber, r.n]),
  );
  return { available: true, count: Number(meta.count || 0), builtAt: meta.built_at || null, byChamber };
}

/** Picks the paragraphs that contain the most query terms, in reading order, up to maxChars. */
export function bestExcerpt(text: string, terms: string[], maxChars = 900): string {
  const paras = text.split(/\n+/).map((p) => p.trim()).filter((p) => p.length > 30);
  if (!paras.length) return text.slice(0, maxChars);
  const termSet = new Set(terms);
  const scored = paras.map((p, i) => {
    const toks = new Set(tokenize(p));
    let hits = 0;
    for (const t of termSet) if (toks.has(t)) hits++;
    // the court's own answer ("لكن حيث...", "حيث إن محكمة...") is what a lawyer cites, not the parties' grounds
    if (hits > 0 && /^(لكن|حيث ان|وحيث ان|حيث انه)/.test(normalizeArabic(p))) hits += 0.5;
    return { i, p, hits };
  });
  const picked = scored
    .filter((s) => s.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.i - b.i);
  const chosen: typeof scored = [];
  let len = 0;
  for (const s of picked) {
    if (len + s.p.length > maxChars && chosen.length) break;
    chosen.push(s);
    len += s.p.length;
  }
  if (!chosen.length) return paras.slice(0, 2).join("\n").slice(0, maxChars);
  return chosen
    .sort((a, b) => a.i - b.i)
    .map((s) => (s.p.length > maxChars ? s.p.slice(0, maxChars) + "…" : s.p))
    .join("\n…\n");
}

export interface SearchOptions {
  chamber?: string;
  year?: number;
  limit?: number;
  offset?: number;
  excerptChars?: number;
}

/**
 * Full-text search. Tries all terms (AND); if that finds fewer than `limit`, completes with
 * decisions matching any term (OR), ranked by BM25.
 */
export function searchRulings(query: string, opts: SearchOptions = {}): RulingHit[] {
  const d = getDb();
  if (!d) return [];
  const limit = Math.min(Math.max(opts.limit ?? 10, 1), 50);
  const offset = Math.max(opts.offset ?? 0, 0);
  const terms = queryTerms(query);
  if (!terms.length) return [];

  const chamber = opts.chamber ? CHAMBER_KEYS[opts.chamber] || opts.chamber : undefined;
  const filters: string[] = [];
  const params: any[] = [];
  if (chamber) { filters.push("r.chamber = ?"); params.push(chamber); }
  if (opts.year) { filters.push("r.year = ?"); params.push(opts.year); }
  const where = filters.length ? `AND ${filters.join(" AND ")}` : "";

  const sql = `
    SELECT r.id, r.docket_number, r.decision_number, r.date, r.year, r.chamber, r.bench, r.text, bm25(rulings_fts) AS rank
    FROM rulings_fts JOIN rulings r ON r.id = rulings_fts.rowid
    WHERE rulings_fts MATCH ? ${where}
    ORDER BY rank LIMIT ? OFFSET ?`;
  const stmt = d.prepare(sql);

  const rows: any[] = stmt.all(ftsExpression(terms, "AND"), ...params, limit, offset);
  if (rows.length < limit && terms.length > 1 && offset === 0) {
    const have = new Set(rows.map((r) => r.id));
    const more = stmt.all(ftsExpression(terms, "OR"), ...params, limit * 2, 0) as any[];
    for (const r of more) {
      if (rows.length >= limit) break;
      if (!have.has(r.id)) { rows.push({ ...r, rank: r.rank + 1e6 }); have.add(r.id); } // AND hits stay first
    }
  }

  const best = rows.length ? Math.min(...rows.map((r) => r.rank)) : 0;
  return rows.map((r) => ({
    id: r.id,
    docket_number: r.docket_number,
    decision_number: r.decision_number,
    date: r.date,
    year: r.year,
    chamber: r.chamber,
    bench: r.bench,
    excerpt: bestExcerpt(r.text, terms, opts.excerptChars ?? 900),
    score: r.rank >= 1e5 ? 0.3 : best < 0 ? Math.max(0.35, Math.min(1, r.rank / best)) : 1,
  }));
}

export function getRuling(id: number): (StoredRuling & { text: string }) | null {
  const d = getDb();
  if (!d) return null;
  return (d.prepare("SELECT * FROM rulings WHERE id = ?").get(id) as any) || null;
}

/** Exact lookup by decision number, e.g. "2020/414" or "414". */
export function findByDecisionNumber(num: string, limit = 10): StoredRuling[] {
  const d = getDb();
  if (!d) return [];
  const n = normalizeArabic(num).trim();
  return d
    .prepare(
      `SELECT id, docket_number, decision_number, date, year, chamber, bench FROM rulings
       WHERE decision_number = ? OR decision_number LIKE ? OR docket_number = ? LIMIT ?`,
    )
    .all(n, `%/${n}`, n, limit) as any[];
}

/** Context block for the AI: each decision with its exact citation data and the relevant passage. */
export function buildContext(hits: RulingHit[]): string {
  return hits
    .map(
      (h, i) => `--- قرار ${i + 1} ---
رقم القرار: ${h.decision_number || "غير متوفر"}
رقم الملف: ${h.docket_number || "غير متوفر"}
التاريخ: ${h.date || "غير متوفر"}
الغرفة: ${h.chamber || "غير محددة"}${h.bench ? `\nالهيئة: ${h.bench}` : ""}
مقتطف من نص القرار:
${h.excerpt}`,
    )
    .join("\n\n");
}
