import type { FeeStatementItemRecord, FeeStatementRecord } from '@/hooks/useFeeStatements';
import type { InvoiceRecord } from '@/hooks/useInvoices';
import { formatDateArabic } from '@/lib/formatters';

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
};

const previewBlob = (blob: Blob) => {
  const url = URL.createObjectURL(blob);
  window.open(url, '_blank');
  // Don't revoke immediately — the new tab needs time to load
  setTimeout(() => URL.revokeObjectURL(url), 60000);
};

const mapLetterhead = (letterhead?: {
  lawyer_name: string;
  name_fr?: string | null;
  title_ar?: string | null;
  title_fr?: string | null;
  bar_name_ar?: string | null;
  bar_name_fr?: string | null;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  email?: string | null;
} | null) => {
  if (!letterhead) return undefined;

  return {
    lawyerName: letterhead.lawyer_name,
    nameFr: letterhead.name_fr || undefined,
    titleAr: letterhead.title_ar || undefined,
    titleFr: letterhead.title_fr || undefined,
    barNameAr: letterhead.bar_name_ar || undefined,
    barNameFr: letterhead.bar_name_fr || undefined,
    address: letterhead.address || undefined,
    city: letterhead.city || undefined,
    phone: letterhead.phone || undefined,
    email: letterhead.email || undefined,
  };
};

const buildInvoiceData = (invoice: InvoiceRecord) => ({
  invoiceNumber: invoice.invoice_number,
  signatureUuid: invoice.signature_uuid,
  clientName: invoice.clients?.full_name || 'غير محدد',
  caseName: invoice.cases?.title || undefined,
  caseNumber: invoice.cases?.case_number || undefined,
  caseType: invoice.cases?.case_type || undefined,
  amount: Number(invoice.amount || 0),
  description: invoice.description || undefined,
  paymentMethod: invoice.payment_method || 'cash',
  date: formatDateArabic(invoice.created_at, { year: 'numeric', month: 'long', day: 'numeric' }),
  lawyerName: invoice.letterheads?.lawyer_name || 'مكتب المحاماة',
  letterhead: mapLetterhead(invoice.letterheads),
  headerData: invoice.letterheads?.header_data ?? null,
});

/**
 * Convert a raw HTML string → PDF via backend LibreOffice conversion.
 */
const htmlToPdfBlob = async (html: string): Promise<Blob> => {
  const res = await fetch('/api/html-to-pdf', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ html }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => 'Unknown error');
    throw new Error(`HTML→PDF conversion failed: ${errText}`);
  }

  return res.blob();
};

export const downloadInvoicePdf = async (invoice: InvoiceRecord) => {
  const { generateReceiptHtml } = await import('@/lib/generate-receipt-html');
  const html    = await generateReceiptHtml(invoice);
  const pdfBlob = await htmlToPdfBlob(html);
  const clientName = invoice.clients?.full_name || '';
  downloadBlob(pdfBlob, `وصل_أداء_${clientName}_${invoice.invoice_number}.pdf`);
};

export const previewInvoicePdf = async (invoice: InvoiceRecord) => {
  const { generateReceiptHtml } = await import('@/lib/generate-receipt-html');
  const html    = await generateReceiptHtml(invoice);
  const pdfBlob = await htmlToPdfBlob(html);
  previewBlob(pdfBlob);
};

/**
 * Open the receipt HTML directly in a new browser tab — instant preview,
 * no LibreOffice conversion needed. User can print/save-as-PDF from the browser.
 */
/**
 * Returns the receipt HTML ready for iframe srcDoc embedding.
 */
export const buildReceiptHtmlForPreview = async (invoice: InvoiceRecord): Promise<string> => {
  const { generateReceiptHtml } = await import('@/lib/generate-receipt-html');
  const html = await generateReceiptHtml(invoice);

  return html.replace(
    '</head>',
    `  <style>
    @media screen {
      html { background: #dde3ec; overflow-x: hidden; }
      body { background: #dde3ec !important; display: flex;
             justify-content: center; padding: 24px 0; min-height: 100vh; margin: 0; }
      #receipt { background: #ffffff;
                 width: 210mm; min-height: 297mm;
                 padding: 13mm 14mm;
                 box-shadow: 0 6px 36px rgba(0,0,0,.22);
                 border-radius: 3px;
                 transform-origin: top center; }
    }
    @media print {
      body { background: #fff !important; padding: 0 !important; }
      #receipt { box-shadow: none !important; padding: 0 !important;
                 width: 100% !important; min-height: 0 !important;
                 transform: none !important; }
    }
    </style>
    <script>
    (function () {
      function fitReceipt() {
        var el = document.getElementById('receipt');
        if (!el) return;
        var padding = 16;
        var available = window.innerWidth - padding * 2;
        var natural = el.scrollWidth;
        if (available >= natural) {
          el.style.transform = '';
          el.style.marginBottom = '';
          return;
        }
        var scale = available / natural;
        el.style.transform = 'scale(' + scale + ')';
        el.style.transformOrigin = 'top center';
        el.style.marginBottom = (el.offsetHeight * (scale - 1)) + 'px';
      }
      window.addEventListener('load', fitReceipt);
      window.addEventListener('resize', fitReceipt);
    })();
    </script>
  </head>`,
  );
};

