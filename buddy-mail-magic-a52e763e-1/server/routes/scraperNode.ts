/**
 * scraperNode.ts — مسارات السكريبر بـ TypeScript (بديل Python FastAPI)
 * يُوفّر نفس الـ API contract: /api/search, /api/health, /api/diagnose
 */

import { Router, Request, Response } from "express";
import fs from "fs";
import path from "path";
import { runSearch, getHealthInfo, getChromiumPath, SearchRequest } from "../scraper/mahakim.js";

const router = Router();
const SCREENSHOTS_DIR = "/tmp/mahakim_screenshots";

// ── GET /ping — اختبار سريع ───────────────────────────────────────
router.get("/ping", (_req: Request, res: Response) => {
  res.json({ pong: true, ts: Date.now() });
});

// ── GET /api/health ───────────────────────────────────────────────
router.get("/api/health", (_req: Request, res: Response) => {
  res.json(getHealthInfo());
});

// ── POST /api/search — بحث متزامن ────────────────────────────────
router.post("/api/search", async (req: Request, res: Response) => {
  const body = req.body as SearchRequest;

  if (!body.numero || !body.code || !body.annee) {
    res.status(400).json({
      error: "الحقول المطلوبة: numero, code, annee",
    });
    return;
  }

  console.log(`[scraper-node] 🔍 بحث: ${body.numero}/${body.code}/${body.annee}`);

  try {
    const result = await runSearch(body);
    res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error(`[scraper-node] ❌ ${msg}`);
    res.status(500).json({ status: "error", error: msg });
  }
});

// ── POST /api/search/async — بحث مع webhook (لا ينتظر النتيجة) ──
router.post("/api/search/async", async (req: Request, res: Response) => {
  const body = req.body as SearchRequest;

  if (!body.numero || !body.code || !body.annee || !body.webhook_url) {
    res.status(400).json({
      error: "الحقول المطلوبة: numero, code, annee, webhook_url",
    });
    return;
  }

  // ردّ فوري ثم تشغيل في الخلفية
  res.json({
    status: "queued",
    case_number: `${body.numero}/${body.code}/${body.annee}`,
    message: "جاري البحث في الخلفية — ستصل النتائج للـ webhook",
  });

  // بحث في الخلفية بدون await
  (async () => {
    try {
      const result = await runSearch(body);
      const payload = {
        case_id: body.case_id,
        case_number: `${body.numero}/${body.code}/${body.annee}`,
        ...result,
        api_responses: undefined, // حذف البيانات الكبيرة
      };
      await fetch(body.webhook_url!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      console.log(`[scraper-node] 📬 Webhook أُرسل: ${body.webhook_url}`);
    } catch (err: unknown) {
      console.error(`[scraper-node] ❌ Webhook فشل: ${err}`);
    }
  })();
});

// ── GET /api/diagnose — اختبار الاتصال بموقع محاكم.ma ────────────
router.get("/api/diagnose", async (_req: Request, res: Response) => {
  console.log("[scraper-node] 🔬 تشخيص...");
  const { chromium } = await import("playwright");
  const MAHAKIM_URL = "https://www.mahakim.ma/#/suivi/dossier-suivi";
  const diag: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    mahakim_url: MAHAKIM_URL,
    steps: [] as string[],
    page_title: null,
    angular_detected: false,
    input_fields: [] as unknown[],
    antibot_detected: false,
    screenshot_path: null,
    error: null,
  };

  let browser = null;
  try {
    (diag.steps as string[]).push("إنشاء المتصفح...");
    const execPath = getChromiumPath();
    const launchArgs = { headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"], ...(execPath ? { executablePath: execPath } : {}) };
    browser = await chromium.launch(launchArgs);
    const page = await browser.newPage();
    (diag.steps as string[]).push("✅ متصفح جاهز");

    (diag.steps as string[]).push("فتح الموقع...");
    await page.goto(MAHAKIM_URL, { waitUntil: "domcontentloaded", timeout: 30000 });
    (diag.steps as string[]).push("✅ الموقع مفتوح");

    diag.page_title = await page.title();

    // كشف Angular
    try {
      await page.waitForFunction("() => !!window.getAllAngularTestabilities", { timeout: 10000 });
      diag.angular_detected = true;
      (diag.steps as string[]).push("✅ Angular مكتشف");
    } catch {
      (diag.steps as string[]).push("⚠️ Angular غير مكتشف");
    }

    // كشف Bot protection
    const html = await page.content();
    diag.antibot_detected = /eval|atob|charCodeAt/.test(html) && /<script/.test(html);
    (diag.steps as string[]).push(
      diag.antibot_detected ? "❌ حماية من البوتات مكتشفة!" : "✅ لا يوجد تحدي من البوتات"
    );

    // حقول الإدخال
    const inputs = await page.$$("input, select, p-dropdown, .p-dropdown");
    for (const inp of inputs.slice(0, 15)) {
      try {
        const tag = await inp.evaluate((el: Element) => el.tagName);
        const attrs = await inp.evaluate((el: Element) => {
          const a: Record<string, string> = {};
          for (const attr of el.attributes) a[attr.name] = attr.value;
          return a;
        });
        (diag.input_fields as unknown[]).push({ tag: tag.toLowerCase(), attrs, visible: await inp.isVisible() });
      } catch { }
    }
    (diag.steps as string[]).push(`✅ ${(diag.input_fields as unknown[]).length} حقول مرصودة`);

    // لقطة شاشة
    const ssPath = path.join(SCREENSHOTS_DIR, `diag_${Date.now()}.png`);
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    await page.screenshot({ path: ssPath, fullPage: true });
    diag.screenshot_path = ssPath;
  } catch (err: unknown) {
    diag.error = err instanceof Error ? err.message : String(err);
  } finally {
    if (browser) try { await browser.close(); } catch { }
  }

  res.json(diag);
});

// ── GET /api/screenshots — قائمة لقطات الشاشة ────────────────────
router.get("/api/screenshots", (_req: Request, res: Response) => {
  try {
    fs.mkdirSync(SCREENSHOTS_DIR, { recursive: true });
    const files = fs.readdirSync(SCREENSHOTS_DIR)
      .filter((f) => f.endsWith(".png"))
      .sort()
      .reverse()
      .slice(0, 20);
    res.json({ screenshots: files, dir: SCREENSHOTS_DIR });
  } catch {
    res.json({ screenshots: [], dir: SCREENSHOTS_DIR });
  }
});

// ── GET /api/screenshot/:name — عرض لقطة شاشة ────────────────────
router.get("/api/screenshot/:name", (req: Request, res: Response) => {
  const filePath = path.join(SCREENSHOTS_DIR, req.params.name);
  if (!filePath.startsWith(SCREENSHOTS_DIR) || !fs.existsSync(filePath)) {
    res.status(404).json({ error: "لقطة الشاشة غير موجودة" });
    return;
  }
  res.sendFile(filePath);
});

export default router;
