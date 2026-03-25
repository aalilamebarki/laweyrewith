/**
 * mahakim.ts — سكريبر محاكم.ma بـ TypeScript / Playwright
 * يُكافئ scraper/main.py بالكامل — بدون الحاجة لـ Python
 */

import path from "path";
import fs from "fs";
import { execSync } from "child_process";
import type { Browser, BrowserContext, Page } from "playwright";

// ── الثوابت ───────────────────────────────────────────────────────
const MAHAKIM_URL = "https://www.mahakim.ma/#/suivi/dossier-suivi";
const PROXY_SERVER = process.env.WARP_PROXY ?? "socks5://127.0.0.1:4000";
const USE_PROXY = (process.env.USE_PROXY ?? "false").toLowerCase() === "true";
const TIMEOUT_MS = parseInt(process.env.SCRAPER_TIMEOUT_MS ?? "60000");
const MAX_RETRIES = parseInt(process.env.SCRAPER_MAX_RETRIES ?? "3");
const SCREENSHOTS_DIR = "/tmp/mahakim_screenshots";

fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });

// ── أنواع البيانات ────────────────────────────────────────────────
export interface SearchRequest {
  numero: string;
  code: string;
  annee: string;
  court?: string;
  primary_court?: string;
  search_primary?: boolean;
  webhook_url?: string;
  case_id?: string;
  use_proxy?: boolean;
}

export interface ScraperResult {
  status: string;
  session_id: string;
  case_number: string;
  timestamp: string;
  case_info: Record<string, string>;
  case_card: Record<string, string>;
  procedures: Record<string, string>[];
  parties: string[];
  structured_parties: {
    name: string;
    party_type: string;
    role_label: string;
    sort_order: number;
  }[];
  next_session_date: string | null;
  next_session_time: string;
  next_session_room: string;
  participation_type: string;
  api_responses: { url: string; status: number; body: string }[];
  screenshots: string[];
  error: string | null;
}

// ── Selectors للموقع ─────────────────────────────────────────────
const SELECTORS = {
  numero_input: [
    "input[formcontrolname='numero']",
    "input[name='numero']",
    "input[placeholder*='رقم']",
    "#numero",
    "input.numero-input",
  ],
  code_input: [
    "input[formcontrolname='mark']",
    "input[formcontrolname='code']",
    "input[name='mark']",
    "select[formcontrolname='mark']",
    "#mark",
    "mat-select[formcontrolname='mark']",
  ],
  annee_input: [
    "input[formcontrolname='annee']",
    "input[name='annee']",
    "input[placeholder*='سنة']",
    "#annee",
    "select[formcontrolname='annee']",
  ],
  court_select: [
    "p-dropdown[formcontrolname='tribunal']",
    "select[formcontrolname='tribunal']",
    "p-dropdown[formcontrolname='juridiction']",
    "select[formcontrolname='juridiction']",
    "mat-select[formcontrolname='juridiction']",
    "#tribunal",
    "#juridiction",
  ],
  primary_court_checkbox: [
    "label:has-text('هل تريد البحث بالمحاكم الابتدائية')",
    ".p-checkbox-box",
    "p-checkbox .p-checkbox-box",
    ".p-checkbox",
    "p-checkbox",
    "label[for='groupname']",
  ],
  primary_court_checkbox_input: [
    "input[type='checkbox'][name='groupname']",
    "input[type='checkbox']",
  ],
  primary_court_select: [
    "p-dropdown[formcontrolname='tribunalPremierInstance']",
    "p-dropdown[formcontrolname='tribunalPI']",
    "p-dropdown[formcontrolname='tribunalPremierDegre']",
    "p-dropdown[formcontrolname='tribunalPremInst']",
    "select[formcontrolname='tribunalPremierInstance']",
  ],
  search_button: [
    "button[type='submit']",
    "button.btn-search",
    "button.search-btn",
    "button:has-text('بحث')",
    "button:has-text('Rechercher')",
    "input[type='submit']",
  ],
  results_container: [
    ".results-container",
    ".search-results",
    "mat-table",
    ".mat-table",
    "table",
    ".dossier-details",
    "app-result",
  ],
  no_results: [
    "text=لا توجد أية نتيجة للبحث",
    "text=لا توجد نتائج",
    "text=لم يتم العثور",
    "text=Aucun résultat",
    ".no-results",
    ".empty-state",
  ],
};

// ── اكتشاف Chromium النظامي (مع cache) ───────────────────────────
let _chromiumPathCache: string | null | undefined = undefined;

