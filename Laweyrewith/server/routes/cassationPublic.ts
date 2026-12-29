/**
 * Public Court of Cassation pages, open to everyone (no login), built on data/cassation.db.
 *
 * - cassationApiRouter  (mounted at /api/public/cassation): stats, search, one decision.
 * - cassationPageRouter (mounted at /): /cassation and /cassation/:slug return the SPA's index.html
 *   with the decision's title, description and full text already in the HTML, so search engines
 *   index the 29,000 decisions without running JavaScript; plus /sitemap-cassation.xml.
 *
 * A decision's URL key is its file number with "-" for "/" (see rulingSlug in cassationStore.ts).
 */
import { Router, type Request, type Response } from "express";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as store from "../lib/cassationStore.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_HTML = path.resolve(__dirname, "../../dist/index.html");
const PAGE_SIZE = 20;

// ── helpers ──────────────────────────────────────────────────────────────────

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function origin(req: Request): string {
  return process.env.PUBLIC_URL?.replace(/\/$/, "") || `${req.protocol}://${req.get("host")}`;
}

function toListItem(r: store.StoredRuling, excerpt: string) {
  return {
    slug: store.rulingSlug(r),
    decision_number: r.decision_number,
    docket_number: r.docket_number,
    date: r.date,
    date_ar: store.formatDateAr(r.date),
    chamber: r.chamber,
    title: store.rulingTitle(r),
    excerpt,
  };
}

/** "2023/80", "80/2023" or a file number like "2020/1/1/1136": the user is looking for one decision. */
function looksLikeNumber(q: string): boolean {
  return /^\s*\d{1,6}(\s*\/\s*\d{1,6}){1,3}\s*$/.test(q);
}

// ── API ──────────────────────────────────────────────────────────────────────

export const cassationApiRouter = Router();

cassationApiRouter.get("/stats", (_req: Request, res: Response) => {
  try {
    if (!store.isAvailable()) return res.json({ available: false, count: 0, chambers: [], years: [] });
    res.set("Cache-Control", "public, max-age=3600");
    res.json({ available: true, ...store.getPublicStats(), attribution: store.CASSATION_ATTRIBUTION });
  } catch (err) {
    console.error("[cassation-public] stats:", err);
    res.status(500).json({ error: "stats_failed" });
  }
});

cassationApiRouter.get("/search", (req: Request, res: Response) => {
  try {
    if (!store.isAvailable()) return res.json({ available: false, results: [], hasMore: false });
    const q = String(req.query.q || "").slice(0, 300).trim();
    const chamber = req.query.chamber ? String(req.query.chamber) : undefined;
    const year = req.query.year ? Number(req.query.year) || undefined : undefined;
    const page = Math.min(Math.max(Number(req.query.page) || 1, 1), 50);
    const offset = (page - 1) * PAGE_SIZE;

    let results: ReturnType<typeof toListItem>[] = [];
    if (!q) {
      results = store.browseRulings({ chamber, year, limit: PAGE_SIZE + 1, offset })
        .map((r) => toListItem(r, r.summary));
    } else {
      const seen = new Set<string>();
      if (page === 1 && looksLikeNumber(q)) {
        const num = q.replace(/\s+/g, "");
        for (const r of store.findByDecisionNumber(num, 10)) {
          if (chamber && r.chamber !== store.chamberName(chamber)) continue;
          if (year && r.year !== year) continue;
          const full = store.getRuling(r.id);
          const item = toListItem(r, full ? store.rulingSummary(full.text) : "");
          seen.add(item.slug);
          results.push(item);
        }
      }
      for (const h of store.searchRulings(q, { chamber, year, limit: PAGE_SIZE + 1, offset, excerptChars: 360 })) {
        const item = toListItem(h, h.excerpt);
        if (!seen.has(item.slug)) { seen.add(item.slug); results.push(item); }
      }
    }
    const hasMore = results.length > PAGE_SIZE;
    res.json({
      available: true,
      results: results.slice(0, PAGE_SIZE),
      page,
      hasMore,
      attribution: store.CASSATION_ATTRIBUTION,
    });
  } catch (err) {
    console.error("[cassation-public] search:", err);
    res.status(500).json({ error: "search_failed" });
  }
});

cassationApiRouter.get("/decision/:slug", (req: Request, res: Response) => {
  try {
    if (!store.isAvailable()) return res.status(503).json({ error: "unavailable" });
    const r = store.getRulingBySlug(String(req.params.slug));
    if (!r) return res.status(404).json({ error: "not_found" });
    let related: ReturnType<typeof toListItem>[] = [];
    try {
      related = store.relatedRulings(r, 5).map((h) => toListItem(h, h.excerpt));
    } catch (e) {
      console.warn("[cassation-public] related:", (e as Error).message);
    }
    res.set("Cache-Control", "public, max-age=3600");
    res.json({
      ruling: {
        ...toListItem(r, ""),
        bench: r.bench,
        year: r.year,
        text: r.text,
        summary: store.rulingSummary(r.text),
        citation: store.rulingCitation(r),
      },
      related,
      attribution: store.CASSATION_ATTRIBUTION,
    });
  } catch (err) {
    console.error("[cassation-public] decision:", err);
    res.status(500).json({ error: "decision_failed" });
  }
});

// ── Server-filled pages and sitemap ──────────────────────────────────────────

let indexCache: { mtime: number; html: string } | null = null;

function readIndexHtml(): string | null {
  if (!existsSync(INDEX_HTML)) return null;
  const mtime = statSync(INDEX_HTML).mtimeMs;
  if (!indexCache || indexCache.mtime !== mtime) indexCache = { mtime, html: readFileSync(INDEX_HTML, "utf8") };
  return indexCache.html;
}

