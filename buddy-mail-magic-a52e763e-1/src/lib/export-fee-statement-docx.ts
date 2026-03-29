/**
 * Fee Statement Word (.docx) Export
 * Matches PDF design exactly: same palette, layout, 3-column fees table,
 * bilingual header, security bar with QR codes.
 *
 * IMPORTANT: Word renders table cells LEFT→RIGHT regardless of RTL settings.
 * So to match the PDF's RTL layout (Arabic=RIGHT, French=LEFT), we put
 * French/left content FIRST in each row, Arabic/right content LAST.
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
import type { FeeStatementRecord } from '@/hooks/useFeeStatements';
import { formatDateArabic, numberToArabicWords, fmtMoney } from '@/lib/formatters';

const DARK   = '2c3e50';
const ACCENT = '5b7fa6';
const BORDER = 'd4dce8';
const BG     = 'f8f9fb';
const WHITE  = 'ffffff';
const MUTED  = '8496aa';
const NAVY   = '1a3a5c';
const CASE_BG = '2a4a6e';

const FONT = 'Arial';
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

const noBorder = () => {
  const none = { style: BorderStyle.NONE, size: 0, color: WHITE };
  return { top: none, bottom: none, left: none, right: none };
};

const thinBorder = (color = BORDER) => {
  const b = { style: BorderStyle.SINGLE, size: 1, color };
  return { top: b, bottom: b, left: b, right: b };
};

function rtlPara(children: TextRun[], opts: { alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]; spacing?: { before?: number; after?: number }; indent?: { right?: number } } = {}): Paragraph {
  return new Paragraph({
    alignment: opts.alignment || AlignmentType.RIGHT,
    bidirectional: true,
    spacing: opts.spacing || { before: 0, after: 0 },
    indent: opts.indent,
    children,
  });
}

function ltrPara(children: TextRun[], opts: { alignment?: (typeof AlignmentType)[keyof typeof AlignmentType]; spacing?: { before?: number; after?: number } } = {}): Paragraph {
  return new Paragraph({
    alignment: opts.alignment || AlignmentType.LEFT,
    spacing: opts.spacing || { before: 0, after: 0 },
    children,
  });
}

function rtlRun(text: string, opts: { bold?: boolean; size?: number; color?: string } = {}): TextRun {
  return new TextRun({ text, font: FONT, size: (opts.size || 12) * 2, bold: opts.bold, color: opts.color || DARK, rightToLeft: true });
}

function ltrRun(text: string, opts: { bold?: boolean; size?: number; color?: string; font?: string } = {}): TextRun {
  return new TextRun({ text, font: opts.font || FONT, size: (opts.size || 12) * 2, bold: opts.bold, color: opts.color || DARK, rightToLeft: false });
}

function mkCell(children: Paragraph[], opts: {
  width?: number; shading?: string; borders?: ReturnType<typeof thinBorder>;
  columnSpan?: number; verticalAlign?: (typeof VerticalAlign)[keyof typeof VerticalAlign];
  margins?: { top?: number; bottom?: number; left?: number; right?: number };
} = {}): TableCell {
  return new TableCell({
    children,
    width: opts.width ? { size: opts.width, type: WidthType.PERCENTAGE } : undefined,
    shading: opts.shading ? { type: ShadingType.CLEAR, fill: opts.shading } : undefined,
    borders: opts.borders || thinBorder(),
    columnSpan: opts.columnSpan,
    verticalAlign: opts.verticalAlign,
    margins: opts.margins || { top: 40, bottom: 40, left: 80, right: 80 },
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

  const children: (Paragraph | Table)[] = [];

  /* ══════════════ HEADER — 3 columns ══════════════
     PDF: RIGHT=Arabic | CENTER=⚖ | LEFT=French
     Word LTR table: cell[0]=left, cell[2]=right
     So: French(left) | ⚖(center) | Arabic(right) */
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    rows: [new TableRow({
      children: [
        mkCell([
          ltrPara([ltrRun(`Maître ${lawyerFr}`, { bold: true, size: 15, color: DARK })]),
          ltrPara([ltrRun(barLineFr, { size: 12, color: ACCENT })], { spacing: { before: 40 } }),
          ...(phone ? [ltrPara([ltrRun(`Tél : ${phone}`, { size: 11, color: MUTED })], { spacing: { before: 30 } })] : []),
        ], { width: 38, borders: noBorder() }),

        mkCell([
          new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 20, after: 20 }, children: [
            ltrRun('Scales of Justice', { size: 9, color: ACCENT, bold: true }),
          ] }),
        ], { width: 24, borders: noBorder(), verticalAlign: VerticalAlign.CENTER }),

        mkCell([
          rtlPara([rtlRun(`الأستاذ ${lawyerAr}`, { bold: true, size: 15, color: DARK })]),
          rtlPara([rtlRun(barLineAr, { size: 12, color: ACCENT })], { spacing: { before: 40 } }),
          ...(phone ? [rtlPara([
            rtlRun('رقم الهاتف: ', { size: 11, color: MUTED }),
            ltrRun(phone, { size: 11, color: MUTED }),
          ], { spacing: { before: 30 } })] : []),
        ], { width: 38, borders: noBorder() }),
      ],
    })],
  }));

  /* ══════════════ ACCENT SEPARATOR ══════════════ */
  children.push(new Paragraph({
    spacing: { before: 60, after: 80 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 3, color: ACCENT } },
    children: [],
  }));

  /* ══════════════ TITLE ROW ══════════════
     PDF: RIGHT="بيان الأتعاب" | CENTER=number | LEFT="Note d'honoraires"
     Word: Note(left) | number(center) | بيان(right) */
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    rows: [new TableRow({
      children: [
        mkCell([ltrPara([ltrRun("Note d'honoraires", { bold: true, size: 20, color: DARK })])],
          { width: 36, borders: noBorder() }),
        mkCell([new Paragraph({ alignment: AlignmentType.CENTER, children: [
          ltrRun(statement.statement_number, { bold: true, size: 12, color: ACCENT }),
        ] })], { width: 28, borders: noBorder(), shading: BG }),
        mkCell([rtlPara([rtlRun('بيان الأتعاب', { bold: true, size: 20, color: DARK })])],
          { width: 36, borders: noBorder() }),
      ],
    })],
  }));

  /* ══════════════ DATE ══════════════
     PDF: RIGHT=Arabic date | LEFT=French date
     Word: French(left) | Arabic(right) */
  children.push(new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
    rows: [new TableRow({
      children: [
        mkCell([ltrPara([ltrRun(`${city ? `${city}, ` : ''}${frDate}`, { size: 11, color: MUTED })])],
          { width: 50, borders: noBorder() }),
        mkCell([rtlPara([rtlRun(`${cityInAr ? `${cityInAr}، ` : ''}${arDate}`, { size: 11, color: MUTED })])],
          { width: 50, borders: noBorder() }),
      ],
    })],
  }));

  children.push(new Paragraph({ spacing: { before: 80 }, children: [] }));

  /* ══════════════ INFO TABLE ══════════════
     PDF: RIGHT=Label(with accent left border) | LEFT=Value
     Word: Value(left) | Label(right, with accent LEFT border = left side of right cell) */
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
          mkCell([
            new Paragraph({
              alignment: r.bold ? AlignmentType.CENTER : AlignmentType.RIGHT,
              bidirectional: true,
              children: [rtlRun(r.val, { bold: r.bold, size: r.bold ? 13 : 12, color: DARK })],
            }),
          ], { width: 70, shading: i % 2 === 0 ? WHITE : BG }),
          mkCell([
            rtlPara([rtlRun(r.ar, { bold: true, size: 12, color: DARK })]),
            ltrPara([ltrRun(r.fr, { size: 10, color: MUTED })]),
          ], {
            width: 30,
            shading: i % 2 === 0 ? WHITE : BG,
            borders: { ...thinBorder(), left: { style: BorderStyle.SINGLE, size: 4, color: ACCENT } },
          }),
        ],
      })),
    }));
  }

  children.push(new Paragraph({ spacing: { before: 100 }, children: [] }));

  /* ══════════════ FEES & EXPENSES TABLE ══════════════
     PDF (RTL): البيان(right,52%) | الأتعاب HT(24%) | المصاريف(left,24%)
     Word (LTR): المصاريف(left) | الأتعاب HT(center) | البيان(right) */
  const feesRows: TableRow[] = [];

  feesRows.push(new TableRow({
    children: [
      mkCell([ltrPara([ltrRun('المصاريف', { bold: true, size: 11, color: WHITE })])],
        { width: 24, shading: NAVY }),
      mkCell([ltrPara([ltrRun('الأتعاب HT', { bold: true, size: 11, color: WHITE })])],
        { width: 24, shading: NAVY }),
      mkCell([rtlPara([rtlRun('البيان / Désignation', { bold: true, size: 11, color: WHITE })])],
        { width: 52, shading: NAVY }),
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

      feesRows.push(new TableRow({
        children: [
          mkCell([rtlPara([
            rtlRun(caseLabel || `الملف ${idx + 1}`, { bold: true, size: 11, color: WHITE }),
            ...(caseInfo?.case_type ? [rtlRun(`  ${caseInfo.case_type}`, { size: 10, color: WHITE })] : []),
          ])], { columnSpan: 3, shading: CASE_BG }),
        ],
      }));

      feesRows.push(new TableRow({
        children: [
          mkCell([ltrPara([ltrRun('—', { size: 12, color: MUTED })])],
            { width: 24, shading: idx % 2 === 0 ? WHITE : BG }),
          mkCell([ltrPara([ltrRun(fcFees > 0 ? fmtAmt(fcFees) : '—', { size: 12, color: fcFees > 0 ? DARK : MUTED })])],
            { width: 24, shading: idx % 2 === 0 ? WHITE : BG }),
          mkCell([
            rtlPara([rtlRun('أتعاب المحاماة', { size: 12, color: DARK })]),
            ltrPara([ltrRun("Honoraires d'avocat HT", { size: 10, color: MUTED })]),
          ], { width: 52, shading: idx % 2 === 0 ? WHITE : BG }),
        ],
      }));

      for (const item of fcItems) {
        feesRows.push(new TableRow({
          children: [
            mkCell([ltrPara([ltrRun(fmtAmt(Number(item.amount)), { size: 11, color: DARK })])], { width: 24, shading: BG }),
            mkCell([ltrPara([ltrRun('—', { size: 11, color: MUTED })])], { width: 24, shading: BG }),
            mkCell([rtlPara([
              ltrRun('· ', { size: 11, color: ACCENT }),
              rtlRun(item.description, { size: 11, color: DARK }),
              ltrRun('  Débours', { size: 10, color: MUTED }),
            ], { indent: { right: 200 } })], { width: 52, shading: BG }),
          ],
        }));
      }

      feesRows.push(new TableRow({
        children: [
          mkCell([ltrPara([ltrRun(fmtAmt(fcExpenses), { bold: true, size: 11, color: DARK })])],
            { width: 24, shading: BG }),
          mkCell([ltrPara([ltrRun(fmtAmt(fcFees), { bold: true, size: 11, color: DARK })])],
            { width: 24, shading: BG }),
          mkCell([
            rtlPara([
              rtlRun('إجمالي الملف', { bold: true, size: 11, color: DARK }),
              ltrRun('  Sous-total dossier', { size: 9, color: MUTED }),
            ]),
          ], { width: 52, shading: BG }),
        ],
      }));
    }
  } else if (allItems.length > 0) {
    if (lawyerFeesHT > 0) {
      feesRows.push(new TableRow({
        children: [
          mkCell([ltrPara([ltrRun('—', { size: 12, color: MUTED })])], { width: 24 }),
          mkCell([ltrPara([ltrRun(fmtAmt(lawyerFeesHT), { size: 12, color: DARK })])], { width: 24 }),
          mkCell([
            rtlPara([rtlRun('أتعاب المحاماة', { size: 12, color: DARK })]),
            ltrPara([ltrRun("Honoraires d'avocat HT", { size: 10, color: MUTED })]),
          ], { width: 52 }),
        ],
      }));
    }
    for (let idx = 0; idx < allItems.length; idx++) {
      const item = allItems[idx];
      feesRows.push(new TableRow({
        children: [
          mkCell([ltrPara([ltrRun(fmtAmt(Number(item.amount)), { size: 12, color: DARK })])],
            { width: 24, shading: idx % 2 === 0 ? BG : WHITE }),
          mkCell([rtlPara([
            ltrRun('· ', { size: 11, color: ACCENT }),
            rtlRun(item.description, { size: 12, color: DARK }),
          ])], { columnSpan: 2, shading: idx % 2 === 0 ? BG : WHITE }),
        ],
      }));
    }
  } else if (lawyerFeesHT > 0) {
    feesRows.push(new TableRow({
      children: [
        mkCell([ltrPara([ltrRun('—', { size: 12, color: MUTED })])], { width: 24 }),
        mkCell([ltrPara([ltrRun(fmtAmt(lawyerFeesHT), { size: 12, color: DARK })])], { width: 24 }),
        mkCell([
          rtlPara([rtlRun('أتعاب المحاماة', { size: 12, color: DARK })]),
          ltrPara([ltrRun("Honoraires d'avocat HT", { size: 10, color: MUTED })]),
        ], { width: 52 }),
      ],
    }));
  }

  feesRows.push(new TableRow({
    children: [
      mkCell([new Paragraph({ children: [] })], { columnSpan: 3, shading: BG,
        margins: { top: 10, bottom: 10, left: 0, right: 0 } }),
    ],
  }));

  feesRows.push(new TableRow({
    children: [
      mkCell([ltrPara([ltrRun('—', { size: 12, color: MUTED })])], { width: 24, shading: BG }),
      mkCell([ltrPara([ltrRun(fmtAmt(lawyerFeesHT), { bold: true, size: 12, color: lawyerFeesHT > 0 ? DARK : MUTED })])],
        { width: 24, shading: BG }),
      mkCell([
        rtlPara([rtlRun('مجموع الأتعاب HT', { bold: true, size: 11, color: DARK })]),
        ltrPara([ltrRun('Total honoraires HT', { size: 9, color: MUTED })]),
      ], { width: 52, shading: BG }),
    ],
  }));

  feesRows.push(new TableRow({
    children: [
      mkCell([ltrPara([ltrRun(fmtAmt(totalExpenses), { bold: true, size: 12, color: totalExpenses > 0 ? DARK : MUTED })])],
        { width: 24 }),
      mkCell([ltrPara([ltrRun('—', { size: 12, color: MUTED })])], { width: 24 }),
      mkCell([
        rtlPara([rtlRun('مجموع المصاريف القضائية', { bold: true, size: 11, color: DARK })]),
        ltrPara([ltrRun('Total débours', { size: 9, color: MUTED })]),
      ], { width: 52 }),
    ],
  }));

  feesRows.push(new TableRow({
    children: [
      mkCell([ltrPara([ltrRun(fmtAmt(taxAmount), { size: 11, color: MUTED })])], { width: 24, shading: BG }),
      mkCell([rtlPara([
        rtlRun(`الضريبة على القيمة المضافة ${taxRate > 0 ? taxRate : 0}%`, { size: 11, color: MUTED }),
        ltrRun(`  TVA ${taxRate > 0 ? taxRate : 0}%`, { size: 10, color: MUTED }),
      ])], { columnSpan: 2, shading: BG }),
    ],
  }));

  feesRows.push(new TableRow({
    children: [
      mkCell([ltrPara([ltrRun(`${fmtAmt(totalAmount)} MAD`, { bold: true, size: 14, color: WHITE })])],
        { width: 24, shading: NAVY }),
      mkCell([rtlPara([
        rtlRun('المجموع الإجمالي شاملاً الضريبة', { bold: true, size: 13, color: WHITE }),
        ltrRun('  Total TTC', { size: 11, color: WHITE }),
      ])], { columnSpan: 2, shading: NAVY }),
    ],
  }));

  children.push(new Table({
    rows: feesRows,
    width: { size: 100, type: WidthType.PERCENTAGE },
    layout: TableLayoutType.FIXED,
  }));

  children.push(new Paragraph({ spacing: { before: 80 }, children: [] }));

  /* ══════════════ AMOUNT IN WORDS ══════════════ */
  children.push(new Paragraph({
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    spacing: { after: 20 },
    shading: { type: ShadingType.CLEAR, fill: BG },
    border: { right: { style: BorderStyle.SINGLE, size: 4, color: ACCENT } },
    children: [
      rtlRun('  مبلغ قدره: ', { size: 11, color: DARK }),
      rtlRun(tafkeet, { bold: true, size: 11, color: NAVY }),
      rtlRun(' لا غير.  ', { size: 11, color: DARK }),
    ],
  }));

  children.push(new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { after: 80 },
    shading: { type: ShadingType.CLEAR, fill: BG },
    border: { left: { style: BorderStyle.SINGLE, size: 4, color: ACCENT } },
    children: [
      ltrRun('  Montant en lettres : ', { size: 11, color: DARK }),
      ltrRun(tafkeetFr, { bold: true, size: 11, color: NAVY }),
      ltrRun('.  ', { size: 11, color: DARK }),
    ],
  }));

  /* ══════════════ NOTES ══════════════ */
  if (statement.notes) {
    children.push(new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { after: 60 },
      shading: { type: ShadingType.CLEAR, fill: BG },
      border: { right: { style: BorderStyle.SINGLE, size: 4, color: ACCENT } },
      children: [
        rtlRun('  ملاحظات: ', { bold: true, size: 11, color: DARK }),
        rtlRun(statement.notes + '  ', { size: 11, color: DARK }),
      ],
    }));
  }

  /* ══════════════ SEPARATOR ══════════════ */
  children.push(new Paragraph({
    spacing: { before: 60, after: 60 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER } },
    children: [],
  }));

  /* ══════════════ LEGAL STATEMENT ══════════════ */
  children.push(new Paragraph({
    alignment: AlignmentType.RIGHT,
    bidirectional: true,
    spacing: { after: 40, line: 360 },
    shading: { type: ShadingType.CLEAR, fill: BG },
    border: { right: { style: BorderStyle.SINGLE, size: 6, color: ACCENT } },
    children: [rtlRun('  ' + legalAr + '  ', { size: 12, color: DARK })],
  }));

  children.push(new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { after: 100, line: 360 },
    border: { left: { style: BorderStyle.SINGLE, size: 6, color: ACCENT } },
    children: [ltrRun('  ' + legalFr + '  ', { size: 12, color: DARK })],
  }));

  /* ══════════════ SIGNATURE ══════════════ */
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 60 },
    children: [rtlRun('وقعه الأستاذ', { size: 12, color: MUTED })],
  }));
  children.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { after: 20 },
    children: [rtlRun(lawyerAr || lawyerFr || '', { bold: true, size: 13, color: DARK })],
  }));
  children.push(new Paragraph({ spacing: { before: 300 }, children: [] }));

  /* ══════════════ FOOTER ══════════════ */
  if (address || email) {
    children.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 40 },
      children: [ltrRun(`${address}${address && email ? '  ·  ' : ''}${email}`, { size: 10, color: MUTED })],
    }));
  }

  children.push(new Paragraph({
    spacing: { before: 40, after: 40 },
    border: { top: { style: BorderStyle.SINGLE, size: 3, color: ACCENT } },
    children: [],
  }));

  /* ══════════════ SECURITY BAR ══════════════
     PDF (RTL): Seal QR(right) | Seal code(center) | Verify QR(left)
     Word (LTR): Verify QR(left) | Seal code(center) | Seal QR(right) */
  const secBarLabel = new Paragraph({
    alignment: AlignmentType.CENTER,
    shading: { type: ShadingType.CLEAR, fill: ACCENT },
    children: [
      rtlRun('شريط التحقق الأمني — Bande de sécurité', { bold: true, size: 8, color: WHITE }),
      ltrRun('    ' + statement.statement_number, { size: 7, color: WHITE }),
    ],
  });

  const secRowCells: TableCell[] = [];

  if (qrVerifyBuf && qrVerifyBuf.length > 100) {
    secRowCells.push(mkCell([
      new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new ImageRun({ data: qrVerifyBuf, transformation: { width: 56, height: 56 }, type: 'png' }),
      ] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 20 }, children: [
        rtlRun('رابط التحقق', { size: 6, color: MUTED }),
      ] }),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [
        ltrRun('Lien de vérification', { size: 5, color: MUTED }),
      ] }),
    ], { width: 18, shading: BG, verticalAlign: VerticalAlign.CENTER,
      borders: { ...thinBorder(BORDER), right: { style: BorderStyle.SINGLE, size: 1, color: BORDER } } }));
  }

  secRowCells.push(mkCell([
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 20 }, children: [
      rtlRun('ختم التحقق الرقمي', { bold: true, size: 7, color: MUTED }),
    ] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 20 }, children: [
      ltrRun(sealCode, { size: 8, color: ACCENT, font: 'Courier New' }),
    ] }),
    new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 20 }, children: [
      rtlRun('وثيقة صادرة إلكترونياً — Document authentifié électroniquement', { size: 6, color: MUTED }),
    ] }),
  ], {
    width: qrSealBuf && qrVerifyBuf ? 64 : 100,
    verticalAlign: VerticalAlign.CENTER,
    borders: thinBorder(BORDER),
  }));

  if (qrSealBuf && qrSealBuf.length > 100) {
    secRowCells.push(mkCell([
      new Paragraph({ alignment: AlignmentType.CENTER, children: [
        new ImageRun({ data: qrSealBuf, transformation: { width: 56, height: 56 }, type: 'png' }),
      ] }),
      new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 20 }, children: [
        rtlRun('رمز التوثيق', { size: 6, color: MUTED }),
      ] }),
      new Paragraph({ alignment: AlignmentType.CENTER, children: [
        ltrRun("Code d'authenticité", { size: 5, color: MUTED }),
      ] }),
    ], { width: 18, shading: BG, verticalAlign: VerticalAlign.CENTER,
      borders: { ...thinBorder(BORDER), left: { style: BorderStyle.SINGLE, size: 1, color: BORDER } } }));
  }

  const secBarTable = new Table({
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
          mkCell([secBarLabel], {
            columnSpan: secRowCells.length,
            shading: ACCENT,
            borders: noBorder(),
            margins: { top: 20, bottom: 20, left: 80, right: 80 },
          }),
        ],
      }),
      new TableRow({ children: secRowCells }),
    ],
  });

  children.push(secBarTable);

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: FONT, size: 24, rightToLeft: true },
        },
      },
    },
    sections: [{
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1134, right: 1418, bottom: 1134, left: 1418 },
        },
      },
      children,
    }],
  });

  return Packer.toBlob(doc);
};

export const exportFeeStatementDocx = async (statement: FeeStatementRecord) => {
  const blob = await generateFeeStatementDocxBlob(statement);
  const clientName = statement.clients?.full_name || '';
  const fileName = `بيان_أتعاب_${clientName}_${statement.statement_number}.docx`;
  saveAs(blob, fileName);
};
