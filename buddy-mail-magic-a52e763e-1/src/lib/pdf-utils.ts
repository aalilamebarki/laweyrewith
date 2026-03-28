import type jsPDF from 'jspdf';

/* ══════════════════════════════════════════════
   SHARED PDF UTILITIES — Moroccan Professional
   Design: Bilingual header, navy & gold accents
   Fonts: Amiri (titles) + IBM Plex Sans Arabic (body)
   A4 Print-optimized: 20mm margins, proper page breaks
   ══════════════════════════════════════════════ */

export type RGB = [number, number, number];

/* ── Design Tokens ── */
export const NAVY: RGB     = [26, 42, 68];        // #1a2a44
export const GOLD: RGB     = [197, 160, 89];       // #c5a059
export const GOLD_LIGHT: RGB = [225, 205, 150];    // lighter gold for subtle accents
export const TEXT: RGB      = [30, 30, 30];
export const TEXT2: RGB     = [100, 100, 100];
export const TEXT3: RGB     = [150, 150, 150];
export const BORDER: RGB    = [210, 210, 210];
export const BG: RGB        = [250, 250, 252];
export const BG_ALT: RGB    = [245, 245, 248];
export const WHITE: RGB     = [255, 255, 255];

/* ── Font loader with cache ── */
const fontCache: Record<string, string> = {};

export const loadFont = async (path: string): Promise<string> => {
  if (fontCache[path]) return fontCache[path];
  const res = await fetch(path);
  const buf = await res.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  fontCache[path] = btoa(bin);
  return fontCache[path];
};

/* ── Register both fonts on a jsPDF doc ── */
export const registerFonts = async (doc: jsPDF) => {
  const [plexB64, plexBoldB64, amiriB64] = await Promise.all([
    loadFont('/fonts/IBMPlexSansArabic-Regular.ttf'),
    loadFont('/fonts/IBMPlexSansArabic-Bold.ttf'),
    loadFont('/fonts/Amiri-Regular.ttf'),
  ]);
  doc.addFileToVFS('IBMPlex.ttf', plexB64);
  doc.addFont('IBMPlex.ttf', 'IBMPlex', 'normal');
  doc.addFileToVFS('IBMPlexBold.ttf', plexBoldB64);
  doc.addFont('IBMPlexBold.ttf', 'IBMPlex', 'bold');
  doc.addFileToVFS('Amiri.ttf', amiriB64);
  doc.addFont('Amiri.ttf', 'Amiri', 'normal');
};

/* ── Number formatting (Moroccan) ── */
export const fmt = (n: number) =>
  n.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ── Horizontal line ── */
export const hline = (doc: jsPDF, y: number, x1: number, x2: number, color: RGB = BORDER, w = 0.3) => {
  doc.setDrawColor(...color);
  doc.setLineWidth(w);
  doc.line(x1, y, x2, y);
};

/* ── Gradient-like horizontal line (multi-segment) ── */
export const gradientLine = (doc: jsPDF, y: number, x1: number, x2: number, color: RGB = GOLD, w = 0.4) => {
  const mid = (x1 + x2) / 2;
  const totalW = x2 - x1;
  // Center segment — full opacity
  doc.setDrawColor(...color);
  doc.setLineWidth(w);
  doc.line(mid - totalW * 0.3, y, mid + totalW * 0.3, y);
  // Fade segments
  doc.setLineWidth(w * 0.5);
  doc.line(x1, y, mid - totalW * 0.3, y);
  doc.line(mid + totalW * 0.3, y, x2, y);
};

/* ── Dotted rectangle (for signature area) ── */
export const drawDottedRect = (doc: jsPDF, x: number, y: number, w: number, h: number) => {
  doc.setDrawColor(...BORDER);
  doc.setLineWidth(0.3);
  const gap = 2.5, dash = 1.2;
  for (let dx = x; dx < x + w; dx += gap) {
    doc.line(dx, y, Math.min(dx + dash, x + w), y);
    doc.line(dx, y + h, Math.min(dx + dash, x + w), y + h);
  }
  for (let dy = y; dy < y + h; dy += gap) {
    doc.line(x, dy, x, Math.min(dy + dash, y + h));
    doc.line(x + w, dy, x + w, Math.min(dy + dash, y + h));
  }
};

