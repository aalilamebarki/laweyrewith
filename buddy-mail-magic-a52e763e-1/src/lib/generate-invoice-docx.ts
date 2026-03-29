/**
 * Invoice Word (.docx) Export — وصل أداء
 *
 * APPROACH: Letterhead goes IN THE DOCUMENT BODY as the first paragraphs,
 * NOT in Word header/footer (which is invisible on mobile apps in reading mode).
 *
 * Arabic text: RTL, right-aligned, rightToLeft: true on TextRun
 * French text: LTR, center or left-aligned — NO rightToLeft, NO bidirectional
 */

import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeaderFooterReferenceType,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { saveAs } from 'file-saver';
import type { InvoiceRecord } from '@/hooks/useInvoices';
import { formatDateArabic, numberToArabicWords } from '@/lib/formatters';
import { buildHeaderParagraphs, buildFooterParagraphs } from './reconstruct-letterhead';
import type { LetterheadStructure } from './parse-letterhead-structure';

/* ── Color palette ─────────────────────────────────────────────────── */
const NAVY   = '1B3A5C';
const NAVY_L = '2C4E7E';
const GOLD   = 'B8943F';
const WHITE  = 'FFFFFF';
const DARK   = '1A1A2E';
const GRAY   = '555555';
const LGRAY  = '888888';
const BORDER = 'CCCCCC';
const BG_ODD = 'F5F6FA';

/* ── Default fonts (overridden by letterhead fonts if available) ──── */
const FONT_AR_DEF = 'Traditional Arabic';
const FONT_FR_DEF = 'Calibri';

type Fonts = { ar: string; fr: string };
const defFonts: Fonts = { ar: FONT_AR_DEF, fr: FONT_FR_DEF };

import { fmtMoney as fmt } from '@/lib/formatters';

/* ── Border helpers ───────────────────────────────────────────────── */
const noBorder = () => ({
  top:    { style: BorderStyle.NONE, size: 0, color: WHITE },
  bottom: { style: BorderStyle.NONE, size: 0, color: WHITE },
  left:   { style: BorderStyle.NONE, size: 0, color: WHITE },
  right:  { style: BorderStyle.NONE, size: 0, color: WHITE },
});

const emptyPara = (spacing = 80) =>
  new Paragraph({ spacing: { before: spacing, after: 0 }, children: [] });

const goldDivider = () => new Paragraph({
  alignment: AlignmentType.CENTER,
  spacing: { before: 80, after: 80 },
  children: [new TextRun({ text: '━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━', color: GOLD, font: FONT_FR_DEF, size: 12 })],
});

/* ── Fallback letterhead (when no header_data available) ──────────── */
function buildFallbackLetterheadParas(lh: InvoiceRecord['letterheads'], fonts: Fonts): Paragraph[] {
  if (!lh?.lawyer_name) return [];

  const paras: Paragraph[] = [];
  paras.push(emptyPara(40));

  paras.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    bidirectional: true,
    spacing: { before: 0, after: 0 },
    children: [new TextRun({ text: lh.lawyer_name, font: fonts.ar, size: 48, bold: true, color: NAVY, rightToLeft: true })],
  }));

  if (lh.name_fr) {
    paras.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 16, after: 0 },
      children: [new TextRun({ text: lh.name_fr, font: fonts.fr, size: 22, color: LGRAY })],
    }));
  }

  const titleParts: string[] = [];
  if (lh.title_ar) titleParts.push(lh.title_ar);
  if (lh.bar_name_ar) titleParts.push(`بهيئة المحامين ب${lh.bar_name_ar}`);
  if (titleParts.length > 0) {
    paras.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 12, after: 0 },
      children: [new TextRun({ text: titleParts.join(' — '), font: fonts.ar, size: 20, color: GRAY, rightToLeft: true })],
    }));
  }

  const titleFrParts: string[] = [];
  if (lh.title_fr) titleFrParts.push(lh.title_fr);
  if (lh.bar_name_fr) titleFrParts.push(`près ${lh.bar_name_fr}`);
  if (titleFrParts.length > 0) {
    paras.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 8, after: 0 },
      children: [new TextRun({ text: titleFrParts.join(' — '), font: fonts.fr, size: 18, color: LGRAY, italics: true })],
    }));
  }

  const contactParts: string[] = [];
  if (lh.address) contactParts.push(lh.city ? `${lh.address}، ${lh.city}` : lh.address);
  if (lh.phone)   contactParts.push(`هاتف: ${lh.phone}`);
  if (lh.email)   contactParts.push(lh.email);
  if (contactParts.length > 0) {
    paras.push(new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 12, after: 40 },
      children: [new TextRun({ text: contactParts.join('   ·   '), font: fonts.fr, size: 16, color: LGRAY })],
    }));
  }

  return paras;
}

