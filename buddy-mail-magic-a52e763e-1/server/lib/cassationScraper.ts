import { chromium, type Browser, type Page } from "playwright";
import { extractFromPdfBuffer } from "./pdfExtractor.js";

const BASE_URL = "https://juriscassation.cspj.ma";
const USER_AGENTS = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:121.0) Gecko/20100101 Firefox/121.0",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:120.0) Gecko/20100101 Firefox/120.0",
];

function randomDelay(min = 2000, max = 5000): Promise<void> {
  const ms = Math.floor(Math.random() * (max - min + 1)) + min;
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function randomUserAgent(): string {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

export interface ScrapedRuling {
  sourceUrl: string;
  pdfUrl: string | null;
  pdfBuffer: Buffer | null;
  title: string;
  rulingNumber: string | null;
  fileNumber: string | null;
  rulingDate: string | null;
  chamber: string | null;
  year: number | null;
  metadata: Record<string, any>;
}

export interface ScrapeProgress {
  totalFound: number;
  scraped: number;
  failed: number;
  ocrCount: number;
  currentPage: number;
  errors: Array<{ url: string; error: string; timestamp: string }>;
}

export interface ScrapeOptions {
  chamber?: string;
  year?: number;
  batchSize?: number;
  startPage?: number;
  specificUrls?: string[];
  onProgress?: (progress: ScrapeProgress) => void;
  shouldStop?: () => boolean;
}

async function createBrowser(): Promise<Browser> {
  return chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
    ],
  });
}

async function navigateWithRetry(page: Page, url: string, retries = 3): Promise<boolean> {
  for (let i = 0; i < retries; i++) {
    try {
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
      return true;
    } catch (err) {
      console.warn(`[cassation] Navigation retry ${i + 1}/${retries} for ${url}`);
      if (i < retries - 1) await randomDelay(3000, 8000);
    }
  }
  return false;
}

async function discoverRulingLinks(page: Page): Promise<string[]> {
  const links: string[] = [];

  try {
    await page.waitForSelector("a, .decision, .ruling, table, .list", { timeout: 10000 });
  } catch {}

  const allLinks = await page.evaluate(() => {
    const anchors = document.querySelectorAll("a[href]");
    return Array.from(anchors).map((a) => ({
      href: (a as HTMLAnchorElement).href,
      text: (a as HTMLAnchorElement).textContent?.trim() || "",
    }));
  });

  for (const link of allLinks) {
    if (
      link.href.includes("/decision/") ||
      link.href.includes("/ruling/") ||
      link.href.includes("/arret/") ||
      link.href.includes("/qarar/") ||
      link.href.match(/\.pdf$/i) ||
      link.href.includes("id=") ||
      link.href.includes("details") ||
      link.href.includes("view")
    ) {
      const fullUrl = link.href.startsWith("http")
        ? link.href
        : `${BASE_URL}${link.href.startsWith("/") ? "" : "/"}${link.href}`;
      if (!links.includes(fullUrl)) {
        links.push(fullUrl);
      }
    }
  }

  return links;
}

async function discoverPaginatedLinks(page: Page, options: ScrapeOptions): Promise<string[]> {
  const allLinks: string[] = [];
  const maxPages = 500;
  let currentPage = options.startPage || 1;

  for (let pageNum = 0; pageNum < maxPages; pageNum++) {
    if (options.shouldStop?.()) break;

    const links = await discoverRulingLinks(page);
    for (const link of links) {
      if (!allLinks.includes(link)) allLinks.push(link);
    }

    if (allLinks.length >= (options.batchSize || 50)) break;

    const nextLinkHref = await page.evaluate(() => {
      const nextByRel = document.querySelector('a[rel="next"]') as HTMLAnchorElement;
      if (nextByRel && !nextByRel.classList.contains('disabled')) return nextByRel.href;

      const nextByAria = document.querySelector('a[aria-label="Next"]') as HTMLAnchorElement;
      if (nextByAria && !nextByAria.classList.contains('disabled')) return nextByAria.href;

      const paginationNext = document.querySelector('.pagination a.next') as HTMLAnchorElement;
      if (paginationNext && !paginationNext.classList.contains('disabled')) return paginationNext.href;

      const allAnchors = document.querySelectorAll('a');
      for (const a of allAnchors) {
        const text = a.textContent?.trim() || '';
        if (text === 'التالي' || text === '»' || text === 'Next' || text === '>' || text === '›') {
          if (!a.classList.contains('disabled') && a.href) return a.href;
        }
      }

      const allButtons = document.querySelectorAll('button');
      for (const btn of allButtons) {
        const text = btn.textContent?.trim() || '';
        if (text === 'التالي' || text === 'Next') {
          if (!btn.disabled) return '__BUTTON_CLICK__';
        }
      }

      return null;
    });

    const hasNext = nextLinkHref;

    if (!hasNext) break;

    try {
      if (hasNext === '__BUTTON_CLICK__') {
        const btns = await page.$$('button');
        for (const btn of btns) {
          const text = await btn.textContent();
          if (text?.trim() === 'التالي' || text?.trim() === 'Next') {
            await btn.click();
            break;
          }
        }
      } else {
        await page.goto(hasNext, { waitUntil: "domcontentloaded", timeout: 15000 });
      }
      await randomDelay(2000, 4000);
      await page.waitForLoadState("domcontentloaded", { timeout: 10000 });
      currentPage++;
    } catch {
      break;
    }
  }

  return allLinks;
}

