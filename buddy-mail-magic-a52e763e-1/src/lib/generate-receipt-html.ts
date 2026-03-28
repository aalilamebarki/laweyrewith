/**
 * generate-receipt-html.ts
 * Bilingual Arabic/French legal receipt — elegant single-page A4.
 */

import type { InvoiceRecord } from '@/hooks/useInvoices';
import { numberToArabicWords, formatDateArabic } from '@/lib/formatters';

// ─── HTML escaping ───────────────────────────────────────────────────────────
function esc(s: string): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// ─── French date ─────────────────────────────────────────────────────────────
function dateFr(d: string | null | undefined): string {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('fr-MA', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return d; }
}

// ─── Payment labels ──────────────────────────────────────────────────────────
const PAY: Record<string, { ar: string; fr: string }> = {
  cash:     { ar: 'نقداً',       fr: 'Espèces' },
  check:    { ar: 'شيك',         fr: 'Chèque' },
  transfer: { ar: 'تحويل بنكي', fr: 'Virement bancaire' },
  card:     { ar: 'بطاقة بنكية', fr: 'Carte bancaire' },
};

// ─── Moroccan city name: Latin → Arabic ──────────────────────────────────────
const CITY_AR: Record<string, string> = {
  'rabat':'الرباط','sale':'سلا','salé':'سلا','casablanca':'الدار البيضاء',
  'dar el beida':'الدار البيضاء','fes':'فاس','fez':'فاس','fès':'فاس',
  'marrakech':'مراكش','marrakesh':'مراكش','tanger':'طنجة','tangier':'طنجة',
  'agadir':'أكادير','meknes':'مكناس','meknès':'مكناس','oujda':'وجدة',
  'kenitra':'القنيطرة','kénitra':'القنيطرة','tetouan':'تطوان','tétouan':'تطوان',
  'nador':'الناظور','khouribga':'خريبكة','beni mellal':'بني ملال',
  'settat':'سطات','safi':'آسفي','el jadida':'الجديدة','essaouira':'الصويرة',
  'errachidia':'الراشيدية','ouarzazate':'ورزازات','laayoune':'العيون',
  'dakhla':'الداخلة','guelmim':'كلميم','tiznit':'تيزنيت','taroudant':'تارودانت',
};
function cityAr(c: string): string {
  return CITY_AR[c.toLowerCase().trim()] || c;
}

// ─── Unique color hue from lawyer name ───────────────────────────────────────
function nameHue(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  // Range 190–240: blue family, distinctive but professional
  return 190 + (h % 50);
}
function hsl(hue: number, s: number, l: number) { return `hsl(${hue},${s}%,${l}%)`; }