/* ── Title section ────────────────────────────────────────────────── */
function buildTitle(invoiceNumber: string, fonts: Fonts): Paragraph[] {
  return [
    emptyPara(120),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: 'وصل أداء', font: fonts.ar, size: 48, bold: true, color: NAVY, rightToLeft: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 0 },
      children: [new TextRun({ text: 'Reçu de paiement', font: fonts.fr, size: 22, color: LGRAY })],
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
        new TextRun({ text: '  ', font: fonts.fr, size: 10 }),
        new TextRun({ text: invoiceNumber, font: fonts.fr, size: 22, bold: true, color: NAVY_L }),
        new TextRun({ text: '  ', font: fonts.fr, size: 10 }),
      ],
    }),
    emptyPara(120),
  ];
}

/* ── Client / case info table ─────────────────────────────────────── */
function buildInfoTable(invoice: InvoiceRecord, fonts: Fonts): Table {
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
    rows: rows.map((row, i) => new TableRow({
      children: [
        /* RIGHT cell — value (72%), text RIGHT-aligned for Arabic */
        new TableCell({
          width: { size: 72, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          shading: { fill: i % 2 === 0 ? BG_ODD : WHITE, type: ShadingType.CLEAR },
          borders: {
            top:    { style: BorderStyle.NONE,   size: 0, color: WHITE },
            bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
            left:   { style: BorderStyle.NONE,   size: 0, color: WHITE },
            right:  { style: BorderStyle.SINGLE, size: 4, color: GOLD },
          },
          margins: { top: 80, bottom: 80, left: 100, right: 120 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              bidirectional: true,
              spacing: { after: 0 },
              children: [new TextRun({ text: row.value, font: fonts.ar, size: 22, bold: true, color: DARK, rightToLeft: true })],
            }),
          ],
        }),
        /* LEFT cell — labels (28%), centered */
        new TableCell({
          width: { size: 28, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          shading: { fill: i % 2 === 0 ? BG_ODD : WHITE, type: ShadingType.CLEAR },
          borders: {
            top:    { style: BorderStyle.NONE,   size: 0, color: WHITE },
            bottom: { style: BorderStyle.SINGLE, size: 1, color: BORDER },
            left:   { style: BorderStyle.NONE,   size: 0, color: WHITE },
            right:  { style: BorderStyle.NONE,   size: 0, color: WHITE },
          },
          margins: { top: 80, bottom: 80, left: 80, right: 80 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              bidirectional: true,
              spacing: { after: 0 },
              children: [new TextRun({ text: row.labelAr, font: fonts.ar, size: 18, bold: true, color: NAVY, rightToLeft: true })],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 0 },
              children: [new TextRun({ text: row.labelFr, font: fonts.fr, size: 14, color: LGRAY })],
            }),
          ],
        }),
      ],
    })),
  });
}

/* ── Amount section ───────────────────────────────────────────────── */
function buildAmountSection(amount: number, tafkeet: string, fonts: Fonts): (Paragraph | Table)[] {
  const amountTable = new Table({
    layout: TableLayoutType.FIXED,
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({
      children: [
        /* RIGHT cell — amount number */
        new TableCell({
          width: { size: 60, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          shading: { fill: NAVY_L, type: ShadingType.CLEAR },
          borders: noBorder(),
          margins: { top: 100, bottom: 100, left: 120, right: 120 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 0 },
              children: [new TextRun({ text: `${fmt(amount)} MAD`, font: fonts.fr, size: 44, bold: true, color: WHITE })],
            }),
          ],
        }),
        /* LEFT cell — label */
        new TableCell({
          width: { size: 40, type: WidthType.PERCENTAGE },
          verticalAlign: VerticalAlign.CENTER,
          shading: { fill: NAVY, type: ShadingType.CLEAR },
          borders: noBorder(),
          margins: { top: 100, bottom: 100, left: 120, right: 120 },
          children: [
            new Paragraph({
              alignment: AlignmentType.CENTER,
              bidirectional: true,
              spacing: { after: 0 },
              children: [new TextRun({ text: 'المبلغ المستلم', font: fonts.ar, size: 22, bold: true, color: GOLD, rightToLeft: true })],
            }),
            new Paragraph({
              alignment: AlignmentType.CENTER,
              spacing: { after: 0 },
              children: [new TextRun({ text: 'Montant reçu', font: fonts.fr, size: 16, color: 'AAAAAA' })],
            }),
          ],
        }),
      ],
    })],
  });

  return [
    amountTable,
    emptyPara(60),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: `المبلغ بالحروف: ${tafkeet} درهم، لا غير.`, font: fonts.ar, size: 18, color: GRAY, rightToLeft: true })],
    }),
    emptyPara(80),
  ];
}

