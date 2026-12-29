/**
 * Arabic text normalization for full-text search (SQLite FTS5).
 * The SAME functions must be used when building the index
 * (scripts/build-cassation-db.ts) and when searching (server/lib/cassationStore.ts),
 * otherwise queries will not match. Changing them requires rebuilding cassation.db.
 */

const DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g; // harakat + tatweel
const BIDI = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const ARABIC_DIGITS: Record<string, string> = {
  "٠": "0", "١": "1", "٢": "2", "٣": "3", "٤": "4",
  "٥": "5", "٦": "6", "٧": "7", "٨": "8", "٩": "9",
};

/** Letter-level normalization: أ/إ/آ/ٱ→ا, ى→ي, ة→ه, ؤ→و, ئ→ي, Arabic digits → Latin. */
export function normalizeArabic(text: string): string {
  return text
    .replace(BIDI, "")
    .replace(DIACRITICS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[٠-٩]/g, (d) => ARABIC_DIGITS[d])
    .toLowerCase();
}

// Longest first. Only article-based prefixes: stripping a bare "و"/"ب" breaks real words (ورثة, بيع).
const PREFIXES = ["وبال", "وال", "بال", "كال", "فال", "لل", "ال"];

/** Light stemming of one normalized token: strips the definite-article prefixes. */
export function stemToken(token: string): string {
  for (const p of PREFIXES) {
    if (token.startsWith(p) && token.length - p.length >= 2) return token.slice(p.length);
  }
  return token;
}

/** Normalized, stemmed tokens (letters and digits only). */
export function tokenize(text: string): string[] {
  return normalizeArabic(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map(stemToken);
}

/** Text as stored in the FTS index. */
export function toIndexText(text: string): string {
  return tokenize(text).join(" ");
}

// Frequent words in decisions that carry no meaning for search (already normalized + stemmed).
const STOPWORDS = new Set(
  [
    "في", "من", "على", "الى", "الي", "عن", "ان", "او", "ما", "لا", "لم", "لن", "قد", "هو", "هي",
    "هذا", "هذه", "ذلك", "تلك", "التي", "الذي", "الذين", "كان", "كانت", "مع", "بين", "كل", "بعد", "قبل",
    "حيث", "وحيث", "انه", "انها", "بان", "لان", "عند", "غير", "اي", "ثم", "او", "و", "ب", "ل", "ف", "ك",
    "به", "بها", "له", "لها", "فيه", "فيها", "منه", "منها", "عليه", "عليها", "ذي", "ذات",
    "le", "la", "les", "de", "des", "du", "et", "en", "un", "une", "au", "aux", "a", "l", "d",
  ].map((w) => stemToken(normalizeArabic(w))),
);

/** Meaningful query terms (deduplicated, stopwords removed, at most `max`). */
export function queryTerms(query: string, max = 12): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const t of tokenize(query)) {
    if (STOPWORDS.has(t) || (t.length < 2 && !/^\d+$/.test(t)) || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
    if (out.length >= max) break;
  }
  return out;
}

/** FTS5 MATCH expression joining quoted terms with AND / OR. */
export function ftsExpression(terms: string[], op: "AND" | "OR"): string {
  return terms.map((t) => `"${t.replace(/"/g, "")}"`).join(` ${op} `);
}