/** @deprecated kept for callers not yet migrated */
export const previewInvoiceHtml = buildReceiptHtmlForPreview;

export const downloadInvoiceDocx = async (
  invoice: InvoiceRecord,
  overrideLh?: InvoiceRecord['letterheads'],
) => {
  const { generateReceiptFromTemplate } = await import('@/lib/generate-receipt-from-template');
  const blob = await generateReceiptFromTemplate(invoice, overrideLh);
  const clientName = invoice.clients?.full_name || '';
  downloadBlob(blob, `وصل_أداء_${clientName}_${invoice.invoice_number}.docx`);
};

export const previewInvoiceDocx = async (
  invoice: InvoiceRecord,
  previewFn: (blob: Blob) => void,
  overrideLh?: InvoiceRecord['letterheads'],
) => {
  const { generateReceiptFromTemplate } = await import('@/lib/generate-receipt-from-template');
  const blob = await generateReceiptFromTemplate(invoice, overrideLh);
  previewFn(blob);
};

const getStatementItemsForCase = (
  items: FeeStatementItemRecord[] | undefined,
  caseId: string | null,
  fallbackToAll = false,
) => {
  const sourceItems = items || [];

  if (fallbackToAll) {
    return sourceItems.filter(item => !item.case_id || item.case_id === caseId);
  }

  return sourceItems.filter(item => item.case_id === caseId);
};

const buildStatementData = (statement: FeeStatementRecord) => {
  const allItems = statement.fee_statement_items || [];
  const assignedOrphanIds = new Set<string>();

  const caseDetails = statement.fee_statement_cases && statement.fee_statement_cases.length > 0
    ? statement.fee_statement_cases.map((statementCase, idx) => {
        // Items explicitly linked to this case
        const linkedItems = allItems.filter(item => item.case_id === statementCase.case_id);
        // Orphan items (no case_id) go to the first case only
        const orphanItems = idx === 0
          ? allItems.filter(item => !item.case_id && !assignedOrphanIds.has(item.id))
          : [];
        orphanItems.forEach(item => assignedOrphanIds.add(item.id));
        const caseItems = [...linkedItems, ...orphanItems];
        const normalizedItems = caseItems.map(item => ({
          description: item.description,
          amount: Number(item.amount || 0),
        }));

        return {
          caseTitle: statementCase.cases?.title || '',
          caseNumber: statementCase.cases?.case_number || '',
          court: statementCase.cases?.court || undefined,
          caseType: statementCase.cases?.case_type || undefined,
          items: normalizedItems,
          lawyerFees: Number(statementCase.lawyer_fees || 0),
          expensesTotal: normalizedItems.reduce((sum, item) => sum + item.amount, 0),
          subtotal: Number(statementCase.subtotal || 0),
          taxRate: Number(statementCase.tax_rate || 0),
          taxAmount: Number(statementCase.tax_amount || 0),
          totalAmount: Number(statementCase.total_amount || 0),
        };
      })
    : [{
        caseTitle: statement.cases?.title || '',
        caseNumber: statement.cases?.case_number || '',
        court: statement.cases?.court || undefined,
        caseType: statement.cases?.case_type || undefined,
        items: allItems.map(item => ({
          description: item.description,
          amount: Number(item.amount || 0),
        })),
        lawyerFees: Number(statement.lawyer_fees || 0),
        expensesTotal: allItems.reduce((sum, item) => sum + Number(item.amount || 0), 0),
        subtotal: Number(statement.subtotal || 0),
        taxRate: Number(statement.tax_rate || 0),
        taxAmount: Number(statement.tax_amount || 0),
        totalAmount: Number(statement.total_amount || 0),
      }];

  return {
    statementNumber: statement.statement_number,
    signatureUuid: statement.signature_uuid,
    clientName: statement.clients?.full_name || '—',
    clientCin: statement.clients?.cin || undefined,
    clientPhone: statement.clients?.phone || undefined,
    powerOfAttorneyDate: statement.power_of_attorney_date
      ? formatDateArabic(statement.power_of_attorney_date, { year: 'numeric', month: 'long', day: 'numeric' })
      : undefined,
    taxRate: Number(statement.tax_rate || 0),
    grandSubtotal: Number(statement.subtotal || 0),
    grandTaxAmount: Number(statement.tax_amount || 0),
    grandTotal: Number(statement.total_amount || 0),
    caseDetails,
    notes: statement.notes || undefined,
    date: formatDateArabic(statement.created_at, { year: 'numeric', month: 'long', day: 'numeric' }),
    lawyerName: statement.letterheads?.lawyer_name || 'مكتب المحاماة',
    letterhead: mapLetterhead(statement.letterheads),
  };
};

export const downloadFeeStatementPdf = async (statement: FeeStatementRecord) => {
  const { generateFeeStatementPDF } = await import('@/lib/generate-fee-statement-pdf');
  const pdfBlob = await generateFeeStatementPDF(buildStatementData(statement));
  downloadBlob(pdfBlob, `${statement.statement_number}.pdf`);
};

export const previewFeeStatementPdf = async (statement: FeeStatementRecord) => {
  const { generateFeeStatementPDF } = await import('@/lib/generate-fee-statement-pdf');
  const pdfBlob = await generateFeeStatementPDF(buildStatementData(statement));
  previewBlob(pdfBlob);
};
