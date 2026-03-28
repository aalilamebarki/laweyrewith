/**
 * Invoice Word (.docx) Export — وصل أداء
 * Clean bilingual Arabic/French design
 * Arabic text: RTL, right-aligned
 * French text: LTR, center or left-aligned (NO rightToLeft)
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer as DocxFooter,
  Header as DocxHeader,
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
import type { InvoiceRecord } from '@/hooks/useInvoices';
import { formatDateArabic, numberToArabicWords } from '@/lib/formatters';
import { buildHeader, buildFooter, getPageMargins } from './reconstruct-letterhead';
import type { LetterheadStructure } from './parse-letterhead-structure';

/* ── Design tokens ────────────────────────────────────────────────── */
const FONT_AR = 'Traditional Arabic';
const FONT_FR = 'Calibri';
const NAVY   = '1a2a44';
const NAVY_L = '2c3e6b';
const GOLD   = 'b8943f';
const DARK   = '1e1e1e';
const GRAY   = '555555';
const LGRAY  = '888888';
const BORDER = 'D0CCC4';
const BG_ODD = 'F8F7F5';
const WHITE  = 'FFFFFF';

const PAYMENT_METHODS: Record<string, { ar: string; fr: string }> = {
  cash:     { ar: 'نقداً',          fr: 'Espèces' },
  check:    { ar: 'شيك',            fr: 'Chèque' },
  transfer: { ar: 'تحويل بنكي',    fr: 'Virement bancaire' },
  card:     { ar: 'بطاقة بنكية',   fr: 'Carte bancaire' },
};

const fmt = (n: number) =>
  n.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* ── Border helpers ───────────────────────────────────────────────── */
const noBorder = () => ({
  top:    { style: BorderStyle.NONE, size: 0, color: WHITE },
  bottom: { style: BorderStyle.NONE, size: 0, color: WHITE },
  left:   { style: BorderStyle.NONE, size: 0, color: WHITE },
  right:  { style: BorderStyle.NONE, size: 0, color: WHITE },
});

const thinBorder = (color = BORDER) => ({
  top:    { style: BorderStyle.SINGLE, size: 1, color },
  bottom: { style: BorderStyle.SINGLE, size: 1, color },
  left:   { style: BorderStyle.SINGLE, size: 1, color },
  right:  { style: BorderStyle.SINGLE, size: 1, color },
});

const bottomBorder = (color = BORDER) => ({
  top:    { style: BorderStyle.NONE,   size: 0, color: WHITE },
  bottom: { style: BorderStyle.SINGLE, size: 1, color },
  left:   { style: BorderStyle.NONE,   size: 0, color: WHITE },
  right:  { style: BorderStyle.NONE,   size: 0, color: WHITE },
});

/* ── Paragraph builders ───────────────────────────────────────────── */

/** Arabic paragraph — right-aligned, RTL */
const arPara = (
  text: string,
  opts?: { size?: number; bold?: boolean; color?: string; spacing?: number; after?: number; alignment?: (typeof AlignmentType)[keyof typeof AlignmentType] },
) => new Paragraph({
  alignment: opts?.alignment ?? AlignmentType.RIGHT,
  bidirectional: true,
  spacing: { before: opts?.spacing ?? 0, after: opts?.after ?? 0 },
  children: [new TextRun({
    text,
    font: FONT_AR,
    size: opts?.size ?? 22,
    bold: opts?.bold ?? false,
    color: opts?.color ?? DARK,
    rightToLeft: true,
  })],
});

/** French paragraph — center or left-aligned, LTR */
const frPara = (
  text: string,
  opts?: { size?: number; bold?: boolean; color?: string; italics?: boolean; spacing?: number; after?: number; alignment?: (typeof AlignmentType)[keyof typeof AlignmentType] },
) => new Paragraph({
  alignment: opts?.alignment ?? AlignmentType.CENTER,
  spacing: { before: opts?.spacing ?? 0, after: opts?.after ?? 0 },
  children: [new TextRun({
    text,
    font: FONT_FR,
    size: opts?.size ?? 16,
    bold: opts?.bold ?? false,
    color: opts?.color ?? LGRAY,
    italics: opts?.italics ?? false,
  })],
});

