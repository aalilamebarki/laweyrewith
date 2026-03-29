/**
 * POST /api/html-to-docx
 *
 * Accepts a raw HTML string, converts it to DOCX via html-to-docx (pure Node.js),
 * and streams the DOCX back to the client.
 *
 * Features:
 *  - A4 page with proper margins (25mm top/bottom, 32mm left/right)
 *  - Footer with page numbering in X/Y format (e.g. 1/1, 1/2)
 *
 * Request body (JSON):
 *   { "html": "<full html string>", "filename"?: "output.docx" }
 *
 * Response: application/vnd.openxmlformats-officedocument.wordprocessingml.document
 */
import express from 'express';
import { createRequire } from 'module';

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
<w:ftr xmlns:wpc="http://schemas.microsoft.com/office/word/2010/wordprocessingCanvas"
       xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"
       xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <w:p>
    <w:pPr>
      <w:jc w:val="center"/>
      <w:rPr>
        <w:sz w:val="18"/>
        <w:szCs w:val="18"/>
      </w:rPr>
    </w:pPr>
    <w:r>
      <w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
      <w:fldChar w:fldCharType="begin"/>
    </w:r>
    <w:r>
      <w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
      <w:instrText xml:space="preserve"> PAGE </w:instrText>
    </w:r>
    <w:r>
      <w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
      <w:fldChar w:fldCharType="end"/>
    </w:r>
    <w:r>
      <w:rPr><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
      <w:t xml:space="preserve">/</w:t>
    </w:r>
    <w:r>
      <w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
      <w:fldChar w:fldCharType="begin"/>
    </w:r>
    <w:r>
      <w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
      <w:instrText xml:space="preserve"> NUMPAGES </w:instrText>
    </w:r>
    <w:r>
      <w:rPr><w:noProof/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr>
      <w:fldChar w:fldCharType="end"/>
    </w:r>
  </w:p>
</w:ftr>`;

/**
 * Post-processes the DOCX buffer:
 *  1. Replaces the auto-generated footer with our custom PAGE/NUMPAGES footer.
 *  2. Injects proper A4 page margins into document.xml if missing.
 */
async function patchDocx(buffer: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);

  // ── Replace footer XML ───────────────────────────────────────────────────
  // html-to-docx names it footer1.xml
  if (zip.file('word/footer1.xml')) {
    zip.file('word/footer1.xml', FOOTER_XML);
  }

  // ── Inject page margins into sectPr of document.xml ─────────────────────
  // 1 inch = 1440 twips | 25mm ≈ 1418 | 32mm ≈ 1814
  const docFile = zip.file('word/document.xml');
  if (docFile) {
    let docXml = await docFile.async('text');
    // If there's already a pgMar, update it; otherwise inject before </sectPr>
    const pgMarAttr =
      'w:top="1418" w:right="1814" w:bottom="1418" w:left="1814" w:header="709" w:footer="709" w:gutter="0"';
    if (/<w:pgMar\b/.test(docXml)) {
      docXml = docXml.replace(/<w:pgMar\b[^/]*\/>/,
        `<w:pgMar ${pgMarAttr}/>`);
    } else {
      docXml = docXml.replace(/<\/w:sectPr>/,
        `<w:pgMar ${pgMarAttr}/></w:sectPr>`);
    }
    zip.file('word/document.xml', docXml);
  }

  const out = await zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
  return Buffer.from(out);
}

/** Strip colspan / rowspan to work around a html-to-docx parser bug. */
function stripTableSpans(html: string): string {
  return html
    .replace(/\s+colspan=["']?\d+["']?/gi, '')
    .replace(/\s+rowspan=["']?\d+["']?/gi, '');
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

router.post('/', async (req: express.Request, res: express.Response) => {
  const { html, filename } = req.body as { html?: string; filename?: string };

  if (!html || typeof html !== 'string') {
    res.status(400).json({ error: 'Missing or invalid "html" field.' });
    return;
  }

  try {
    let rawBuffer: Buffer;
    try {
      rawBuffer = await HTMLtoDOCX(html, null, DOCX_OPTIONS, '<p></p>');
    } catch (firstErr) {
      const msg = firstErr instanceof Error ? firstErr.message : String(firstErr);
      if (msg.includes('colSpan') || msg.includes('rowSpan') || msg.includes('Cannot read')) {
        // Fallback: strip colspan/rowspan and retry
        console.warn('[htmlToDocx] Retrying without colspan/rowspan after error:', msg);
        rawBuffer = await HTMLtoDOCX(stripTableSpans(html), null, DOCX_OPTIONS, '<p></p>');
      } else {
        throw firstErr;
      }
    }

    const docxBuffer = await patchDocx(rawBuffer);
    const outName    = filename || 'document.docx';

    res.set({
      'Content-Type':        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="${encodeURIComponent(outName)}"`,
      'Content-Length':      docxBuffer.length.toString(),
    });
    res.send(docxBuffer);

  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[htmlToDocx] Conversion error:', msg);
    res.status(500).json({ error: 'DOCX conversion failed.', detail: msg });
  }
});

export default router;