async function extractRulingFromPage(page: Page, url: string): Promise<ScrapedRuling> {
  const ruling: ScrapedRuling = {
    sourceUrl: url,
    pdfUrl: null,
    pdfBuffer: null,
    title: "",
    rulingNumber: null,
    fileNumber: null,
    rulingDate: null,
    chamber: null,
    year: null,
    metadata: {},
  };

  try {
    ruling.title = await page.title();

    const pageData = await page.evaluate(() => {
      const pdfLinks = Array.from(document.querySelectorAll('a[href*=".pdf"], a[href*="pdf"], a[href*="download"]'));
      const pdfUrl = pdfLinks.length > 0 ? (pdfLinks[0] as HTMLAnchorElement).href : null;

      const allText = document.body?.innerText || "";

      const metaFields: Record<string, string | null> = {};
      const tables = document.querySelectorAll("table");
      tables.forEach((table) => {
        const rows = table.querySelectorAll("tr");
        rows.forEach((row) => {
          const cells = row.querySelectorAll("td, th");
          if (cells.length >= 2) {
            const key = cells[0].textContent?.trim() || "";
            const val = cells[1].textContent?.trim() || "";
            if (key && val) metaFields[key] = val;
          }
        });
      });

      const dlElements = document.querySelectorAll("dt, dd");
      for (let i = 0; i < dlElements.length - 1; i += 2) {
        const key = dlElements[i]?.textContent?.trim();
        const val = dlElements[i + 1]?.textContent?.trim();
        if (key && val) metaFields[key] = val;
      }

      return { pdfUrl, allText, metaFields };
    });

    ruling.pdfUrl = pageData.pdfUrl;
    ruling.metadata = pageData.metaFields;

    const numberPatterns = [
      /(?:قرار|حكم)\s*(?:عدد|رقم)\s*[:：]?\s*(\d+[\d/]*)/,
      /(?:رقم|عدد)\s*[:：]?\s*(\d+[\d/]*)/,
    ];
    for (const p of numberPatterns) {
      const m = pageData.allText.match(p);
      if (m) { ruling.rulingNumber = m[1]; break; }
    }

    const dateM = pageData.allText.match(/(\d{1,2}[/\-\.]\d{1,2}[/\-\.]\d{2,4})/);
    if (dateM) ruling.rulingDate = dateM[1];

    const yearM = pageData.allText.match(/(\d{4})/);
    if (yearM) ruling.year = parseInt(yearM[1], 10);

    const chamberMap: Record<string, string> = {
      "المدنية": "civil", "مدنية": "civil",
      "الجنائية": "criminal", "جنائية": "criminal",
      "التجارية": "commercial", "تجارية": "commercial",
      "الاجتماعية": "social", "اجتماعية": "social",
      "الإدارية": "administrative", "إدارية": "administrative",
      "الأحوال الشخصية": "family",
    };
    for (const [ar, en] of Object.entries(chamberMap)) {
      if (pageData.allText.includes(ar)) { ruling.chamber = en; break; }
    }

    if (ruling.pdfUrl) {
      try {
        const pdfFullUrl = ruling.pdfUrl.startsWith("http")
          ? ruling.pdfUrl
          : `${BASE_URL}${ruling.pdfUrl.startsWith("/") ? "" : "/"}${ruling.pdfUrl}`;
        ruling.pdfUrl = pdfFullUrl;

        const response = await page.context().request.get(pdfFullUrl, { timeout: 30000 });
        if (response.ok()) {
          ruling.pdfBuffer = Buffer.from(await response.body());
        }
      } catch (err) {
        console.warn(`[cassation] Failed to download PDF: ${ruling.pdfUrl}`);
      }
    }
  } catch (err) {
    console.warn(`[cassation] Error extracting ruling from ${url}:`, err);
  }

  return ruling;
}