function getChromiumExecutable(): string | undefined {
  // نتيجة مُخزّنة — تُحسب مرة واحدة فقط
  if (_chromiumPathCache !== undefined) {
    return _chromiumPathCache ?? undefined;
  }

  const find = (): string | undefined => {
    // 1. متغير بيئة صريح
    const envPath = process.env.CHROMIUM_PATH?.trim();
    if (envPath && fs.existsSync(envPath)) return envPath;

    // 2. مسارات ثابتة شائعة (Ubuntu / Debian)
    const knownPaths = [
      "/usr/bin/google-chrome-stable",
      "/usr/bin/google-chrome",
      "/usr/bin/chromium-browser",
      "/usr/bin/chromium",
      "/opt/google/chrome/chrome",
      "/opt/google/chrome/google-chrome",
      "/usr/local/bin/chromium",
      "/snap/bin/chromium",
    ];
    for (const p of knownPaths) {
      if (fs.existsSync(p)) return p;
    }

    // 3. which chromium — أسرع طريقة (NixOS + Ubuntu)
    try {
      const whichOut = execSync("which chromium 2>/dev/null || which chromium-browser 2>/dev/null || which google-chrome 2>/dev/null", { timeout: 3000 })
        .toString().trim().split("\n")[0].trim();
      if (whichOut && fs.existsSync(whichOut)) return whichOut;
    } catch { }

    // 4. Playwright bundled Chromium — بحث في مجلد cache المحلي فقط
    const cacheDirs = [
      process.env.PLAYWRIGHT_BROWSERS_PATH,
      path.join(process.env.HOME ?? "/root", ".cache", "ms-playwright"),
      "/tmp/playwright",
    ].filter(Boolean) as string[];

    for (const dir of cacheDirs) {
      if (!fs.existsSync(dir)) continue;
      try {
        const entries = fs.readdirSync(dir);
        for (const entry of entries) {
          if (!entry.startsWith("chromium-")) continue;
          const candidate = path.join(dir, entry, "chrome-linux", "chrome");
          if (fs.existsSync(candidate)) return candidate;
        }
      } catch { }
    }

    return undefined;
  };

  const result = find();
  _chromiumPathCache = result ?? null;
  return result;
}

// ── دوال مساعدة ──────────────────────────────────────────────────

function humanDelay(minMs = 500, maxMs = 2000): Promise<void> {
  const ms = Math.random() * (maxMs - minMs) + minMs;
  return new Promise((r) => setTimeout(r, ms));
}

async function humanType(page: Page, selector: string, text: string) {
  await page.click(selector);
  await humanDelay(200, 500);
  await page.fill(selector, "");
  for (const char of text) {
    await page.keyboard.type(char, { delay: Math.random() * 100 + 50 });
  }
  await humanDelay(300, 800);
}

async function waitForAngular(page: Page, timeout = 30000) {
  try {
    await page.waitForFunction(
      `() => {
        const ng = window.getAllAngularTestabilities
          ? window.getAllAngularTestabilities() : [];
        return ng.length === 0 || ng.every(t => t.isStable());
      }`,
      { timeout }
    );
  } catch {
    try {
      await page.waitForLoadState("networkidle", { timeout: 10000 });
    } catch {
      // نكمل على أي حال
    }
  }
}

async function findElement(
  page: Page,
  selectorList: string[],
  _desc: string
): Promise<string | null> {
  for (const sel of selectorList) {
    try {
      const el = await page.$(sel);
      if (el && (await el.isVisible())) return sel;
    } catch {
      continue;
    }
  }
  return null;
}

async function checkAntibot(page: Page): Promise<boolean> {
  try {
    const html = await page.content();
    return /eval|atob|charCodeAt/.test(html) && /<script/.test(html);
  } catch {
    return false;
  }
}

async function selectPDropdown(
  page: Page,
  selector: string,
  value: string
): Promise<boolean> {
  try {
    const el = await page.$(selector);
    if (!el) return false;
    await el.click();
    await humanDelay(800, 1500);
    const panel = await page.waitForSelector(".p-dropdown-panel", {
      timeout: 5000,
    });
    if (!panel) {
      await page.keyboard.press("Escape");
      return false;
    }
    const opt = await page.$(`.p-dropdown-item:has-text('${value}')`);
    if (opt) {
      await opt.click();
      await humanDelay(500, 1000);
      return true;
    }
    await page.keyboard.press("Escape");
    return false;
  } catch {
    try { await page.keyboard.press("Escape"); } catch { }
    return false;
  }
}