// ─── Legal scales-of-justice SVG icon (unique per lawyer) ───────────────────
function legalIconSvg(lawyerName: string, initials: string): string {
  const hue  = nameHue(lawyerName);
  const main = hsl(hue, 55, 42);
  const pan  = hsl(hue, 45, 90);
  const ring = hsl(hue, 60, 30);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 120"
       width="90" height="108" style="display:block; margin:0 auto;">
    <!-- Monogram circle -->
    <circle cx="50" cy="11" r="11" fill="${ring}"/>
    <text x="50" y="16" text-anchor="middle" font-size="11" font-weight="bold"
          fill="#fff" font-family="Cairo,Arial,sans-serif">${esc(initials)}</text>
    <!-- Pillar -->
    <rect x="47.5" y="28" width="5" height="64" rx="2" fill="${main}"/>
    <!-- Base -->
    <rect x="26" y="89" width="48" height="6" rx="3" fill="${main}"/>
    <!-- Crossbeam -->
    <rect x="10" y="26" width="80" height="4" rx="2" fill="${main}"/>
    <!-- Left chain -->
    <line x1="19" y1="30" x2="19" y2="54" stroke="${main}" stroke-width="2"/>
    <!-- Right chain -->
    <line x1="81" y1="30" x2="81" y2="54" stroke="${main}" stroke-width="2"/>
    <!-- Left pan rim -->
    <line x1="6"  y1="54" x2="32" y2="54" stroke="${main}" stroke-width="2"/>
    <!-- Right pan rim -->
    <line x1="68" y1="54" x2="94" y2="54" stroke="${main}" stroke-width="2"/>
    <!-- Left pan bowl -->
    <path d="M6 54 Q19 72 32 54" fill="${pan}" stroke="${main}" stroke-width="1.8"/>
    <!-- Right pan bowl -->
    <path d="M68 54 Q81 72 94 54" fill="${pan}" stroke="${main}" stroke-width="1.8"/>
  </svg>`;
}

// ─── Amount in French words ───────────────────────────────────────────────────
function numberToFrenchWords(n: number): string {
  const u = ['','un','deux','trois','quatre','cinq','six','sept','huit','neuf',
             'dix','onze','douze','treize','quatorze','quinze','seize',
             'dix-sept','dix-huit','dix-neuf'];
  if (n === 0) return 'zéro dirham';
  function b100(x: number): string {
    if (x < 20) return u[x];
    const d = Math.floor(x / 10), r = x % 10;
    if (d === 7) return 'soixante-' + u[10 + r];
    if (d === 8) return r === 0 ? 'quatre-vingts' : 'quatre-vingt-' + u[r];
    if (d === 9) return 'quatre-vingt-' + u[10 + r];
    const t = ['','','vingt','trente','quarante','cinquante','soixante'][d];
    return t + (r === 0 ? '' : (r === 1 && d < 8 ? '-et-un' : '-' + u[r]));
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
  if (K) out += (K === 1 ? 'mille'      : b1000(K) + ' mille')    + ' ';
  if (R) out += b1000(R);
  const w = out.trim();
  return n <= 1 ? w + ' dirham' : w + ' dirhams';
}

// ─── Palette ─────────────────────────────────────────────────────────────────
const DARK   = '#2c3e50';
const ACCENT = '#5b7fa6';
const BORDER = '#d4dce8';
const BG     = '#f8f9fb';
const WHITE  = '#ffffff';
const MUTED  = '#8496aa';
const NAVY   = '#1a3a5c';

// ─── Main export ─────────────────────────────────────────────────────────────
export async function generateReceiptHtml(invoice: InvoiceRecord): Promise<string> {
  const lh = invoice.letterheads;

  const lawyerAr = lh?.lawyer_name  || '';
  const lawyerFr = lh?.name_fr      || lawyerAr;
  const titleAr  = lh?.title_ar     || 'المحامي';
  const titleFr  = lh?.title_fr     || 'Avocat';
  const barAr    = lh?.bar_name_ar  || '';
  const barFr    = lh?.bar_name_fr  || barAr;
  const address  = lh?.address      || '';
  const city     = lh?.city         || 'الرباط';
  const phone    = lh?.phone        || '';
  const email    = lh?.email        || '';

  // Build bar line from city (Arabic translated, French as-is)
  const cityInAr  = cityAr(city);
  const barLineAr = city ? `المحامي بهيئة المحامين بـ${cityInAr}` : (titleAr || 'المحامي');
  const barLineFr = city ? `Avocat au Barreau de ${city}`          : (titleFr || 'Avocat');

  const clientName = invoice.clients?.full_name || 'غير محدد';
  const clientCin  = invoice.clients?.cin        || '';
  const caseNumber = invoice.cases?.case_number  || '';
  const caseTitle  = invoice.cases?.title        || '';
  const caseType   = invoice.cases?.case_type    || '';

  const amount    = Number(invoice.amount || 0);
  const amtFmt    = amount.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tafkeet   = numberToArabicWords(amount);
  const tafkeetFr = numberToFrenchWords(amount);
  const arDate    = formatDateArabic(invoice.created_at, { year: 'numeric', month: 'long', day: 'numeric' });
  const frDate    = dateFr(invoice.created_at);

  // Lawyer initials for icon (first letter of each word in French/Arabic name)
  const initials = (lawyerFr || lawyerAr)
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map(w => w[0].toUpperCase()).join('');

  const pay = PAY[invoice.payment_method || 'cash'] || { ar: invoice.payment_method || '', fr: invoice.payment_method || '' };

  const legalAr = `يشهد الأستاذ ${lawyerAr || 'المحامي'}${cityInAr ? ` بهيئة المحامين بـ${cityInAr}` : ''} بأنه استلم من السيد(ة) ${clientName} مبلغاً قدره ${amtFmt} درهماً مغربياً (${tafkeet})، ويُعتبر هذا الوصل مخالصاً نهائياً لهذا المبلغ.`
    .replace(/\s+/g, ' ').trim();

  const legalFr = `Maître ${lawyerFr || lawyerAr || 'l\'Avocat'}${city ? `, Avocat au Barreau de ${city}` : ''}, certifie avoir reçu de M./Mme ${clientName} la somme de ${amtFmt} dirhams marocains (${tafkeetFr}). Le présent reçu vaut quittance définitive dudit montant.`
    .replace(/\s+/g, ' ').trim();

  const verifyUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://app.local'}/verify/${invoice.signature_uuid || ''}`;
  const QRCode    = (await import('qrcode')).default;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 100, margin: 1, color: { dark: DARK, light: WHITE } });

  // ── Info rows: RTL order → label (right) | value (left) ──────────────────
  const rows: { ar: string; fr: string; val: string; bold?: boolean }[] = [];
  if (clientName) rows.push({ ar: 'الموكِّل',       fr: 'Client',      val: clientName, bold: true });
  if (clientCin)  rows.push({ ar: 'بطاقة التعريف',  fr: 'CIN',         val: clientCin  });
  if (caseNumber) rows.push({ ar: 'رقم الملف',       fr: 'N° Dossier',  val: caseNumber });
  if (caseTitle)  rows.push({ ar: 'موضوع الملف',     fr: 'Objet',       val: caseTitle  });
  if (caseType)   rows.push({ ar: 'طبيعة القضية',    fr: 'Nature',      val: caseType   });

  const infoRows = rows.map((r, i) => `
  <tr style="background:${i % 2 === 0 ? WHITE : BG};">
    <td style="width:30%; padding:8px 12px; border-bottom:1px solid ${BORDER};
               border-left:2px solid ${ACCENT}; text-align:right; vertical-align:middle;">
      <div style="font-weight:700; color:${DARK}; font-size:12px; text-align:right;">${esc(r.ar)}</div>
      <div style="color:${MUTED}; font-size:12px;
                  direction:ltr; text-align:left; margin-top:1px;">${esc(r.fr)}</div>
    </td>
    <td style="padding:8px 14px; border-bottom:1px solid ${BORDER};
               text-align:${r.bold ? 'center' : 'right'};
               font-size:${r.bold ? '13px' : '12.5px'};
               font-weight:${r.bold ? '700' : '400'};
               color:${DARK}; vertical-align:middle;">
      ${esc(r.val)}
    </td>
  </tr>`).join('');

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>وصل أداء — ${esc(invoice.invoice_number)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet"/>
  <style>
    @page { size:A4 portrait; margin:13mm 14mm 13mm 14mm; }
    * { box-sizing:border-box; margin:0; padding:0;
        letter-spacing:0 !important; word-spacing:0 !important; }
    body { font-family:'Cairo',Arial,sans-serif; font-size:12px;
           color:${DARK}; direction:rtl; background:${WHITE};
           -webkit-font-smoothing:antialiased; }
    #receipt { width:100%; }
    div, td, span, p { font-family:'Cairo',Arial,sans-serif; }
  </style>
</head>
<body>
<div id="receipt">

<!-- ══════════════ HEADER ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0">
  <tr>

    <!-- RIGHT: Arabic info -->
    <td width="38%" style="text-align:right; vertical-align:top; padding-bottom:10px;">
      ${lawyerAr
        ? `<div style="font-size:15px; font-weight:700; color:${DARK};">الأستاذ ${esc(lawyerAr)}</div>
           <div style="font-size:12px; color:${ACCENT}; margin-top:4px;">${esc(barLineAr)}</div>
           ${phone
             ? `<div style="font-size:12px; color:${MUTED}; margin-top:3px; text-align:right;">
                رقم الهاتف:&nbsp;<span style="direction:ltr; unicode-bidi:embed; display:inline-block;">${esc(phone)}</span>
               </div>`
             : ''}`
        : `<div style="font-size:12px; color:${MUTED};">— يرجى ربط الترويسة —</div>`}
    </td>

    <!-- CENTER: Scales of justice icon (unique per lawyer) -->
    <td width="24%" style="text-align:center; vertical-align:middle; padding:4px 0 10px 0;">
      ${legalIconSvg(lawyerFr || lawyerAr || 'avocat', initials || 'م')}
    </td>

    <!-- LEFT: French info (LTR) -->
    <td width="38%" style="text-align:left; direction:ltr; vertical-align:top; padding-bottom:10px;">
      ${lawyerFr
        ? `<div style="font-size:15px; font-weight:700; color:${DARK};">Maître ${esc(lawyerFr)}</div>
           <div style="font-size:12px; color:${ACCENT}; margin-top:4px;">${esc(barLineFr)}</div>
           ${phone ? `<div style="font-size:12px; color:${MUTED}; margin-top:3px; direction:ltr;">Tél : ${esc(phone)}</div>` : ''}`
        : `<div style="font-size:12px; color:${MUTED};">— En-tête non lié —</div>`}
    </td>

  </tr>
</table>

<!-- separator -->
<div style="border-top:2px solid ${ACCENT}; margin-bottom:10px;"></div>

<!-- ══════════════ TITLE ROW ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:8px;">
  <tr>
    <td width="36%" style="text-align:right; vertical-align:bottom;">
      <span style="font-size:20px; font-weight:bold; color:${DARK};">وصل أداء</span>
    </td>
    <td width="28%" style="text-align:center; vertical-align:middle;">
      <span style="display:inline-block; background:${BG}; border:1px solid ${BORDER};
                   font-size:12px; font-weight:600; color:${ACCENT};
                   padding:3px 16px; border-radius:20px;">
        ${esc(invoice.invoice_number)}
      </span>
    </td>
    <td width="36%" style="text-align:left; direction:ltr; vertical-align:bottom;">
      <span style="font-size:20px; font-weight:bold; color:${DARK};">Reçu de paiement</span>
    </td>
  </tr>
</table>

<!-- ══════════════ DATE ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:10px;">
  <tr>
    <td style="text-align:right; font-size:11px; color:${MUTED};">
      ${esc(cityInAr)}، ${esc(arDate)}
    </td>
    <td style="text-align:left; direction:ltr; font-size:11px; color:${MUTED};">
      ${esc(city)}, ${esc(frDate)}
    </td>
  </tr>
</table>

<!-- ══════════════ INFO TABLE ══════════════
     RTL col order: [label RIGHT] [value LEFT]
═══════════════════════════════════════════ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:10px;">
  ${infoRows}
</table>

<!-- ══════════════ AMOUNT ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:8px;">
  <tr>
    <!-- label RIGHT -->
    <td width="30%" style="background:${BG}; padding:10px 12px; text-align:right;
                           border-left:2px solid ${ACCENT}; vertical-align:middle;">
      <div style="font-weight:700; color:${DARK}; font-size:12px;">المبلغ المستلم</div>
      <div style="color:${MUTED}; font-size:12px;
                  direction:ltr; text-align:left; margin-top:2px;">Montant reçu</div>
    </td>
    <!-- amount LEFT -->
    <td width="70%" style="padding:10px 18px; text-align:center; vertical-align:middle;">
      <span style="font-size:24px; font-weight:bold; color:${NAVY}; direction:ltr;">
        ${esc(amtFmt)} MAD
      </span>
    </td>
  </tr>
</table>

<!-- ══════════════ AMOUNT IN WORDS ══════════════ -->
<div style="background:${BG}; border-right:3px solid ${ACCENT};
            padding:7px 11px; font-size:11px; color:${DARK};
            margin-bottom:8px; line-height:1.6; text-align:right;">
  مبلغ قدره: <span style="font-weight:bold; color:${NAVY};">${esc(tafkeet)}</span> لا غير.
</div>

<!-- ══════════════ PAYMENT METHOD ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:10px;">
  <tr>
    <td style="text-align:right; font-size:11.5px; color:${DARK};">
      <span style="font-weight:bold;">طريقة الأداء:</span> ${esc(pay.ar)}
    </td>
    <td style="text-align:left; direction:ltr; font-size:11.5px; color:${DARK};">
      <span style="font-weight:bold;">Mode de paiement :</span> ${esc(pay.fr)}
    </td>
  </tr>
</table>

${invoice.description ? `
<!-- ══════════════ DESCRIPTION ══════════════ -->
<div style="background:${BG}; border:1px solid ${BORDER}; border-right:3px solid ${ACCENT};
            padding:7px 11px; font-size:11px; color:${DARK}; margin-bottom:10px;
            line-height:1.6; text-align:right;">
  <span style="font-weight:bold;">ملاحظات:</span> ${esc(invoice.description)}
</div>` : ''}

<!-- ══════════════ SEPARATOR ══════════════ -->
<div style="border-top:1px solid ${BORDER}; margin:10px 0;"></div>

<!-- ══════════════ LEGAL STATEMENT ══════════════ -->
<!-- Arabic paragraph -->
<div style="border:1px solid ${BORDER}; border-right:4px solid ${ACCENT};
            background:${BG}; padding:12px 16px; margin-bottom:10px;
            font-size:13px; color:${DARK}; text-align:right;
            line-height:1.9; direction:rtl;">
  ${esc(legalAr)}
</div>
<!-- French paragraph -->
<div style="border:1px solid ${BORDER}; border-left:4px solid ${ACCENT};
            background:${WHITE}; padding:12px 16px; margin-bottom:14px;
            font-size:13px; color:${DARK}; text-align:left;
            line-height:1.9; direction:ltr;">
  ${esc(legalFr)}
</div>

<!-- ══════════════ QR (LEFT) + SIGNATURE (RIGHT) ══════════════
     RTL: first td = RIGHT, second td = LEFT
═══════════════════════════════════════════════════════════════ -->
<table width="100%" cellspacing="0" cellpadding="0">
  <tr>

    <!-- SIGNATURE — RIGHT in RTL (first td) -->
    <td width="55%" style="text-align:center; vertical-align:bottom; padding-bottom:4px;">
      <div style="font-size:11px; color:${MUTED}; margin-bottom:8px; text-align:center;">
        ${esc(cityInAr)}، ${esc(arDate)}
      </div>
      <!-- Empty space for physical signature & stamp -->
      <div style="height:55px;"></div>
      <div style="border-top:1px solid ${BORDER}; width:70%; margin:0 auto; padding-top:5px;">
        <div style="font-size:13px; font-weight:bold; color:${DARK};">التوقيع والختم</div>
        <div style="font-size:13px; color:${MUTED}; direction:ltr; margin-top:2px;">Signature et cachet</div>
      </div>
    </td>

    <!-- QR — LEFT in RTL (second td) -->
    <td width="45%" style="text-align:center; vertical-align:bottom; padding-bottom:4px;">
      <img src="${qrDataUrl}" width="88" height="88" alt="QR"
           style="display:block; margin:0 auto; border:1px solid ${BORDER}; padding:3px;"/>
      <div style="font-size:8px; color:${MUTED}; margin-top:3px; direction:ltr; text-align:center;">
        Scan pour vérifier l'authenticité
      </div>
    </td>

  </tr>
</table>

<!-- ══════════════ FOOTER ══════════════ -->
<div style="border-top:2px solid ${ACCENT}; margin-top:12px; padding-top:7px; text-align:center;">
  ${address || email
    ? `<div style="font-size:10px; color:${MUTED}; text-align:center; margin-bottom:3px; direction:ltr;">
        ${address ? esc(address) : ''}
        ${address && email ? ' &nbsp;·&nbsp; ' : ''}
        ${email ? esc(email) : ''}
      </div>`
    : ''}
  <div style="font-size:9px; color:#b0bcc8; text-align:center; direction:ltr;">
    وثيقة صادرة إلكترونياً — Document généré électroniquement
    &nbsp;|&nbsp; ${esc(invoice.invoice_number)}
  </div>
</div>

</div><!-- #receipt -->
</body>
</html>`;
}
