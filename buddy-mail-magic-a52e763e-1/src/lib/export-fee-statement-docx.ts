/**
 * Fee Statement Word (.docx) Export
 * Matches PDF design: same palette, layout, 3-column fees table,
 * bilingual header, security bar with QR codes.
 *
 * Word renders table cells LEFT→RIGHT. To match PDF RTL layout:
 *   French/left content FIRST → Arabic/right content LAST
 *
 * Text alignment (uses OOXML strict "start"/"end" for Word Mobile compat):
 *   Arabic paragraphs → AlignmentType.START + bidirectional:true  (START in RTL = physical right)
 *   French paragraphs → AlignmentType.LEFT  (explicit physical left, unambiguous in any context)
 *   Amount cells      → AlignmentType.START (LTR numbers)
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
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

const NO_BORDER = () => {
  const none = { style: BorderStyle.NONE, size: 0, color: WHITE };
  return { top: none, bottom: none, left: none, right: none };
};

const THIN_BORDER = (color = BORDER) => {
  const b = { style: BorderStyle.SINGLE, size: 1, color };
  return { top: b, bottom: b, left: b, right: b };
};

const CELL_PAD = { top: 40, bottom: 40, left: 100, right: 100 };
const CELL_PAD_SM = { top: 20, bottom: 20, left: 80, right: 80 };

function arPara(runs: TextRun[], opts?: { spacing?: { before?: number; after?: number }; indent?: { right?: number } }): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.START,
    bidirectional: true,
    spacing: opts?.spacing || { before: 0, after: 0 },
    indent: opts?.indent,
    children: runs,
  });
}

function frPara(runs: TextRun[], opts?: { spacing?: { before?: number; after?: number } }): Paragraph {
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

function cell(paras: Paragraph[], o: {
  w?: number; wType?: (typeof WidthType)[keyof typeof WidthType];
  bg?: string; borders?: ReturnType<typeof THIN_BORDER>;
  colspan?: number; vAlign?: (typeof VerticalAlign)[keyof typeof VerticalAlign];
  pad?: typeof CELL_PAD;
} = {}): TableCell {
  return new TableCell({
    children: paras,
    width: o.w ? { size: o.w, type: o.wType ?? WidthType.PERCENTAGE } : undefined,
    shading: o.bg ? { type: ShadingType.CLEAR, fill: o.bg } : undefined,
    borders: o.borders || THIN_BORDER(),
    columnSpan: o.colspan,
    verticalAlign: o.vAlign,
    margins: o.pad || CELL_PAD,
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

  /* ═══ BUILD SCALES ICON PNG (SVG → Canvas → PNG buffer) ═══ */
  let iconImgBuf: Uint8Array | null = null;
  try {
    iconImgBuf = await svgToPngBuffer(legalIconSvg(lawyerAr || lawyerFr), 100, 110);
  } catch { /* icon optional */ }

  /* ═══ BUILD LETTERHEAD (placed in document body — first page only, no Word header) ═══ */

  /* A4 content width: 11906 - 1134 (L) - 1134 (R) = 9638 twips  (2 cm margins)
     3 columns: FR=3820 | Icon=2000 | AR=3820 = 9640 twips */
  const HDR_FR = 3820;
  const HDR_IC = 2000;
  const HDR_AR = 3820;

  const iconPara = iconImgBuf
    ? new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 0, after: 0 },
        children: [new ImageRun({
          data: iconImgBuf,
          transformation: { width: 68, height: 75 },
          type: 'png',
        })],
      })
    : centerPara([frRun('⚖', { size: 24, color: ACCENT })]);

  const children: (Paragraph | Table)[] = [];

  /* Letterhead table — LTR cell order: French(left) | Icon(center) | Arabic(right) */
  children.push(new Table({
    width: { size: HDR_FR + HDR_IC + HDR_AR, type: WidthType.DXA },
    columnWidths: [HDR_FR, HDR_IC, HDR_AR],
    layout: TableLayoutType.FIXED,
    rows: [new TableRow({
      children: [
        cell([
          frPara([frRun(`Maître ${lawyerFr}`, { bold: true, size: 15, color: DARK })]),
          frPara([frRun(barLineFr, { size: 12, color: ACCENT })], { spacing: { before: 40 } }),
          ...(phone ? [frPara([frRun(`Tél : ${phone}`, { size: 12, color: MUTED })], { spacing: { before: 30 } })] : []),
        ], { w: HDR_FR, wType: WidthType.DXA, borders: NO_BORDER() }),

        cell([iconPara], { w: HDR_IC, wType: WidthType.DXA, borders: NO_BORDER(), vAlign: VerticalAlign.CENTER }),

        cell([
          arPara([arRun(`الأستاذ ${lawyerAr}`, { bold: true, size: 15, color: DARK })]),
          arPara([arRun(barLineAr, { size: 12, color: ACCENT })], { spacing: { before: 40 } }),
          ...(phone ? [arPara([
            arRun('رقم الهاتف : ', { size: 12, color: MUTED }),
            frRun(phone, { size: 12, color: MUTED }),
          ], { spacing: { before: 30 } })] : []),
        ], { w: HDR_AR, wType: WidthType.DXA, borders: NO_BORDER() }),
      ],
    })],
  }));

  /* Accent separator line under letterhead */
  children.push(new Paragraph({
    spacing: { before: 40, after: 60 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 3, color: ACCENT } },
    children: [],
  }));

  /* ═══ TITLE ROW — wider title cells, narrow center for statement number ═══ */
  /* Total width = HDR_FR+HDR_IC+HDR_AR = 9640. Split: 41% | 18% | 41% */
  const TTL_FR = 3960;
  const TTL_IC = 1720;
  const TTL_AR = 3960;
  const NO_TBL_BORDER = { top: { style: BorderStyle.NONE, size: 0, color: WHITE }, bottom: { style: BorderStyle.NONE, size: 0, color: WHITE }, left: { style: BorderStyle.NONE, size: 0, color: WHITE }, right: { style: BorderStyle.NONE, size: 0, color: WHITE }, insideH: { style: BorderStyle.NONE, size: 0, color: WHITE }, insideV: { style: BorderStyle.NONE, size: 0, color: WHITE } };
  children.push(new Table({
    width: { size: TTL_FR + TTL_IC + TTL_AR, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: NO_TBL_BORDER,
    rows: [new TableRow({
      children: [
        cell([frPara([frRun("Note d'honoraires", { bold: true, size: 15, color: DARK })])],
          { w: TTL_FR, wType: WidthType.DXA, borders: NO_BORDER() }),
        cell([centerPara([frRun(statement.statement_number, { bold: true, size: 10, color: ACCENT })])],
          { w: TTL_IC, wType: WidthType.DXA, borders: NO_BORDER() }),
        cell([arPara([arRun('بيان الأتعاب', { bold: true, size: 15, color: DARK })])],
          { w: TTL_AR, wType: WidthType.DXA, borders: NO_BORDER() }),
      ],
    })],
  }));

  /* ═══ DATE — PDF: Arabic(right) | French(left)
     Word: French(left=cell0) | Arabic(right=cell1) ═══ */
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    rows: [new TableRow({
      children: [
        cell([frPara([frRun(`${city ? `${city}, ` : ''}${frDate}`, { size: 10, color: MUTED })])],
          { w: 50, borders: NO_BORDER() }),
        cell([arPara([arRun(`${cityInAr ? `${cityInAr}، ` : ''}${arDate}`, { size: 10, color: MUTED })])],
          { w: 50, borders: NO_BORDER() }),
      ],
    })],
  }));

  children.push(new Paragraph({ spacing: { before: 60 }, children: [] }));

  /* ═══ INFO TABLE — PDF: Label(right,30%,accent-left-border) | Value(left,70%)
     Word: Value(left=cell0) | Label(right=cell1,accent-left-border) ═══ */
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
    children.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      rows: infoData.map((r, i) => new TableRow({
        children: [
          cell([
            r.bold
              ? centerPara([arRun(r.val, { bold: true, size: 13, color: DARK })])
              : arPara([arRun(r.val, { size: 12, color: DARK })]),
          ], { w: 70, bg: i % 2 === 0 ? WHITE : BG }),

          cell([
            arPara([arRun(r.ar, { bold: true, size: 11, color: DARK })]),
            frPara([frRun(r.fr, { size: 9, color: MUTED })]),
          ], {
            w: 30,
            bg: i % 2 === 0 ? WHITE : BG,
            borders: {
              top: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
              bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
              right: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
              left: { style: BorderStyle.SINGLE, size: 4, color: ACCENT },
            },
          }),
        ],
      })),
    }));
  }

  children.push(new Paragraph({ spacing: { before: 80 }, children: [] }));

  /* ═══ FEES & EXPENSES TABLE ═══
     PDF (RTL): البيان(right,52%) | الأتعاب HT(24%) | المصاريف(left,24%)
     Word (LTR): المصاريف(left=cell0) | الأتعاب HT(cell1) | البيان(right=cell2) */
  const fRows: TableRow[] = [];

  fRows.push(new TableRow({
    children: [
      cell([arPara([arRun('المصاريف', { bold: true, size: 11, color: WHITE })])],
        { w: 24, bg: NAVY }),
      cell([arPara([arRun('الأتعاب HT', { bold: true, size: 11, color: WHITE })])],
        { w: 24, bg: NAVY }),
      cell([arPara([arRun('البيان / Désignation', { bold: true, size: 11, color: WHITE })])],
        { w: 52, bg: NAVY }),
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
      ].filter(Boolean).join(' ');

      fRows.push(new TableRow({
        children: [
          cell([arPara([
            arRun(caseLabel || `الملف ${idx + 1}`, { bold: true, size: 11, color: WHITE }),
            ...(caseInfo?.case_type ? [arRun(`  ${caseInfo.case_type}`, { size: 10, color: WHITE })] : []),
          ])], { colspan: 3, bg: CASE_BG }),
        ],
      }));

      fRows.push(new TableRow({
        children: [
          cell([frPara([frRun('—', { size: 11, color: MUTED })])],
            { w: 24, bg: idx % 2 === 0 ? WHITE : BG }),
          cell([frPara([frRun(fcFees > 0 ? fmtAmt(fcFees) : '—', { size: 11, color: fcFees > 0 ? DARK : MUTED })])],
            { w: 24, bg: idx % 2 === 0 ? WHITE : BG }),
          cell([
            arPara([arRun('أتعاب المحاماة', { size: 11, color: DARK })]),
            frPara([frRun("Honoraires d'avocat HT", { size: 9, color: MUTED })]),
          ], { w: 52, bg: idx % 2 === 0 ? WHITE : BG }),
        ],
      }));

      for (const item of fcItems) {
        fRows.push(new TableRow({
          children: [
            cell([frPara([frRun(fmtAmt(Number(item.amount)), { size: 10, color: DARK })])],
              { w: 24, bg: BG }),
            cell([frPara([frRun('—', { size: 10, color: MUTED })])],
              { w: 24, bg: BG }),
            cell([arPara([
              arRun(`· ${item.description}`, { size: 10, color: DARK }),
              frRun('  Débours', { size: 9, color: MUTED }),
            ], { indent: { right: 140 } })], { w: 52, bg: BG }),
          ],
        }));
      }

      fRows.push(new TableRow({
        children: [
          cell([frPara([frRun(fmtAmt(fcExpenses), { bold: true, size: 10, color: DARK })])],
            { w: 24, bg: BG }),
          cell([frPara([frRun(fmtAmt(fcFees), { bold: true, size: 10, color: DARK })])],
            { w: 24, bg: BG }),
          cell([arPara([
            arRun('إجمالي الملف', { bold: true, size: 10, color: DARK }),
            frRun('  Sous-total dossier', { size: 8, color: MUTED }),
          ])], { w: 52, bg: BG }),
        ],
      }));
    }
  } else if (allItems.length > 0) {
    if (lawyerFeesHT > 0) {
      fRows.push(new TableRow({
        children: [
          cell([frPara([frRun('—', { size: 11, color: MUTED })])], { w: 24 }),
          cell([frPara([frRun(fmtAmt(lawyerFeesHT), { size: 11, color: DARK })])], { w: 24 }),
          cell([
            arPara([arRun('أتعاب المحاماة', { size: 11, color: DARK })]),
            frPara([frRun("Honoraires d'avocat HT", { size: 9, color: MUTED })]),
          ], { w: 52 }),
        ],
      }));
    }
    for (let idx = 0; idx < allItems.length; idx++) {
      const item = allItems[idx];
      fRows.push(new TableRow({
        children: [
          cell([frPara([frRun(fmtAmt(Number(item.amount)), { size: 11, color: DARK })])],
            { w: 24, bg: idx % 2 === 0 ? BG : WHITE }),
          cell([arPara([
            arRun(`· ${item.description}`, { size: 11, color: DARK }),
          ])], { colspan: 2, bg: idx % 2 === 0 ? BG : WHITE }),
        ],
      }));
    }
  } else if (lawyerFeesHT > 0) {
    fRows.push(new TableRow({
      children: [
        cell([frPara([frRun('—', { size: 11, color: MUTED })])], { w: 24 }),
        cell([frPara([frRun(fmtAmt(lawyerFeesHT), { size: 11, color: DARK })])], { w: 24 }),
        cell([
          arPara([arRun('أتعاب المحاماة', { size: 11, color: DARK })]),
          frPara([frRun("Honoraires d'avocat HT", { size: 9, color: MUTED })]),
        ], { w: 52 }),
      ],
    }));
  }

  /* ═══ Summary separator ═══ */
  fRows.push(new TableRow({
    children: [
      cell([new Paragraph({ children: [] })], { colspan: 3, bg: BG,
        pad: { top: 8, bottom: 8, left: 0, right: 0 } }),
    ],
  }));

  /* Total honoraires HT */
  fRows.push(new TableRow({
    children: [
      cell([frPara([frRun('—', { size: 11, color: MUTED })])], { w: 24, bg: BG }),
      cell([frPara([frRun(fmtAmt(lawyerFeesHT), { bold: true, size: 11, color: lawyerFeesHT > 0 ? DARK : MUTED })])],
        { w: 24, bg: BG }),
      cell([
        arPara([arRun('مجموع الأتعاب HT', { bold: true, size: 11, color: DARK })]),
        frPara([frRun('Total honoraires HT', { size: 8, color: MUTED })]),
      ], { w: 52, bg: BG }),
    ],
  }));

  /* Total débours */
  fRows.push(new TableRow({
    children: [
      cell([frPara([frRun(fmtAmt(totalExpenses), { bold: true, size: 11, color: totalExpenses > 0 ? DARK : MUTED })])],
        { w: 24 }),
      cell([frPara([frRun('—', { size: 11, color: MUTED })])], { w: 24 }),
      cell([
        arPara([arRun('مجموع المصاريف القضائية', { bold: true, size: 11, color: DARK })]),
        frPara([frRun('Total débours', { size: 8, color: MUTED })]),
      ], { w: 52 }),
    ],
  }));

  /* TVA */
  fRows.push(new TableRow({
    children: [
      cell([frPara([frRun(fmtAmt(taxAmount), { size: 10, color: MUTED })])],
        { w: 24, bg: BG }),
      cell([arPara([
        arRun(`الضريبة على القيمة المضافة ${taxRate > 0 ? taxRate : 0}%`, { size: 10, color: MUTED }),
        frRun(`  TVA ${taxRate > 0 ? taxRate : 0}%`, { size: 9, color: MUTED }),
      ])], { colspan: 2, bg: BG }),
    ],
  }));

  /* Total TTC */
  fRows.push(new TableRow({
    children: [
      cell([frPara([frRun(`${fmtAmt(totalAmount)} MAD`, { bold: true, size: 13, color: WHITE })])],
        { w: 24, bg: NAVY }),
      cell([arPara([
        arRun('المجموع الإجمالي شاملاً الضريبة', { bold: true, size: 12, color: WHITE }),
        frRun('  Total TTC', { size: 10, color: WHITE }),
      ])], { colspan: 2, bg: NAVY }),
    ],
  }));

  children.push(new Table({
    rows: fRows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
  }));

  children.push(new Paragraph({ spacing: { before: 60 }, children: [] }));

  /* ═══ AMOUNT IN WORDS ═══ */
  children.push(new Paragraph({
    alignment: AlignmentType.START,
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
    bidirectional: false,
    spacing: { after: 60 },
    shading: { type: ShadingType.CLEAR, fill: BG },
    border: { left: { style: BorderStyle.SINGLE, size: 4, color: ACCENT } },
    children: [
      frRun('  Montant en lettres : ', { size: 11, color: DARK }),
      frRun(tafkeetFr, { bold: true, size: 11, color: NAVY }),
      frRun('.  ', { size: 11, color: DARK }),
    ],
  }));

  /* ═══ NOTES ═══ */
  if (statement.notes) {
    children.push(new Paragraph({
      alignment: AlignmentType.START,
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

  /* ═══ SEPARATOR ═══ */
  children.push(new Paragraph({
    spacing: { before: 40, after: 40 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER } },
    children: [],
  }));

  /* ═══ LEGAL STATEMENT ═══ */
  children.push(new Paragraph({
    alignment: AlignmentType.START,
    bidirectional: true,
    spacing: { after: 30, line: 340 },
    shading: { type: ShadingType.CLEAR, fill: BG },
    border: { right: { style: BorderStyle.SINGLE, size: 5, color: ACCENT } },
    children: [arRun('  ' + legalAr + '  ', { size: 11, color: DARK })],
  }));

  children.push(new Paragraph({
    alignment: AlignmentType.LEFT,
    bidirectional: false,
    spacing: { after: 80, line: 340 },
    border: { left: { style: BorderStyle.SINGLE, size: 5, color: ACCENT } },
    children: [frRun('  ' + legalFr + '  ', { size: 11, color: DARK })],
  }));

  /* ═══ SIGNATURE ═══ */
  children.push(centerPara([arRun('وقعه الأستاذ', { size: 11, color: MUTED })], { spacing: { before: 40 } }));
  children.push(centerPara([arRun(lawyerAr || lawyerFr || '', { bold: true, size: 12, color: DARK })], { spacing: { after: 20 } }));
  children.push(new Paragraph({ spacing: { before: 200 }, children: [] }));

  /* ═══ FOOTER ═══ */
  if (address || email) {
    children.push(centerPara(
      [frRun(`${address}${address && email ? '  ·  ' : ''}${email}`, { size: 9, color: MUTED })],
      { spacing: { before: 20 } },
    ));
  }

  children.push(new Paragraph({
    spacing: { before: 30, after: 30 },
    border: { top: { style: BorderStyle.SINGLE, size: 3, color: ACCENT } },
    children: [],
  }));

  /* ═══ SECURITY BAR ═══
     PDF (RTL): SealQR(right) | code(center) | VerifyQR(left)
     Word (LTR): VerifyQR(left=cell0) | code(center=cell1) | SealQR(right=cell2) */
  const secLabel = centerPara([
    arRun('شريط التحقق الأمني — Bande de sécurité', { bold: true, size: 8, color: WHITE }),
    frRun('    ' + statement.statement_number, { size: 7, color: WHITE }),
  ]);

  const secCells: TableCell[] = [];

  if (qrVerifyBuf && qrVerifyBuf.length > 100) {
    secCells.push(cell([
      new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new ImageRun({ data: qrVerifyBuf, transformation: { width: 52, height: 52 }, type: 'png' }),
      ] }),
      centerPara([arRun('رابط التحقق', { size: 6, color: MUTED })], { spacing: { before: 10 } }),
      centerPara([frRun('Lien de vérification', { size: 5, color: MUTED })]),
    ], { w: 18, bg: BG, vAlign: VerticalAlign.CENTER, pad: CELL_PAD_SM }));
  }

  secCells.push(cell([
    centerPara([arRun('ختم التحقق الرقمي', { bold: true, size: 7, color: MUTED })], { spacing: { before: 10 } }),
    centerPara([frRun(sealCode, { size: 8, color: ACCENT, font: 'Courier New' })], { spacing: { before: 10 } }),
    centerPara([arRun('وثيقة صادرة إلكترونياً — Document authentifié électroniquement', { size: 6, color: MUTED })], { spacing: { before: 10 } }),
  ], {
    w: qrSealBuf && qrVerifyBuf ? 64 : 100,
    vAlign: VerticalAlign.CENTER,
    pad: CELL_PAD_SM,
  }));

  if (qrSealBuf && qrSealBuf.length > 100) {
    secCells.push(cell([
      new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new ImageRun({ data: qrSealBuf, transformation: { width: 52, height: 52 }, type: 'png' }),
      ] }),
      centerPara([arRun('رمز التوثيق', { size: 6, color: MUTED })], { spacing: { before: 10 } }),
      centerPara([frRun("Code d'authenticité", { size: 5, color: MUTED })]),
    ], { w: 18, bg: BG, vAlign: VerticalAlign.CENTER, pad: CELL_PAD_SM }));
  }

  children.push(new Table({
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
          cell([secLabel], {
            colspan: secCells.length,
            bg: ACCENT,
            borders: NO_BORDER(),
            pad: { top: 15, bottom: 15, left: 80, right: 80 },
          }),
        ],
      }),
      new TableRow({ children: secCells }),
    ],
  }));

  /* ═══ DOCUMENT ═══ */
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
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
        },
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
