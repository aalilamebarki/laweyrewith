/**
 * Fee Statement Word (.docx) Export — بيان الأتعاب
 *
 * Architecture rules:
 *   1. Letterhead → headers.first (Header), security bar → footers.first (Footer),
 *      section.properties.titlePage = true  → first page only.
 *   2. Title row: hidden table 33/34/33% — FR left | N° center | AR right.
 *   3. Visible tables: visuallyRightToLeft = true,
 *      cells ordered in code RTL (rightmost cell first in array).
 *   4. Text inside table cells: AlignmentType.CENTER,
 *      Arabic: bidirectional:true + rightToLeft:true on runs.
 *   5. Page: A4 (11906×16838 twips), margins 1134 twips (2 cm).
 *   6. Language isolation: AR & FR never in the same Paragraph.
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
  ShadingType,
} from 'docx';
import { saveAs } from 'file-saver';
import JSZip from 'jszip';
import type { FeeStatementRecord } from '@/hooks/useFeeStatements';
import { formatDateArabic, numberToArabicWords, fmtMoney } from '@/lib/formatters';
import { legalIconSvg } from '@/lib/legal-icon-svg';

const DARK   = '2c3e50';
const ACCENT = '5b7fa6';
const BORDER = 'd4dce8';
const BG     = 'f8f9fb';
const WHITE  = 'ffffff';
const MUTED  = '8496aa';
const NAVY   = '1a3a5c';
const CASE_BG = '2a4a6e';
const HDR_BG  = 'F3F4F6';

const FONT    = 'Calibri';
const AR_FONT = 'Noto Kufi Arabic';
const fmtAmt = (n: number): string => fmtMoney(n);

function dateFr(d: string | null | undefined): string {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('fr-MA', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return d ?? ''; }
}

function numberToFrenchWords(n: number): string {
  const u = ['','un','deux','trois','quatre','cinq','six','sept','huit','neuf',
             'dix','onze','douze','treize','quatorze','quinze','seize',
             'dix-sept','dix-huit','dix-neuf'];
  if (n === 0) return 'zéro dirham';
  function b100(x: number): string {
    if (x < 20) return u[x];
    const d = Math.floor(x / 10), r = x % 10;
    if (d === 2) return r === 0 ? 'vingt' : `vingt-${u[r]}`;
    if (d === 3) return r === 0 ? 'trente' : `trente-${u[r]}`;
    if (d === 4) return r === 0 ? 'quarante' : `quarante-${u[r]}`;
    if (d === 5) return r === 0 ? 'cinquante' : `cinquante-${u[r]}`;
    if (d === 6) return r === 0 ? 'soixante' : `soixante-${u[r]}`;
    if (d === 7) return r === 0 ? 'soixante-dix' : `soixante-${u[10+r]}`;
    if (d === 8) return r === 0 ? 'quatre-vingts' : `quatre-vingt-${u[r]}`;
    return r === 0 ? 'quatre-vingt-dix' : `quatre-vingt-${u[10+r]}`;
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
  if (K) out += (K === 1 ? 'mille' : b1000(K) + ' mille') + ' ';
  if (R) out += b1000(R);
  const w = out.trim();
  return n <= 1 ? w + ' dirham' : w + ' dirhams';
}

const CITY_AR: Record<string, string> = {
  'rabat':'الرباط','sale':'سلا','salé':'سلا','casablanca':'الدار البيضاء',
  'dar el beida':'الدار البيضاء','fes':'فاس','fez':'فاس','fès':'فاس',
  'marrakech':'مراكش','marrakesh':'مراكش','tanger':'طنجة','tangier':'طنجة',
  'agadir':'أكادير','meknes':'مكناس','meknès':'مكناس','oujda':'وجدة',
  'kenitra':'القنيطرة','kénitra':'القنيطرة','tetouan':'تطوان','tétouan':'تطوان',
  'nador':'الناظور','khouribga':'خريبكة','beni mellal':'بني ملال',
  'settat':'سطات','safi':'آسفي','el jadida':'الجديدة',
};
function cityAr(c: string): string { return CITY_AR[c.toLowerCase().trim()] || c; }

const NONE_B = () => {
  const n = { style: BorderStyle.NONE, size: 0, color: WHITE };
  return { top: n, bottom: n, left: n, right: n };
};

const THIN_B = (color = BORDER) => {
  const b = { style: BorderStyle.SINGLE, size: 1, color };
  return { top: b, bottom: b, left: b, right: b };
};

const HIDDEN_TBL_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: WHITE },
  bottom: { style: BorderStyle.NONE, size: 0, color: WHITE },
  left: { style: BorderStyle.NONE, size: 0, color: WHITE },
  right: { style: BorderStyle.NONE, size: 0, color: WHITE },
  insideH: { style: BorderStyle.NONE, size: 0, color: WHITE },
  insideV: { style: BorderStyle.NONE, size: 0, color: WHITE },
};

const PAD   = { top: 40, bottom: 40, left: 100, right: 100 };
const PAD_S = { top: 20, bottom: 20, left: 80, right: 80 };

function arCenterPara(runs: TextRun[], opts?: { spacing?: { before?: number; after?: number } }): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    bidirectional: true,
    spacing: opts?.spacing || { before: 0, after: 0 },
    children: runs,
  });
}

function arRightPara(runs: TextRun[], opts?: { spacing?: { before?: number; after?: number } }): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    spacing: opts?.spacing || { before: 0, after: 0 },
    children: runs,
  });
}

function frLeftPara(runs: TextRun[], opts?: { spacing?: { before?: number; after?: number } }): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    bidirectional: false,
    spacing: opts?.spacing || { before: 0, after: 0 },
    children: runs,
  });
}

function centerPara(runs: TextRun[], opts?: { spacing?: { before?: number; after?: number } }): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: opts?.spacing || { before: 0, after: 0 },
    children: runs,
  });
}

function arRun(text: string, o: { bold?: boolean; size?: number; color?: string } = {}): TextRun {
  return new TextRun({
    text,
    font: { ascii: FONT, hAnsi: FONT, cs: AR_FONT },
    size: (o.size || 12) * 2,
    bold: o.bold,
    boldComplexScript: o.bold,
    color: o.color || DARK,
    rightToLeft: true,
  });
}

function frRun(text: string, o: { bold?: boolean; size?: number; color?: string; font?: string } = {}): TextRun {
  return new TextRun({ text, font: o.font || FONT, size: (o.size || 12) * 2, bold: o.bold, color: o.color || DARK, rightToLeft: false });
}

function mkCell(paras: Paragraph[], o: {
  w?: number; wType?: (typeof WidthType)[keyof typeof WidthType];
  bg?: string; borders?: ReturnType<typeof THIN_B>;
  colspan?: number; vAlign?: (typeof VerticalAlign)[keyof typeof VerticalAlign];
  pad?: typeof PAD;
} = {}): TableCell {
  return new TableCell({
    children: paras,
    width: o.w ? { size: o.w, type: o.wType ?? WidthType.PERCENTAGE } : undefined,
    shading: o.bg ? { type: ShadingType.CLEAR, fill: o.bg } : undefined,
    borders: o.borders ?? THIN_B(),
    columnSpan: o.colspan,
    verticalAlign: o.vAlign,
    margins: o.pad ?? PAD,
  });
}

async function dataUrlToBuffer(dataUrl: string): Promise<Uint8Array> {
  const base64 = dataUrl.split(',')[1];
  if (!base64) return new Uint8Array(0);
  const binStr = atob(base64);
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
  return bytes;
}

async function svgToPngBuffer(svgStr: string, w: number, h: number): Promise<Uint8Array> {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const img = new Image();
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = rej; img.src = url; });
  ctx.drawImage(img, 0, 0, w, h);
  URL.revokeObjectURL(url);
  return dataUrlToBuffer(canvas.toDataURL('image/png'));
}

function hiddenTable(rows: TableRow[]): Table {
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: HIDDEN_TBL_BORDERS,
    rows,
  });
}

function spacer(twips = 60): Paragraph {
  return new Paragraph({ spacing: { before: twips }, children: [] });
}

function separator(color = ACCENT, sz = 3): Paragraph {
  return new Paragraph({
    spacing: { before: 40, after: 40 },
    border: { bottom: { style: BorderStyle.SINGLE, size: sz, color } },
    children: [],
  });
}

export const generateFeeStatementDocxBlob = async (statement: FeeStatementRecord): Promise<Blob> => {
  const lh = statement.letterheads;
  const lawyerAr = lh?.lawyer_name  || '';
  const lawyerFr = lh?.name_fr      || lawyerAr;
  const titleAr  = lh?.title_ar     || 'المحامي';
  const titleFr  = lh?.title_fr     || 'Avocat';
  const address  = lh?.address      || '';
  const city     = lh?.city         || '';
  const phone    = lh?.phone        || '';
  const email    = lh?.email        || '';

  const cityInAr  = city ? cityAr(city) : '';
  const barLineAr = city ? `المحامي بهيئة المحامين بـ${cityInAr}` : (titleAr || 'المحامي');
  const barLineFr = city ? `Avocat au Barreau de ${city}` : (titleFr || 'Avocat');

  const clientName = statement.clients?.full_name || 'غير محدد';
  const clientCin  = statement.clients?.cin       || '';

  const totalAmount  = Number(statement.total_amount  || 0);
  const lawyerFeesHT = Number(statement.lawyer_fees   || 0);
  const taxAmount    = Number(statement.tax_amount     || 0);
  const taxRate      = Number(statement.tax_rate       || 0);

  const allItems = statement.fee_statement_items ?? [];
  const totalExpenses = allItems.reduce((s, i) => s + Number(i.amount), 0);

  const tafkeet   = numberToArabicWords(totalAmount);
  const tafkeetFr = numberToFrenchWords(Math.round(totalAmount));
  const arDate    = formatDateArabic(statement.created_at, { year: 'numeric', month: 'long', day: 'numeric' });
  const frDate    = dateFr(statement.created_at);

  const hasCaseBlocks = (statement.fee_statement_cases?.length ?? 0) > 0;
  const statementCases = statement.fee_statement_cases || [];
  const firstCase = hasCaseBlocks ? statementCases[0].cases : statement.cases;

  const legalAr = `يشهد الأستاذ ${lawyerAr || 'المحامي'}${cityInAr ? ` بهيئة المحامين بـ${cityInAr}` : ''} بأنه تقدّم بخدماته القانونية إلى السيد(ة) ${clientName} وأن مبلغ الأتعاب والمصاريف القضائية المستحقة يبلغ ${fmtAmt(totalAmount)} درهماً مغربياً (${tafkeet})، ويُعتبر هذا البيان سنداً نهائياً بهذا المبلغ.`.replace(/\s+/g, ' ').trim();

  const legalFr = `Maître ${lawyerFr || lawyerAr || "l'Avocat"}${city ? `, Avocat au Barreau de ${city}` : ''}, certifie avoir fourni ses services juridiques à M./Mme ${clientName} pour un montant d'honoraires et de débours de ${fmtAmt(totalAmount)} dirhams marocains (${tafkeetFr}). La présente note d'honoraires vaut titre définitif dudit montant.`.replace(/\s+/g, ' ').trim();

  let qrSealBuf: Uint8Array | null = null;
  let qrVerifyBuf: Uint8Array | null = null;
  let sealCode = '';
  try {
    const { computeSecuritySeal } = await import('@/lib/generate-receipt-html');
    sealCode = await computeSecuritySeal({
      invoice_number: statement.statement_number,
      amount: totalAmount,
      signature_uuid: statement.signature_uuid,
      created_at: statement.created_at,
    });
    const QRCode = (await import('qrcode')).default;
    const verifyUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://app.local'}/verify-fee/${statement.signature_uuid || ''}`;
    const sealQrUrl = await QRCode.toDataURL(sealCode, { width: 100, margin: 1, color: { dark: '#' + ACCENT, light: '#' + WHITE } });
    const verifyQrUrl = await QRCode.toDataURL(verifyUrl, { width: 100, margin: 1, color: { dark: '#' + DARK, light: '#' + WHITE } });
    qrSealBuf = await dataUrlToBuffer(sealQrUrl);
    qrVerifyBuf = await dataUrlToBuffer(verifyQrUrl);
  } catch { /* QR optional */ }

  let iconImgBuf: Uint8Array | null = null;
  try {
    iconImgBuf = await svgToPngBuffer(legalIconSvg(lawyerAr || lawyerFr), 100, 110);
  } catch { /* icon optional */ }

  /* ════════════════════════════════════════════════════════════════════
     §1  HEADER (first page only) — hidden table: FR 40% | ICON 20% | AR 40%
     ════════════════════════════════════════════════════════════════════ */
  const iconPara = iconImgBuf
    ? new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [new ImageRun({ data: iconImgBuf, transformation: { width: 68, height: 75 }, type: 'png' })],
      })
    : centerPara([frRun('⚖', { size: 24, color: ACCENT })]);

  const headerTable = hiddenTable([new TableRow({
    children: [
      mkCell([
        frLeftPara([frRun(`Maître ${lawyerFr}`, { bold: true, size: 14, color: DARK })]),
        frLeftPara([frRun(barLineFr, { size: 11, color: ACCENT })], { spacing: { before: 40 } }),
        ...(phone ? [frLeftPara([frRun(`Tél : ${phone}`, { size: 10, color: MUTED })], { spacing: { before: 30 } })] : []),
        ...(email ? [frLeftPara([frRun(email, { size: 9, color: MUTED })], { spacing: { before: 20 } })] : []),
      ], { w: 40, borders: NONE_B() }),

      mkCell([iconPara], { w: 20, borders: NONE_B(), vAlign: VerticalAlign.CENTER }),

      mkCell([
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          bidirectional: true,
          spacing: { before: 0, after: 0 },
          children: [new TextRun({ text: `الأستاذ ${lawyerAr}`, font: { ascii: FONT, hAnsi: FONT, cs: AR_FONT }, size: 14 * 2, bold: true, boldComplexScript: true, color: DARK, rightToLeft: true })],
        }),
        new Paragraph({
          alignment: AlignmentType.RIGHT,
          bidirectional: true,
          spacing: { before: 40, after: 0 },
          children: [new TextRun({ text: barLineAr, font: { ascii: FONT, hAnsi: FONT, cs: AR_FONT }, size: 11 * 2, color: ACCENT, rightToLeft: true })],
        }),
        ...(phone ? [
          new Paragraph({
            alignment: AlignmentType.RIGHT,
            bidirectional: true,
            spacing: { before: 30, after: 0 },
            children: [new TextRun({ text: `رقم الهاتف : ${phone}`, font: { ascii: FONT, hAnsi: FONT, cs: AR_FONT }, size: 10 * 2, color: MUTED, rightToLeft: true })],
          }),
        ] : []),
      ], { w: 40, borders: NONE_B() }),
    ],
  })]);

  const firstPageHeader = new Header({
    children: [
      headerTable,
      separator(),
    ],
  });

  /* ════════════════════════════════════════════════════════════════════
     §2  FOOTER (first page only) — address + security bar
     ════════════════════════════════════════════════════════════════════ */
  const footerChildren: (Paragraph | Table)[] = [];

  if (address || email) {
    footerChildren.push(centerPara(
      [frRun(`${address}${address && email ? '  ·  ' : ''}${email}`, { size: 9, color: MUTED })],
      { spacing: { before: 20 } },
    ));
  }

  footerChildren.push(separator());

  const hasVerifyQr = !!(qrVerifyBuf && qrVerifyBuf.length > 100);
  const hasSealQr   = !!(qrSealBuf && qrSealBuf.length > 100);
  const qrCount     = (hasVerifyQr ? 1 : 0) + (hasSealQr ? 1 : 0);
  const secCenterW  = qrCount === 2 ? 64 : qrCount === 1 ? 82 : 100;

  const secCells: TableCell[] = [];

  if (hasVerifyQr) {
    secCells.push(mkCell([
      new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new ImageRun({ data: qrVerifyBuf!, transformation: { width: 52, height: 52 }, type: 'png' }),
      ] }),
      arCenterPara([arRun('رابط التحقق', { size: 6, color: MUTED })], { spacing: { before: 10 } }),
      centerPara([frRun('Lien de vérification', { size: 5, color: MUTED })]),
    ], { w: 18, bg: BG, vAlign: VerticalAlign.CENTER, pad: PAD_S, borders: NONE_B() }));
  }

  secCells.push(mkCell([
    arCenterPara([arRun('ختم التحقق الرقمي', { bold: true, size: 7, color: MUTED })], { spacing: { before: 10 } }),
    centerPara([frRun(sealCode, { size: 8, color: ACCENT, font: 'Courier New' })], { spacing: { before: 10 } }),
    arCenterPara([arRun('وثيقة صادرة إلكترونياً', { size: 6, color: MUTED })], { spacing: { before: 10 } }),
    centerPara([frRun('Document authentifié électroniquement', { size: 6, color: MUTED })]),
  ], {
    w: secCenterW,
    vAlign: VerticalAlign.CENTER,
    pad: PAD_S,
    borders: NONE_B(),
  }));

  if (hasSealQr) {
    secCells.push(mkCell([
      new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new ImageRun({ data: qrSealBuf!, transformation: { width: 52, height: 52 }, type: 'png' }),
      ] }),
      arCenterPara([arRun('رمز التوثيق', { size: 6, color: MUTED })], { spacing: { before: 10 } }),
      centerPara([frRun("Code d'authenticité", { size: 5, color: MUTED })]),
    ], { w: 18, bg: BG, vAlign: VerticalAlign.CENTER, pad: PAD_S, borders: NONE_B() }));
  }

  footerChildren.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 3, color: ACCENT },
      bottom: { style: BorderStyle.SINGLE, size: 3, color: ACCENT },
      left: { style: BorderStyle.SINGLE, size: 3, color: ACCENT },
      right: { style: BorderStyle.SINGLE, size: 3, color: ACCENT },
      insideH: { style: BorderStyle.NONE, size: 0, color: WHITE },
      insideV: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
    },
    rows: [
      new TableRow({
        children: [
          mkCell([
            arCenterPara([arRun('شريط التحقق الأمني', { bold: true, size: 8, color: WHITE })]),
            centerPara([frRun('Bande de sécurité — ' + statement.statement_number, { size: 7, color: WHITE })]),
          ], {
            colspan: secCells.length,
            bg: ACCENT,
            borders: NONE_B(),
            pad: { top: 15, bottom: 15, left: 80, right: 80 },
          }),
        ],
      }),
      new TableRow({ children: secCells }),
    ],
  }));

  const firstPageFooter = new Footer({ children: footerChildren });

  /* ════════════════════════════════════════════════════════════════════
     §3  BODY — document children (between header and footer)
     ════════════════════════════════════════════════════════════════════ */
  const children: (Paragraph | Table)[] = [];

  /* ── §3.1  TITLE — hidden table 33/34/33%: FR | N° | AR ── */
  children.push(hiddenTable([new TableRow({
    children: [
      mkCell([new Paragraph({
        alignment: AlignmentType.LEFT,
        spacing: { before: 0, after: 0 },
        children: [new TextRun({ text: "Note d'honoraires", font: FONT, size: 14 * 2, bold: true, color: DARK })],
      })], { w: 33, borders: NONE_B() }),
      mkCell([new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [new TextRun({ text: statement.statement_number, font: FONT, size: 10 * 2, color: ACCENT })],
      })], { w: 34, borders: NONE_B() }),
      mkCell([new Paragraph({
        alignment: AlignmentType.RIGHT,
        bidirectional: true,
        spacing: { before: 0, after: 0 },
        children: [new TextRun({ text: 'بيان الأتعاب', font: { ascii: FONT, hAnsi: FONT, cs: AR_FONT }, size: 14 * 2, bold: true, boldComplexScript: true, color: DARK, rightToLeft: true })],
      })], { w: 33, borders: NONE_B() }),
    ],
  })]));

  /* ── §3.2  DATE — hidden table 50/50%: FR | AR ── */
  children.push(hiddenTable([new TableRow({
    children: [
      mkCell([frLeftPara([frRun(`${city ? `${city}, ` : ''}${frDate}`, { size: 10, color: MUTED })])],
        { w: 50, borders: NONE_B() }),
      mkCell([arRightPara([arRun(`${cityInAr ? `${cityInAr}، ` : ''}${arDate}`, { size: 10, color: MUTED })])],
        { w: 50, borders: NONE_B() }),
    ],
  })]));

  children.push(spacer(80));

  /* ════════════════════════════════════════════════════════════════════
     §3.3  CLIENT INFO TABLE — visible, RTL, 3 cols (in code RTL order):
           البيان 30% | Libellé 30% | القيمة 40%
     ════════════════════════════════════════════════════════════════════ */
  const infoData: { ar: string; fr: string; val: string; bold?: boolean }[] = [];
  if (clientName) infoData.push({ ar: 'الموكِّل', fr: 'Client', val: clientName, bold: true });
  if (clientCin)  infoData.push({ ar: 'بطاقة التعريف', fr: 'CIN', val: clientCin });
  if (statement.power_of_attorney_date) infoData.push({
    ar: 'تاريخ الوكالة', fr: 'Date de procuration',
    val: formatDateArabic(statement.power_of_attorney_date, { year: 'numeric', month: 'long', day: 'numeric' }),
  });
  if (firstCase?.case_number) infoData.push({ ar: 'رقم الملف', fr: 'N° Dossier', val: firstCase.case_number });
  if (firstCase?.court)       infoData.push({ ar: 'المحكمة', fr: 'Tribunal', val: firstCase.court });
  if (firstCase?.case_type)   infoData.push({ ar: 'طبيعة النزاع', fr: 'Nature', val: firstCase.case_type });
  if (hasCaseBlocks && statementCases.length > 1) {
    infoData.push({ ar: 'عدد الملفات', fr: 'Nombre de dossiers', val: String(statementCases.length) });
  }

  if (infoData.length > 0) {
    const infoHeader = new TableRow({
      children: [
        mkCell([arCenterPara([arRun('البيان', { bold: true, size: 10, color: DARK })])],
          { w: 30, bg: HDR_BG }),
        mkCell([centerPara([frRun('Libellé', { bold: true, size: 10, color: DARK })])],
          { w: 30, bg: HDR_BG }),
        mkCell([
          centerPara([frRun('Valeur', { bold: true, size: 10, color: DARK })]),
          arCenterPara([arRun('القيمة', { bold: true, size: 10, color: DARK })]),
        ], { w: 40, bg: HDR_BG }),
      ],
    });

    const infoRows = infoData.map((r, i) => new TableRow({
      children: [
        mkCell([arCenterPara([arRun(r.ar, { bold: true, size: 10, color: DARK })])],
          { w: 30, bg: i % 2 === 0 ? WHITE : BG }),
        mkCell([centerPara([frRun(r.fr, { size: 10, color: MUTED })])],
          { w: 30, bg: i % 2 === 0 ? WHITE : BG }),
        mkCell([centerPara([frRun(r.val, { bold: r.bold, size: 11, color: DARK })])],
          { w: 40, bg: i % 2 === 0 ? WHITE : BG }),
      ],
    }));

    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      visuallyRightToLeft: true,
      rows: [infoHeader, ...infoRows],
    }));
  }

  children.push(spacer(80));

  /* ════════════════════════════════════════════════════════════════════
     §3.4  FEES & EXPENSES TABLE — visible, RTL, 3 cols (code order = RTL):
           [البيان 60%] then [الأتعاب HT 20%] then [المصاريف 20%]
     With visuallyRightToLeft, first cell in code → rightmost on page.
     ════════════════════════════════════════════════════════════════════ */
  const COL_DESC = 60;
  const COL_FEES = 20;
  const COL_EXP  = 20;
  const fRows: TableRow[] = [];

  fRows.push(new TableRow({
    children: [
      mkCell([
        arCenterPara([arRun('البيان', { bold: true, size: 10, color: WHITE })]),
        centerPara([frRun('Désignation', { bold: true, size: 9, color: WHITE })]),
      ], { w: COL_DESC, bg: NAVY }),
      mkCell([
        arCenterPara([arRun('الأتعاب HT', { bold: true, size: 10, color: WHITE })]),
        centerPara([frRun('Honoraires HT', { size: 8, color: WHITE })]),
      ], { w: COL_FEES, bg: NAVY }),
      mkCell([
        arCenterPara([arRun('المصاريف', { bold: true, size: 10, color: WHITE })]),
        centerPara([frRun('Débours', { size: 8, color: WHITE })]),
      ], { w: COL_EXP, bg: NAVY }),
    ],
  }));

  if (hasCaseBlocks) {
    for (let idx = 0; idx < statementCases.length; idx++) {
      const fc       = statementCases[idx];
      const caseInfo = fc.cases;
      const fcItems  = allItems.filter(i => i.case_id === fc.case_id);
      const fcExpenses = fcItems.reduce((s, i) => s + Number(i.amount), 0);
      const fcFees     = Number(fc.lawyer_fees);

      const caseLabel = [
        caseInfo?.case_number ? `[${caseInfo.case_number}]` : '',
        caseInfo?.title || '',
        caseInfo?.court ? `— ${caseInfo.court}` : '',
        caseInfo?.case_type || '',
      ].filter(Boolean).join(' ');

      fRows.push(new TableRow({
        children: [
          mkCell([arCenterPara([arRun(caseLabel || `الملف ${idx + 1}`, { bold: true, size: 10, color: WHITE })])],
            { colspan: 3, bg: CASE_BG }),
        ],
      }));

      fRows.push(new TableRow({
        children: [
          mkCell([
            arCenterPara([arRun('أتعاب المحاماة', { size: 10, color: DARK })]),
            centerPara([frRun("Honoraires d'avocat HT", { size: 8, color: MUTED })]),
          ], { w: COL_DESC, bg: WHITE }),
          mkCell([centerPara([frRun(fcFees > 0 ? fmtAmt(fcFees) : '—', { size: 10, color: fcFees > 0 ? DARK : MUTED })])],
            { w: COL_FEES, bg: WHITE }),
          mkCell([centerPara([frRun('—', { size: 10, color: MUTED })])],
            { w: COL_EXP, bg: WHITE }),
        ],
      }));

      for (const item of fcItems) {
        fRows.push(new TableRow({
          children: [
            mkCell([arCenterPara([arRun(`· ${item.description}`, { size: 10, color: DARK })])],
              { w: COL_DESC, bg: BG }),
            mkCell([centerPara([frRun('—', { size: 10, color: MUTED })])],
              { w: COL_FEES, bg: BG }),
            mkCell([centerPara([frRun(fmtAmt(Number(item.amount)), { size: 10, color: DARK })])],
              { w: COL_EXP, bg: BG }),
          ],
        }));
      }

      fRows.push(new TableRow({
        children: [
          mkCell([
            arCenterPara([arRun('إجمالي الملف', { bold: true, size: 10, color: DARK })]),
            centerPara([frRun('Sous-total dossier', { size: 8, color: MUTED })]),
          ], { w: COL_DESC, bg: HDR_BG }),
          mkCell([centerPara([frRun(fmtAmt(fcFees), { bold: true, size: 10, color: DARK })])],
            { w: COL_FEES, bg: HDR_BG }),
          mkCell([centerPara([frRun(fmtAmt(fcExpenses), { bold: true, size: 10, color: DARK })])],
            { w: COL_EXP, bg: HDR_BG }),
        ],
      }));
    }
  } else {
    if (lawyerFeesHT > 0) {
      fRows.push(new TableRow({
        children: [
          mkCell([
            arCenterPara([arRun('أتعاب المحاماة', { size: 10, color: DARK })]),
            centerPara([frRun("Honoraires d'avocat HT", { size: 8, color: MUTED })]),
          ], { w: COL_DESC }),
          mkCell([centerPara([frRun(fmtAmt(lawyerFeesHT), { size: 10, color: DARK })])],
            { w: COL_FEES }),
          mkCell([centerPara([frRun('—', { size: 10, color: MUTED })])],
            { w: COL_EXP }),
        ],
      }));
    }
    for (let idx = 0; idx < allItems.length; idx++) {
      const item = allItems[idx];
      fRows.push(new TableRow({
        children: [
          mkCell([arCenterPara([arRun(`· ${item.description}`, { size: 10, color: DARK })])],
            { w: COL_DESC, bg: idx % 2 === 0 ? BG : WHITE }),
          mkCell([centerPara([frRun('—', { size: 10, color: MUTED })])],
            { w: COL_FEES, bg: idx % 2 === 0 ? BG : WHITE }),
          mkCell([centerPara([frRun(fmtAmt(Number(item.amount)), { size: 10, color: DARK })])],
            { w: COL_EXP, bg: idx % 2 === 0 ? BG : WHITE }),
        ],
      }));
    }
  }

  fRows.push(new TableRow({
    children: [
      mkCell([new Paragraph({ children: [] })], { colspan: 3, bg: HDR_BG,
        pad: { top: 4, bottom: 4, left: 0, right: 0 } }),
    ],
  }));

  fRows.push(new TableRow({
    children: [
      mkCell([
        arCenterPara([arRun('مجموع الأتعاب HT', { bold: true, size: 10, color: DARK })]),
        centerPara([frRun('Total honoraires HT', { size: 8, color: MUTED })]),
      ], { w: COL_DESC, bg: BG }),
      mkCell([centerPara([frRun(fmtAmt(lawyerFeesHT), { bold: true, size: 10, color: DARK })])],
        { w: COL_FEES, bg: BG }),
      mkCell([centerPara([frRun('—', { size: 10, color: MUTED })])],
        { w: COL_EXP, bg: BG }),
    ],
  }));

  fRows.push(new TableRow({
    children: [
      mkCell([
        arCenterPara([arRun('مجموع المصاريف القضائية', { bold: true, size: 10, color: DARK })]),
        centerPara([frRun('Total débours', { size: 8, color: MUTED })]),
      ], { w: COL_DESC }),
      mkCell([centerPara([frRun('—', { size: 10, color: MUTED })])],
        { w: COL_FEES }),
      mkCell([centerPara([frRun(fmtAmt(totalExpenses), { bold: true, size: 10, color: DARK })])],
        { w: COL_EXP }),
    ],
  }));

  fRows.push(new TableRow({
    children: [
      mkCell([
        arCenterPara([arRun(`الضريبة على القيمة المضافة ${taxRate}%`, { size: 9, color: MUTED })]),
        centerPara([frRun(`TVA ${taxRate}%`, { size: 8, color: MUTED })]),
      ], { w: COL_DESC, bg: BG }),
      mkCell([centerPara([frRun(fmtAmt(taxAmount), { size: 9, color: MUTED })])],
        { colspan: 2, bg: BG }),
    ],
  }));

  fRows.push(new TableRow({
    children: [
      mkCell([
        arCenterPara([arRun('المجموع الإجمالي شاملاً الضريبة', { bold: true, size: 11, color: WHITE })]),
        centerPara([frRun('Total TTC', { bold: true, size: 9, color: WHITE })]),
      ], { w: COL_DESC, bg: NAVY }),
      mkCell([centerPara([frRun(`${fmtAmt(totalAmount)} MAD`, { bold: true, size: 12, color: WHITE })])],
        { colspan: 2, bg: NAVY }),
    ],
  }));

  children.push(new Table({
    rows: fRows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: true,
  }));

  children.push(spacer(60));

  /* ════════════════════════════════════════════════════════════════════
     §3.5  AMOUNT IN WORDS (Tafkeet) — separate paragraphs per language
     ════════════════════════════════════════════════════════════════════ */
  children.push(new Paragraph({
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    spacing: { after: 20 },
    shading: { type: ShadingType.CLEAR, fill: BG },
    border: { right: { style: BorderStyle.SINGLE, size: 4, color: ACCENT } },
    children: [
      arRun('  مبلغ قدره: ', { size: 11, color: DARK }),
      arRun(tafkeet, { bold: true, size: 11, color: NAVY }),
      arRun(' لا غير.  ', { size: 11, color: DARK }),
    ],
  }));

  children.push(new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { after: 60 },
    shading: { type: ShadingType.CLEAR, fill: BG },
    border: { left: { style: BorderStyle.SINGLE, size: 4, color: ACCENT } },
    children: [
      new TextRun({ text: '  Montant en lettres : ', font: FONT, size: 11 * 2, color: DARK }),
      new TextRun({ text: tafkeetFr, font: FONT, size: 11 * 2, bold: true, color: NAVY }),
      new TextRun({ text: '.  ', font: FONT, size: 11 * 2, color: DARK }),
    ],
  }));

  if (statement.notes) {
    children.push(new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { after: 40 },
      shading: { type: ShadingType.CLEAR, fill: BG },
      border: { right: { style: BorderStyle.SINGLE, size: 4, color: ACCENT } },
      children: [
        arRun('  ملاحظات: ', { bold: true, size: 11, color: DARK }),
        arRun(statement.notes + '  ', { size: 11, color: DARK }),
      ],
    }));
  }

  children.push(separator(BORDER, 1));

  /* ════════════════════════════════════════════════════════════════════
     §3.6  LEGAL STATEMENT — separate paragraphs per language
     ════════════════════════════════════════════════════════════════════ */
  children.push(new Paragraph({
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    spacing: { after: 30, line: 340 },
    shading: { type: ShadingType.CLEAR, fill: BG },
    border: { right: { style: BorderStyle.SINGLE, size: 5, color: ACCENT } },
    children: [arRun('  ' + legalAr + '  ', { size: 10, color: DARK })],
  }));

  children.push(new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { after: 80, line: 340 },
    border: { left: { style: BorderStyle.SINGLE, size: 5, color: ACCENT } },
    children: [new TextRun({ text: '  ' + legalFr + '  ', font: FONT, size: 10 * 2, color: DARK })],
  }));

  /* ════════════════════════════════════════════════════════════════════
     §3.7  SIGNATURE — centered in body
     ════════════════════════════════════════════════════════════════════ */
  children.push(arCenterPara([arRun('وقّعه الأستاذ', { size: 10, color: MUTED })], { spacing: { before: 40 } }));
  children.push(arCenterPara([arRun(lawyerAr || lawyerFr || '', { bold: true, size: 11, color: DARK })], { spacing: { before: 10 } }));
  children.push(spacer(200));

  /* ════════════════════════════════════════════════════════════════════
     §4  DOCUMENT ASSEMBLY — A4 + titlePage + Print Layout injection
     ════════════════════════════════════════════════════════════════════ */
  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 22 },
        },
      },
    },
    sections: [{
      properties: {
        titlePage: true,
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
        },
      },
      headers: {
        first: firstPageHeader,
      },
      footers: {
        first: firstPageFooter,
      },
      children,
    }],
  });

  const rawBlob = await Packer.toBlob(doc);
  const arrayBuffer = await rawBlob.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  const settingsFile = zip.file('word/settings.xml');
  if (settingsFile) {
    const settingsXml = await settingsFile.async('text');
    const updated = settingsXml.includes('<w:view ')
      ? settingsXml
      : settingsXml.replace('</w:settings>', '<w:view w:val="print"/></w:settings>');
    zip.file('word/settings.xml', updated);
  }

  const finalBuffer = await zip.generateAsync({ type: 'arraybuffer' });
  return new Blob([finalBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
};

export const exportFeeStatementDocx = async (statement: FeeStatementRecord) => {
  const blob = await generateFeeStatementDocxBlob(statement);
  const clientName = statement.clients?.full_name || '';
  const fileName = `بيان_أتعاب_${clientName}_${statement.statement_number}.docx`;
  saveAs(blob, fileName);
};