export async function scrapeRulings(options: ScrapeOptions = {}): Promise<{
  rulings: ScrapedRuling[];
  progress: ScrapeProgress;
}> {
  const {
    batchSize = 50,
    startPage = 1,
    specificUrls,
    onProgress,
    shouldStop,
  } = options;

  const progress: ScrapeProgress = {
    totalFound: 0,
    scraped: 0,
    failed: 0,
    ocrCount: 0,
    currentPage: startPage,
    errors: [],
  };

  const rulings: ScrapedRuling[] = [];
  let browser: Browser | null = null;

  try {
    browser = await createBrowser();
    const context = await browser.newContext({
      userAgent: randomUserAgent(),
      locale: "ar-MA",
      viewport: { width: 1280, height: 720 },
    });
    const page = await context.newPage();

    let linksToProcess: string[];

    if (specificUrls && specificUrls.length > 0) {
      linksToProcess = specificUrls;
      progress.totalFound = specificUrls.length;
    } else {
      const homeOk = await navigateWithRetry(page, BASE_URL);
      if (!homeOk) {
        throw new Error("Failed to load juriscassation.cspj.ma");
      }

      await randomDelay(2000, 4000);

      let searchUrl = BASE_URL;
      if (options.chamber || options.year) {
        const params = new URLSearchParams();
        if (options.chamber) params.set("chambre", options.chamber);
        if (options.year) params.set("annee", String(options.year));
        searchUrl = `${BASE_URL}/recherche?${params.toString()}`;
      }

      const searchOk = await navigateWithRetry(page, searchUrl);
      if (!searchOk) {
        throw new Error(`Failed to load search page: ${searchUrl}`);
      }

      await randomDelay(2000, 4000);

      const links = await discoverPaginatedLinks(page, options);
      progress.totalFound = links.length;

      onProgress?.(progress);
      console.log(`[cassation] Found ${links.length} ruling links across paginated pages`);

      linksToProcess = links.slice(0, batchSize);
    }

    for (const link of linksToProcess) {
      if (shouldStop?.()) {
        console.log("[cassation] Stop signal received");
        break;
      }

      try {
        await randomDelay(2000, 6000);
        const navOk = await navigateWithRetry(page, link, 2);
        if (!navOk) {
          progress.failed++;
          progress.errors.push({
            url: link,
            error: "Navigation failed",
            timestamp: new Date().toISOString(),
          });
          continue;
        }

        await randomDelay(1000, 3000);

        const ruling = await extractRulingFromPage(page, link);

        if (ruling.pdfBuffer) {
          const extracted = await extractFromPdfBuffer(ruling.pdfBuffer);
          if (extracted.isOcr) progress.ocrCount++;
          if (extracted.rulingNumber) ruling.rulingNumber = extracted.rulingNumber;
          if (extracted.fileNumber) ruling.fileNumber = extracted.fileNumber;
          if (extracted.rulingDate) ruling.rulingDate = extracted.rulingDate;
          if (extracted.chamber) ruling.chamber = extracted.chamber;
        }

        rulings.push(ruling);
        progress.scraped++;
      } catch (err: any) {
        progress.failed++;
        progress.errors.push({
          url: link,
          error: err.message || "Unknown error",
          timestamp: new Date().toISOString(),
        });
      }

      progress.currentPage = Math.ceil(progress.scraped / batchSize) + (startPage - 1);
      onProgress?.(progress);
    }

    return { rulings, progress };
  } finally {
    if (browser) {
      try { await browser.close(); } catch {}
    }
  }
}

export async function testConnection(): Promise<{
  success: boolean;
  title: string;
  linksFound: number;
  error?: string;
}> {
  let browser: Browser | null = null;
  try {
    browser = await createBrowser();
    const context = await browser.newContext({
      userAgent: randomUserAgent(),
      locale: "ar-MA",
    });
    const page = await context.newPage();
    const ok = await navigateWithRetry(page, BASE_URL);
    if (!ok) return { success: false, title: "", linksFound: 0, error: "Cannot reach site" };

    const title = await page.title();
    const links = await discoverRulingLinks(page);

    return { success: true, title, linksFound: links.length };
  } catch (err: any) {
    return { success: false, title: "", linksFound: 0, error: err.message };
  } finally {
    if (browser) {
      try { await browser.close(); } catch {}
    }
  }
}
