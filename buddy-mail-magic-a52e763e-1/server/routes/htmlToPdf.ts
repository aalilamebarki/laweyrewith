/**
 * POST /api/html-to-pdf
 *
 * Accepts a raw HTML string, renders it via Playwright (Chromium),
 * and returns a pixel-perfect PDF that matches the browser preview exactly.
 *
 * Request body (JSON):
 *   { "html": "<full html string>" }
 *
 * Response: application/pdf binary
 */
import express from 'express';
import { chromium, type Browser } from 'playwright';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const router = express.Router();

const CHROMIUM_PATH = process.env.CHROMIUM_PATH
  || '/nix/store/qa9cnw4v5xkxyip6mb9kxqfq1z4x2dx1-chromium-138.0.7204.100/bin/chromium';

let browserInstance: Browser | null = null;

// ── Pre-load local fonts as base64 so Playwright never needs Google Fonts ───
let fontsStyleBlock = '';
try {
  const fontsDir = path.resolve(__dirname, '../../public/fonts');
  // Font priority: Cairo (primary) → IBM Plex Arabic (fallback) → Noto Kufi Arabic (third fallback) → Amiri
  const fontFiles: { file: string; fallback?: string; family: string; weight: string; style: string }[] = [
    { file: 'Cairo-Regular.ttf',             fallback: 'IBMPlexSansArabic-Regular.ttf', family: 'Cairo',          weight: '400', style: 'normal' },
    { file: 'Cairo-SemiBold.ttf',            fallback: 'IBMPlexSansArabic-Bold.ttf',    family: 'Cairo',          weight: '600', style: 'normal' },
    { file: 'Cairo-Bold.ttf',                fallback: 'IBMPlexSansArabic-Bold.ttf',    family: 'Cairo',          weight: '700', style: 'normal' },
    { file: 'IBMPlexSansArabic-Regular.ttf', family: 'IBMPlex',        weight: '400', style: 'normal' },
    { file: 'IBMPlexSansArabic-Bold.ttf',    family: 'IBMPlex',        weight: '700', style: 'normal' },
    { file: 'NotoKufiArabic-Regular.ttf',    family: 'Noto Kufi Arabic', weight: '400', style: 'normal' },
    { file: 'NotoKufiArabic-Bold.ttf',       family: 'Noto Kufi Arabic', weight: '700', style: 'normal' },
    { file: 'Amiri-Regular.ttf',             family: 'Amiri',          weight: '400', style: 'normal' },
  ];

  const faces = fontFiles
    .map(({ file, fallback, family, weight, style }) => {
      const filePath = path.join(fontsDir, file);
      const resolvedPath = fs.existsSync(filePath)
        ? filePath
        : fallback ? path.join(fontsDir, fallback) : null;
      if (!resolvedPath || !fs.existsSync(resolvedPath)) return '';
      const b64 = fs.readFileSync(resolvedPath).toString('base64');
      return `@font-face {
  font-family: '${family}';
  font-weight: ${weight};
  font-style: ${style};
  src: url('data:font/truetype;base64,${b64}') format('truetype');
  font-display: block;
}`;
    })
    .filter(Boolean)
    .join('\n');

  fontsStyleBlock = `<style>\n${faces}\n</style>`;
  console.log('[htmlToPdf] Local fonts embedded successfully.');
} catch (e) {
  console.warn('[htmlToPdf] Could not embed local fonts:', e);
}

// ── Inject local fonts and strip Google Fonts links from HTML ───────────────
function injectLocalFonts(html: string): string {
  // Remove Google Fonts link tags
  let result = html.replace(/<link[^>]+fonts\.googleapis\.com[^>]*>/gi, '');
  // Inject local font block just before </head>
  if (fontsStyleBlock) {
    result = result.replace('</head>', `${fontsStyleBlock}\n</head>`);
  }
  return result;
}

async function getBrowser(): Promise<Browser> {
  if (browserInstance && browserInstance.isConnected()) return browserInstance;
  browserInstance = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--font-render-hinting=none',
    ],
  });
  return browserInstance;
}

router.post('/', async (req: express.Request, res: express.Response) => {
  const { html } = req.body as { html?: string };

  if (!html || typeof html !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "html" field.' });
    return;
  }

  let page: Awaited<ReturnType<Awaited<ReturnType<typeof getBrowser>>['newPage']>> | null = null;

  try {
    const browser = await getBrowser();
    page = await browser.newPage();

    // Set viewport to A4 width in pixels (794px ≈ 210mm at 96dpi)
    await page.setViewportSize({ width: 794, height: 1123 });

    // Inject local fonts to avoid Google Fonts network dependency
    const injectedHtml = injectLocalFonts(html);

    await page.setContent(injectedHtml, { waitUntil: 'domcontentloaded' });

    // Wait for all fonts to be fully loaded and rendered
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(800);

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: false,
      margin: { top: '3mm', right: '0', bottom: '10mm', left: '0' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="width:100%; text-align:center; font-size:14px; color:#1a2a44; font-family:Arial,sans-serif; direction:rtl;">
        <span style="font-size:12px; color:#666;">الصفحة رقم</span>
        <span style="display:inline-block; width:24px; height:24px; line-height:24px; border:1.5px solid #1a2a44; border-radius:50%; text-align:center; font-weight:bold; font-size:12px; margin:0 3px;"><span class="pageNumber"></span></span>
        <span style="font-size:12px; color:#666;">/</span>
        <span style="display:inline-block; width:24px; height:24px; line-height:24px; border:1.5px solid #1a2a44; border-radius:50%; text-align:center; font-weight:bold; font-size:12px; margin:0 3px;"><span class="totalPages"></span></span>
      </div>`,
    });

    res.set({
      'Content-Type':        'application/pdf',
      'Content-Disposition': 'attachment; filename="document.pdf"',
      'Content-Length':      pdfBuffer.length.toString(),
    });
    res.send(pdfBuffer);

  } catch (err) {
    console.error('[htmlToPdf] Playwright conversion error:', err instanceof Error ? err.message : String(err));
    browserInstance = null;
    res.status(500).json({ error: 'PDF conversion failed.' });
  } finally {
    if (page) await page.close().catch(() => {});
  }
});

process.on('exit', () => { browserInstance?.close().catch(() => {}); });

export default router;
