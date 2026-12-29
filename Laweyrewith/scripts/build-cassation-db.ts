/**
 * Builds data/cassation.db (SQLite + FTS5) from the open dataset
 * "OpenDataMoroccanLaw/morocco-cassation-court-decisions" (Hugging Face, CC-BY-4.0),
 * ~29,000 decisions of the Moroccan Court of Cassation (source: juriscassation.cspj.ma).
 *
 * Usage:  npx tsx scripts/build-cassation-db.ts <train.jsonl> [output.db]
 * Run on GitHub Actions by .github/workflows/import-cassation.yml, not on the server.
 */
import Database from "better-sqlite3";
import { createReadStream, existsSync, rmSync, renameSync } from "node:fs";
import { createInterface } from "node:readline";
import { toIndexText } from "../server/lib/arabicSearch.js";

const input = process.argv[2];
const output = process.argv[3] || "data/cassation.db";
if (!input || !existsSync(input)) {
  console.error("Usage: tsx scripts/build-cassation-db.ts <train.jsonl> [output.db]");
  process.exit(1);
}

const tmp = `${output}.building`;
if (existsSync(tmp)) rmSync(tmp);
const db = new Database(tmp);
db.pragma("journal_mode = OFF");
db.pragma("synchronous = OFF");
db.pragma("page_size = 8192");

db.exec(`
  CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE rulings (
    id INTEGER PRIMARY KEY,
    docket_number TEXT,
    decision_number TEXT,
    date TEXT,
    year INTEGER,
    chamber TEXT,
    bench TEXT,
    text TEXT NOT NULL
  );
  -- contentless index: text is stored once (in rulings), the index only holds tokens
  CREATE VIRTUAL TABLE rulings_fts USING fts5(body, content='', tokenize='unicode61 remove_diacritics 2');
`);

const insRuling = db.prepare(
  `INSERT INTO rulings (id, docket_number, decision_number, date, year, chamber, bench, text)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
);
const insFts = db.prepare(`INSERT INTO rulings_fts (rowid, body) VALUES (?, ?)`);

const seen = new Set<string>();
let id = 0, skipped = 0, dupes = 0;
let batch: any[] = [];

const flush = db.transaction((rows: any[]) => {
  for (const r of rows) {
    insRuling.run(r.id, r.docket_number, r.decision_number, r.date, r.year, r.chamber, r.bench, r.text);
    // decision/docket numbers and chamber are indexed too, so "2020/414" or "الغرفة التجارية" match
    insFts.run(r.id, toIndexText(`${r.decision_number ?? ""} ${r.docket_number ?? ""} ${r.chamber ?? ""} ${r.text}`));
  }
});

const rl = createInterface({ input: createReadStream(input, "utf8"), crlfDelay: Infinity });
for await (const line of rl) {
  if (!line.trim()) continue;
  let d: any;
  try { d = JSON.parse(line); } catch { skipped++; continue; }
  const text = typeof d.text === "string" ? d.text.trim() : "";
  if (text.length < 200) { skipped++; continue; }
  const key = `${d.decision_number}|${d.docket_number}|${d.date}|${d.chamber}`;
  if (seen.has(key)) { dupes++; continue; }
  seen.add(key);
  const year = /^\d{4}/.test(d.date ?? "") ? parseInt(d.date.slice(0, 4), 10) : null;
  batch.push({
    id: ++id,
    docket_number: d.docket_number ?? null,
    decision_number: d.decision_number ?? null,
    date: d.date ?? null,
    year,
    chamber: d.chamber ?? null,
    bench: d.bench ?? null,
    text,
  });
  if (batch.length >= 500) { flush(batch); batch = []; process.stdout.write(`\r${id} decisions`); }
}
if (batch.length) flush(batch);

db.exec(`
  CREATE INDEX idx_rulings_chamber ON rulings(chamber);
  CREATE INDEX idx_rulings_year ON rulings(year);
  CREATE INDEX idx_rulings_decision ON rulings(decision_number);
  CREATE INDEX idx_rulings_docket ON rulings(docket_number);
  CREATE INDEX idx_rulings_date ON rulings(date);
  INSERT INTO rulings_fts(rulings_fts) VALUES('optimize');
`);
const setMeta = db.prepare(`INSERT INTO meta (key, value) VALUES (?, ?)`);
setMeta.run("source", "OpenDataMoroccanLaw/morocco-cassation-court-decisions (Hugging Face), from juriscassation.cspj.ma");
setMeta.run("license", "CC-BY-4.0");
setMeta.run("count", String(id));
setMeta.run("built_at", new Date().toISOString());
setMeta.run("index_version", "1");
db.close();

if (existsSync(output)) rmSync(output);
renameSync(tmp, output);
console.log(`\nDone: ${id} decisions -> ${output} (skipped ${skipped}, duplicates ${dupes})`);
