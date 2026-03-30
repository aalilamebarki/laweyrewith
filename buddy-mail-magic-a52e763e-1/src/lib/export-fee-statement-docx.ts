/**
 * Fee Statement Word (.docx) Export — بيان الأتعاب
 *
 * Layout rules (hardcoded, never broken):
 *   - All bilingual rows use hidden Table (NONE borders, "auto" color).
 *   - Arabic: alignment RIGHT + bidirectional:true + rightToLeft:true on TextRun.
 *   - French: alignment LEFT, no bidirectional, no rightToLeft.
 *   - Visible tables: visuallyRightToLeft:true, FIXED layout, PERCENTAGE widths.
 *   - titlePage:true → headers/footers: { first: ..., default: empty } for first-page-only.
 *   - Lawyer letterhead → Header object. Security bar → Footer object.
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

const noBorders = {
  top: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  left: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  right: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'auto' },
  insideVertical: { style: BorderStyle.NONE, size: 0, color: 'auto' },
};

const THIN_B = (color = BORDER) => {
  const b = { style: BorderStyle.SINGLE, size: 1, color };
  return { top: b, bottom: b, left: b, right: b };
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
  return new TextRun({ text, font: o.font || FONT, size: (o.size || 12) * 2, bold: o.bold, color: o.color || DARK });
}

function mkCell(paras: Paragraph[], o: {
  w?: number; wType?: (typeof WidthType)[keyof typeof WidthType];
  bg?: string; borders?: any;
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

function centerPara(runs: TextRun[], opts?: { spacing?: { before?: number; after?: number } }): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: opts?.spacing || { before: 0, after: 0 },
    children: runs,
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
  const createdDate = statement.created_at ? new Date(statement.created_at) : new Date();
  const dateYear = String(createdDate.getFullYear());
  const frDateNoYear = createdDate.toLocaleDateString('fr-MA', { month: 'long', day: 'numeric' });
  const arDateNoYear = formatDateArabic(statement.created_at, { month: 'long', day: 'numeric' });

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
     §1  HEADER (first page only) — lawyer info table inside Header object
     ════════════════════════════════════════════════════════════════════ */

  const iconPara = iconImgBuf
    ? new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [new ImageRun({ data: iconImgBuf, transformation: { width: 80, height: 80 }, type: 'png' })],
      })
    : new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 0, after: 0 }, children: [new TextRun({ text: '⚖', size: 48 })] });

  const hdrBottomBorder = { style: BorderStyle.SINGLE, size: 12, color: '333333' };
  const hdrNone = { style: BorderStyle.NONE, size: 0, color: 'auto' };
  const hdrCellBorders = {
    top: hdrNone,
    left: hdrNone,
    right: hdrNone,
    bottom: hdrBottomBorder,
  };

  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top: hdrNone,
      bottom: hdrNone,
      left: hdrNone,
      right: hdrNone,
      insideHorizontal: hdrNone,
      insideVertical: hdrNone,
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: 40, type: WidthType.PERCENTAGE },
            borders: hdrCellBorders,
            margins: { top: 40, bottom: 80, left: 0, right: 40 },
            verticalAlign: VerticalAlign.CENTER,
            children: [
              new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 40 }, children: [new TextRun({ text: `Maître ${lawyerFr}`, bold: true, size: 24 })] }),
              new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 30 }, children: [new TextRun({ text: barLineFr, size: 18, color: MUTED })] }),
              ...(phone ? [new Paragraph({ alignment: AlignmentType.LEFT, spacing: { after: 20 }, children: [new TextRun({ text: `Tél : ${phone}`, size: 16, color: MUTED })] })] : []),
            ],
          }),
          new TableCell({
            width: { size: 20, type: WidthType.PERCENTAGE },
            borders: hdrCellBorders,
            margins: { top: 40, bottom: 80, left: 40, right: 40 },
            verticalAlign: VerticalAlign.CENTER,
            children: [iconPara],
          }),
          new TableCell({
            width: { size: 40, type: WidthType.PERCENTAGE },
            borders: hdrCellBorders,
            margins: { top: 40, bottom: 80, left: 40, right: 0 },
            children: [
              new Paragraph({ alignment: AlignmentType.RIGHT, bidirectional: true, spacing: { after: 40 }, children: [new TextRun({ text: `الأستاذ ${lawyerAr}`, rightToLeft: true, bold: true, size: 24 })] }),
              new Paragraph({ alignment: AlignmentType.RIGHT, bidirectional: true, spacing: { after: 30 }, children: [new TextRun({ text: barLineAr, rightToLeft: true, size: 18, color: MUTED })] }),
              ...(phone ? [new Paragraph({ alignment: AlignmentType.RIGHT, bidirectional: true, spacing: { after: 20 }, children: [new TextRun({ text: `رقم الهاتف : ${phone}`, rightToLeft: true, size: 16, color: MUTED })] })] : []),
            ],
          }),
        ],
      }),
    ],
  });

  const firstPageHeader = new Header({
    children: [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: noBorders,
        alignment: AlignmentType.CENTER,
        rows: [
          new TableRow({
            children: [
              new TableCell({
                width: { size: 33, type: WidthType.PERCENTAGE },
                borders: noBorders,
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 0, bottom: 0, left: 0, right: 0 },
                children: [
                  new Paragraph({ alignment: AlignmentType.LEFT, bidirectional: false, spacing: { after: 60 }, children: [new TextRun({ text: `Maître ${lawyerFr}`, bold: true, size: 30, color: DARK })] }),
                  new Paragraph({ alignment: AlignmentType.LEFT, bidirectional: false, spacing: { after: 50 }, children: [new TextRun({ text: barLineFr, size: 24, color: ACCENT })] }),
                  ...(phone ? [new Paragraph({ alignment: AlignmentType.LEFT, bidirectional: false, spacing: { after: 0 }, children: [new TextRun({ text: `Tél : ${phone}`, size: 24, color: MUTED })] })] : []),
                  new Paragraph({ spacing: { before: 10, after: 0 }, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER } }, children: [] }),
                ],
              }),
              new TableCell({
                width: { size: 34, type: WidthType.PERCENTAGE },
                borders: noBorders,
                verticalAlign: VerticalAlign.CENTER,
                children: [iconPara],
              }),
              new TableCell({
                width: { size: 33, type: WidthType.PERCENTAGE },
                borders: noBorders,
                verticalAlign: VerticalAlign.CENTER,
                margins: { top: 0, bottom: 0, left: 0, right: 0 },
                children: [
                  new Paragraph({ alignment: AlignmentType.RIGHT, bidirectional: false, spacing: { after: 60 }, children: [new TextRun({ text: `الأستاذ ${lawyerAr}`, rightToLeft: true, bold: true, size: 30, color: DARK })] }),
                  new Paragraph({ alignment: AlignmentType.RIGHT, bidirectional: false, spacing: { after: 50 }, children: [new TextRun({ text: barLineAr, rightToLeft: true, size: 24, color: ACCENT })] }),
                  ...(phone ? [new Paragraph({ alignment: AlignmentType.RIGHT, bidirectional: false, spacing: { after: 0 }, children: [
                    new TextRun({ text: phone, rightToLeft: false, size: 24, color: MUTED }),
                    new TextRun({ text: '  الهاتف:', rightToLeft: true, size: 24, color: MUTED }),
                  ] })] : []),
                  new Paragraph({ spacing: { before: 10, after: 0 }, border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER } }, children: [] }),
                ],
              }),
            ],
          }),
        ],
      }),
      new Paragraph({
        spacing: { before: 120, after: 0 },
        children: [],
      }),
    ],
  });
  const defaultHeader = new Header({ children: [] });

  /* ════════════════════════════════════════════════════════════════════
     §1b  TITLE & DATE — in body children[]
     ════════════════════════════════════════════════════════════════════ */
  const titleAndDate: (Paragraph | Table)[] = [
    new Paragraph({ text: '', spacing: { after: 100 } }),

    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: noBorders,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 33, type: WidthType.PERCENTAGE },
              borders: noBorders,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: false, children: [new TextRun({ text: "Note d'honoraires", bold: true, size: 28, color: DARK })] }),
              ],
            }),
            new TableCell({
              width: { size: 34, type: WidthType.PERCENTAGE },
              borders: noBorders,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: statement.statement_number, color: ACCENT })] }),
              ],
            }),
            new TableCell({
              width: { size: 33, type: WidthType.PERCENTAGE },
              borders: noBorders,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  bidirectional: false,
                  children: [new TextRun({ text: 'بيان الأتعاب', rightToLeft: true, bold: true, size: 28, color: DARK })],
                }),
              ],
            }),
          ],
        }),
      ],
    }),

    new Paragraph({ text: '', spacing: { after: 200 } }),

    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: noBorders,
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 33, type: WidthType.PERCENTAGE },
              borders: noBorders,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: false, children: [new TextRun({ text: `${city ? `${city}, ` : ''}${frDateNoYear}`, color: MUTED })] }),
              ],
            }),
            new TableCell({
              width: { size: 34, type: WidthType.PERCENTAGE },
              borders: noBorders,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: dateYear, color: MUTED })] }),
              ],
            }),
            new TableCell({
              width: { size: 33, type: WidthType.PERCENTAGE },
              borders: noBorders,
              verticalAlign: VerticalAlign.CENTER,
              children: [
                new Paragraph({ alignment: AlignmentType.CENTER, bidirectional: false, children: [new TextRun({ text: `${arDateNoYear}${cityInAr ? ` ،${cityInAr}` : ''}`, rightToLeft: true, color: MUTED })] }),
              ],
            }),
          ],
        }),
      ],
    }),

    new Paragraph({ text: '', spacing: { after: 400 } }),
  ];

  /* ════════════════════════════════════════════════════════════════════
     §2  CLIENT INFO TABLE — visible, RTL, 3 cols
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

  const clientTableRows: TableRow[] = [];
  if (infoData.length > 0) {
    clientTableRows.push(new TableRow({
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
    }));

    for (let i = 0; i < infoData.length; i++) {
      const r = infoData[i];
      clientTableRows.push(new TableRow({
        children: [
          mkCell([arCenterPara([arRun(r.ar, { bold: true, size: 10, color: DARK })])],
            { w: 30, bg: i % 2 === 0 ? WHITE : BG }),
          mkCell([centerPara([frRun(r.fr, { size: 10, color: MUTED })])],
            { w: 30, bg: i % 2 === 0 ? WHITE : BG }),
          mkCell([centerPara([frRun(r.val, { bold: r.bold, size: 11, color: DARK })])],
            { w: 40, bg: i % 2 === 0 ? WHITE : BG }),
        ],
      }));
    }
  }

  const clientTable = clientTableRows.length > 0 ? new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: true,
    rows: clientTableRows,
  }) : new Paragraph({ text: '' });

  /* ════════════════════════════════════════════════════════════════════
     §3  FEES & EXPENSES TABLE — visible, RTL, 3 cols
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

  const feesTable = new Table({
    rows: fRows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: true,
  });

  /* ════════════════════════════════════════════════════════════════════
     §4  FOOTER PARAGRAPHS — tafkeet, legal, signature (your exact code)
     ════════════════════════════════════════════════════════════════════ */
  const footerParagraphs: (Paragraph | Table)[] = [
    new Paragraph({ text: '', spacing: { before: 400 } }),

    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      children: [
        new TextRun({ text: 'مبلغ قدره: ', rightToLeft: true, bold: true }),
        new TextRun({ text: tafkeet, rightToLeft: true }),
        new TextRun({ text: ' لا غير.', rightToLeft: true }),
      ],
    }),

    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 400 },
      children: [
        new TextRun({ text: 'Montant en lettres : ', bold: true }),
        new TextRun({ text: tafkeetFr }),
        new TextRun({ text: '.' }),
      ],
    }),
  ];

  if (statement.notes) {
    footerParagraphs.push(new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { after: 200 },
      children: [
        new TextRun({ text: 'ملاحظات: ', rightToLeft: true, bold: true }),
        new TextRun({ text: statement.notes, rightToLeft: true }),
      ],
    }));
  }

  footerParagraphs.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      children: [
        new TextRun({ text: legalAr, rightToLeft: true }),
      ],
    }),

    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { after: 600 },
      children: [
        new TextRun({ text: legalFr }),
      ],
    }),

    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      children: [
        new TextRun({ text: 'وقّعه الأستاذ', rightToLeft: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      children: [
        new TextRun({ text: lawyerAr || lawyerFr || '', rightToLeft: true, bold: true }),
      ],
    }),
    new Paragraph({ text: '', spacing: { after: 600 } }),
  );

  /* ════════════════════════════════════════════════════════════════════
     §5  FOOTER (first page only) — address + security bar inside Footer object
     ════════════════════════════════════════════════════════════════════ */
  const footerChildren: (Paragraph | Table)[] = [];

  if (address || email) {
    footerChildren.push(centerPara(
      [frRun(`${address}${address && email ? '  ·  ' : ''}${email}`, { size: 9, color: MUTED })],
      { spacing: { before: 20 } },
    ));
  }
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
    ], { w: 18, bg: BG, vAlign: VerticalAlign.CENTER, pad: PAD_S, borders: noBorders }));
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
    borders: noBorders,
  }));

  if (hasSealQr) {
    secCells.push(mkCell([
      new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new ImageRun({ data: qrSealBuf!, transformation: { width: 52, height: 52 }, type: 'png' }),
      ] }),
      arCenterPara([arRun('رمز التوثيق', { size: 6, color: MUTED })], { spacing: { before: 10 } }),
      centerPara([frRun("Code d'authenticité", { size: 5, color: MUTED })]),
    ], { w: 18, bg: BG, vAlign: VerticalAlign.CENTER, pad: PAD_S, borders: noBorders }));
  }

  footerChildren.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    borders: {
      top: { style: BorderStyle.SINGLE, size: 3, color: ACCENT },
      bottom: { style: BorderStyle.SINGLE, size: 3, color: ACCENT },
      left: { style: BorderStyle.SINGLE, size: 3, color: ACCENT },
      right: { style: BorderStyle.SINGLE, size: 3, color: ACCENT },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: WHITE },
      insideVertical: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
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
            borders: noBorders,
            pad: { top: 15, bottom: 15, left: 80, right: 80 },
          }),
        ],
      }),
      new TableRow({ children: secCells }),
    ],
  }));

  const firstPageFooter = new Footer({ children: footerChildren });
  const defaultFooter = new Footer({ children: [] });

  /* ════════════════════════════════════════════════════════════════════
     §6  DOCUMENT ASSEMBLY — titlePage:true + first/default Header/Footer
     ════════════════════════════════════════════════════════════════════ */
  const doc = new Document({
    compatibility: {
      doNotExpandShiftReturn: true,
      version: 15,
    },
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 22, color: '000000' },
          paragraph: {
            spacing: { line: 276, before: 0, after: 0 },
            alignment: AlignmentType.LEFT,
          },
        },
        heading1: {
          run: { font: FONT, size: 28, bold: true, color: '000000' },
          paragraph: { spacing: { before: 0, after: 0 } },
        },
        heading2: {
          run: { font: FONT, size: 24, bold: true, color: '000000' },
          paragraph: { spacing: { before: 0, after: 0 } },
        },
        listParagraph: {
          run: { font: FONT, size: 22 },
        },
      },
    },
    defaultTextRunProperties: {
      font: FONT,
      size: 22,
      color: '000000',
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
        default: defaultHeader,
      },
      footers: {
        first: firstPageFooter,
        default: defaultFooter,
      },
      children: [
        ...titleAndDate,
        clientTable,
        new Paragraph({ text: '', spacing: { after: 300 } }),
        feesTable,
        ...footerParagraphs,
      ],
    }],
  });

  const rawBlob = await Packer.toBlob(doc);
  const arrayBuffer = await rawBlob.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);

  const settingsFile = zip.file('word/settings.xml');
  if (settingsFile) {
    const settingsXml = await settingsFile.async('text');
    let updated = settingsXml;
    if (!updated.includes('<w:view ')) {
      updated = updated.replace('</w:settings>', '<w:view w:val="print"/></w:settings>');
    }
    if (!updated.includes('<w:characterSpacingControl')) {
      updated = updated.replace('</w:settings>', '<w:characterSpacingControl w:val="doNotCompress"/></w:settings>');
    }
    if (!updated.includes('<w:themeFontLang')) {
      updated = updated.replace('</w:settings>', '<w:themeFontLang w:val="fr-FR" w:bidi="ar-MA"/></w:settings>');
    }
    if (!updated.includes('<w:decimalSymbol')) {
      updated = updated.replace('</w:settings>', '<w:decimalSymbol w:val=","/><w:listSeparator w:val=";"/></w:settings>');
    }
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
