/**
 * generate-receipt-html.ts
 *
 * Generates a clean, bilingual (Arabic + French) HTML string for a receipt.
 * Uses table-based layout for reliable LibreOffice → PDF rendering.
 * QR code is embedded as a base64 data URL.
 */

import type { InvoiceRecord } from '@/hooks/useInvoices';
import { numberToArabicWords } from '@/lib/arabic-numbers';
import { formatDateArabic } from '@/lib/formatters';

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

// ─── Colors ─────────────────────────────────────────────────────────────────

const NAVY   = '#1e3a5f';
const NAVY_L = '#2d5082';
const GOLD   = '#b8952a';
const LGRAY  = '#888888';

// ─── Main export ────────────────────────────────────────────────────────────

export async function generateReceiptHtml(invoice: InvoiceRecord): Promise<string> {
  const lh = invoice.letterheads;

  // Lawyer / firm data
  const lawyerAr  = lh?.lawyer_name || 'المحامي';
  const lawyerFr  = lh?.name_fr     || lawyerAr;
  const barAr     = lh?.bar_name_ar || '';
  const barFr     = lh?.bar_name_fr || barAr;
  const address   = lh?.address     || '';
  const city      = lh?.city        || 'الرباط';
  const phone     = lh?.phone       || '';
  const email     = lh?.email       || '';

  const barArFull = barAr ? `هيئة المحامين ${barAr}` : '';
  const barFrFull = barFr
    ? (/^barreau/i.test(barFr.trim())
        ? barFr
        : `Barreau de ${barFr}`)
    : '';

  // Invoice / client data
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

  const pay = PAY[invoice.payment_method || 'cash']
           || { ar: invoice.payment_method || '', fr: invoice.payment_method || '' };

  // Legal statement (Arabic only)
  const barNote = barAr ? ` بهيئة المحامين ب${barAr}` : '';
  const legalAr = `يشهد الأستاذ ${lawyerAr} المحامي${barNote} بأنه استلم من السيد(ة) ${clientName} مبلغاً قدره ${amtFmt} درهماً مغربياً (${tafkeet})، ويُعتبر هذا الوصل مقابل أداء هذا المبلغ.`
    .replace(/\s+/g, ' ').trim();

  // QR code as inline data URL
  const uuid      = invoice.signature_uuid || '';
  const origin    = typeof window !== 'undefined' ? window.location.origin : 'https://app.local';
  const verifyUrl = `${origin}/verify/${uuid}`;

  const QRCode   = (await import('qrcode')).default;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 110, margin: 1, color: { dark: '#000000', light: '#ffffff' },
  });

  // Info table rows
  const rows: { ar: string; fr: string; val: string }[] = [];
  if (clientName) rows.push({ ar: 'الموكِّل',         fr: 'Client',      val: clientName });
  if (clientCin)  rows.push({ ar: 'بطاقة التعريف',    fr: 'CIN',         val: clientCin  });
  if (caseNumber) rows.push({ ar: 'رقم الملف',         fr: 'N° Dossier',  val: caseNumber });
  if (caseTitle)  rows.push({ ar: 'موضوع الملف',       fr: 'Objet',       val: caseTitle  });
  if (caseType)   rows.push({ ar: 'طبيعة القضية',      fr: 'Nature',      val: caseType   });

  const infoRowsHtml = rows.map((row, i) => `
  <tr style="background:${i % 2 === 0 ? '#f7f9fb' : '#ffffff'};">
    <td style="padding:7px 14px; font-weight:bold; color:${NAVY}; font-size:13px;
               border-bottom:1px solid #dde3ea; border-right:3px solid ${GOLD}; text-align:center;">
      ${esc(row.val)}
    </td>
    <td style="padding:7px 10px; text-align:center; border-bottom:1px solid #dde3ea; width:28%;">
      <div style="font-weight:bold; color:${NAVY}; font-size:11px;">${esc(row.ar)}</div>
      <div style="color:${LGRAY}; font-size:9px; font-family:'Times New Roman',serif; direction:ltr;">${esc(row.fr)}</div>
    </td>
  </tr>`).join('\n');

  // Contact line helpers
  const contactLine = (val: string) =>
    val ? `<div style="font-size:10px; color:#777; margin-top:2px;">${esc(val)}</div>` : '';

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>وصل أداء — ${esc(invoice.invoice_number)}</title>
  <style>
    @page { size: A4 portrait; margin: 16mm 18mm 18mm 18mm; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, Tahoma, 'DejaVu Sans', sans-serif;
      font-size: 13px;
      color: #1a1a2e;
      direction: rtl;
    }
    #receipt { width: 100%; }
  </style>
</head>
<body>
<div id="receipt">

<!-- ══ HEADER ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-bottom:2px solid ${GOLD}; padding-bottom:10px; margin-bottom:12px;">
  <tr>
    <!-- Arabic side -->
    <td width="40%" style="vertical-align:top; text-align:right;">
      <div style="font-size:15px; font-weight:bold; color:${NAVY};">${esc(lawyerAr)}</div>
      <div style="font-size:11px; color:#555; margin-top:2px;">محامٍ${barArFull ? ` | ${esc(barArFull)}` : ''}</div>
      ${contactLine(phone)}
      ${contactLine(email)}
      ${contactLine(address)}
    </td>

    <!-- Scale icon -->
    <td width="20%" style="text-align:center; vertical-align:middle;">
      <div style="font-size:32px; color:${GOLD}; line-height:1;">&#x2696;</div>
    </td>

    <!-- French side -->
    <td width="40%" style="vertical-align:top; text-align:left; direction:ltr;
                           font-family:'Times New Roman',Georgia,serif;">
      <div style="font-size:14px; font-weight:bold; color:${NAVY}; font-style:italic;">${esc(lawyerFr)}</div>
      <div style="font-size:10px; color:#555; margin-top:2px; font-style:italic;">Avocat${barFrFull ? ` | ${esc(barFrFull)}` : ''}</div>
      ${contactLine(phone)}
      ${contactLine(email)}
      ${contactLine(address)}
    </td>
  </tr>
