/**
 * Receipt Generation — Exact same approach as memos/articles
 *
 * STRATEGY:
 * 1. Download the ACTUAL .docx template from Supabase storage
 * 2. Keep the template's header/footer intact (letterhead)
 * 3. Replace body with structured receipt XML (RTL table + bilingual text + QR)
 * 4. The result looks exactly like any other document from this template
 *
 * ARABIC TEXT: <w:pPr><w:bidi/><w:jc w:val="right"/></w:pPr> + <w:rtl/> in rPr
 * FRENCH TEXT: standard LTR, no bidi/rtl
 * TABLE: Two columns — value on right, label on left (natural Arabic reading order)
 */

import type JSZipType from 'jszip';
import type { InvoiceRecord } from '@/hooks/useInvoices';
import { numberToArabicWords, formatDateArabic, fmtMoney, formatDateFr } from './formatters';
import { escapeXml } from './docx-template-engine';
import { supabase } from '@/integrations/supabase/client';

const CITY_AR: Record<string, string> = {
  'rabat':'الرباط','sale':'سلا','salé':'سلا','casablanca':'الدار البيضاء',
  'dar el beida':'الدار البيضاء','fes':'فاس','fez':'فاس','fès':'فاس',
  'marrakech':'مراكش','marrakesh':'مراكش','tanger':'طنجة','tangier':'طنجة',
  'agadir':'أكادير','meknes':'مكناس','meknès':'مكناس','oujda':'وجدة',
  'kenitra':'القنيطرة','kénitra':'القنيطرة','tetouan':'تطوان','tétouan':'تطوان',
  'nador':'الناظور','khouribga':'خريبكة','beni mellal':'بني ملال',
  'settat':'سطات','safi':'آسفي','el jadida':'الجديدة','essaouira':'الصويرة',
  'errachidia':'الراشيدية','ouarzazate':'ورزازات','laayoune':'العيون',
  'dakhla':'الداخلة','guelmim':'كلميم','tiznit':'تيزنيت','taroudant':'تارودانت',
};
function cityAr(c: string): string { return CITY_AR[c.toLowerCase().trim()] || c; }

function numberToFrenchWords(n: number): string {
  const u = ['','un','deux','trois','quatre','cinq','six','sept','huit','neuf',
             'dix','onze','douze','treize','quatorze','quinze','seize',
             'dix-sept','dix-huit','dix-neuf'];
  if (n === 0) return 'zéro dirham';
  function b100(x: number): string {
    if (x < 20) return u[x];
    const d = Math.floor(x / 10), r = x % 10;
    if (d === 7) return 'soixante-' + u[10 + r];
    if (d === 8) return r === 0 ? 'quatre-vingts' : 'quatre-vingt-' + u[r];
    if (d === 9) return 'quatre-vingt-' + u[10 + r];
    const t = ['','','vingt','trente','quarante','cinquante','soixante'][d];
    return t + (r === 0 ? '' : (r === 1 && d < 8 ? '-et-un' : '-' + u[r]));
  }
  function b1000(x: number): string {
    const h = Math.floor(x / 100), r = x % 100;
    let s = '';
    if (h === 1) s = 'cent'; else if (h > 1) s = u[h] + ' cent' + (r === 0 ? 's' : '');
    return (s + (r > 0 ? (s ? ' ' : '') + b100(r) : '')).trim();
  }
  const M = Math.floor(n / 1_000_000), K = Math.floor((n % 1_000_000) / 1000), R = n % 1000;
  let out = '';
  if (M) out += (M === 1 ? 'un million' : b1000(M) + ' millions') + ' ';
  if (K) out += (K === 1 ? 'mille'      : b1000(K) + ' mille')    + ' ';
  if (R) out += b1000(R);
  const w = out.trim();
  return n <= 1 ? w + ' dirham' : w + ' dirhams';
}

// ─── Constants ────────────────────────────────────────────────────────────
const NAVY   = '1B3A5C';
const NAVY_L = '2C4E7E';
const GOLD   = 'B8943F';
const DARK   = '1A1A2E';
const GRAY   = '555555';
const LGRAY  = '888888';
const BORDER = 'CCCCCC';
const BG_ODD = 'F5F6FA';

// A4 minus standard margins in twips (1440 twips/inch, A4 width = 11906 twips, margins ~1134 each side)
const TBL_W = 9360;

// ─── Font extraction (same as docx-template-engine) ───────────────────────
interface Fonts { ar: string; fr: string; sz: string }