interface PageMeta {
  title: string;
  description: string;
  canonical: string;
  jsonLd?: unknown;
  bodyHtml: string;
  noIndex?: boolean;
}

/** index.html with this page's head tags and content. React replaces the content of #root when it starts. */
function renderPage(html: string, m: PageMeta): string {
  const title = escapeHtml(m.title);
  const desc = escapeHtml(m.description);
  let out = html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${desc}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${desc}$2`);
  // data-rh: react-helmet takes these over (SEOHead renders the same tags) instead of duplicating them
  const head = [
    `<link rel="canonical" href="${escapeHtml(m.canonical)}" data-rh="true" />`,
    m.noIndex ? `<meta name="robots" content="noindex" data-rh="true" />` : "",
    m.jsonLd ? `<script type="application/ld+json" data-rh="true">${JSON.stringify(m.jsonLd).replace(/</g, "\\u003c")}</script>` : "",
  ].filter(Boolean).join("\n    ");
  out = out.replace("</head>", `    ${head}\n  </head>`);
  return out.replace('<div id="root"></div>', `<div id="root">${m.bodyHtml}</div>`);
}

function paragraphsHtml(text: string): string {
  return text
    .split(/\n+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join("");
}

const SHELL_OPEN = `<div dir="rtl" lang="ar" class="container mx-auto max-w-3xl px-4 py-10 leading-loose">`;

export const cassationPageRouter = Router();

cassationPageRouter.get("/cassation", (req: Request, res: Response, next) => {
  const html = readIndexHtml();
  if (!html) return next();
  const stats = store.isAvailable() ? store.getPublicStats() : { count: 0, chambers: [], years: [] };
  const count = stats.count ? stats.count.toLocaleString("fr-FR") : "";
  const title = "قرارات محكمة النقض المغربية – بحث في النصوص الكاملة | نبراس";
  const description = `ابحث مجاناً في ${count || "آلاف"} قرار من قرارات محكمة النقض المغربية بنصوصها الكاملة، حسب الموضوع أو رقم القرار أو الغرفة أو السنة.`;
  const chambers = stats.chambers
    .map((c) => `<li><a href="/cassation?chamber=${c.key}">${escapeHtml(c.name)}</a> (${c.count})</li>`)
    .join("");
  const bodyHtml = `${SHELL_OPEN}<h1>قرارات محكمة النقض</h1><p>${escapeHtml(description)}</p><ul>${chambers}</ul></div>`;
  res.send(renderPage(html, { title, description, canonical: `${origin(req)}/cassation`, bodyHtml }));
});

cassationPageRouter.get("/cassation/:slug", (req: Request, res: Response, next) => {
  const html = readIndexHtml();
  if (!html) return next();
  const base = origin(req);
  let r: ReturnType<typeof store.getRulingBySlug> = null;
  try { r = store.getRulingBySlug(String(req.params.slug)); } catch (e) { console.error("[cassation-public] page:", e); }
  if (!r) {
    return res.status(404).send(renderPage(html, {
      title: "قرار غير موجود | نبراس",
      description: "لم يتم العثور على هذا القرار.",
      canonical: `${base}/cassation`,
      bodyHtml: "",
      noIndex: true,
    }));
  }
  const slug = store.rulingSlug(r);
  const title = `${store.rulingTitle(r)} | نبراس`;
  const description = store.rulingSummary(r.text, 155);
  const url = `${base}/cassation/${slug}`;
  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "Article",
      headline: store.rulingTitle(r).slice(0, 110),
      description,
      inLanguage: "ar",
      datePublished: r.date || undefined,
      url,
      author: { "@type": "GovernmentOrganization", name: "محكمة النقض – المملكة المغربية" },
      publisher: { "@type": "Organization", name: "نبراس - الخبير القانوني", url: base },
      isBasedOn: "https://juriscassation.cspj.ma",
      license: "https://creativecommons.org/licenses/by/4.0/",
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "الرئيسية", item: `${base}/` },
        { "@type": "ListItem", position: 2, name: "قرارات محكمة النقض", item: `${base}/cassation` },
        { "@type": "ListItem", position: 3, name: `القرار عدد ${r.decision_number || slug}`, item: url },
      ],
    },
  ];
  const meta = [
    ["رقم القرار", r.decision_number],
    ["رقم الملف", r.docket_number],
    ["التاريخ", store.formatDateAr(r.date)],
    ["الغرفة", r.chamber],
  ].filter(([, v]) => v).map(([k, v]) => `<li>${k}: ${escapeHtml(String(v))}</li>`).join("");
  const bodyHtml = `${SHELL_OPEN}<p><a href="/cassation">قرارات محكمة النقض</a></p><h1>${escapeHtml(store.rulingTitle(r))}</h1><ul>${meta}</ul><article>${paragraphsHtml(r.text)}</article><p>${escapeHtml(store.CASSATION_ATTRIBUTION)}</p></div>`;
  res.send(renderPage(html, { title, description, canonical: url, jsonLd, bodyHtml }));
});

cassationPageRouter.get("/sitemap-cassation.xml", (req: Request, res: Response) => {
  try {
    const base = origin(req);
    const urls = store.listRulingsForSitemap().map(
      (r) => `  <url><loc>${base}/cassation/${r.slug}</loc>${r.date ? `<lastmod>${r.date}</lastmod>` : ""}</url>`,
    );
    res.set("Content-Type", "application/xml; charset=utf-8");
    res.set("Cache-Control", "public, max-age=86400");
    res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`);
  } catch (err) {
    console.error("[cassation-public] sitemap:", err);
    res.status(500).send("Error generating sitemap");
  }
});