const emptyPara = (spacing = 80) =>
  new Paragraph({ spacing: { before: spacing, after: 0 }, children: [] });

const goldDivider = () => new Paragraph({
  alignment: AlignmentType.CENTER,
  spacing: { before: 60, after: 60 },
  children: [new TextRun({ text: '─────────────────────────────', color: GOLD, font: FONT_FR, size: 14 })],
});

/* ── Fallback Header (when no uploaded letterhead) ────────────────── */

function buildFallbackHeader(lh: InvoiceRecord['letterheads']): DocxHeader {
  const lawyerName = lh?.lawyer_name || '—';
  const titleAr = [lh?.title_ar, lh?.bar_name_ar ? `لدى ${lh.bar_name_ar}` : ''].filter(Boolean).join(' ');
  const titleFr = [lh?.title_fr, lh?.bar_name_fr ? `près ${lh.bar_name_fr}` : ''].filter(Boolean).join(' ');
  const contactParts: string[] = [];
  if (lh?.address) contactParts.push(lh.city ? `${lh.address}، ${lh.city}` : lh.address);
  if (lh?.phone) contactParts.push(`هاتف: ${lh.phone}`);
  if (lh?.email) contactParts.push(lh.email);

  const innerParas: Paragraph[] = [
    emptyPara(60),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: lawyerName, font: FONT_AR, size: 52, bold: true, color: GOLD, rightToLeft: true })],
    }),
  ];

  if (lh?.name_fr) {
    innerParas.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 0 },
      children: [new TextRun({ text: lh.name_fr, font: FONT_FR, size: 20, color: 'C8D0DA' })],
    }));
  }

  innerParas.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 30, after: 0 },
    children: [new TextRun({ text: '◆', color: GOLD, font: FONT_FR, size: 16 })],
  }));

  if (titleAr) {
    innerParas.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 16, after: 0 },
      children: [new TextRun({ text: titleAr, font: FONT_AR, size: 17, color: 'B4C1D0', rightToLeft: true })],
    }));
  }
  if (titleFr) {
    innerParas.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 10, after: 0 },
      children: [new TextRun({ text: titleFr, font: FONT_FR, size: 14, color: 'A0AFBF' })],
    }));
  }
  if (contactParts.length > 0) {
    innerParas.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 60 },
      children: [new TextRun({ text: contactParts.join('  ·  '), font: FONT_FR, size: 13, color: '96A3B3' })],
    }));
  } else {
    innerParas.push(emptyPara(60));
  }

  return new DocxHeader({
    children: [
      new Table({
        layout: TableLayoutType.FIXED,
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top:     { style: BorderStyle.NONE,   size: 0, color: WHITE },
          bottom:  { style: BorderStyle.SINGLE, size: 6, color: GOLD  },
          left:    { style: BorderStyle.NONE,   size: 0, color: WHITE },
          right:   { style: BorderStyle.NONE,   size: 0, color: WHITE },
          insideH: { style: BorderStyle.NONE,   size: 0, color: WHITE },
          insideV: { style: BorderStyle.NONE,   size: 0, color: WHITE },
        },
        rows: [new TableRow({
          children: [new TableCell({
            shading: { fill: NAVY, type: ShadingType.CLEAR },
            borders: noBorder(),
            margins: { top: 0, bottom: 0, left: 400, right: 400 },
            children: innerParas,
          })],
        })],
      }),
    ],
  });
}

/* ── Footer ───────────────────────────────────────────────────────── */

function buildFallbackFooter(): DocxFooter {
  return new DocxFooter({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        border: { top: { style: BorderStyle.SINGLE, size: 2, color: BORDER } },
        spacing: { before: 40 },
        children: [
          new TextRun({
            text: 'وثيقة صادرة إلكترونياً  —  Document généré électroniquement',
            font: FONT_FR,
            size: 14,
            color: LGRAY,
          }),
        ],
      }),
    ],
  });
}

