/**
 * Legal Requests Word (.docx) Export
 * Generates formal Arabic RTL documents for:
 *  - طلب تسجيل نيابة
 *  - طلب تنفيذ حكم
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { saveAs } from 'file-saver';

/* ── Constants ─────────────────────────────────────────────────────── */

const AR_FONT  = 'Traditional Arabic';
const NAVY     = '1B3A5C';
const GOLD     = 'B8860B';
const BORDER_C = 'CCCCCC';
const MUTED    = '6B7280';
const BG_HDR   = 'EEF2F7';

/* ── Helpers ───────────────────────────────────────────────────────── */

const todayAr = () =>
  new Date().toLocaleDateString('ar-MA-u-nu-latn', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });

const border = (color = BORDER_C) => ({
  top:    { style: BorderStyle.SINGLE, size: 1, color },
  bottom: { style: BorderStyle.SINGLE, size: 1, color },
  left:   { style: BorderStyle.SINGLE, size: 1, color },
  right:  { style: BorderStyle.SINGLE, size: 1, color },
});

const noBorder = () => ({
  top:    { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left:   { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right:  { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
});

const arRun = (text: string, opts?: {
  bold?: boolean; size?: number; color?: string; underline?: boolean;
}) =>
  new TextRun({
    text,
    font: AR_FONT,
    bold: opts?.bold ?? false,
    size: (opts?.size ?? 24),
    color: opts?.color,
    rightToLeft: true,
    underline: opts?.underline ? {} : undefined,
  });

const arPara = (
  runs: TextRun[],
  align: typeof AlignmentType[keyof typeof AlignmentType] = AlignmentType.RIGHT,
  spacing?: { before?: number; after?: number },
) =>
  new Paragraph({
    bidirectional: true,
    alignment: align,
    spacing: { before: spacing?.before ?? 80, after: spacing?.after ?? 80 },
    children: runs,
  });

const emptyLine = (n = 1): Paragraph[] =>
  Array.from({ length: n }, () => new Paragraph({
    children: [new TextRun({ text: '' })],
    spacing: { before: 0, after: 40 },
  }));

/* ── Two-column info row (label | value) ───────────────────────────── */

const infoRow = (label: string, value: string) =>
  new TableRow({
    children: [
      // value — left cell
      new TableCell({
        borders: noBorder(),
        verticalAlign: VerticalAlign.CENTER,
        width: { size: 65, type: WidthType.PERCENTAGE },
        children: [
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.RIGHT,
            spacing: { before: 60, after: 60 },
            children: [arRun(value, { size: 22 })],
          }),
        ],
      }),
      // label — right cell
      new TableCell({
        borders: noBorder(),
        verticalAlign: VerticalAlign.CENTER,
        width: { size: 35, type: WidthType.PERCENTAGE },
        shading: { fill: BG_HDR },
        children: [
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.RIGHT,
            spacing: { before: 60, after: 60 },
            children: [arRun(label, { bold: true, size: 22, color: NAVY })],
          }),
        ],
      }),
    ],
  });

const infoTable = (rows: [string, string][]) =>
  new Table({
    layout: TableLayoutType.FIXED,
    visuallyRightToLeft: true,
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: border(),
    rows: rows.map(([l, v]) => infoRow(l, v)),
  });

/* ── Page header block ─────────────────────────────────────────────── */

const makeHeader = (lawyerName: string, barNumber: string, city: string) => [
  arPara([arRun('المملكة المغربية', { bold: true, size: 26, color: NAVY })], AlignmentType.CENTER, { after: 40 }),
  arPara([arRun('هيئة المحامين', { size: 22, color: MUTED })], AlignmentType.CENTER, { after: 40 }),
  arPara([arRun(`الأستاذ ${lawyerName}`, { bold: true, size: 28, color: NAVY })], AlignmentType.CENTER, { after: 20 }),
  arPara([arRun(`محامٍ مقبول لدى هيئة المحامين — رقم التسجيل: ${barNumber}`, { size: 22, color: MUTED })], AlignmentType.CENTER, { after: 20 }),
  arPara([arRun(`المدينة: ${city}`, { size: 22, color: MUTED })], AlignmentType.CENTER, { after: 120 }),
  // separator
  new Paragraph({
    border: { bottom: { style: BorderStyle.SINGLE, size: 3, color: GOLD } },
    children: [],
    spacing: { after: 200 },
  }),
];