/* ── Tafkeet — Arabic number-to-words ── */
export const numberToArabicWords = (num: number): string => {
  if (num === 0) return 'صفر درهم';
  const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
  const teens = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
  const parts: string[] = [];
  const mil = Math.floor(num / 1000000), th = Math.floor((num % 1000000) / 1000), rem = Math.floor(num % 1000);
  if (mil > 0) { if (mil === 1) parts.push('مليون'); else if (mil === 2) parts.push('مليونان'); else parts.push(`${ones[mil]} ملايين`); }
  if (th > 0) {
    if (th === 1) parts.push('ألف'); else if (th === 2) parts.push('ألفان');
    else if (th >= 3 && th <= 10) parts.push(`${ones[th]} آلاف`);
    else {
      const tH = Math.floor(th / 100), tR = th % 100, tP: string[] = [];
      if (tH > 0) tP.push(hundreds[tH]);
      if (tR >= 10 && tR < 20) tP.push(teens[tR - 10]);
      else { const tO = tR % 10, tT = Math.floor(tR / 10); if (tO > 0) tP.push(ones[tO]); if (tT > 0) tP.push(tens[tT]); }
      parts.push(tP.join(' و') + ' ألف');
    }
  }
  if (rem > 0) {
    const rH = Math.floor(rem / 100), rR = rem % 100;
    if (rH > 0) parts.push(hundreds[rH]);
    if (rR >= 10 && rR < 20) parts.push(teens[rR - 10]);
    else {
      const rO = rR % 10, rT = Math.floor(rR / 10);
      if (rO > 0 && rT > 0) parts.push(`${ones[rO]} و${tens[rT]}`);
      else if (rO > 0) parts.push(ones[rO]);
      else if (rT > 0) parts.push(tens[rT]);
    }
  }
  return `فقط ${parts.join(' و')} درهم مغربي لا غير.`;
};

/* ── Page constants — A4 optimized ── */
export const PW = 210;                    // A4 width in mm
export const PH = 297;                    // A4 height in mm
export const MARGIN = 20;                 // 20mm — standard print-safe margin
export const RX = PW - MARGIN;            // Right edge of content area
export const CW = PW - MARGIN * 2;        // Content width (170mm)
export const CX = PW / 2;                 // Center X

/* ── Safe zones ── */
const FRAME_OUTER = 10;                   // Outer frame inset
export const FRAME_INNER = 12;            // Inner frame inset
const FOOTER_Y = 284;                     // Footer text Y position
const MAX_CONTENT_Y = 272;                // Max Y before forced page break

/* ── Letterhead info type ── */
export interface LetterheadInfo {
  lawyerName: string;
  nameFr?: string;
  titleAr?: string;
  titleFr?: string;
  barNameAr?: string;
  barNameFr?: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
}

/* ── Draw double-line frame on page ── */
export const drawPageFrame = (doc: jsPDF) => {
  // Outer frame — navy
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.6);
  doc.rect(FRAME_OUTER, FRAME_OUTER, PW - FRAME_OUTER * 2, PH - FRAME_OUTER * 2);
  // Inner frame — gold, thinner
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.25);
  doc.rect(FRAME_INNER, FRAME_INNER, PW - FRAME_INNER * 2, PH - FRAME_INNER * 2);
};

/* ── Draw gold decorative line ── */
export const goldLine = (doc: jsPDF, y: number, x1: number, x2: number) => {
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.5);
  doc.line(x1, y, x2, y);
};

/* ── Diamond ornament ── */
export const drawDiamond = (doc: jsPDF, x: number, y: number, size = 2) => {
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.3);
  doc.setFillColor(...GOLD);
  // Draw a small diamond shape
  doc.line(x, y - size, x + size, y);
  doc.line(x + size, y, x, y + size);
  doc.line(x, y + size, x - size, y);
  doc.line(x - size, y, x, y - size);
};