// ── تحويل الصفة العربية إلى party_type ───────────────────────────
function mapRoleToType(roleText: string): string {
  const r = roleText.trim();
  if (["مدعى عليه", "مستأنف عليه", "مطعون ضده", "مشتكى به", "متهم", "مدعو عليه"].some((kw) => r.includes(kw)))
    return "defendant";
  if (["مدعي", "مستأنف", "طاعن", "مشتكي", "طالب"].some((kw) => r.includes(kw)) && !r.includes("عليه"))
    return "plaintiff";
  if (["محامي", "أستاذ", "ذ.", "مؤازر", "نائب"].some((kw) => r.includes(kw)))
    return "lawyer";
  if (["متدخل", "تدخل"].some((kw) => r.includes(kw)))
    return "intervener";
  return "other";
}

// ── إنشاء المتصفح ─────────────────────────────────────────────────
async function createBrowserContext(
  useProxy = false
): Promise<{ browser: Browser; context: BrowserContext; page: Page }> {
  const { chromium } = await import("playwright");
  const launchOpts: Parameters<typeof chromium.launch>[0] = {
    headless: true,
    args: [
      "--disable-blink-features=AutomationControlled",
      "--no-sandbox",
      "--disable-dev-shm-usage",
      "--disable-web-security",
      "--disable-extensions",
      "--disable-gpu",
      "--lang=ar",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-renderer-backgrounding",
    ],
  };

  const execPath = getChromiumExecutable();
  if (execPath) {
    launchOpts.executablePath = execPath;
    console.log(`[scraper] 🖥️ Chromium: ${execPath}`);
  } else {
    console.log("[scraper] 🖥️ Using Playwright bundled Chromium");
  }

  if (useProxy) {
    launchOpts.proxy = { server: PROXY_SERVER };
  }

  const browser = await chromium.launch(launchOpts);
  const context = await browser.newContext({
    viewport: { width: 1366, height: 768 },
    locale: "ar-MA",
    timezoneId: "Africa/Casablanca",
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    extraHTTPHeaders: {
      "Accept-Language": "ar,fr;q=0.9,en;q=0.8",
    },
  });

  // Stealth: إخفاء webdriver
  await context.addInitScript(`
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    window.chrome = { runtime: {}, loadTimes: () => {}, csi: () => {}, app: {} };
    Object.defineProperty(navigator, 'plugins', {
      get: () => [
        { name: 'Chrome PDF Plugin', filename: 'internal-pdf-viewer' },
        { name: 'Chrome PDF Viewer', filename: 'mhjfbmdgcfjbbpaeojofohoefgiehjai' },
        { name: 'Native Client', filename: 'internal-nacl-plugin' }
      ]
    });
    Object.defineProperty(navigator, 'languages', { get: () => ['ar', 'fr', 'en'] });
    const _origQuery = window.navigator.permissions.query;
    window.navigator.permissions.query = (p) =>
      p.name === 'notifications'
        ? Promise.resolve({ state: Notification.permission })
        : _origQuery(p);
    window.outerWidth = 1366;
    window.outerHeight = 768;
  `);

  const page = await context.newPage();
  return { browser, context, page };
}

