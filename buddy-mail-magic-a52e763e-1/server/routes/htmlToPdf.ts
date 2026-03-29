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

const router = express.Router();

const CHROMIUM_PATH = process.env.CHROMIUM_PATH
  || '/nix/store/qa9cnw4v5xkxyip6mb9kxqfq1z4x2dx1-chromium-138.0.7204.100/bin/chromium';

let browserInstance: Browser | null = null;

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

    await page.setContent(html, { waitUntil: 'networkidle' });

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '0', right: '0', bottom: '0', left: '0' },
    });

    res.set({
      'Content-Type':        'application/pdf',
      'Content-Disposition': 'attachment; filename="document.pdf"',
      'Content-Length':      pdfBuffer.length.toString(),
    });
    res.send(pdfBuffer);

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[htmlToPdf] Playwright conversion error:', msg);
    browserInstance = null;
    res.status(500).json({ error: 'PDF conversion failed.', detail: msg });
  } finally {
    if (page) await page.close().catch(() => {});
  }
});

process.on('exit', () => { browserInstance?.close().catch(() => {}); });

export default router;
