import { Router, Request, Response } from "express";
import { createClient } from "@supabase/supabase-js";
import { getAllCourtPages } from "../../src/lib/court-mapping";

const router = Router();

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "";
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";

const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey)
  : null;

const STATIC_PAGES = [
  { path: "/", priority: "1.0", changefreq: "daily" },
  { path: "/blog", priority: "0.9", changefreq: "daily" },
  { path: "/about", priority: "0.7", changefreq: "monthly" },
  { path: "/court-map", priority: "0.8", changefreq: "monthly" },
  { path: "/documents", priority: "0.8", changefreq: "weekly" },
  { path: "/ai-consultation", priority: "0.7", changefreq: "monthly" },
  { path: "/legal-fee-calculator", priority: "0.6", changefreq: "monthly" },
  { path: "/case-tracker", priority: "0.6", changefreq: "monthly" },
];

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toW3CDate(date: string | Date): string {
  return new Date(date).toISOString().split("T")[0];
}

router.get("/sitemap.xml", async (req: Request, res: Response) => {
  try {
    const origin = `${req.protocol}://${req.get("host")}`;
    const today = toW3CDate(new Date());

    let urls = STATIC_PAGES.map(
      (p) =>
        `  <url>
    <loc>${escapeXml(origin + p.path)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>${p.changefreq}</changefreq>
    <priority>${p.priority}</priority>
  </url>`
    );

    try {
      const courtPages = getAllCourtPages();
      for (const court of courtPages) {
        urls.push(
          `  <url>
    <loc>${escapeXml(origin + "/court-map/" + court.slug)}</loc>
    <lastmod>${today}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.7</priority>
  </url>`
        );
      }
    } catch (e) {
      console.error("[sitemap] Error generating court pages:", e);
    }

    if (supabase) {
      const { data: articles } = await supabase
        .from("articles")
        .select("slug, updated_at, created_at")
        .eq("status", "published")
        .order("created_at", { ascending: false });

      if (articles) {
        for (const article of articles) {
          const lastmod = toW3CDate(article.updated_at || article.created_at);
          urls.push(
            `  <url>
    <loc>${escapeXml(origin + "/blog/" + article.slug)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>
  </url>`
          );
        }
      }

      const { data: docs } = await supabase
        .from("legal_documents")
        .select("id, updated_at, created_at")
        .order("created_at", { ascending: false });

      if (docs) {
        for (const doc of docs) {
          const lastmod = toW3CDate(doc.updated_at || doc.created_at);
          urls.push(
            `  <url>
    <loc>${escapeXml(origin + "/documents/" + doc.id)}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.6</priority>
  </url>`
          );
        }
      }
    }

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>`;

    res.set("Content-Type", "application/xml; charset=utf-8");
    res.set("Cache-Control", "public, max-age=3600, s-maxage=3600");
    res.send(xml);
  } catch (err) {
    console.error("[sitemap] Error:", err);
    res.status(500).send("Error generating sitemap");
  }
});

router.get("/robots.txt", (req: Request, res: Response) => {
  const origin = `${req.protocol}://${req.get("host")}`;
  const robotsTxt = `User-agent: Googlebot
Allow: /

User-agent: Bingbot
Allow: /

User-agent: Twitterbot
Allow: /

User-agent: facebookexternalhit
Allow: /

User-agent: *
Allow: /
Disallow: /dashboard
Disallow: /dashboard/
Disallow: /auth
Disallow: /forgot-password
Disallow: /reset-password

Sitemap: ${origin}/sitemap.xml
`;

  res.set("Content-Type", "text/plain; charset=utf-8");
  res.set("Cache-Control", "public, max-age=86400");
  res.send(robotsTxt);
});

export default router;