/* ── Gold ornament separator (lines + diamond) ── */
export const drawOrnament = (doc: jsPDF, y: number, width = 70) => {
  const halfW = width / 2;
  // Left line
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.3);
  doc.line(CX - halfW, y, CX - 4, y);
  // Diamond
  drawDiamond(doc, CX, y, 1.8);
  // Right line
  doc.line(CX + 4, y, CX + halfW, y);
};

/* ── Draw professional header with navy background band ──
   Full-width colored banner with gold lawyer name.
   Returns new Y position after header. */
export const drawHeader = (
  doc: jsPDF,
  lawyerName: string,
  letterhead: LetterheadInfo | undefined,
  startY: number,
): number => {
  const lh = letterhead;
  const bandX = FRAME_INNER;
  const bandW = PW - FRAME_INNER * 2;

  /* ── Pre-calculate band height ── */
  const hasNameFr = !!lh?.nameFr;
  const titleAr = [lh?.titleAr, lh?.barNameAr ? `لدى ${lh.barNameAr}` : ''].filter(Boolean).join(' ');
  const titleFr = [lh?.titleFr, lh?.barNameFr ? `près ${lh.barNameFr}` : ''].filter(Boolean).join(' ');
  const hasTitleAr = !!titleAr;
  const hasTitleFr = !!titleFr;
  const contactParts: string[] = [];
  if (lh?.address) contactParts.push(lh.city ? `${lh.address}، ${lh.city}` : lh.address);
  if (lh?.phone) contactParts.push(`هاتف: ${lh.phone}`);
  if (lh?.email) contactParts.push(lh.email);
  const hasContact = contactParts.length > 0;

  let bH = 5;
  bH += 7;    // "الأستاذ" label
  bH += 10;   // lawyer name (Arabic)
  if (hasNameFr) bH += 5;
  bH += 5;    // gold ornament line
  if (hasTitleAr) bH += 5;
  else if (hasTitleFr) bH += 4;
  if (hasTitleAr && hasTitleFr) bH += 4;
  if (hasContact) bH += 5;
  bH += 4;    // bottom padding

  /* ── Draw navy background band ── */
  doc.setFillColor(...NAVY);
  doc.rect(bandX, startY, bandW, bH, 'F');

  /* ── Draw text content on top of band ── */
  let ty = startY + 6;

  // "الأستاذ / Maître" label
  doc.setFont('IBMPlex', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...GOLD);
  doc.text(hasNameFr ? 'الأستاذ  /  Maître' : 'الأستاذ', CX, ty, { align: 'center' });
  ty += 9;

  // Lawyer name — large, GOLD_LIGHT, Amiri font
  doc.setFont('Amiri', 'normal');
  doc.setFontSize(22);
  doc.setTextColor(...GOLD_LIGHT);
  doc.text(lawyerName, CX, ty, { align: 'center' });
  ty += 5;

  // French name (optional)
  if (hasNameFr) {
    doc.setFont('IBMPlex', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(200, 208, 218);
    doc.text(lh!.nameFr!, CX, ty, { align: 'center' });
    ty += 5;
  }

  // Gold ornament separator
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.4);
  doc.line(CX - 30, ty, CX - 3, ty);
  drawDiamond(doc, CX, ty, 1.8);
  doc.line(CX + 3, ty, CX + 30, ty);
  ty += 5;

  // Professional title (Arabic) — light blue-gray on navy
  if (hasTitleAr) {
    doc.setFont('IBMPlex', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(180, 193, 208);
    doc.text(titleAr, CX, ty, { align: 'center' });
    ty += 5;
  }

  // Professional title (French)
  if (hasTitleFr) {
    doc.setFont('IBMPlex', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(160, 175, 192);
    doc.text(titleFr, CX, ty, { align: 'center' });
    ty += 4;
  }

  // Contact line — address · phone · email
  if (hasContact) {
    doc.setFont('IBMPlex', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(150, 163, 180);
    doc.text(contactParts.join('  ·  '), CX, ty, { align: 'center' });
    ty += 5;
  }

  /* ── Gold separator line at bottom of band ── */
  const bandBottom = startY + bH;
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.6);
  doc.line(bandX, bandBottom, bandX + bandW, bandBottom);
  doc.setDrawColor(220, 195, 140);
  doc.setLineWidth(0.15);
  doc.line(bandX, bandBottom + 1.2, bandX + bandW, bandBottom + 1.2);

  return bandBottom + 5;
};

/* ── Draw footer on current page ── */
export const drawFooter = (doc: jsPDF, pageNum?: number, totalPages?: number) => {
  doc.setFont('IBMPlex', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(...TEXT3);
  doc.text('وثيقة صادرة إلكترونياً — Document généré électroniquement', CX, FOOTER_Y, { align: 'center' });
  
  if (pageNum && totalPages && totalPages > 1) {
    doc.text(`${pageNum} / ${totalPages}`, MARGIN + 5, FOOTER_Y, { align: 'left' });
  }
};

/* ── Draw navy top bar ── */
export const drawTopBar = (_doc: jsPDF) => {
  // No top bar in Moroccan professional style, replaced by frame
};

/* ── Check if we need a new page, and add one if so ── */
export const ensureSpace = (doc: jsPDF, y: number, needed: number): number => {
  if (y + needed > MAX_CONTENT_Y) {
    drawFooter(doc);
    doc.addPage();
    drawPageFrame(doc);
    return 18;
  }
  return y;
};

/* ── Draw date + signature + seal area ── */
export const drawDateAndSignature = (doc: jsPDF, y: number, date: string, city: string): number => {
  // Date on right side
  doc.setFont('IBMPlex', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT2);
  doc.text(`حرر ب${city || '...'} في:`, RX - 4, y, { align: 'right' });
  y += 5;

  doc.setFont('Amiri', 'normal');
  doc.setFontSize(12);
  doc.setTextColor(...NAVY);
  doc.text(date, RX - 4, y, { align: 'right' });
  y += 12;

  // Signature label
  doc.setFont('IBMPlex', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...NAVY);
  doc.text('التوقيع والختم', CX, y, { align: 'center' });
  doc.setFont('IBMPlex', 'normal');
  doc.setFontSize(6);
  doc.setTextColor(...TEXT3);
  doc.text('Signature et cachet', CX, y + 3.5, { align: 'center' });
  y += 7;

  // Signature box with gold border and subtle background
  const sealW = 52, sealH = 24;
  const sealX = CX - sealW / 2;
  doc.setFillColor(...BG);
  doc.roundedRect(sealX, y, sealW, sealH, 1.5, 1.5, 'F');
  doc.setDrawColor(...GOLD);
  doc.setLineWidth(0.35);
  doc.roundedRect(sealX, y, sealW, sealH, 1.5, 1.5, 'S');

  return y + sealH;
};

/* ── Draw a professional info card row ── */
export const drawInfoRow = (
  doc: jsPDF,
  y: number,
  labelAr: string,
  labelFr: string,
  value: string,
  isEven: boolean,
  isLast: boolean,
): number => {
  const rowH = 8.5;
  
  // Alternating background
  if (isEven) {
    doc.setFillColor(...BG);
    doc.rect(MARGIN, y, CW, rowH, 'F');
  }

  // Gold accent bar on right
  doc.setFillColor(...GOLD);
  doc.rect(RX - 1.8, y, 1.8, rowH, 'F');

  // Arabic label
  doc.setFont('IBMPlex', 'bold');
  doc.setFontSize(7);
  doc.setTextColor(...NAVY);
  doc.text(labelAr, RX - 5, y + 3.5, { align: 'right' });

  // French label
  doc.setFont('IBMPlex', 'normal');
  doc.setFontSize(5.5);
  doc.setTextColor(...TEXT3);
  doc.text(labelFr, RX - 5, y + 6.5, { align: 'right' });

  // Value
  doc.setFont('Amiri', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(...TEXT);
  doc.text(value, RX - 48, y + 5.5, { align: 'right' });

  // Separator
  if (!isLast) {
    hline(doc, y + rowH, MARGIN + 3, RX - 3, [230, 230, 235] as RGB, 0.1);
  }

  return y + rowH;
};