function extractFonts(docXml: string, stylesXml: string): Fonts {
  const cs = (docXml + stylesXml).match(/<w:rFonts[^>]*w:cs="([^"]+)"/)?.[1];
  const ascii = (docXml + stylesXml).match(/<w:rFonts[^>]*w:ascii="([^"]+)"/)?.[1];
  const szCs = (docXml + stylesXml).match(/<w:szCs\s+w:val="(\d+)"/)?.[1];
  return {
    ar: cs    || 'Traditional Arabic',
    fr: ascii || 'Calibri',
    sz: szCs  || '26',
  };
}

// ─── Paragraph XML builders ───────────────────────────────────────────────

function noBdrTbl() {
  return `<w:tblBorders>
    <w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>
    <w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>
  </w:tblBorders>`;
}

/** RTL Arabic paragraph */
function arP(text: string, f: Fonts, opts: {
  sz?: string; bold?: boolean; color?: string; align?: 'right'|'center'|'left';
  before?: string; after?: string; lineH?: string;
  borderRight?: boolean; indR?: string; indL?: string;
  shading?: string;
} = {}) {
  const sz = opts.sz || f.sz;
  const align = opts.align || 'right';
  const clr = opts.color ? `<w:color w:val="${opts.color}"/>` : '';
  const bld = opts.bold ? '<w:b/><w:bCs/>' : '';
  const before = opts.before || '0';
  const after  = opts.after  || '60';
  const line   = opts.lineH ? `<w:line w:val="${opts.lineH}" w:lineRule="auto"/>` : '';
  const bdr = opts.borderRight
    ? `<w:pBdr><w:right w:val="single" w:sz="12" w:space="4" w:color="${GOLD}"/></w:pBdr>`
    : '';
  const ind = (opts.indR || opts.indL)
    ? `<w:ind w:right="${opts.indR||'0'}" w:left="${opts.indL||'0'}"/>`
    : '';
  const shd = opts.shading
    ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.shading}"/>`
    : '';
  return `<w:p>
    <w:pPr>
      <w:bidi/>
      <w:jc w:val="${align}"/>
      <w:spacing w:before="${before}" w:after="${after}"${line ? ' ' + line.slice(3,-3) : ''}/>
      ${bdr}${ind}${shd}
    </w:pPr>
    <w:r>
      <w:rPr>
        <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
        <w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>
        ${bld}${clr}
        <w:rtl/>
      </w:rPr>
      <w:t xml:space="preserve">${escapeXml(text)}</w:t>
    </w:r>
  </w:p>`;
}

/** LTR French paragraph */
function frP(text: string, f: Fonts, opts: {
  sz?: string; bold?: boolean; color?: string; align?: 'left'|'center'|'right';
  before?: string; after?: string; italic?: boolean;
} = {}) {
  const sz = opts.sz || String(Math.max(18, parseInt(f.sz) - 4));
  const align = opts.align || 'left';
  const clr = opts.color ? `<w:color w:val="${opts.color}"/>` : '';
  const bld = opts.bold ? '<w:b/><w:bCs/>' : '';
  const itl = opts.italic ? '<w:i/><w:iCs/>' : '';
  return `<w:p>
    <w:pPr>
      <w:jc w:val="${align}"/>
      <w:spacing w:before="${opts.before||'0'}" w:after="${opts.after||'40'}"/>
    </w:pPr>
    <w:r>
      <w:rPr>
        <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.ar}"/>
        <w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>
        ${bld}${itl}${clr}
      </w:rPr>
      <w:t xml:space="preserve">${escapeXml(text)}</w:t>
    </w:r>
  </w:p>`;
}

function emptyP(before = '120', after = '0') {
  return `<w:p><w:pPr><w:spacing w:before="${before}" w:after="${after}"/></w:pPr></w:p>`;
}

// ─── Info table (client / case info) ─────────────────────────────────────

