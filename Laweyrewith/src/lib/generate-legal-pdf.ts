import type jsPDF from 'jspdf';
import {
  type LetterheadInfo,
  NAVY, TEXT, TEXT2, BORDER, BG,
  PW, MARGIN, RX, CW, CX, FRAME_INNER,
  registerFonts, hline,
  drawPageFrame, drawHeader, drawFooter, ensureSpace,
} from './pdf-utils';

export interface LegalDocPdfData {
  title: string;
  content: string;
  date: string;
  lawyerName: string;
  letterhead?: LetterheadInfo;
}

export const generateLegalDocPDF = async (data: LegalDocPdfData): Promise<Blob> => {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  await registerFonts(doc);

  const lh = data.letterhead;
  const lawyerName = lh?.lawyerName || data.lawyerName;

  drawPageFrame(doc);
  let y = FRAME_INNER;

  y = drawHeader(doc, lawyerName, lh, y);
  y += 6;

  const lines = data.content.split('\n');
  const lineHeight = 5.5;
  const paragraphSpacing = 3;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      y += paragraphSpacing;
      continue;
    }

    const isBismillah = trimmed.startsWith('بسم الله');
    const isSectionTitle = /^(الوقائع|في الشكل|في الموضوع|بناء? عليه|لهذه الأسباب|المناقشة|الأساس القانوني|الطلبات|أسباب الاستئناف|وسائل النقض|ملتمسات|حيث إن|أولا?|ثانيا?|ثالثا?|رابعا?|خامسا?|التعقيب|الوسيلة|التكييف|الأدلة|ملخص|أسباب)/.test(trimmed);
    const isHeading = /^(إلى السيد|حضرة|سيدي|الموضوع:|ملف عدد:)/.test(trimmed);
    const isPartyLabel = /^(المدعي|المدعى عليه|المستأنف|المستأنف عليه|الطاعن|المطعون ضده|المشتكي|المشتكى به|لفائدة|العنوان|البطاقة|نائبه|الاسم|بواسطة|من:|إلى:)/.test(trimmed);
    const isVersus = trimmed === 'ضـــد' || trimmed === 'ضد';
    const isSignature = /^(وتفضلوا|والسلام|عن الموكل|الإمضاء|الأستاذ|الموكل)/.test(trimmed);

    let fontSize = 9;
    let isBold = false;
    let alignment: 'right' | 'center' = 'right';

    if (isBismillah) {
      fontSize = 12;
      isBold = true;
      alignment = 'center';
    } else if (isSectionTitle) {
      fontSize = 10;
      isBold = true;
      y += 2;
    } else if (isHeading) {
      fontSize = 10;
      isBold = true;
    } else if (isVersus) {
      fontSize = 11;
      isBold = true;
      alignment = 'center';
      y += 2;
    } else if (isPartyLabel) {
      fontSize = 9;
      isBold = true;
    } else if (isSignature) {
      alignment = 'center';
      y += 1;
    }

    doc.setFont('IBMPlex', isBold ? 'bold' : 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(...(isSectionTitle || isHeading ? NAVY : TEXT));

    const maxWidth = CW - 4;
    const splitLines = doc.splitTextToSize(trimmed, maxWidth);

    for (const sl of splitLines) {
      y = ensureSpace(doc, y, lineHeight + 2);
      if (y <= FRAME_INNER + 2) {
        drawPageFrame(doc);
        y = FRAME_INNER;
        y = drawHeader(doc, lawyerName, lh, y);
        y += 6;
      }
      const xPos = alignment === 'center' ? CX : RX - 2;
      doc.text(sl, xPos, y, { align: alignment });
      y += lineHeight;
    }

    if (isBismillah || isSectionTitle || isVersus) {
      y += 2;
    }
  }

  drawFooter(doc);

  return doc.output('blob');
};