</table>

<!-- ══ DATE ══ -->
<div style="text-align:right; font-size:12px; color:#555; margin-bottom:10px;">
  ${esc(city)}، ${esc(dateAr)}
</div>

<!-- ══ TITLE ══ -->
<div style="text-align:center; margin-bottom:14px;">
  <div style="font-size:22px; font-weight:bold; color:${NAVY}; letter-spacing:1px;">وصل أداء</div>
  <div style="font-size:12px; color:${LGRAY}; font-family:'Times New Roman',serif;
              direction:ltr; display:inline-block; border-bottom:1px solid #ccc;
              padding-bottom:3px; margin-top:2px;">Reçu de paiement</div>
  <div style="margin-top:6px; display:inline-block;">
    <span style="font-weight:bold; color:${NAVY}; font-size:13px;
                 border:1px solid #b0b8c8; padding:2px 18px;">
      ${esc(invoice.invoice_number)}
    </span>
  </div>
</div>

<!-- ══ INFO TABLE ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid #d0d8e4; margin-bottom:12px;">
  ${infoRowsHtml}
</table>

<!-- ══ AMOUNT TABLE ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; margin-bottom:8px;">
  <tr>
    <td width="62%" style="background:${NAVY_L}; padding:10px 16px; text-align:center; vertical-align:middle;">
      <div style="font-size:20px; font-weight:bold; color:#ffffff;
                  font-family:'Times New Roman',serif; direction:ltr; letter-spacing:1px;">
        ${esc(amtFmt)} MAD
      </div>
    </td>
    <td width="38%" style="background:${NAVY}; padding:8px; text-align:center; vertical-align:middle;">
      <div style="font-weight:bold; color:${GOLD}; font-size:13px;">المبلغ المستلم</div>
      <div style="color:#aaa; font-size:10px; font-family:'Times New Roman',serif;
                  direction:ltr; margin-top:2px;">Montant reçu</div>
    </td>
  </tr>
</table>

<!-- ══ AMOUNT IN WORDS ══ -->
<div style="text-align:center; color:#555; font-size:11px; margin-bottom:8px;">
  المبلغ بالحروف: ${esc(tafkeet)} درهم، لا غير.
</div>

<!-- ══ PAYMENT METHOD ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:12px;">
  <tr>
    <td style="text-align:right; font-size:12px;">
      <span style="font-weight:bold; color:${NAVY};">طريقة الأداء: </span>${esc(pay.ar)}
    </td>
    <td style="text-align:left; font-size:10px; color:${LGRAY};
               font-family:'Times New Roman',serif; direction:ltr;">
      Mode de paiement : ${esc(pay.fr)}
    </td>
  </tr>
</table>

${invoice.description ? `
<!-- ══ DESCRIPTION ══ -->
<div style="border-right:3px solid ${GOLD}; padding:5px 10px; font-size:11px;
            color:#444; margin-bottom:12px; background:#fafbfc; line-height:1.6;">
  <span style="font-weight:bold;">ملاحظات: </span>${esc(invoice.description)}
</div>` : ''}

<!-- ══ DIVIDER ══ -->
<div style="border-top:1px solid ${GOLD}; margin-bottom:8px;"></div>

<!-- ══ LEGAL STATEMENT ══ -->
<div style="border-right:3px solid ${GOLD}; padding:5px 10px; font-size:10px;
            color:#444; text-align:justify; margin-bottom:18px; line-height:1.7;">
  ${esc(legalAr)}
</div>

<!-- ══ QR + SIGNATURE ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:10px;">
  <tr>
    <!-- QR left -->
    <td width="28%" style="text-align:center; vertical-align:bottom; padding-top:6px;">
      <img src="${qrDataUrl}" width="90" height="90" alt="QR" style="display:block; margin:0 auto;"/>
      <div style="font-size:8px; color:${LGRAY}; margin-top:3px; direction:ltr;">Scan pour vérifier</div>
      ${uuid ? `<div style="font-size:7px; color:#aaa; direction:ltr;">${esc(uuid.slice(0, 20))}…</div>` : ''}
    </td>

    <!-- Signature right -->
    <td width="72%" style="text-align:center; vertical-align:bottom; padding-bottom:4px;">
      <div style="font-size:11px; color:#555; margin-bottom:3px;">${esc(city)} في ${esc(dateAr)}</div>
      <div style="font-size:9px; color:${LGRAY}; font-family:'Times New Roman',serif;
                  direction:ltr; margin-bottom:22px;">Fait à ${esc(city)} le ${esc(dateFr)}</div>
      <div style="font-size:13px; font-weight:bold; color:${NAVY};">التوقيع والختم</div>
      <div style="font-size:10px; color:${LGRAY}; font-family:'Times New Roman',serif; direction:ltr;">
        Signature et cachet
      </div>
    </td>
  </tr>
</table>

<!-- ══ FOOTER ══ -->
<div style="border-top:1px solid #ccc; padding-top:5px; text-align:center;
            font-size:9px; color:#aaa; margin-top:6px;">
  وثيقة صادرة إلكترونياً — Document généré électroniquement
</div>

</div><!-- #receipt -->
</body>
</html>`;
}