function infoTable(rows: {ar: string; fr: string; val: string}[], f: Fonts): string {
  if (rows.length === 0) return '';
  const szSm = String(Math.max(18, parseInt(f.sz) - 6));

  const rowsXml = rows.map((row, i) => {
    const bg = i % 2 === 0 ? BG_ODD : 'FFFFFF';
    const tcBdrRow = `<w:tcBorders>
      <w:bottom w:val="single" w:sz="4" w:space="0" w:color="${BORDER}"/>
    </w:tcBorders>`;
    const tcBdrRowGold = `<w:tcBorders>
      <w:right w:val="single" w:sz="16" w:space="0" w:color="${GOLD}"/>
      <w:bottom w:val="single" w:sz="4" w:space="0" w:color="${BORDER}"/>
    </w:tcBorders>`;

    // Right cell: value (72%)
    const valCell = `<w:tc>
      <w:tcPr>
        <w:tcW w:w="${Math.round(TBL_W * 0.72)}" w:type="dxa"/>
        <w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>
        ${tcBdrRowGold}
        <w:vAlign w:val="center"/>
        <w:tcMar><w:top w:w="40" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar>
      </w:tcPr>
      <w:p><w:pPr><w:bidi/><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
        <w:r><w:rPr>
          <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
          <w:sz w:val="${f.sz}"/><w:szCs w:val="${f.sz}"/>
          <w:b/><w:bCs/><w:color w:val="${DARK}"/><w:rtl/>
        </w:rPr><w:t xml:space="preserve">${escapeXml(row.val)}</w:t></w:r>
      </w:p>
    </w:tc>`;

    // Left cell: label (28%)
    const lblCell = `<w:tc>
      <w:tcPr>
        <w:tcW w:w="${Math.round(TBL_W * 0.28)}" w:type="dxa"/>
        <w:shd w:val="clear" w:color="auto" w:fill="${bg}"/>
        ${tcBdrRow}
        <w:vAlign w:val="center"/>
        <w:tcMar><w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tcMar>
      </w:tcPr>
      <w:p><w:pPr><w:bidi/><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
        <w:r><w:rPr>
          <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
          <w:sz w:val="${f.sz}"/><w:szCs w:val="${f.sz}"/>
          <w:b/><w:bCs/><w:color w:val="${NAVY}"/><w:rtl/>
        </w:rPr><w:t xml:space="preserve">${escapeXml(row.ar)}</w:t></w:r>
      </w:p>
      <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
        <w:r><w:rPr>
          <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
          <w:sz w:val="${szSm}"/><w:szCs w:val="${szSm}"/>
          <w:color w:val="${LGRAY}"/>
        </w:rPr><w:t xml:space="preserve">${escapeXml(row.fr)}</w:t></w:r>
      </w:p>
    </w:tc>`;

    return `<w:tr>${valCell}${lblCell}</w:tr>`;
  }).join('\n');

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${TBL_W}" w:type="dxa"/>
      <w:tblBorders>
        <w:top w:val="none"/><w:left w:val="none"/><w:bottom w:val="none"/><w:right w:val="none"/>
        <w:insideH w:val="single" w:sz="2" w:space="0" w:color="${BORDER}"/>
        <w:insideV w:val="none"/>
      </w:tblBorders>
      <w:tblLayout w:type="fixed"/>
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="${Math.round(TBL_W * 0.72)}"/>
      <w:gridCol w:w="${Math.round(TBL_W * 0.28)}"/>
    </w:tblGrid>
    ${rowsXml}
  </w:tbl>`;
}

// ─── Amount table ─────────────────────────────────────────────────────────

function amountTable(amtFmt: string, f: Fonts): string {
  const szXl = String(parseInt(f.sz) + 16);
  const szSm = String(Math.max(18, parseInt(f.sz) - 4));

  const valCell = `<w:tc>
    <w:tcPr>
      <w:tcW w:w="${Math.round(TBL_W * 0.6)}" w:type="dxa"/>
      <w:shd w:val="clear" w:color="auto" w:fill="${NAVY_L}"/>
      ${noBdrTbl().replace(/<w:tblBorders>/,'<w:tcBorders>').replace(/<\/w:tblBorders>/,'</w:tcBorders>')}
      <w:vAlign w:val="center"/>
      <w:tcMar><w:top w:w="60" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar>
    </w:tcPr>
    <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
        <w:sz w:val="${szXl}"/><w:szCs w:val="${szXl}"/>
        <w:b/><w:bCs/><w:color w:val="FFFFFF"/>
      </w:rPr><w:t xml:space="preserve">${escapeXml(amtFmt)} MAD</w:t></w:r>
    </w:p>
  </w:tc>`;

  const lblCell = `<w:tc>
    <w:tcPr>
      <w:tcW w:w="${Math.round(TBL_W * 0.4)}" w:type="dxa"/>
      <w:shd w:val="clear" w:color="auto" w:fill="${NAVY}"/>
      ${noBdrTbl().replace(/<w:tblBorders>/,'<w:tcBorders>').replace(/<\/w:tblBorders>/,'</w:tcBorders>')}
      <w:vAlign w:val="center"/>
      <w:tcMar><w:top w:w="60" w:type="dxa"/><w:left w:w="120" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="120" w:type="dxa"/></w:tcMar>
    </w:tcPr>
    <w:p><w:pPr><w:bidi/><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
        <w:sz w:val="${f.sz}"/><w:szCs w:val="${f.sz}"/>
        <w:b/><w:bCs/><w:color w:val="${GOLD}"/><w:rtl/>
      </w:rPr><w:t>المبلغ المستلم</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
        <w:sz w:val="${szSm}"/><w:szCs w:val="${szSm}"/>
        <w:color w:val="AAAAAA"/>
      </w:rPr><w:t>Montant reçu</w:t></w:r>
    </w:p>
  </w:tc>`;

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${TBL_W}" w:type="dxa"/>
      ${noBdrTbl()}
      <w:tblLayout w:type="fixed"/>
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="${Math.round(TBL_W * 0.6)}"/>
      <w:gridCol w:w="${Math.round(TBL_W * 0.4)}"/>
    </w:tblGrid>
    <w:tr>${valCell}${lblCell}</w:tr>
  </w:tbl>`;
}

