/**
 * generate-receipt-html.ts
 *
 * Generates a bilingual (Arabic + French) HTML receipt.
 * Table-based layout for reliable LibreOffice → PDF rendering.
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

// ─── Colors ─────────────────────────────────────────────────────────────────
const NAVY    = '#1a2e4a';
const NAVY2   = '#243d5c';
const GOLD    = '#c9a84c';
const GOLD2   = '#e8c97a';
const WHITE   = '#ffffff';
const LGRAY   = '#7a8a9a';
const BGLIGHT = '#f4f6f9';

// ─── Main export ────────────────────────────────────────────────────────────

export async function generateReceiptHtml(invoice: InvoiceRecord): Promise<string> {
  const lh = invoice.letterheads;

  const lawyerAr  = lh?.lawyer_name || '';
  const lawyerFr  = lh?.name_fr     || lawyerAr;
  const barAr     = lh?.bar_name_ar || '';
  const barFr     = lh?.bar_name_fr || barAr;
  const address   = lh?.address     || '';
  const city      = lh?.city        || 'الرباط';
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

  const pay = PAY[invoice.payment_method || 'cash']
           || { ar: invoice.payment_method || '', fr: invoice.payment_method || '' };

  const barNote = barAr ? ` بهيئة المحامين بـ${barAr}` : '';
  const legalAr = `يشهد الأستاذ ${lawyerAr || 'المحامي'}${barNote} بأنه استلم من السيد(ة) ${clientName} مبلغاً قدره ${amtFmt} درهماً مغربياً (${tafkeet})، ويُعتبر هذا الوصل مقابل أداء هذا المبلغ.`
    .replace(/\s+/g, ' ').trim();

  const uuid      = invoice.signature_uuid || '';
  const origin    = typeof window !== 'undefined' ? window.location.origin : 'https://app.local';
  const verifyUrl = `${origin}/verify/${uuid}`;

  const QRCode    = (await import('qrcode')).default;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
    width: 130, margin: 1, color: { dark: '#000000', light: '#ffffff' },
  });

  const infoRows: { ar: string; fr: string; val: string }[] = [];
  if (clientName) infoRows.push({ ar: 'الموكِّل',      fr: 'Client',     val: clientName });
  if (clientCin)  infoRows.push({ ar: 'بطاقة التعريف', fr: 'CIN',        val: clientCin  });
  if (caseNumber) infoRows.push({ ar: 'رقم الملف',      fr: 'N° Dossier', val: caseNumber });
  if (caseTitle)  infoRows.push({ ar: 'موضوع الملف',    fr: 'Objet',      val: caseTitle  });
  if (caseType)   infoRows.push({ ar: 'طبيعة القضية',   fr: 'Nature',     val: caseType   });

  const infoRowsHtml = infoRows.map((row, i) => `
  <tr>
    <td style="padding:9px 16px; text-align:center; font-weight:bold; color:${NAVY};
               font-size:13.5px; background:${i % 2 === 0 ? WHITE : BGLIGHT};
               border-bottom:1px solid #dde5ee;">
      ${esc(row.val)}
    </td>
    <td style="padding:9px 10px; text-align:center; width:30%; background:${i % 2 === 0 ? WHITE : BGLIGHT};
               border-bottom:1px solid #dde5ee; border-right:3px solid ${GOLD};">
      <div style="font-weight:700; color:${NAVY}; font-size:12px;">${esc(row.ar)}</div>
      <div style="color:${LGRAY}; font-size:9px; font-family:'Times New Roman',serif; direction:ltr; margin-top:1px;">${esc(row.fr)}</div>
    </td>
  </tr>`).join('');

  const contactFr = [phone, email, address].filter(Boolean).join(' &nbsp;·&nbsp; ');
  const contactAr = [phone, email, address].filter(Boolean).join(' · ');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>وصل أداء — ${esc(invoice.invoice_number)}</title>
  <style>
    @page {
      size: A4 portrait;
      margin: 0;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, Tahoma, 'DejaVu Sans', sans-serif;
      font-size: 13px;
      color: ${NAVY};
      direction: rtl;
      background: ${WHITE};
    }
    #receipt { width: 100%; }
  </style>
</head>
<body>
<div id="receipt">

<!-- ══════════════════════════════════════════════════════
     HEADER — navy band with lawyer name
══════════════════════════════════════════════════════ -->
<table width="100%" cellspacing="0" cellpadding="0" style="background:${NAVY};">
  <tr>
    <!-- Arabic info (right) -->
    <td width="38%" style="padding:18px 20px 14px 10px; vertical-align:top; text-align:right;">
      ${lawyerAr
        ? `<div style="font-size:17px; font-weight:bold; color:${WHITE}; letter-spacing:.3px;">${esc(lawyerAr)}</div>
           <div style="font-size:11px; color:${GOLD2}; margin-top:4px;">${esc(barArLine)}</div>`
        : `<div style="font-size:14px; color:#8ba0b8; font-style:italic;">— يرجى ربط الترويسة —</div>`}
      ${contactAr ? `<div style="font-size:10px; color:#8ba0b8; margin-top:6px;">${esc(contactAr)}</div>` : ''}
    </td>

    <!-- Center: scale icon -->
    <td width="24%" style="text-align:center; vertical-align:middle; padding:14px 0;">
      <div style="font-size:38px; color:${GOLD}; line-height:1;">&#x2696;</div>
      <div style="font-size:9px; color:#8ba0b8; margin-top:6px; letter-spacing:1px; text-transform:uppercase;">
        مكتب المحاماة
      </div>
    </td>

    <!-- French info (left) -->
    <td width="38%" style="padding:18px 10px 14px 20px; vertical-align:top; text-align:left;
                           direction:ltr; font-family:'Times New Roman',Georgia,serif;">
      ${lawyerFr
        ? `<div style="font-size:16px; font-weight:bold; color:${WHITE}; font-style:italic;">${esc(lawyerFr)}</div>
           <div style="font-size:11px; color:${GOLD2}; margin-top:4px; font-style:italic;">${esc(barFrLine)}</div>`
        : `<div style="font-size:13px; color:#8ba0b8; font-style:italic;">— En-tête non lié —</div>`}
      ${contactFr ? `<div style="font-size:10px; color:#8ba0b8; margin-top:6px;" dir="ltr">${contactFr}</div>` : ''}
    </td>
  </tr>
</table>

<!-- ══ GOLD ACCENT BAR: title + invoice number ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="background:${GOLD};">
  <tr>
    <td style="padding:10px 20px; text-align:right; vertical-align:middle; width:40%;">
      <span style="font-size:22px; font-weight:bold; color:${NAVY}; letter-spacing:.5px;">وصل أداء</span>
    </td>
    <td style="text-align:center; vertical-align:middle; padding:10px 0;">
      <span style="background:${NAVY}; color:${WHITE}; font-weight:bold; font-size:13px;
                   padding:3px 18px; border-radius:2px; font-family:monospace; letter-spacing:1px;">
        ${esc(invoice.invoice_number)}
      </span>
    </td>
    <td style="padding:10px 20px; text-align:left; direction:ltr; vertical-align:middle; width:40%;
               font-family:'Times New Roman',serif;">
      <span style="font-size:14px; color:${NAVY}; font-style:italic;">Reçu de paiement</span>
    </td>
  </tr>
</table>

<!-- ══ DATE BAR ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="background:${BGLIGHT}; border-bottom:1px solid #dde5ee;">
  <tr>
    <td style="padding:7px 20px; text-align:right; font-size:12px; color:${LGRAY};">
      📅 &nbsp;${esc(city)}، ${esc(dateAr)}
    </td>
    <td style="padding:7px 20px; text-align:left; direction:ltr; font-size:11px; color:${LGRAY};
               font-family:'Times New Roman',serif;">
      ${esc(dateFr)}
    </td>
  </tr>
</table>

<!-- ══ BODY PADDING WRAPPER ══ -->
<div style="padding:18px 22px 16px 22px;">

<!-- ══ INFO TABLE ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid #d0dae8; border-radius:4px;
              overflow:hidden; margin-bottom:16px;">
  <thead>
    <tr style="background:${NAVY2};">
      <td style="padding:8px 16px; color:${GOLD2}; font-size:12px; font-weight:bold; text-align:center;">
        البيانات
      </td>
      <td style="padding:8px 10px; color:${GOLD2}; font-size:11px; text-align:center; width:30%;
                 font-family:'Times New Roman',serif; direction:ltr;">
        Détails
      </td>
    </tr>
  </thead>
  <tbody>
    ${infoRowsHtml}
  </tbody>
</table>

<!-- ══ AMOUNT TABLE ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; margin-bottom:12px; border-radius:4px; overflow:hidden; border:1px solid ${NAVY};">
  <tr>
    <td width="60%" style="background:${NAVY}; padding:14px 20px; text-align:center; vertical-align:middle;">
      <div style="font-size:26px; font-weight:bold; color:${WHITE};
                  font-family:'Times New Roman',serif; direction:ltr; letter-spacing:1.5px;">
        ${esc(amtFmt)} MAD
      </div>
    </td>
    <td width="40%" style="background:${NAVY2}; padding:12px 14px; text-align:center; vertical-align:middle;">
      <div style="font-weight:bold; color:${GOLD}; font-size:14px; letter-spacing:.3px;">المبلغ المستلم</div>
      <div style="color:#8ba0b8; font-size:10px; font-family:'Times New Roman',serif;
                  direction:ltr; margin-top:3px; font-style:italic;">Montant reçu</div>
    </td>
  </tr>
</table>

<!-- ══ AMOUNT IN WORDS ══ -->
<div style="background:${BGLIGHT}; border-right:4px solid ${GOLD}; padding:8px 14px;
            font-size:12px; color:#3a4f66; margin-bottom:12px; line-height:1.5;">
  <span style="font-weight:bold; color:${NAVY};">المبلغ بالحروف: </span>${esc(tafkeet)} درهم مغربي، لا غير.
</div>

<!-- ══ PAYMENT METHOD ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:14px;">
  <tr>
    <td style="text-align:right; font-size:12px; padding:4px 0;">
      <span style="font-weight:bold; color:${NAVY};">طريقة الأداء: </span>
      <span style="color:#3a4f66;">${esc(pay.ar)}</span>
    </td>
    <td style="text-align:left; font-size:10px; color:${LGRAY}; padding:4px 0;
               font-family:'Times New Roman',serif; direction:ltr;">
      Mode de paiement : <em>${esc(pay.fr)}</em>
    </td>
  </tr>
</table>

${invoice.description ? `
<!-- ══ DESCRIPTION ══ -->
<div style="background:#fffbf0; border:1px solid #f0dfa0; border-right:4px solid ${GOLD};
            padding:8px 14px; font-size:12px; color:#4a3800; margin-bottom:14px; line-height:1.6;">
  <span style="font-weight:bold;">ملاحظات: </span>${esc(invoice.description)}
</div>` : ''}

<!-- ══ DIVIDER ══ -->
<div style="border-top:2px solid ${GOLD}; margin:14px 0 10px 0; opacity:.7;"></div>

<!-- ══ LEGAL STATEMENT ══ -->
<div style="background:${BGLIGHT}; border-right:4px solid ${NAVY}; padding:8px 14px;
            font-size:10.5px; color:#3a4f66; text-align:justify; margin-bottom:20px; line-height:1.8;">
  ${esc(legalAr)}
</div>

<!-- ══ QR + SIGNATURE ══ -->
<table width="100%" cellspacing="0" cellpadding="0">
  <tr>
    <!-- QR left -->
    <td width="25%" style="text-align:center; vertical-align:bottom; padding-bottom:6px;">
      <div style="display:inline-block; padding:6px; border:2px solid ${NAVY}; border-radius:4px; background:${WHITE};">
        <img src="${qrDataUrl}" width="95" height="95" alt="QR"
             style="display:block;"/>
      </div>
      <div style="font-size:8.5px; color:${LGRAY}; margin-top:5px; direction:ltr;">Scan pour vérifier</div>
      ${uuid ? `<div style="font-size:7px; color:#aab0b8; direction:ltr; margin-top:1px;">${esc(uuid.slice(0, 22))}…</div>` : ''}
    </td>

    <!-- Signature right -->
    <td width="75%" style="text-align:center; vertical-align:bottom; padding-bottom:8px;">
      <div style="font-size:11.5px; color:#3a4f66; margin-bottom:2px;">
        ${esc(city)}، ${esc(dateAr)}
      </div>
      <div style="font-size:10px; color:${LGRAY}; font-family:'Times New Roman',serif;
                  direction:ltr; margin-bottom:28px; font-style:italic;">
        Fait à ${esc(city)} le ${esc(dateFr)}
      </div>
      <div style="border-top:1px solid #c8d4e0; width:65%; margin:0 auto; padding-top:6px;">
        <div style="font-size:13px; font-weight:bold; color:${NAVY};">التوقيع والختم</div>
        <div style="font-size:10px; color:${LGRAY}; font-family:'Times New Roman',serif; direction:ltr; font-style:italic;">
          Signature et cachet
        </div>
      </div>
    </td>
  </tr>
</table>

</div><!-- /padding wrapper -->

<!-- ══ FOOTER ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="background:${NAVY}; margin-top:10px;">
  <tr>
    <td style="padding:8px 20px; text-align:center; font-size:9px; color:#8ba0b8; direction:ltr;">
      وثيقة صادرة إلكترونياً — Document généré électroniquement
      &nbsp;|&nbsp; ${esc(invoice.invoice_number)}
    </td>
  </tr>
</table>

</div><!-- #receipt -->
</body>
</html>`;
}