/* ── Title section ────────────────────────────────────────────────── */

function buildTitle(invoiceNumber: string): Paragraph[] {
  return [
    emptyPara(160),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: 'وصل أداء', font: FONT_AR, size: 44, bold: true, color: NAVY, rightToLeft: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 0 },
      children: [new TextRun({ text: 'Reçu de paiement', font: FONT_FR, size: 20, color: LGRAY })],
    }),
    emptyPara(60),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 0 },
      border: {
        top:    { style: BorderStyle.SINGLE, size: 1, color: BORDER },
        bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
      },
      children: [
        new TextRun({ text: '  ', font: FONT_FR, size: 10 }),
        new TextRun({ text: invoiceNumber, font: FONT_FR, size: 22, bold: true, color: NAVY_L }),
        new TextRun({ text: '  ', font: FONT_FR, size: 10 }),
      ],
    }),
    emptyPara(120),
  ];
}

/* ── Client / case info table ─────────────────────────────────────── */

function buildInfoTable(invoice: InvoiceRecord): Table {
  const rows: { labelAr: string; labelFr: string; value: string }[] = [];

  if (invoice.clients?.full_name)
    rows.push({ labelAr: 'الموكِّل', labelFr: 'Client', value: invoice.clients.full_name });
  if (invoice.clients?.cin)
    rows.push({ labelAr: 'بطاقة التعريف', labelFr: 'CIN', value: invoice.clients.cin });
  if (invoice.cases?.case_number)
    rows.push({ labelAr: 'رقم الملف', labelFr: 'N° Dossier', value: invoice.cases.case_number });
  if (invoice.cases?.title)
    rows.push({ labelAr: 'موضوع الملف', labelFr: 'Objet', value: invoice.cases.title });
  if (invoice.cases?.case_type)
    rows.push({ labelAr: 'طبيعة النزاع', labelFr: 'Nature', value: invoice.cases.case_type });

  if (rows.length === 0) return new Table({ rows: [] });

  return new Table({
    layout: TableLayoutType.FIXED,
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: true,
    rows: rows.map((row, i) => new TableRow({
      children: [
        new TableCell({
          width: { size: 28, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          shading: { fill: i % 2 === 0 ? BG_ODD : WHITE, type: ShadingType.CLEAR },
          borders: {
            top:    { style: BorderStyle.NONE,   size: 0, color: WHITE },
            bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
            left:   { style: BorderStyle.NONE,   size: 0, color: WHITE },
            right:  { style: BorderStyle.SINGLE, size: 4, color: GOLD },
          },
          margins: { top: 60, bottom: 60, left: 80, right: 120 },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              bidirectional: true,
              spacing: { after: 0 },
              children: [new TextRun({ text: row.labelAr, font: FONT_AR, size: 19, bold: true, color: NAVY, rightToLeft: true })],
            }),
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              spacing: { after: 0 },
              children: [new TextRun({ text: row.labelFr, font: FONT_FR, size: 14, color: LGRAY })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 72, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          shading: { fill: i % 2 === 0 ? BG_ODD : WHITE, type: ShadingType.CLEAR },
          borders: {
            top:    { style: BorderStyle.NONE,   size: 0, color: WHITE },
            bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
            left:   { style: BorderStyle.NONE,   size: 0, color: WHITE },
            right:  { style: BorderStyle.NONE,   size: 0, color: WHITE },
          },
          margins: { top: 60, bottom: 60, left: 100, right: 80 },
          children: [
            new Paragraph({
              alignment: AlignmentType.RIGHT,
              bidirectional: true,
              spacing: { after: 0 },
              children: [new TextRun({ text: row.value, font: FONT_AR, size: 22, bold: true, color: DARK, rightToLeft: true })],
            }),
          ],
        }),
      ],
    })),
  });
}

/* ── Amount section ───────────────────────────────────────────────── */