// ─── QR code image in Word XML ────────────────────────────────────────────

async function addQrToZip(
  zip: JSZipType,
  url: string,
  relId: string,
): Promise<string> {
  const QRCode = (await import('qrcode')).default;
  const dataUrl: string = await QRCode.toDataURL(url, {
    width: 250, margin: 1, errorCorrectionLevel: 'M',
    color: { dark: '#1B3A5C', light: '#FFFFFF' },
  });
  const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  zip.file('word/media/receipt_qr.png', bytes);

  // 2 cm × 2 cm in EMU
  const emu = '720000';
  return `<w:p>
    <w:pPr><w:jc w:val="center"/><w:spacing w:before="60" w:after="0"/></w:pPr>
    <w:r>
      <w:rPr><w:noProof/></w:rPr>
      <w:drawing>
        <wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0">
          <wp:extent cx="${emu}" cy="${emu}"/>
          <wp:effectExtent l="0" t="0" r="0" b="0"/>
          <wp:docPr id="1001" name="QR Vérification"/>
          <wp:cNvGraphicFramePr>
            <a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>
          </wp:cNvGraphicFramePr>
          <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
            <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
                <pic:nvPicPr>
                  <pic:cNvPr id="0" name="QR"/>
                  <pic:cNvPicPr><a:picLocks noChangeAspect="1" noChangeArrowheads="1"/></pic:cNvPicPr>
                </pic:nvPicPr>
                <pic:blipFill>
                  <a:blip r:embed="${relId}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"/>
                  <a:stretch><a:fillRect/></a:stretch>
                </pic:blipFill>
                <pic:spPr bwMode="auto">
                  <a:xfrm><a:off x="0" y="0"/><a:ext cx="${emu}" cy="${emu}"/></a:xfrm>
                  <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
                  <a:noFill/>
                </pic:spPr>
              </pic:pic>
            </a:graphicData>
          </a:graphic>
        </wp:inline>
      </w:drawing>
    </w:r>
  </w:p>`;
}

