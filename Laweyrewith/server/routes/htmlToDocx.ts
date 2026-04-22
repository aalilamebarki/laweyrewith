/**
 * POST /api/html-to-docx
 *
 * Accepts a raw HTML string, converts it to DOCX via html-to-docx (pure Node.js),
 * and streams the DOCX back to the client.
 *
 * Features:
 *  - A4 page with proper margins (25mm top/bottom, 32mm left/right)
 *  - Footer with page numbering in X/Y format (e.g. 1/1, 1/2)
 *  - Table normalisation: colspan/rowspan expanded into real cells so
 *    html-to-docx does not crash on complex tables.
 *
 * Request body (JSON):
 *   { "html": "<full html string>", "filename"?: "output.docx" }
 *
 * Response: application/vnd.openxmlformats-officedocument.wordprocessingml.document
 */
import express from 'express';
import { createRequire } from 'module';
import { JSDOM } from 'jsdom';

const require = createRequire(import.meta.url);
const HTMLtoDOCX = require('html-to-docx') as (
  html: string,
  header: null,
  options: Record<string, unknown>,
  footer: string
) => Promise<Buffer>;
const JSZip = require('jszip') as typeof import('jszip');

const router = express.Router();

// ── Footer XML: centred "PAGE / NUMPAGES" using OOXML field codes ────────────
const FOOTER_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p>
    <w:pPr>
      <w:jc w:val="center"/>
      <w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
    </w:pPr>
    <w:r><w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>
    <w:r><w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>
    <w:r><w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t>/</w:t></w:r>
    <w:r><w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:instrText xml:space="preserve"> NUMPAGES </w:instrText></w:r>
    <w:r><w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r>
  </w:p>