function buildAmountSection(amount: number): (Paragraph | Table)[] {
  const tafkeet = numberToArabicWords(amount);

  const amountTable = new Table({
    layout: TableLayoutType.FIXED,
    width: { size: 100, type: WidthType.PERCENTAGE },
    visuallyRightToLeft: true,
    rows: [new TableRow({
      children: [
        new TableCell({
          width: { size: 40, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          shading: { fill: NAVY, type: ShadingType.CLEAR },
          borders: noBorder(),
          margins: { top: 80, bottom: 80, left: 120, right: 120 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              bidirectional: true,
              spacing: { after: 0 },
              children: [new TextRun({ text: 'المبلغ المستلم', font: FONT_AR, size: 22, bold: true, color: GOLD, rightToLeft: true })],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 0 },
              children: [new TextRun({ text: 'Montant reçu', font: FONT_FR, size: 16, color: 'AAAAAA' })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 60, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          shading: { fill: NAVY_L, type: ShadingType.CLEAR },
          borders: noBorder(),
          margins: { top: 80, bottom: 80, left: 120, right: 120 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 0 },
              children: [new TextRun({ text: `${fmt(amount)} MAD`, font: FONT_FR, size: 40, bold: true, color: WHITE })],
            }),
          ],
        }),
      ],
    })],
  });

  return [
    goldDivider(),
    amountTable,
    emptyPara(80),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      children: [
        new TextRun({ text: 'المبلغ بالحروف: ', font: FONT_AR, size: 18, bold: true, color: GRAY, rightToLeft: true }),
        new TextRun({ text: tafkeet, font: FONT_AR, size: 18, color: DARK, rightToLeft: true }),
      ],
    }),
    goldDivider(),
  ];
}

/* ── Payment method ───────────────────────────────────────────────── */

function buildPaymentMethod(method: string): Paragraph[] {
  const labels = PAYMENT_METHODS[method] || { ar: method, fr: method };
  return [
    emptyPara(60),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      children: [
        new TextRun({ text: 'طريقة الأداء: ', font: FONT_AR, size: 20, bold: true, color: NAVY, rightToLeft: true }),
        new TextRun({ text: labels.ar, font: FONT_AR, size: 20, color: DARK, rightToLeft: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 10, after: 0 },
      children: [new TextRun({ text: `Mode de paiement : ${labels.fr}`, font: FONT_FR, size: 16, color: LGRAY })],
    }),
    emptyPara(60),
  ];
}

/* ── Optional description ─────────────────────────────────────────── */

function buildDescription(text: string): Paragraph[] {
  return [
    emptyPara(40),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      border: { right: { style: BorderStyle.SINGLE, size: 4, color: BORDER } },
      indent: { right: 120 },
      children: [
        new TextRun({ text: 'ملاحظات: ', font: FONT_AR, size: 18, bold: true, color: GOLD, rightToLeft: true }),
        new TextRun({ text: text, font: FONT_AR, size: 18, color: DARK, rightToLeft: true }),
      ],
    }),
    emptyPara(40),
  ];
}

/* ── Legal acknowledgment ─────────────────────────────────────────── */

function buildLegalStatement(
  lawyerName: string,
  barName: string,
  clientName: string,
  amount: number,
  tafkeet: string,
  fontAr = FONT_AR,
  fontFr = FONT_FR,
): Paragraph[] {
  const amtFmt = amount.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const barPart = barName ? `بهيئة المحامين ب${barName}` : 'المحامي';
  const legalAr = `يشهد الأستاذ ${lawyerName} المحامي ${barPart} بأنه استلم من السيد(ة) ${clientName} مبلغاً قدره ${amtFmt} درهماً مغربياً (${tafkeet})، ويُعتبر هذا الوصل مقابل أداء هذا المبلغ.`;

  const barFr = barName ? `au Barreau de ${barName}` : '';
  const legalFr = `Maître ${lawyerName}, avocat inscrit ${barFr}, atteste avoir reçu de M./Mme ${clientName} la somme de ${amtFmt} MAD, et le présent reçu vaut quittance pour le règlement de cette somme.`;

  return [
    emptyPara(100),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 0, after: 60 },
      shading: { fill: BG_ODD, type: ShadingType.CLEAR },
      indent: { right: 120, left: 120 },
      children: [new TextRun({ text: legalAr, font: fontAr, size: 19, color: DARK, rightToLeft: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 0, after: 0 },
      indent: { right: 120, left: 120 },
      children: [new TextRun({ text: legalFr, font: fontFr, size: 16, color: GRAY, italics: true })],
    }),
  ];
}