// ── البحث الرئيسي ─────────────────────────────────────────────────
async function searchCase(
  page: Page,
  req: SearchRequest,
  sessionId: string
): Promise<ScraperResult> {
  const result: ScraperResult = {
    status: "pending",
    session_id: sessionId,
    case_number: `${req.numero}/${req.code}/${req.annee}`,
    timestamp: new Date().toISOString(),
    case_info: {},
    case_card: {},
    procedures: [],
    parties: [],
    structured_parties: [],
    next_session_date: null,
    next_session_time: "",
    next_session_room: "",
    participation_type: "",
    api_responses: [],
    screenshots: [],
    error: null,
  };

  const apiResponses: { url: string; status: number; body: string }[] = [];

  try {
    // ── 1. فتح الصفحة ──
    console.log(`[scraper] 🔍 Case: ${req.numero}/${req.code}/${req.annee}`);
    await page.goto(MAHAKIM_URL, {
      waitUntil: "domcontentloaded",
      timeout: TIMEOUT_MS,
    });
    await humanDelay(2000, 4000);
    await waitForAngular(page, 20000);
    await humanDelay(3000, 5000);

    // انتظار حقول الإدخال
    try {
      await page.waitForSelector("input[formcontrolname='numero']", {
        timeout: 15000,
        state: "visible",
      });
    } catch {
      console.warn("[scraper] ⚠️ Form fields not visible yet — continuing");
    }

    // ── 2. كشف Bot protection ──
    if (await checkAntibot(page)) {
      const ss = path.join(SCREENSHOTS_DIR, `antibot_${sessionId}.png`);
      await page.screenshot({ path: ss, fullPage: true });
      result.status = "blocked";
      result.error = "تم رصد حماية من البوتات — يرجى تفعيل WARP proxy";
      result.screenshots.push(ss);
      return result;
    }

    const ss0 = path.join(SCREENSHOTS_DIR, `initial_${sessionId}.png`);
    await page.screenshot({ path: ss0, fullPage: true });
    result.screenshots.push(ss0);

    // ── 3. البحث عن حقول الإدخال ──
    const numSel = await findElement(page, SELECTORS.numero_input, "رقم الملف");
    const codeSel = await findElement(page, SELECTORS.code_input, "رمز الملف");
    const anneeSel = await findElement(page, SELECTORS.annee_input, "السنة");

    if (!numSel || !anneeSel) {
      result.status = "selectors_not_found";
      result.error = "لم يتم العثور على حقول الإدخال — قد تغير DOM الموقع";
      return result;
    }

    // ── 4. تعبئة الحقول ──
    await humanType(page, numSel, req.numero);

    if (codeSel) {
      const tag = await page.$eval(codeSel, (el) => el.tagName.toLowerCase());
      if (tag === "select") {
        try { await page.selectOption(codeSel, { value: req.code }); }
        catch { await humanType(page, codeSel, req.code); }
      } else {
        await humanType(page, codeSel, req.code);
      }
    }

    if (anneeSel) {
      const tag = await page.$eval(anneeSel, (el) => el.tagName.toLowerCase());
      if (tag === "select") {
        try { await page.selectOption(anneeSel, { value: req.annee }); }
        catch { await humanType(page, anneeSel, req.annee); }
      } else {
        await humanType(page, anneeSel, req.annee);
      }
    }

    await humanDelay(500, 1500);

    // ── اختيار محكمة الاستئناف ──
    if (req.court) {
      const courtSel = await findElement(page, SELECTORS.court_select, "محكمة الاستئناف");
      if (courtSel) {
        try {
          if (courtSel.startsWith("select")) {
            await page.selectOption(courtSel, { label: req.court });
          } else if (courtSel.includes("p-dropdown")) {
            await selectPDropdown(page, courtSel, req.court);
          }
        } catch (e) {
          console.warn(`[scraper] ⚠️ فشل اختيار محكمة الاستئناف: ${e}`);
        }
      }
    }

    // ── البحث في المحاكم الابتدائية ──
    if (req.search_primary || req.primary_court) {
      try {
        // التحقق من حالة الـ checkbox
        let isChecked = false;
        for (const sel of SELECTORS.primary_court_checkbox_input) {
          const el = await page.$(sel);
          if (el) {
            isChecked = await el.evaluate((e: HTMLInputElement) => e.checked);
            break;
          }
        }

        if (!isChecked) {
          let clicked = false;
          for (const sel of SELECTORS.primary_court_checkbox) {
            const el = await page.$(sel);
            if (el) {
              try {
                await el.click({ timeout: 5000 });
                clicked = true;
                break;
              } catch {
                try {
                  await el.evaluate((e: HTMLElement) => e.click());
                  clicked = true;
                  break;
                } catch { continue; }
              }
            }
          }
          if (!clicked) {
            await page.evaluate(() => {
              const cb = document.querySelector<HTMLInputElement>("input[type=checkbox]");
              if (cb) cb.click();
            });
          }
          await humanDelay(1500, 2500);
        }

        // اختيار المحكمة الابتدائية
        if (req.primary_court) {
          await humanDelay(1000, 2000);
          let found = false;
          for (const sel of SELECTORS.primary_court_select) {
            const el = await page.$(sel);
            if (el && (await el.isVisible())) {
              await selectPDropdown(page, sel, req.primary_court);
              found = true;
              break;
            }
          }
          if (!found) {
            const dropdowns = await page.$$("p-dropdown");
            for (const dd of dropdowns) {
              const fc = await dd.getAttribute("formcontrolname");
              const isVis = await dd.isVisible();
              if (isVis && fc && fc !== "tribunal") {
                await selectPDropdown(page, `p-dropdown[formcontrolname='${fc}']`, req.primary_court);
                break;
              }
            }
          }
        }
      } catch (e) {
        console.warn(`[scraper] ⚠️ فشل المحاكم الابتدائية: ${e}`);
      }
    }

    // ── 5. التقاط طلبات الشبكة ──
    page.on("response", async (response) => {
      const url = response.url();
      if (/fn\.aspx|api|search|affaire|dossier|suivi|juri/i.test(url)) {
        try {
          const body = await response.text();
          apiResponses.push({ url, status: response.status(), body: body.slice(0, 3000) });
        } catch { }
      }
    });

    // ── النقر على البحث ──
    const btnSel = await findElement(page, SELECTORS.search_button, "زر البحث");
    if (!btnSel) {
      result.status = "search_button_not_found";
      result.error = "لم يتم العثور على زر البحث";
      return result;
    }

    await page.$eval(btnSel, (el: HTMLElement) => el.click());
    await humanDelay(2000, 4000);

    // ── 6. انتظار النتائج ──
    await waitForAngular(page, 30000);
    await humanDelay(2000, 3000);

    const ss1 = path.join(SCREENSHOTS_DIR, `post_search_${sessionId}.png`);
    await page.screenshot({ path: ss1, fullPage: true });
    result.screenshots.push(ss1);

    // تحقق "لا توجد نتائج"
    for (const sel of SELECTORS.no_results) {
      try {
        const el = await page.$(sel);
        if (el && (await el.isVisible())) {
          result.status = "no_results";
          result.error = "لم يتم العثور على الملف في قاعدة البيانات";
          return result;
        }
      } catch { continue; }
    }

    await humanDelay(1000, 2000);

    const ss2 = path.join(SCREENSHOTS_DIR, `results_${sessionId}.png`);
    await page.screenshot({ path: ss2, fullPage: true });
    result.screenshots.push(ss2);

    // ── 7. استخراج بيانات بطاقة الملف ──
    const caseCard: Record<string, string> = await page.evaluate(() => {
      const card: Record<string, string> = {};

      // الطبقة 1: جداول HTML
      document.querySelectorAll("table").forEach((table) => {
        table.querySelectorAll("tr").forEach((row) => {
          const cells = Array.from(row.querySelectorAll("th, td"));
          for (let i = 0; i < cells.length - 1; i++) {
            const isLabel = cells[i].tagName === "TH" || cells[i].classList.contains("label");
            const isVal = cells[i + 1].tagName === "TD" || cells[i + 1].classList.contains("value");
            if (isLabel && isVal) {
              const key = cells[i].textContent!.trim().replace(/\s+/g, "");
              const val = cells[i + 1].textContent!.trim().replace(/\s+/g, " ");
              if (key && val && !card[key]) card[key] = val;
            }
          }
          const ths = row.querySelectorAll("th");
          const tds = row.querySelectorAll("td");
          ths.forEach((th, i) => {
            const key = th.textContent!.trim().replace(/\s+/g, "");
            const val = tds[i] ? tds[i].textContent!.trim().replace(/\s+/g, " ") : "";
            if (key && val && !card[key]) card[key] = val;
          });
        });
      });

      // الطبقة 2: Angular Material / PrimeNG divs
      const labelSelectors = [".label", ".key", "[class*='label']", "[class*='header']",
        "mat-label", ".mat-label", "p-header", ".p-header",
        "td.title", "td.head", ".field-label", ".info-label"];
      labelSelectors.forEach((sel) => {
        document.querySelectorAll(sel).forEach((label) => {
          const key = label.textContent!.trim().replace(/\s+/g, "");
          const next = label.nextElementSibling ?? label.parentElement?.nextElementSibling ?? null;
          if (next && key && key.length < 50) {
            const val = next.textContent!.trim().replace(/\s+/g, " ");
            if (val && !card[key]) card[key] = val;
          }
        });
      });

      // الطبقة 3: مسح النص بأنماط معروفة
      const knownLabels = [
        "المحكمة", "رقمالملفبالمحكمة", "الرقمالوطنيللملف",
        "نوعالملف", "الشعبة", "الموضوع", "تاريخالتسجيل",
        "آخرحكم", "آخرقرار", "آخرجلسة", "نوعالمشاركة",
        "المشتكيبه", "حالةالملف", "الساعة", "القاعة",
        "ساعةالجلسة", "قاعةالجلسة", "رقمالقاعة",
      ];
      document.querySelectorAll("div, span, p, li, td, dd, dt").forEach((el) => {
        if (el.children.length > 3) return;
        const compactKey = el.textContent!.trim().replace(/\s+/g, "");
        if (knownLabels.some((l) => compactKey === l || compactKey.startsWith(l))) {
          const next = el.nextElementSibling;
          if (next && !card[compactKey]) {
            const val = next.textContent!.trim().replace(/\s+/g, " ");
            if (val && val.length < 200) card[compactKey] = val;
          }
        }
      });

      // الطبقة 4: regex في النص الكامل
      const fullText = document.body.innerText ?? "";
      const labelRe =
        /(المحكمة|رقم الملف بالمحكمة|الرقم الوطني للملف|نوع الملف|الشعبة|الموضوع|تاريخ التسجيل|آخر حكم\s*\/\s*القرار|آخر جلسة|نوع المشاركة|حالة الملف|الساعة|القاعة|ساعة الجلسة|قاعة الجلسة|رقم القاعة)\s*:?\s*([^\n]{1,100})/g;
      let m: RegExpExecArray | null;
      while ((m = labelRe.exec(fullText)) !== null) {
        const key = m[1].trim().replace(/\s+/g, "");
        const val = m[2].trim();
        if (!card[key] && val.length > 1) card[key] = val;
      }

      return card;
    });

    // ── 8. استخراج جدول الإجراءات ──
    const procedures: Record<string, string>[] = await page.evaluate(() => {
      const tables = document.querySelectorAll("table, mat-table, .mat-table");
      const allProcs: Record<string, string>[] = [];
      tables.forEach((table) => {
        const headers: string[] = [];
        const headerRow = table.querySelector("thead tr, mat-header-row, .mat-header-row");
        if (headerRow) {
          headerRow.querySelectorAll("th, mat-header-cell, .mat-header-cell").forEach((h) => {
            headers.push(h.textContent!.trim());
          });
        }
        const isProcsTable = headers.some((h) =>
          h.includes("إجراء") || h.includes("قرار") || h.includes("جلسة") ||
          h.includes("تاريخ") || h.includes("الساعة") || h.includes("القاعة")
        );
        if (!isProcsTable && headers.length > 0) return;
        const rows = table.querySelectorAll("tbody tr, mat-row, .mat-row");
        rows.forEach((row) => {
          const cells = row.querySelectorAll("td, mat-cell, .mat-cell");
          if (cells.length === 0) return;
          const rowData: Record<string, string> = {};
          cells.forEach((cell, i) => {
            rowData[headers[i] ?? `col_${i}`] = cell.textContent!.trim().replace(/\s+/g, " ");
          });
          if (Object.values(rowData).some((v) => v !== "")) allProcs.push(rowData);
        });
      });
      return allProcs;
    });

    // ── 9. تاب لائحة الأطراف ──
    let rawPartiesFromTab: { name: string; role: string }[] = [];
    try {
      const partyTabSelectors = [
        "text=لائحة الأطراف",
        "text=الأطراف",
        "[aria-label*='الأطراف']",
        ".p-tabview-nav li:has-text('الأطراف')",
        "li.p-tabview-header:has-text('الأطراف')",
        "a:has-text('الأطراف')",
        "button:has-text('الأطراف')",
        "span:has-text('لائحة الأطراف')",
      ];
      let partyTab = null;
      for (const sel of partyTabSelectors) {
        const el = await page.$(sel);
        if (el && (await el.isVisible())) {
          partyTab = el;
          break;
        }
      }

      if (partyTab) {
        await partyTab.click();
        await humanDelay(2000, 2000);
        await waitForAngular(page, 8000);

        rawPartiesFromTab = await page.evaluate(() => {
          const results: { name: string; role: string }[] = [];
          const seen = new Set<string>();

          // طريقة 1: جدول بعناوين
          const tables = document.querySelectorAll("table, .p-datatable");
          tables.forEach((table) => {
            const headers: string[] = [];
            const headerRow = table.querySelector("thead tr, .p-datatable-thead tr");
            if (headerRow) {
              headerRow.querySelectorAll("th").forEach((h) => headers.push(h.textContent!.trim()));
            }
            const isPartyTable = headers.some((h) =>
              h.includes("الاسم") || h.includes("الطرف") || h.includes("الصفة") ||
              h.includes("المدعي") || h.includes("دور")
            );
            if (!isPartyTable && headers.length > 0) return;
            const rows = table.querySelectorAll("tbody tr, .p-datatable-tbody tr");
            rows.forEach((row) => {
              const cells = Array.from(row.querySelectorAll("td"));
              if (cells.length < 2) return;
              const rowData: Record<string, string> = {};
              cells.forEach((cell, i) => {
                rowData[headers[i] ?? `col_${i}`] = cell.textContent!.trim().replace(/\s+/g, " ");
              });
              const name = rowData["الاسم"] ?? rowData["اسم الطرف"] ?? rowData["col_0"] ?? "";
              const role = rowData["الصفة"] ?? rowData["دور الطرف"] ?? rowData["col_1"] ?? "";
              const key = (name + role).trim();
              if (name && name.length > 2 && !seen.has(key)) {
                seen.add(key);
                results.push({ name: name.trim(), role: role.trim() });
              }
            });
          });

          // طريقة 2: بحث في النص العام
          if (results.length === 0) {
            const roleKeywords = ["مدعي", "مدعى عليه", "مستأنف", "مستأنف عليه", "متهم",
              "مشتكي", "مشتكى به", "طاعن", "مطعون ضده", "طرف"];
            document.querySelectorAll("div, li, tr, p").forEach((el) => {
              if (el.children.length > 5) return;
              const text = el.textContent!.trim().replace(/\s+/g, " ");
              const hasRole = roleKeywords.some((kw) => text.includes(kw));
              if (hasRole && text.length > 5 && text.length < 200 && !seen.has(text)) {
                seen.add(text);
                let role = "";
                for (const kw of roleKeywords) {
                  if (text.includes(kw)) { role = kw; break; }
                }
                results.push({ name: text, role });
              }
            });
          }
          return results;
        });

        // الرجوع لتاب الإجراءات
        try {
          const procTab = await page.$("text=لائحة الإجراءات") ??
            await page.$(".p-tabview-nav li:first-child a");
          if (procTab) {
            await procTab.click();
            await humanDelay(1000, 1000);
          }
        } catch { }
      }
    } catch (e) {
      console.warn(`[scraper] ⚠️ خطأ في تاب الأطراف: ${e}`);
    }

    // ── 10. بناء النتيجة المنظّمة ──
    function findCardField(card: Record<string, string>, ...keys: string[]): string {
      for (const k of keys) {
        const kc = k.replace(/\s/g, "");
        for (const [cardKey, val] of Object.entries(card)) {
          const ck = cardKey.replace(/\s/g, "");
          if (ck === kc || ck.startsWith(kc) || kc.startsWith(ck)) {
            if (typeof val === "string" && val.trim()) return val.trim();
          }
        }
      }
      return "";
    }

    const structuredCase = {
      court: findCardField(caseCard, "المحكمة"),
      case_number_court: findCardField(caseCard, "رقم الملف بالمحكمة", "رقمالملفبالمحكمة"),
      national_number: findCardField(caseCard, "الرقم الوطني للملف", "الرقمالوطنيللملف"),
      case_type: findCardField(caseCard, "نوع الملف", "نوعالملف"),
      department: findCardField(caseCard, "الشعبة"),
      subject: findCardField(caseCard, "الموضوع"),
      registration_date: findCardField(caseCard, "تاريخ التسجيل", "تاريخالتسجيل"),
      last_judgment: findCardField(caseCard, "آخر حكم", "آخرحكم", "آخر قرار"),
      participation_type: findCardField(caseCard, "نوع المشاركة", "نوعالمشاركة"),
      session_time: findCardField(caseCard, "الساعة", "ساعة الجلسة", "ساعةالجلسة"),
      court_room: findCardField(caseCard, "القاعة", "قاعة الجلسة", "قاعةالجلسة", "رقم القاعة"),
      mahakim_status: findCardField(caseCard, "حالة الملف", "حالةالملف"),
      raw_api: {} as Record<string, unknown>,
    };

    // استخراج ساعة/قاعة من آخر إجراء يحتوي جلسة
    let nextSessionTime = structuredCase.session_time;
    let nextSessionRoom = structuredCase.court_room;
    for (const proc of [...procedures].reverse()) {
      for (const [k, v] of Object.entries(proc)) {
        if (!nextSessionTime && (k.includes("الساعة") || k.includes("ساعة")) && v) nextSessionTime = v;
        if (!nextSessionRoom && (k.includes("القاعة") || k.includes("قاعة")) && v) nextSessionRoom = v;
      }
      if (nextSessionTime && nextSessionRoom) break;
    }

    // بناء الأطراف المنظّمة
    const structuredParties = rawPartiesFromTab.length > 0
      ? rawPartiesFromTab
        .filter((p) => p.name && p.name.length >= 3)
        .map((p, i) => ({
          name: p.name,
          party_type: mapRoleToType(p.role || p.name),
          role_label: p.role,
          sort_order: i,
        }))
      : [];

    // تاريخ الجلسة القادمة + الوقت والقاعة من الإجراءات
    const now = new Date();
    let nextSessionDate: string | null = null;
    const timeRegex = /^(\d{1,2}:\d{2})/;
    for (const proc of procedures) {
      for (const val of Object.values(proc)) {
        if (val && val.includes("/") && val.length >= 8) {
          try {
            const trimmed = val.trim();
            const spaceIdx = trimmed.indexOf(" ");
            const datePart = spaceIdx > 0 ? trimmed.substring(0, spaceIdx) : trimmed;
            const afterDate = spaceIdx > 0 ? trimmed.substring(spaceIdx + 1).trim() : "";
            const parts = datePart.split("/");
            if (parts.length === 3 && parts[2].length === 4) {
              const d = new Date(parseInt(parts[2]), parseInt(parts[1]) - 1, parseInt(parts[0]));
              if (d > now) {
                const candidate = d.toISOString().split("T")[0];
                if (!nextSessionDate || candidate < nextSessionDate) {
                  nextSessionDate = candidate;
                  // استخرج الوقت المدمج مع التاريخ "DD/MM/YYYY HH:MM"
                  if (!nextSessionTime && afterDate && timeRegex.test(afterDate)) {
                    nextSessionTime = afterDate.match(timeRegex)![1];
                  }
                }
              }
            }
          } catch { }
        }
      }
    }
    // بحث إضافي: وقت الجلسة كقيمة مستقلة بصيغة HH:MM
    if (!nextSessionTime) {
      for (const proc of [...procedures].reverse()) {
        for (const [k, v] of Object.entries(proc)) {
          if (v && timeRegex.test(v.trim()) && !v.includes("/")) {
            if (!nextSessionTime) nextSessionTime = v.trim().match(timeRegex)![1];
          }
          if (!nextSessionRoom && (k.includes("القاعة") || k.includes("قاعة") || k.includes("رقم القاعة")) && v && !nextSessionRoom) {
            nextSessionRoom = v;
          }
        }
        if (nextSessionTime) break;
      }
    }

    result.case_info = caseCard;
    result.case_card = structuredCase as unknown as Record<string, string>;
    result.procedures = procedures;
    result.parties = rawPartiesFromTab.map((p) => p.name);
    result.structured_parties = structuredParties;
    result.participation_type = structuredCase.participation_type;
    result.next_session_date = nextSessionDate;
    result.next_session_time = nextSessionTime;
    result.next_session_room = nextSessionRoom;
    result.api_responses = apiResponses;
    result.status =
      procedures.length > 0 || Object.keys(caseCard).length > 0 ? "success" : "no_data_extracted";

    console.log(
      `[scraper] ✅ ${procedures.length} procedures | parties=${structuredParties.length} | next=${nextSessionDate}`
    );
  } catch (e: unknown) {
    const err = e instanceof Error ? e.message : String(e);
    result.status = "error";
    result.error = err;
    console.error(`[scraper] ❌ Error: ${err}`);
    try {
      const ss = path.join(SCREENSHOTS_DIR, `error_${sessionId}.png`);
      await page.screenshot({ path: ss, fullPage: true });
      result.screenshots.push(ss);
    } catch { }
  }

  return result;
}