</w:ftr>`;

// ── Table normaliser: expand colspan/rowspan into real cells ─────────────────
/**
 * html-to-docx crashes when a table row has cells with colspan/rowspan,
 * because internally it tries to index non-existent sibling cells.
 *
 * Three-phase fix:
 *  1. JSDOM pass — expand colspan=N into N real cells, strip rowspan
 *  2. Equalise — pad each table so every row has the same column count
 *  3. Regex safety net — strip any remaining colspan/rowspan attributes
 *     from the serialised HTML string (catches edge cases JSDOM may miss)
 */
function normaliseTables(html: string): string {
  const dom = new JSDOM(html);
  const document = dom.window.document;

  document.querySelectorAll('svg').forEach(svg => {
    const alt = document.createElement('span');
    alt.textContent = '';
    svg.parentNode?.replaceChild(alt, svg);
  });

  const walker = document.createTreeWalker(document.body || document.documentElement, 128);
  const comments: Node[] = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach(c => c.parentNode?.removeChild(c));

  document.querySelectorAll('table').forEach(table => {
    (table as HTMLElement).removeAttribute('cellspacing');
    (table as HTMLElement).removeAttribute('cellpadding');
    (table as HTMLElement).removeAttribute('width');

    // Phase 1: expand colspan, strip rowspan, clean cell attributes
    table.querySelectorAll('tr').forEach(tr => {
      const cells = Array.from(tr.querySelectorAll(':scope > td, :scope > th'));
      cells.forEach(cell => {
        const el = cell as HTMLElement;
        const span = parseInt(el.getAttribute('colspan') || '1', 10);
        el.removeAttribute('colspan');
        el.removeAttribute('rowspan');
        el.removeAttribute('width');
        const style = el.getAttribute('style') || '';
        el.setAttribute('style', style.replace(/width\s*:\s*[^;]+;?/gi, ''));
        for (let i = 1; i < span; i++) {
          const empty = document.createElement(cell.tagName.toLowerCase());
          empty.innerHTML = '&nbsp;';
          cell.parentNode?.insertBefore(empty, cell.nextSibling);
        }
      });
    });

    // Phase 2: equalise column count across direct rows only (skip nested tables)
    const directRows: Element[] = [];
    const bodies = table.querySelectorAll(':scope > thead, :scope > tbody, :scope > tfoot');
    if (bodies.length) {
      bodies.forEach(section => {
        section.querySelectorAll(':scope > tr').forEach(tr => directRows.push(tr));
      });
    }
    table.querySelectorAll(':scope > tr').forEach(tr => directRows.push(tr));

    const maxCols = directRows.reduce((max, tr) => {
      const count = tr.querySelectorAll(':scope > td, :scope > th').length;
      return Math.max(max, count);
    }, 0);
    directRows.forEach(tr => {
      const count = tr.querySelectorAll(':scope > td, :scope > th').length;
      for (let i = count; i < maxCols; i++) {
        const pad = document.createElement('td');
        pad.innerHTML = '&nbsp;';
        tr.appendChild(pad);
      }
    });
  });

  // Phase 3: regex safety net — strip any surviving colspan/rowspan/width attributes
  let result = dom.serialize();
  result = result.replace(/\s+(colspan|rowspan)\s*=\s*"[^"]*"/gi, '');
  result = result.replace(/\s+(colspan|rowspan)\s*=\s*'[^']*'/gi, '');
  result = result.replace(/\s+(colspan|rowspan)\s*=\s*\d+/gi, '');
  result = result.replace(/(<t[dhrable][^>]*?)\s+width\s*=\s*"[^"]*"/gi, '$1');
  result = result.replace(/(<table[^>]*?)\s+cellspacing\s*=\s*"[^"]*"/gi, '$1');
  result = result.replace(/(<table[^>]*?)\s+cellpadding\s*=\s*"[^"]*"/gi, '$1');
  return result;
}

// ── Post-process DOCX: patch footer + page margins ───────────────────────────
async function patchDocx(buffer: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);

  // Replace auto-generated footer with custom PAGE/NUMPAGES footer
  if (zip.file('word/footer1.xml')) {
    zip.file('word/footer1.xml', FOOTER_XML);
  }

  // Inject correct A4 page margins (25mm top/bottom, 32mm left/right)
  const docFile = zip.file('word/document.xml');
  if (docFile) {
    let docXml = await docFile.async('text');
    const pgMarAttr =
      'w:top="1418" w:right="1814" w:bottom="1418" w:left="1814" w:header="709" w:footer="709" w:gutter="0"';
    if (/<w:pgMar\b/.test(docXml)) {
      docXml = docXml.replace(/<w:pgMar\b[^/]*\/>/g, `<w:pgMar ${pgMarAttr}/>`);
    } else {
      docXml = docXml.replace(/<\/w:sectPr>/, `<w:pgMar ${pgMarAttr}/></w:sectPr>`);
    }
    zip.file('word/document.xml', docXml);
  }

  const out = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  return Buffer.from(out);
}

const DOCX_OPTIONS = {
  orientation:        'portrait',
  margins:            { top: 1418, right: 1814, bottom: 1418, left: 1814 },
  font:               'Arial',
  fontSize:           24,
  complexScriptsFont: 'Arial',
  table:              { row: { cantSplit: true } },
  footer:             true,
  pageNumber:         true,
  decodeUnicode:      true,
};

/**
 * Reusable helper: converts an HTML string to a DOCX buffer using the same
 * pipeline as the /api/html-to-docx route (table normalisation, footer/margin
 * patching). Exposed so other routes (e.g. public liquidation docx download)
 * can reuse the conversion without going through the auth-protected endpoint.
 */
export async function convertHtmlToDocxBuffer(html: string): Promise<Buffer> {
  const normalisedHtml = normaliseTables(html);
  const rawBuffer      = await HTMLtoDOCX(normalisedHtml, null, DOCX_OPTIONS, '<p></p>');
  return patchDocx(rawBuffer);
}

router.post('/', async (req: express.Request, res: express.Response) => {
  const { html, filename } = req.body as { html?: string; filename?: string };

  if (!html || typeof html !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "html" field.' });
    return;
  }

  try {
    const docxBuffer = await convertHtmlToDocxBuffer(html);
    const outName    = filename || 'document.docx';

    res.set({
      'Content-Type':        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(outName)}"`,
      'Content-Length':      docxBuffer.length.toString(),
    });
    res.send(docxBuffer);

  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    console.error('[htmlToDocx] Conversion error:', detail);
    if (err instanceof Error && err.stack) console.error(err.stack);
    res.status(500).json({ error: 'DOCX conversion failed.', detail });
  }
});

export default router;