/* ── Date + destination block ───────────────────────────────────────── */

const makeDestination = (to: string) => [
  arPara([arRun(`${city_to_date()}`, { size: 22, color: MUTED })], AlignmentType.LEFT, { after: 160 }),
  arPara([arRun('إلى:', { bold: true, size: 24, color: NAVY })], AlignmentType.RIGHT, { after: 20 }),
  arPara([arRun(to, { bold: true, size: 26, color: NAVY })], AlignmentType.RIGHT, { after: 80 }),
  arPara([arRun('تحيَّة طيبة وبعد،', { size: 24 })], AlignmentType.RIGHT, { before: 80, after: 160 }),
];

function city_to_date() {
  return `${todayAr()}`;
}

/* ── Signature block ───────────────────────────────────────────────── */

const makeSignature = (lawyerName: string) => [
  ...emptyLine(2),
  arPara([arRun('وتفضلوا بقبول فائق التحية والاحترام', { size: 22 })], AlignmentType.RIGHT, { after: 120 }),
  arPara([arRun('المحامي:', { bold: true, size: 22, color: NAVY })], AlignmentType.RIGHT, { after: 40 }),
  arPara([arRun(lawyerName, { bold: true, size: 24, color: NAVY })], AlignmentType.RIGHT, { after: 280 }),
  arPara([arRun('الختم والتوقيع', { size: 22, color: MUTED })], AlignmentType.RIGHT, { after: 0 }),
];

/* ══════════════════════════════════════════════════════════════════════
   1) طلب تسجيل نيابة
══════════════════════════════════════════════════════════════════════ */

export interface NiyabaFields {
  lawyerName: string;
  barNumber: string;
  city: string;
  court: string;
  courtPresident: string;
  clientName: string;
  caseNumber: string;
  caseNature: string;
  opposingParty: string;
}