/* ── Payment method ───────────────────────────────────────────────── */
const PAYMENT_LABELS: Record<string, { ar: string; fr: string }> = {
  cash:     { ar: 'نقداً',         fr: 'Espèces'        },
  check:    { ar: 'شيك',           fr: 'Chèque'          },
  transfer: { ar: 'تحويل بنكي',   fr: 'Virement bancaire' },
  card:     { ar: 'بطاقة بنكية',  fr: 'Carte bancaire'  },
};

function buildPaymentMethod(method: string, fonts: Fonts): Paragraph[] {
  const labels = PAYMENT_LABELS[method] || { ar: method, fr: method };
  return [
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      children: [
        new TextRun({ text: 'طريقة الأداء: ', font: fonts.ar, size: 20, bold: true, color: NAVY, rightToLeft: true }),
        new TextRun({ text: labels.ar, font: fonts.ar, size: 20, color: DARK, rightToLeft: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 8, after: 0 },
      children: [new TextRun({ text: `Mode de paiement : ${labels.fr}`, font: fonts.fr, size: 16, color: LGRAY })],
    }),
    emptyPara(60),
  ];
}

/* ── Optional description ─────────────────────────────────────────── */
function buildDescription(text: string, fonts: Fonts): Paragraph[] {
  return [
    emptyPara(40),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      border: { right: { style: BorderStyle.SINGLE, size: 4, color: BORDER } },
      indent: { right: 120 },
      children: [
        new TextRun({ text: 'ملاحظات: ', font: fonts.ar, size: 18, bold: true, color: GOLD, rightToLeft: true }),
        new TextRun({ text, font: fonts.ar, size: 18, color: DARK, rightToLeft: true }),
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
  fonts: Fonts,
): Paragraph[] {
  const amtFmt = fmt(amount);
  const barPart = barName ? `بهيئة المحامين ب${barName}` : '';
  const legalAr = `يشهد الأستاذ ${lawyerName} المحامي ${barPart} بأنه استلم من السيد(ة) ${clientName} مبلغاً قدره ${amtFmt} درهماً مغربياً (${tafkeet})، ويُعتبر هذا الوصل مقابل أداء هذا المبلغ.`.replace(/\s+/g, ' ').trim();

  const barFr = barName ? `au Barreau de ${barName}` : '';
  const legalFr = `Maître ${lawyerName}, avocat inscrit ${barFr}, atteste avoir reçu de M./Mme ${clientName} la somme de ${amtFmt} MAD (${tafkeet}), et le présent reçu vaut quittance pour le règlement de cette somme.`.replace(/\s+/g, ' ').trim();

  return [
    emptyPara(80),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 60, after: 60 },
      shading: { fill: BG_ODD, type: ShadingType.CLEAR },
      indent: { right: 120, left: 120 },
      border: { right: { style: BorderStyle.SINGLE, size: 4, color: GOLD } },
      children: [new TextRun({ text: legalAr, font: fonts.ar, size: 19, color: DARK, rightToLeft: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 20, after: 0 },
      indent: { right: 120, left: 120 },
      children: [new TextRun({ text: legalFr, font: fonts.fr, size: 16, color: GRAY, italics: true })],
    }),
  ];
}

/* ── Signature section ────────────────────────────────────────────── */
function buildSignatureSection(date: string, city: string, fonts: Fonts): Paragraph[] {
  const cityText = city || '...';
  return [
    emptyPara(160),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      children: [new TextRun({ text: `حُرِّر ب${cityText}  في  ${date}`, font: fonts.ar, size: 20, color: GRAY, rightToLeft: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.LEFT,
      spacing: { before: 10, after: 0 },
      children: [new TextRun({ text: `Fait à ${cityText} le ${date}`, font: fonts.fr, size: 16, color: LGRAY })],
    }),
    emptyPara(200),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      bidirectional: true,
      spacing: { before: 0, after: 0 },
      border: { top: { style: BorderStyle.SINGLE, size: 1, color: BORDER } },
      children: [
        new TextRun({ text: 'التوقيع والختم', font: fonts.ar, size: 20, bold: true, color: NAVY, rightToLeft: true }),
        new TextRun({ text: '   /   ', font: fonts.fr, size: 16, color: LGRAY }),
        new TextRun({ text: 'Signature et cachet', font: fonts.fr, size: 18, color: LGRAY }),
      ],
    }),
    emptyPara(240),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 40, after: 0 },
      border: { top: { style: BorderStyle.SINGLE, size: 1, color: BORDER } },
      children: [new TextRun({ text: 'وثيقة صادرة إلكترونياً  —  Document généré électroniquement', font: fonts.fr, size: 14, color: LGRAY })],
    }),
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
  const barName    = lh?.bar_name_ar || '';
  const clientName = invoice.clients?.full_name || 'غير محدد';
  const city       = lh?.city || '';
  const amount     = Number(invoice.amount);
  const tafkeet    = numberToArabicWords(amount);
  const date       = formatDateArabic(invoice.created_at, { year: 'numeric', month: 'long', day: 'numeric' });

  const headerStructure = lh?.header_data as LetterheadStructure | null | undefined;

  /* Extract fonts from the letterhead (fall back to defaults) */
  const fonts: Fonts = {
    ar: headerStructure?.defaultFontCs || FONT_AR_DEF,
    fr: headerStructure?.defaultFont   || FONT_FR_DEF,
  };

  const children: (Paragraph | Table)[] = [];

  /* ── 1. LETTERHEAD IN BODY ─────────────────────────────────────── */
  if (headerStructure) {
    /* Use actual paragraphs/images from the uploaded template */
    const headerParas = buildHeaderParagraphs(headerStructure);
    if (headerParas.length > 0) children.push(...headerParas);

    const footerParas = buildFooterParagraphs(headerStructure);
    if (footerParas.length > 0) {
      children.push(emptyPara(40));
      children.push(...footerParas);
    }
  } else {
    /* Text-only fallback letterhead */
    children.push(...buildFallbackLetterheadParas(lh, fonts));
  }

  /* ── 2. SEPARATOR ──────────────────────────────────────────────── */
  children.push(goldDivider());

  /* ── 3. RECEIPT TITLE ──────────────────────────────────────────── */
  children.push(...buildTitle(invoice.invoice_number, fonts));

  /* ── 4. INFO TABLE ─────────────────────────────────────────────── */
  children.push(buildInfoTable(invoice, fonts));
  children.push(emptyPara(100));

  /* ── 5. AMOUNT ─────────────────────────────────────────────────── */
  children.push(...buildAmountSection(amount, tafkeet, fonts));

  /* ── 6. PAYMENT METHOD ─────────────────────────────────────────── */
  children.push(...buildPaymentMethod(invoice.payment_method || 'cash', fonts));

  /* ── 7. DESCRIPTION ────────────────────────────────────────────── */
  if (invoice.description) {
    children.push(...buildDescription(invoice.description, fonts));
  }

  /* ── 8. LEGAL STATEMENT ────────────────────────────────────────── */
  children.push(...buildLegalStatement(lawyerName, barName, clientName, amount, tafkeet, fonts));

  /* ── 9. SIGNATURE ──────────────────────────────────────────────── */
  children.push(...buildSignatureSection(date, city, fonts));

  /* ── Build document with page-number footer ──────────────────── */
  const storedMargins = headerStructure
    ? undefined
    : undefined;

  const pageNumberFooter = new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [
          new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '999999', font: 'Arial' }),
          new TextRun({ text: ' / ', size: 16, color: '999999', font: 'Arial' }),
          new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 16, color: '999999', font: 'Arial' }),
        ],
      }),
    ],
  });

  const doc = new Document({
    sections: [{
      children,
      properties: {
        page: {
          margin: storedMargins ?? { top: 720, bottom: 1134, left: 1134, right: 1134 },
          size: { width: 11906, height: 16838, orientation: undefined },
        },
      },
      footers: {
        default: pageNumberFooter,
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
