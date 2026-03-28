/**
 * generate-receipt-html.ts
 *
 * Generates a bilingual (Arabic + French) HTML receipt.
 * Elegant, light-colored design suitable for legal documents.
 * QR code embedded as base64 data URL.
 */

import type { InvoiceRecord } from '@/hooks/useInvoices';
import { numberToArabicWords, formatDateArabic } from '@/lib/formatters';

// ─── Helpers ────────────────────────────────────────────────────────────────

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDateFr(dateStr: string | null | undefined): string {
  if (!dateStr) return '';
  try {
    return new Date(dateStr).toLocaleDateString('fr-MA', {
      year: 'numeric', month: 'long', day: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

const PAY: Record<string, { ar: string; fr: string }> = {
  cash:     { ar: 'نقداً',       fr: 'Espèces' },
  check:    { ar: 'شيك',         fr: 'Chèque' },
  transfer: { ar: 'تحويل بنكي', fr: 'Virement bancaire' },
  card:     { ar: 'بطاقة بنكية', fr: 'Carte bancaire' },
};

// ─── Palette — light & elegant ───────────────────────────────────────────────
const DARK    = '#2c3e50';       // dark blue-gray — headers & text
const ACCENT  = '#5b7fa6';       // soft steel blue — accents
const BORDER  = '#d4dce8';       // light border
const BG      = '#f8f9fb';       // very light gray background
const WHITE   = '#ffffff';
const MUTED   = '#8496aa';       // muted text
const AMOUNT  = '#1a3a5c';       // deep navy for the amount only

// ─── Main export ────────────────────────────────────────────────────────────

export async function generateReceiptHtml(invoice: InvoiceRecord): Promise<string> {
  const lh = invoice.letterheads;

  const lawyerAr  = lh?.lawyer_name || '';
  const lawyerFr  = lh?.name_fr     || lawyerAr;
  const barAr     = lh?.bar_name_ar || '';
  const barFr     = lh?.bar_name_fr || barAr;
  const address   = lh?.address     || '';
  const city      = lh?.city        || '';
  const phone     = lh?.phone       || '';
  const email     = lh?.email       || '';

  const barArLine = barAr ? `هيئة المحامين بـ${barAr}` : 'المحامي';
  const barFrLine = barFr
    ? (/^barreau/i.test(barFr.trim()) ? barFr : `Barreau de ${barFr}`)
    : 'Avocat';

  const clientName = invoice.clients?.full_name || 'غير محدد';
  const clientCin  = invoice.clients?.cin        || '';
  const caseNumber = invoice.cases?.case_number  || '';
  const caseTitle  = invoice.cases?.title        || '';
  const caseType   = invoice.cases?.case_type    || '';

  const amount  = Number(invoice.amount || 0);
  const amtFmt  = amount.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tafkeet = numberToArabicWords(amount);
  const dateAr  = formatDateArabic(invoice.created_at, { year: 'numeric', month: 'long', day: 'numeric' });
  const dateFr  = formatDateFr(invoice.created_at);
  const cityStr = city || 'الرباط';

  const pay = PAY[invoice.payment_method || 'cash']
           || { ar: invoice.payment_method || '', fr: invoice.payment_method || '' };

  const barNote = barAr ? ` بهيئة المحامين بـ${barAr}` : '';
  const legalAr = `يشهد الأستاذ ${lawyerAr || 'المحامي'}${barNote} بأنه استلم من السيد(ة) ${clientName} مبلغاً قدره ${amtFmt} درهماً مغربياً (${tafkeet})، ويعتبر هذا الوصل مخالصاً نهائياً لهذا المبلغ.`
    .replace(/\s+/g, ' ').trim();

  const uuid      = invoice.signature_uuid || '';
  const origin    = typeof window !== 'undefined' ? window.location.origin : 'https://app.local';
  const verifyUrl = `${origin}/verify/${uuid}`;

  const QRCode    = (await import('qrcode')).default;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 120, margin: 1, color: { dark: '#2c3e50', light: '#ffffff' },
  });

  const infoRows: { labelAr: string; labelFr: string; val: string }[] = [];
  if (clientName) infoRows.push({ labelAr: 'الموكِّل',      labelFr: 'Client',     val: clientName });
  if (clientCin)  infoRows.push({ labelAr: 'بطاقة التعريف', labelFr: 'CIN',        val: clientCin  });
  if (caseNumber) infoRows.push({ labelAr: 'رقم الملف',      labelFr: 'N° Dossier', val: caseNumber });
  if (caseTitle)  infoRows.push({ labelAr: 'موضوع الملف',    labelFr: 'Objet',      val: caseTitle  });
  if (caseType)   infoRows.push({ labelAr: 'طبيعة القضية',   labelFr: 'Nature',     val: caseType   });

  const infoRowsHtml = infoRows.map((row, i) => `
  <tr style="background:${i % 2 === 0 ? WHITE : BG};">
    <td style="padding:9px 16px; text-align:center; font-size:13px; color:${DARK};
               border-bottom:1px solid ${BORDER}; font-weight:500;">
      ${esc(row.val)}
    </td>
    <td style="padding:9px 14px; text-align:right; width:28%;
               border-bottom:1px solid ${BORDER}; border-right:2px solid ${ACCENT};">
      <div style="font-weight:700; color:${DARK}; font-size:12px;">${esc(row.labelAr)}</div>
      <div style="color:${MUTED}; font-size:9.5px; font-family:'Times New Roman',serif; direction:ltr; text-align:left; margin-top:1px;">${esc(row.labelFr)}</div>
    </td>
  </tr>`).join('');

  const contactItems = [phone, email, address].filter(Boolean);

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>وصل أداء — ${esc(invoice.invoice_number)}</title>
  <style>
    @page { size: A4 portrait; margin: 14mm 14mm 14mm 14mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, Tahoma, 'DejaVu Sans', sans-serif;
      font-size: 13px;
      color: ${DARK};
      direction: rtl;
      background: ${WHITE};
    }
    #receipt { width: 100%; }
  </style>
</head>
<body>
<div id="receipt">

<!-- ══ HEADER ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-bottom:2px solid ${ACCENT}; padding-bottom:14px; margin-bottom:14px;">
  <tr>
    <!-- Arabic (right) -->
    <td width="40%" style="text-align:right; vertical-align:top; padding-right:4px;">
      ${lawyerAr
        ? `<div style="font-size:17px; font-weight:bold; color:${DARK};">${esc(lawyerAr)}</div>
           <div style="font-size:11px; color:${ACCENT}; margin-top:3px;">${esc(barArLine)}</div>`
        : `<div style="font-size:12px; color:${MUTED}; font-style:italic;">— يرجى ربط الترويسة —</div>`}
      ${contactItems.length
        ? `<div style="font-size:10px; color:${MUTED}; margin-top:5px; line-height:1.6;">${contactItems.map(esc).join(' &nbsp;·&nbsp; ')}</div>`
        : ''}
    </td>

    <!-- Center: scale + title -->
    <td width="20%" style="text-align:center; vertical-align:middle; padding:4px 0;">
      <div style="font-size:28px; color:${ACCENT}; line-height:1;">&#x2696;</div>
    </td>

    <!-- French (left) -->
    <td width="40%" style="text-align:left; direction:ltr; vertical-align:top; padding-left:4px;
                           font-family:'Times New Roman',Georgia,serif;">
      ${lawyerFr
        ? `<div style="font-size:16px; font-weight:bold; color:${DARK}; font-style:italic;">${esc(lawyerFr)}</div>
           <div style="font-size:11px; color:${ACCENT}; margin-top:3px; font-style:italic;">${esc(barFrLine)}</div>`
        : `<div style="font-size:12px; color:${MUTED}; font-style:italic;">— En-tête non lié —</div>`}
      ${contactItems.length
        ? `<div style="font-size:10px; color:${MUTED}; margin-top:5px; line-height:1.6;">${contactItems.map(esc).join(' · ')}</div>`
        : ''}
    </td>
  </tr>
</table>

<!-- ══ DOCUMENT TITLE ROW ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
  <tr>
    <!-- AR title -->
    <td width="35%" style="text-align:right; vertical-align:bottom;">
      <span style="font-size:22px; font-weight:bold; color:${DARK}; letter-spacing:.3px;">وصل أداء</span>
    </td>
    <!-- Number badge (center) -->
    <td width="30%" style="text-align:center; vertical-align:middle;">
      <span style="display:inline-block; background:${BG}; border:1px solid ${BORDER};
                   font-size:13px; font-weight:bold; color:${ACCENT}; letter-spacing:1px;
                   padding:4px 16px; border-radius:20px; font-family:monospace;">
        ${esc(invoice.invoice_number)}
      </span>
    </td>
    <!-- FR title -->
    <td width="35%" style="text-align:left; direction:ltr; vertical-align:bottom;
                           font-family:'Times New Roman',serif;">
      <span style="font-size:15px; color:${MUTED}; font-style:italic;">Reçu de paiement</span>
    </td>
  </tr>
</table>

<!-- ══ DATE LINE ══ -->
<div style="font-size:11.5px; color:${MUTED}; margin-bottom:16px; text-align:right;">
  ${esc(cityStr)}، ${esc(dateAr)}
  <span style="direction:ltr; display:inline-block; margin-right:12px; font-family:'Times New Roman',serif; font-style:italic; font-size:11px;">
    &nbsp; ${esc(dateFr)}
  </span>
</div>

<!-- ══ INFO TABLE ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:14px;">
  ${infoRowsHtml}
</table>

<!-- ══ AMOUNT ROW ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:10px;">
  <tr>
    <!-- Label -->
    <td width="30%" style="background:${BG}; padding:12px 14px; text-align:center;
                           border-left:2px solid ${ACCENT}; vertical-align:middle;">
      <div style="font-weight:700; color:${DARK}; font-size:13px;">المبلغ المستلم</div>
      <div style="color:${MUTED}; font-size:10px; font-family:'Times New Roman',serif; direction:ltr; margin-top:2px; font-style:italic;">Montant reçu</div>
    </td>
    <!-- Amount value -->
    <td width="70%" style="padding:12px 20px; text-align:center; vertical-align:middle;">
      <span style="font-size:26px; font-weight:bold; color:${AMOUNT};
                   font-family:'Times New Roman',serif; direction:ltr; letter-spacing:1px;">
        ${esc(amtFmt)} MAD
      </span>
    </td>
  </tr>
</table>

<!-- ══ AMOUNT IN WORDS ══ -->
<div style="background:${BG}; border-right:3px solid ${ACCENT}; padding:8px 12px;
            font-size:11.5px; color:${DARK}; margin-bottom:10px; line-height:1.6;">
  <span style="font-weight:bold;">المبلغ بالحروف:</span>
  <span style="color:#3d5166;"> ${esc(tafkeet)} درهم مغربي، لا غير.</span>
</div>

<!-- ══ PAYMENT METHOD ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:14px;">
  <tr>
    <td style="text-align:right; font-size:12px; color:${DARK}; padding:3px 0;">
      <span style="font-weight:bold;">طريقة الأداء: </span>${esc(pay.ar)}
    </td>
    <td style="text-align:left; font-size:11px; color:${MUTED}; padding:3px 0;
               font-family:'Times New Roman',serif; direction:ltr; font-style:italic;">
      Mode de paiement : ${esc(pay.fr)}
    </td>
  </tr>
</table>

${invoice.description ? `
<!-- ══ DESCRIPTION ══ -->
<div style="background:${BG}; border:1px solid ${BORDER}; border-right:3px solid ${ACCENT};
            padding:8px 12px; font-size:12px; color:${DARK}; margin-bottom:14px; line-height:1.6;">
  <span style="font-weight:bold;">ملاحظات: </span>${esc(invoice.description)}
</div>` : ''}

<!-- ══ SEPARATOR ══ -->
<div style="border-top:1px solid ${BORDER}; margin:14px 0;"></div>

<!-- ══ LEGAL STATEMENT ══ -->
<div style="font-size:11px; color:#4a5f72; text-align:justify; margin-bottom:22px; line-height:1.9;">
  ${esc(legalAr)}
</div>

<!-- ══ QR + SIGNATURE ══ -->
<table width="100%" cellspacing="0" cellpadding="0">
  <tr>
    <!-- QR (right) -->
    <td width="22%" style="text-align:center; vertical-align:bottom; padding-bottom:4px;">
      <img src="${qrDataUrl}" width="90" height="90" alt="QR"
           style="display:block; margin:0 auto; border:1px solid ${BORDER}; padding:4px;"/>
      <div style="font-size:8px; color:${MUTED}; margin-top:4px; direction:ltr;">
        Scan pour vérifier
      </div>
    </td>

    <!-- City + date + signature (left) -->
    <td width="78%" style="text-align:center; vertical-align:bottom; padding-bottom:4px;">
      <div style="font-size:11.5px; color:${MUTED}; margin-bottom:30px;">
        ${esc(cityStr)}، ${esc(dateAr)}
      </div>
      <div style="border-top:1px solid ${BORDER}; width:60%; margin:0 auto; padding-top:6px;">
        <div style="font-size:13px; font-weight:bold; color:${DARK};">التوقيع والختم</div>
        <div style="font-size:10px; color:${MUTED}; font-family:'Times New Roman',serif;
                    direction:ltr; font-style:italic; margin-top:2px;">
          Signature et cachet
        </div>
      </div>
    </td>
  </tr>
</table>

<!-- ══ FOOTER ══ -->
<div style="border-top:2px solid ${ACCENT}; margin-top:18px; padding-top:7px;
            text-align:center; font-size:9px; color:${MUTED}; direction:ltr;
            font-family:'Times New Roman',serif;">
  وثيقة صادرة إلكترونياً — Document généré électroniquement
  &nbsp;|&nbsp; ${esc(invoice.invoice_number)}
</div>

</div><!-- #receipt -->
</body>
</html>`;
}