export async function downloadNiyabaWord(fields: NiyabaFields): Promise<void> {
  const {
    lawyerName, barNumber, city, court, courtPresident,
    clientName, caseNumber, caseNature, opposingParty,
  } = fields;

  const sections = [
    ...makeHeader(lawyerName, barNumber, city),
    ...makeDestination(`السيد ${courtPresident}، ${court}`),

    // Subject line
    arPara([arRun('الموضوع: ', { bold: true, size: 24, color: NAVY }), arRun('طلب تسجيل نيابة', { bold: true, size: 24 })], AlignmentType.RIGHT, { after: 120 }),

    // Body
    arPara([
      arRun('يتشرف الأستاذ ', { size: 24 }),
      arRun(lawyerName, { bold: true, size: 24 }),
      arRun(' المحامي المقبول لدى هيئة المحامين، رقم التسجيل ', { size: 24 }),
      arRun(barNumber, { bold: true, size: 24 }),
      arRun('، بإعلامكم بأنه قد أُسندت إليه النيابة من طرف موكله السيد/السيدة:', { size: 24 }),
    ], AlignmentType.RIGHT, { before: 80, after: 60 }),

    ...emptyLine(1),

    // Info table
    infoTable([
      ['اسم الموكل', clientName || '—'],
      ['طبيعة القضية', caseNature || '—'],
      ['رقم الملف', caseNumber || '—'],
      ['الطرف الآخر', opposingParty || '—'],
      ['المحكمة المختصة', court || '—'],
    ]),

    ...emptyLine(1),

    arPara([
      arRun('وعليه، يلتمس الأستاذ ', { size: 24 }),
      arRun(lawyerName, { bold: true, size: 24 }),
      arRun(' من السيد الرئيس تسجيل نيابته في الملف المشار إليه أعلاه، مع إخباره بكل إجراء يتعلق بهذه القضية.', { size: 24 }),
    ], AlignmentType.RIGHT, { before: 80, after: 80 }),

    ...makeSignature(lawyerName),
  ];

  const doc = new Document({
    sections: [{
      properties: {
        page: {
          margin: { top: 720, bottom: 720, left: 1008, right: 1008 },
        },
      },
      children: sections,
    }],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `طلب-تسجيل-نيابة-${clientName || 'موكل'}-${new Date().toISOString().slice(0, 10)}.docx`);
}

/* ══════════════════════════════════════════════════════════════════════
   2) طلب تنفيذ حكم
══════════════════════════════════════════════════════════════════════ */

export interface TanfeethFields {
  lawyerName: string;
  barNumber: string;
  city: string;
  court: string;
  judgmentNumber: string;
  judgmentDate: string;
  issuingCourt: string;
  creditorName: string;
  debtorName: string;
  amount: string;
  notes: string;
}

export async function downloadTanfeethWord(fields: TanfeethFields): Promise<void> {
  const {
    lawyerName, barNumber, city, court,
    judgmentNumber, judgmentDate, issuingCourt,
    creditorName, debtorName, amount, notes,
  } = fields;

  const sections = [
    ...makeHeader(lawyerName, barNumber, city),
    ...makeDestination(`السيد رئيس كتابة الضبط\n${court}`),

    // Subject
    arPara([
      arRun('الموضوع: ', { bold: true, size: 24, color: NAVY }),
      arRun('طلب تنفيذ حكم قضائي', { bold: true, size: 24 }),
    ], AlignmentType.RIGHT, { after: 80 }),

    arPara([
      arRun('المرجع: الحكم عدد ', { size: 23 }),
      arRun(judgmentNumber, { bold: true, size: 23 }),
      arRun(' الصادر بتاريخ ', { size: 23 }),
      arRun(judgmentDate, { bold: true, size: 23 }),
      issuingCourt ? arRun(` عن ${issuingCourt}`, { size: 23 }) : arRun('', {}),
    ], AlignmentType.RIGHT, { after: 160 }),

    // Body paragraph
    arPara([
      arRun('يُشرف الأستاذ ', { size: 24 }),
      arRun(lawyerName, { bold: true, size: 24 }),
      arRun('، المحامي المقبول لدى هيئة المحامين رقم التسجيل ', { size: 24 }),
      arRun(barNumber, { bold: true, size: 24 }),
      arRun('، النائب عن موكله السيد/السيدة ', { size: 24 }),
      arRun(creditorName, { bold: true, size: 24 }),
      arRun('، أن يلتمس من السيد رئيس كتابة الضبط اتخاذ الإجراءات اللازمة لتنفيذ الحكم القضائي الآتي بيانه:', { size: 24 }),
    ], AlignmentType.RIGHT, { before: 80, after: 80 }),

    ...emptyLine(1),

    // Info table
    infoTable([
      ['رقم الحكم', judgmentNumber || '—'],
      ['تاريخ الحكم', judgmentDate || '—'],
      ['المحكمة المُصدِرة', issuingCourt || court || '—'],
      ['المحكوم له (الدائن)', creditorName || '—'],
      ['المحكوم عليه (المدين)', debtorName || '—'],
      ...(amount ? [['المبلغ المحكوم به', `${amount} درهم`] as [string, string]] : []),
    ]),

    ...emptyLine(1),

    arPara([
      arRun('وعليه، يلتمس منكم المضي في إجراءات التنفيذ وفق أحكام قانون المسطرة المدنية، مع إشعاره بكل إجراء يتخذ في هذا الشأن.', { size: 24 }),
    ], AlignmentType.RIGHT, { before: 80, after: 80 }),

    ...(notes ? [
      arPara([arRun(`ملاحظات: ${notes}`, { size: 22, color: MUTED })], AlignmentType.RIGHT, { before: 40, after: 80 }),
    ] : []),

    ...makeSignature(lawyerName),
  ];

  const doc = new Document({
    sections: [{
      properties: {
        page: {
          margin: { top: 720, bottom: 720, left: 1008, right: 1008 },
        },
      },
      children: sections,
    }],
  });

  const blob = await Packer.toBlob(doc);
  saveAs(blob, `طلب-تنفيذ-حكم-${judgmentNumber || 'حكم'}-${new Date().toISOString().slice(0, 10)}.docx`);
}