// ── تشغيل البحث مع إعادة المحاولة ───────────────────────────────
export async function runSearch(req: SearchRequest): Promise<ScraperResult> {
  const sessionId = Math.random().toString(36).slice(2, 10);
  const useProxy = req.use_proxy ?? USE_PROXY;
  let result: ScraperResult | null = null;

  let browser: Browser | null = null;
  try {
    const ctx = await createBrowserContext(useProxy);
    browser = ctx.browser;
    const { page } = ctx;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      console.log(`[scraper] ── Attempt ${attempt}/${MAX_RETRIES} ──`);
      result = await searchCase(page, req, sessionId);
      if (["success", "no_results", "no_data_extracted"].includes(result.status)) break;
      if (attempt < MAX_RETRIES) {
        const wait = (Math.random() * 10 + 5) * attempt * 1000;
        console.log(`[scraper] ⏳ Retry in ${Math.round(wait / 1000)}s...`);
        await new Promise((r) => setTimeout(r, wait));
        try {
          await page.reload({ waitUntil: "domcontentloaded", timeout: TIMEOUT_MS });
          await humanDelay(2000, 4000);
        } catch { }
      }
    }
  } finally {
    if (browser) {
      try { await browser.close(); } catch { }
    }
  }

  return result!;
}

// ── معلومات الصحة ─────────────────────────────────────────────────
export function getChromiumPath(): string | undefined {
  return getChromiumExecutable();
}

export function getHealthInfo() {
  return {
    status: "ok",
    service: "mahakim-proxy-node",
    timestamp: new Date().toISOString(),
    proxy_enabled: USE_PROXY,
    proxy_server: USE_PROXY ? PROXY_SERVER : null,
    screenshots_dir: SCREENSHOTS_DIR,
    max_retries: MAX_RETRIES,
    timeout_ms: TIMEOUT_MS,
    chromium_path: getChromiumExecutable() ?? "playwright-bundled",
  };
}