/* ── Signature section ────────────────────────────────────────────── */

function buildSignatureSection(date: string, city: string): Paragraph[] {
  const cityText = city || '...';
  return [
    emptyPara(160),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: `حُرِّر ب${cityText}  في  ${date}`, font: FONT_AR, size: 20, color: GRAY, rightToLeft: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 10, after: 0 },
      children: [new TextRun({ text: `Fait à ${cityText} le ${date}`, font: FONT_FR, size: 16, color: LGRAY })],
    }),
    emptyPara(200),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      border: { top: { style: BorderStyle.SINGLE, size: 1, color: BORDER } },
      children: [
        new TextRun({ text: 'التوقيع والختم', font: FONT_AR, size: 20, bold: true, color: NAVY, rightToLeft: true }),
        new TextRun({ text: '   /   ', font: FONT_FR, size: 16, color: LGRAY }),
        new TextRun({ text: 'Signature et cachet', font: FONT_FR, size: 18, color: LGRAY }),
      ],
    }),
    emptyPara(240),
  ];
}

/* ══════════════════════════════════════════════
   MAIN EXPORT FUNCTION
   ══════════════════════════════════════════════ */

export const generateInvoiceDocxBlob = async (
  invoice: InvoiceRecord,
  overrideLh?: InvoiceRecord['letterheads'],
): Promise<Blob> => {
  const lh = overrideLh !== undefined ? overrideLh : invoice.letterheads;
  const lawyerName = lh?.lawyer_name || 'المحامي';
  const barName = lh?.bar_name_ar || '';
  const clientName = invoice.clients?.full_name || 'غير محدد';
  const city = lh?.city || '';
  const amount = Number(invoice.amount);
  const tafkeet = numberToArabicWords(amount);
  const date = formatDateArabic(invoice.created_at, { year: 'numeric', month: 'long', day: 'numeric' });

  const children: (Paragraph | Table)[] = [];

  children.push(...buildTitle(invoice.invoice_number));
  children.push(buildInfoTable(invoice));
  children.push(...buildAmountSection(amount));
  children.push(...buildPaymentMethod(invoice.payment_method || 'cash'));
  if (invoice.description) {
    children.push(...buildDescription(invoice.description));
  }
  const headerStructure = lh?.header_data as LetterheadStructure | null | undefined;
  const lhFontAr = headerStructure?.defaultFontCs || FONT_AR;
  const lhFontFr = headerStructure?.defaultFont || FONT_FR;

  children.push(...buildLegalStatement(lawyerName, barName, clientName, amount, tafkeet, lhFontAr, lhFontFr));
  children.push(...buildSignatureSection(date, city));

  const docHeader = headerStructure ? buildHeader(headerStructure) : buildFallbackHeader(lh);
  const docFooter = headerStructure ? buildFooter(headerStructure) : buildFallbackFooter();
  const storedMargins = headerStructure ? getPageMargins(headerStructure) : undefined;

  const doc = new Document({
    sections: [{
      headers: { default: docHeader },
      footers: { default: docFooter },
      children,
      properties: {
        page: {
          margin: storedMargins ?? { top: 2800, bottom: 1440, left: 1134, right: 1134, header: 500, footer: 500 },
          size: { width: 11906, height: 16838, orientation: undefined },
        },
      },
    }],
  });

  return Packer.toBlob(doc);
};

export const exportInvoiceDocx = async (invoice: InvoiceRecord) => {
  const blob = await generateInvoiceDocxBlob(invoice);
  const clientName = invoice.clients?.full_name || '';
  const fileName = `وصل_أداء_${clientName}_${invoice.invoice_number}.docx`;
  saveAs(blob, fileName);
};