function addImageRel(relsXml: string, relId: string, filename: string): string {
  const newRel = `<Relationship Id="${relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${filename}"/>`;
  if (relsXml.includes('</Relationships>')) {
    return relsXml.replace('</Relationships>', `${newRel}\n</Relationships>`);
  }
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${newRel}</Relationships>`;
}

// ─── Main export ──────────────────────────────────────────────────────────

export async function generateReceiptFromTemplate(
  invoice: InvoiceRecord,
  overrideLh?: InvoiceRecord['letterheads'],
): Promise<Blob> {
  const lh = overrideLh !== undefined ? overrideLh : invoice.letterheads;

  if (!lh?.template_path) {
    throw new Error(
      'لا يوجد قالب Word مرفوع لهذه الرأسية. يرجى رفع قالب .docx أولاً من صفحة الرأسيات.',
    );
  }

  // 1. Download the actual template
  const { data: tplBlob, error: tplErr } = await supabase.storage
    .from('letterhead-templates')
    .download(lh.template_path);
  if (tplErr || !tplBlob) {
    throw new Error(`فشل تحميل قالب الرأسية: ${tplErr?.message || 'خطأ غير معروف'}`);
  }

  // 2. Load the template as JSZip
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(tplBlob);

  let docXml   = await zip.file('word/document.xml')?.async('string') ?? '';
  const stylesXml = await zip.file('word/styles.xml')?.async('string') ?? '';
  if (!docXml) throw new Error('ملف القالب غير صالح');

  // 3. Extract font info from template
  const f = extractFonts(docXml, stylesXml);

  // 4. Extract sectPr (page margins, header/footer refs) — MUST be preserved
  const sectPrMatch = docXml.match(/<w:sectPr[\s\S]*?<\/w:sectPr>/);
  const sectPr = sectPrMatch ? sectPrMatch[0] : '';

  // 5. Build data
  const lawyerName   = lh.lawyer_name || 'المحامي';
  const barAr        = lh.bar_name_ar || '';
  const lawyerFr     = lh.name_fr || lawyerName;
  const clientName = invoice.clients?.full_name || 'غير محدد';
  const clientNameFr = invoice.clients?.full_name_fr || clientName;
  const city       = lh.city || 'الرباط';
  const cityInAr   = cityAr(city);
  const amount     = Number(invoice.amount);
  const amtFmt     = fmtMoney(amount);
  const tafkeet    = numberToArabicWords(amount);
  const tafkeetFr  = numberToFrenchWords(amount);
  const date       = formatDateArabic(invoice.created_at, { year: 'numeric', month: 'long', day: 'numeric' });
  const frDate     = formatDateFr(invoice.created_at);
  const uuid       = invoice.signature_uuid;
  const origin     = typeof window !== 'undefined' ? window.location.origin : 'https://app.local';
  const verifyUrl  = `${origin}/verify/${uuid}`;

  // 6. QR code
  const QR_REL_ID = 'rIdReceiptQR';
  const qrPara = await addQrToZip(zip, verifyUrl, QR_REL_ID);
  const relsPath = 'word/_rels/document.xml.rels';
  const relsXml  = await zip.file(relsPath)?.async('string') ?? '';
  zip.file(relsPath, addImageRel(relsXml, QR_REL_ID, 'receipt_qr.png'));

  // 7. Build info rows
  const infoRows: {ar: string; fr: string; val: string}[] = [];
  if (invoice.clients?.full_name)
    infoRows.push({ ar: 'الموكِّل', fr: 'Client', val: invoice.clients.full_name });
  if (invoice.clients?.cin)
    infoRows.push({ ar: 'بطاقة التعريف', fr: 'CIN', val: invoice.clients.cin });
  if (invoice.cases?.case_number)
    infoRows.push({ ar: 'رقم الملف', fr: 'N° Dossier', val: invoice.cases.case_number });
  if (invoice.cases?.title)
    infoRows.push({ ar: 'موضوع الملف', fr: 'Objet', val: invoice.cases.title });
  if (invoice.cases?.case_type)
    infoRows.push({ ar: 'طبيعة القضية', fr: 'Nature', val: invoice.cases.case_type });

  // Payment labels
  const PAY: Record<string, {ar: string; fr: string}> = {
    cash:     { ar: 'نقداً',       fr: 'Espèces' },
    check:    { ar: 'شيك',         fr: 'Chèque' },
    transfer: { ar: 'تحويل بنكي', fr: 'Virement bancaire' },
    card:     { ar: 'بطاقة بنكية', fr: 'Carte bancaire' },
  };
  const pay = PAY[invoice.payment_method || 'cash'] || { ar: invoice.payment_method || '', fr: invoice.payment_method || '' };

  const barAr2  = barAr ? `بهيئة المحامين ب${barAr}` : '';
  const legalAr = `يشهد الأستاذ ${lawyerName} المحامي ${barAr2} بأنه استلم من السيد(ة) ${clientName} مبلغاً قدره ${amtFmt} درهماً مغربياً (${tafkeet})، ويُعتبر هذا الوصل مخالصاً نهائياً لهذا المبلغ.`.replace(/\s+/g,' ').trim();
  const legalFr = `Maître ${lawyerFr || lawyerName}${city ? `, Avocat au Barreau de ${city}` : ''}, certifie avoir reçu de M./Mme ${clientNameFr} la somme de ${amtFmt} dirhams marocains (${tafkeetFr}). Le présent reçu vaut quittance définitive dudit montant.`.replace(/\s+/g,' ').trim();

  const szLg = String(parseInt(f.sz) + 12);
  const szSm = String(Math.max(18, parseInt(f.sz) - 4));
  const szXs = '14';

  // ─── Signature + QR side-by-side table (right: signature, left: QR) ────
  // Right cell (55%): date + "التوقيع والختم / Signature et cachet" header
  const SIG_W = Math.round(TBL_W * 0.55);
  const QR_W  = Math.round(TBL_W * 0.45);
  const sigCell = `<w:tc>
    <w:tcPr>
      <w:tcW w:w="${SIG_W}" w:type="dxa"/>
      ${noBdrTbl().replace(/<w:tblBorders>/,'<w:tcBorders>').replace(/<\/w:tblBorders>/,'</w:tcBorders>')}
      <w:vAlign w:val="top"/>
      <w:tcMar><w:top w:w="0" w:type="dxa"/><w:left w:w="0" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="200" w:type="dxa"/></w:tcMar>
    </w:tcPr>
    <w:p><w:pPr><w:bidi/><w:jc w:val="right"/><w:spacing w:before="0" w:after="80"/></w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
        <w:sz w:val="${szSm}"/><w:szCs w:val="${szSm}"/>
        <w:color w:val="${GRAY}"/><w:rtl/>
      </w:rPr><w:t xml:space="preserve">حُرِّر ب${escapeXml(city)}  في  ${escapeXml(date)}</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:jc w:val="left"/><w:spacing w:before="0" w:after="80"/></w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
        <w:sz w:val="${szSm}"/><w:szCs w:val="${szSm}"/>
        <w:color w:val="${LGRAY}"/>
      </w:rPr><w:t xml:space="preserve">Fait à ${escapeXml(city)} le ${escapeXml(frDate || date)}</w:t></w:r>
    </w:p>
    <w:p>
      <w:pPr><w:bidi/><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/>
        <w:pBdr><w:top w:val="single" w:sz="4" w:space="1" w:color="${BORDER}"/></w:pBdr>
      </w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
        <w:sz w:val="${f.sz}"/><w:szCs w:val="${f.sz}"/>
        <w:b/><w:bCs/><w:color w:val="${NAVY}"/><w:rtl/>
      </w:rPr><w:t xml:space="preserve">التوقيع والختم</w:t></w:r>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
        <w:sz w:val="${f.sz}"/><w:szCs w:val="${f.sz}"/>
        <w:color w:val="${LGRAY}"/>
      </w:rPr><w:t xml:space="preserve">  /  Signature et cachet</w:t></w:r>
    </w:p>
  </w:tc>`;

  // Left cell (45%): QR code + scan hint
  const qrCell = `<w:tc>
    <w:tcPr>
      <w:tcW w:w="${QR_W}" w:type="dxa"/>
      ${noBdrTbl().replace(/<w:tblBorders>/,'<w:tcBorders>').replace(/<\/w:tblBorders>/,'</w:tcBorders>')}
      <w:vAlign w:val="center"/>
      <w:tcMar><w:top w:w="0" w:type="dxa"/><w:left w:w="200" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="0" w:type="dxa"/></w:tcMar>
    </w:tcPr>
    ${qrPara}
    <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="40" w:after="0"/></w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
        <w:sz w:val="${szXs}"/><w:szCs w:val="${szXs}"/>
        <w:color w:val="${LGRAY}"/><w:i/><w:iCs/>
      </w:rPr><w:t>Scan pour vérifier / امسح للتحقق</w:t></w:r>
    </w:p>
    <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
        <w:sz w:val="${szXs}"/><w:szCs w:val="${szXs}"/>
        <w:color w:val="${LGRAY}"/>
      </w:rPr><w:t xml:space="preserve">ID: ${escapeXml(uuid || '')}</w:t></w:r>
    </w:p>
  </w:tc>`;

  const sigQrTable = `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${TBL_W}" w:type="dxa"/>
      ${noBdrTbl()}
      <w:tblLayout w:type="fixed"/>
    </w:tblPr>
    <w:tblGrid>
      <w:gridCol w:w="${QR_W}"/>
      <w:gridCol w:w="${SIG_W}"/>
    </w:tblGrid>
    <w:tr>${qrCell}${sigCell}</w:tr>
  </w:tbl>`;

  const szLegal = String(Math.max(18, parseInt(f.sz) - 8));  // compact legal size

  // 8. Assemble body XML  (compact — all on one page)
  const body = [
    emptyP('40'),

    // ── Title ──
    arP('وصل أداء', f, { sz: szLg, bold: true, color: NAVY, align: 'center', after: '0' }),
    frP('Reçu de paiement', f, { sz: String(parseInt(szLg) - 8), color: LGRAY, align: 'center', after: '20' }),

    // ── Invoice number badge ──
    `<w:p>
      <w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/>
        <w:pBdr>
          <w:top    w:val="single" w:sz="4" w:space="1" w:color="${BORDER}"/>
          <w:bottom w:val="single" w:sz="4" w:space="1" w:color="${BORDER}"/>
        </w:pBdr>
      </w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
        <w:sz w:val="${szSm}"/><w:szCs w:val="${szSm}"/>
        <w:b/><w:bCs/><w:color w:val="${NAVY}"/>
      </w:rPr><w:t xml:space="preserve">  ${escapeXml(invoice.invoice_number)}  </w:t></w:r>
    </w:p>`,

    // ── Date row (Arabic right / French left) ──
    `<w:tbl>
      <w:tblPr>
        <w:tblW w:w="${TBL_W}" w:type="dxa"/>
        ${noBdrTbl()}
        <w:tblLayout w:type="fixed"/>
      </w:tblPr>
      <w:tblGrid>
        <w:gridCol w:w="${Math.round(TBL_W * 0.5)}"/>
        <w:gridCol w:w="${Math.round(TBL_W * 0.5)}"/>
      </w:tblGrid>
      <w:tr>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="${Math.round(TBL_W * 0.5)}" w:type="dxa"/>
            ${noBdrTbl().replace(/<w:tblBorders>/,'<w:tcBorders>').replace(/<\/w:tblBorders>/,'</w:tcBorders>')}
          </w:tcPr>
          <w:p><w:pPr><w:bidi/><w:jc w:val="right"/><w:spacing w:before="0" w:after="0"/></w:pPr>
            <w:r><w:rPr>
              <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
              <w:sz w:val="${szSm}"/><w:szCs w:val="${szSm}"/>
              <w:color w:val="${LGRAY}"/><w:rtl/>
            </w:rPr><w:t xml:space="preserve">${escapeXml(cityInAr)}، ${escapeXml(date)}</w:t></w:r>
          </w:p>
        </w:tc>
        <w:tc>
          <w:tcPr>
            <w:tcW w:w="${Math.round(TBL_W * 0.5)}" w:type="dxa"/>
            ${noBdrTbl().replace(/<w:tblBorders>/,'<w:tcBorders>').replace(/<\/w:tblBorders>/,'</w:tcBorders>')}
          </w:tcPr>
          <w:p><w:pPr><w:jc w:val="left"/><w:spacing w:before="0" w:after="0"/></w:pPr>
            <w:r><w:rPr>
              <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
              <w:sz w:val="${szSm}"/><w:szCs w:val="${szSm}"/>
              <w:color w:val="${LGRAY}"/>
            </w:rPr><w:t xml:space="preserve">${escapeXml(city)}, ${escapeXml(frDate || '')}</w:t></w:r>
          </w:p>
        </w:tc>
      </w:tr>
    </w:tbl>`,

    emptyP('40'),

    // ── Info table ──
    infoTable(infoRows, f),
    emptyP('40'),

    // ── Amount table ──
    amountTable(amtFmt, f),
    emptyP('20'),

    // Amount in words
    arP(`المبلغ بالحروف: ${tafkeet} درهم، لا غير.`, f, { sz: szLegal, color: GRAY, align: 'center', after: '20' }),

    // ── Payment method ──
    `<w:p>
      <w:pPr><w:bidi/><w:jc w:val="right"/><w:spacing w:before="0" w:after="10"/></w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
        <w:sz w:val="${szLegal}"/><w:szCs w:val="${szLegal}"/>
        <w:b/><w:bCs/><w:color w:val="${NAVY}"/><w:rtl/>
      </w:rPr><w:t xml:space="preserve">طريقة الأداء:  </w:t></w:r>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
        <w:sz w:val="${szLegal}"/><w:szCs w:val="${szLegal}"/>
        <w:color w:val="${DARK}"/><w:rtl/>
      </w:rPr><w:t xml:space="preserve">${escapeXml(pay.ar)}</w:t></w:r>
    </w:p>`,
    frP(`Mode de paiement : ${pay.fr}`, f, { sz: szLegal, color: LGRAY, after: '20' }),

    // ── Description (optional) ──
    ...(invoice.description ? [
      arP(`ملاحظات: ${invoice.description}`, f, { sz: szLegal, color: GRAY, borderRight: true, indR: '80', indL: '80', after: '20' }),
    ] : []),

    // ── Divider: bottom border on this paragraph, then legal statement below ──
    `<w:p>
      <w:pPr>
        <w:spacing w:before="20" w:after="20"/>
        <w:pBdr>
          <w:bottom w:val="single" w:sz="6" w:space="4" w:color="${GOLD}"/>
        </w:pBdr>
      </w:pPr>
    </w:p>`,

    // ── Legal statement (Arabic) ──
    `<w:p>
      <w:pPr>
        <w:bidi/>
        <w:jc w:val="right"/>
        <w:spacing w:before="0" w:after="60"/>
        <w:pBdr>
          <w:right w:val="single" w:sz="12" w:space="4" w:color="${GOLD}"/>
        </w:pBdr>
        <w:ind w:right="120" w:left="120"/>
        <w:shd w:val="clear" w:color="auto" w:fill="${BG_ODD}"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:rFonts w:ascii="${f.ar}" w:hAnsi="${f.ar}" w:cs="${f.ar}"/>
          <w:sz w:val="${szXs}"/><w:szCs w:val="${szXs}"/>
          <w:color w:val="${DARK}"/>
          <w:rtl/>
        </w:rPr>
        <w:t xml:space="preserve">${escapeXml(legalAr)}</w:t>
      </w:r>
    </w:p>`,

    // ── Legal statement (French) ──
    `<w:p>
      <w:pPr>
        <w:jc w:val="left"/>
        <w:spacing w:before="0" w:after="20"/>
        <w:pBdr>
          <w:left w:val="single" w:sz="12" w:space="4" w:color="${GOLD}"/>
        </w:pBdr>
        <w:ind w:right="120" w:left="120"/>
      </w:pPr>
      <w:r>
        <w:rPr>
          <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.fr}"/>
          <w:sz w:val="${szXs}"/><w:szCs w:val="${szXs}"/>
          <w:color w:val="${DARK}"/>
        </w:rPr>
        <w:t xml:space="preserve">${escapeXml(legalFr)}</w:t>
      </w:r>
    </w:p>`,

    emptyP('40'),

    // ── QR (left) + Signature (right) — side by side ──
    sigQrTable,

    emptyP('40'),

    // ── Footer note ──
    `<w:p>
      <w:pPr><w:jc w:val="center"/><w:spacing w:before="20" w:after="0"/>
        <w:pBdr><w:top w:val="single" w:sz="2" w:space="1" w:color="${BORDER}"/></w:pBdr>
      </w:pPr>
      <w:r><w:rPr>
        <w:rFonts w:ascii="${f.fr}" w:hAnsi="${f.fr}" w:cs="${f.ar}"/>
        <w:sz w:val="14"/><w:szCs w:val="14"/>
        <w:color w:val="${LGRAY}"/>
      </w:rPr><w:t>وثيقة صادرة إلكترونياً — Document généré électroniquement</w:t></w:r>
    </w:p>`,

  ].filter(Boolean).join('\n');

  // 9. Replace the entire document body (keep header/footer via sectPr)
  docXml = docXml.replace(
    /<w:body>[\s\S]*<\/w:body>/,
    `<w:body>${body}${sectPr}</w:body>`,
  );

  zip.file('word/document.xml', docXml);

  // 10. Append page-number paragraph to whichever footer file is referenced
  const PAGE_NUM_PARA = `<w:p>
    <w:pPr><w:jc w:val="center"/></w:pPr>
    <w:r><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/><w:color w:val="999999"/></w:rPr>
      <w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/><w:color w:val="999999"/></w:rPr>
      <w:instrText> PAGE </w:instrText></w:r>
    <w:r><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/><w:color w:val="999999"/></w:rPr>
      <w:fldChar w:fldCharType="end"/></w:r>
    <w:r><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/><w:color w:val="999999"/></w:rPr>
      <w:t xml:space="preserve"> / </w:t></w:r>
    <w:r><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/><w:color w:val="999999"/></w:rPr>
      <w:fldChar w:fldCharType="begin"/></w:r>
    <w:r><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/><w:color w:val="999999"/></w:rPr>
      <w:instrText> NUMPAGES </w:instrText></w:r>
    <w:r><w:rPr><w:sz w:val="16"/><w:szCs w:val="16"/><w:color w:val="999999"/></w:rPr>
      <w:fldChar w:fldCharType="end"/></w:r>
  </w:p>`;

  const footerFiles = Object.keys(zip.files).filter(f => /^word\/footer\d*\.xml$/i.test(f));
  if (footerFiles.length > 0) {
    for (const fPath of footerFiles) {
      let fXml = await zip.file(fPath)?.async('string') ?? '';
      if (fXml) {
        fXml = fXml.replace('</w:ftr>', `${PAGE_NUM_PARA}\n</w:ftr>`);
        zip.file(fPath, fXml);
      }
    }
  } else {
    zip.file('word/footer1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
${PAGE_NUM_PARA}
</w:ftr>`);
  }

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
