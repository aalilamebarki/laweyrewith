/**
 * generate-liquidation-html.ts
 * بيان التصفية — Settlement / liquidation statement
 *
 * Mirrors بيان الأتعاب visual design (header, palette, security bar, QRs)
 * but renders the specific layout of a liquidation statement:
 *   • Office reference, client name, case type, execution file number
 *   • Defense fees, court fees, travel fees, VAT, total
 *   • Deposit amount, balance due to client
 *   • Postal & general bank account numbers
 *   • اتفاق إشهاد section with signatory CIN + name
 */

import type { LiquidationStatementRecord } from '@/hooks/useLiquidationStatements';
import { numberToArabicWords, formatDateArabic, fmtMoney } from '@/lib/formatters';
import { computeSecuritySeal, guillochePattern } from '@/lib/generate-receipt-html';
import { legalIconSvg } from '@/lib/legal-icon-svg';

const DARK   = '#2c3e50';
const ACCENT = '#5b7fa6';
const BORDER = '#d4dce8';
const BG     = '#f8f9fb';
const WHITE  = '#ffffff';
const MUTED  = '#8496aa';
const NAVY   = '#1a3a5c';

function esc(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

const fmtAmt = (n: number): string => fmtMoney(n);

function dateFr(d: string | null | undefined): string {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('fr-MA', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return d ?? ''; }
}

const CITY_AR: Record<string, string> = {
  'rabat':'الرباط','sale':'سلا','salé':'سلا','casablanca':'الدار البيضاء',
  'fes':'فاس','fez':'فاس','fès':'فاس','marrakech':'مراكش','marrakesh':'مراكش',
  'tanger':'طنجة','tangier':'طنجة','agadir':'أكادير','meknes':'مكناس','meknès':'مكناس',
  'oujda':'وجدة','kenitra':'القنيطرة','kénitra':'القنيطرة','tetouan':'تطوان','tétouan':'تطوان',
  'nador':'الناظور','khouribga':'خريبكة','beni mellal':'بني ملال','settat':'سطات',
  'safi':'آسفي','el jadida':'الجديدة',
};
function cityAr(c: string): string { return CITY_AR[c.toLowerCase().trim()] || c; }

export async function generateLiquidationHtml(stmt: LiquidationStatementRecord): Promise<string> {
  const lh = stmt.letterheads;

  const lawyerAr = lh?.lawyer_name || '';
  const lawyerFr = lh?.name_fr     || lawyerAr;
  const titleAr  = lh?.title_ar    || 'المحامي';
  const titleFr  = lh?.title_fr    || 'Avocat';
  const address  = lh?.address     || '';
  const city     = lh?.city        || '';
  const phone    = lh?.phone       || '';
  const email    = lh?.email       || '';

  const cityInAr  = city ? cityAr(city) : '';
  const barLineAr = city ? `المحامي بهيئة المحامين بـ${cityInAr}` : (titleAr || 'المحامي');
  const barLineFr = city ? `Avocat au Barreau de ${city}`          : (titleFr || 'Avocat');

  const clientName = stmt.clients?.full_name || 'غير محدد';
  const caseTitle  = stmt.cases?.title       || '';
  const caseType   = stmt.cases?.case_type   || '';
  const caseNum    = stmt.cases?.case_number || '';

  const lawyerFees      = Number(stmt.lawyer_fees       || 0);
  const courtFees       = Number(stmt.court_fees        || 0);
  const travelFees      = Number(stmt.travel_fees       || 0);
  const taxRate         = Number(stmt.tax_rate          || 0);
  const taxAmount       = Number(stmt.tax_amount        || 0);
  const totalAmount     = Number(stmt.total_amount      || 0);
  const depositAmount   = Number(stmt.deposit_amount    || 0);
  const balanceToClient = Number(stmt.balance_to_client || 0);

  const tafkeet = numberToArabicWords(Math.abs(balanceToClient));
  const arDate  = formatDateArabic(stmt.created_at, { year: 'numeric', month: 'long', day: 'numeric' });
  const frDate  = dateFr(stmt.created_at);

  const verifyUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://app.local'}/verify-liquidation/${stmt.signature_uuid || ''}`;
  const QRCode    = (await import('qrcode')).default;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 100, margin: 1, color: { dark: DARK, light: WHITE } });

  const seal = await computeSecuritySeal({
    invoice_number: stmt.statement_number,
    amount:         totalAmount,
    signature_uuid: stmt.signature_uuid,
    created_at:     stmt.created_at,
  });
  const sealQrUrl = await QRCode.toDataURL(seal, { width: 72, margin: 1, color: { dark: ACCENT, light: WHITE } });
  const guilloche = guillochePattern(`${ACCENT}18`);

  // ── Top metadata grid (right column = office data, like the reference) ─────
  const metaRow = (arLabel: string, frLabel: string, val: string) => `
    <tr>
      <td style="width:34%; padding:6px 12px; border-bottom:1px dotted ${BORDER};
                 text-align:right; vertical-align:middle; font-size:12px;
                 font-weight:700; color:${DARK}; direction:rtl;">
        ${esc(arLabel)}
        <span style="display:block; font-size:9.5px; font-weight:400; color:${MUTED};
                     direction:ltr; text-align:right; margin-top:1px;">
          ${esc(frLabel)}
        </span>
      </td>
      <td style="padding:6px 14px; border-bottom:1px dotted ${BORDER};
                 text-align:right; font-size:12.5px; color:${DARK};
                 direction:rtl; unicode-bidi:plaintext;">
        ${val ? esc(val) : '<span style="color:'+MUTED+';">…………………</span>'}
      </td>
    </tr>`;

  const metaRows =
    metaRow('مرجع المكتب',           'Réf. cabinet',      stmt.office_reference || stmt.statement_number)
  + metaRow('اسم الموكل',             'Client',            clientName)
  + metaRow('نوع القضية',             'Nature de l\'affaire', caseType || caseTitle)
  + metaRow('رقم ملفها التنفيذي',     'N° dossier exécution', stmt.execution_file_number || caseNum);

  // ── Detail amount row ──────────────────────────────────────────────────────
  const amountRow = (arLabel: string, frLabel: string, amount: number, opts: { bold?: boolean; bg?: string; color?: string } = {}) => {
    const bg    = opts.bg    || WHITE;
    const color = opts.color || DARK;
    const fw    = opts.bold ? '700' : '400';
    return `
    <tr style="background:${bg};">
      <td style="padding:8px 12px; border-bottom:1px solid ${BORDER};
                 text-align:right; font-size:12px; color:${color}; font-weight:${fw}; direction:rtl;">
        ${esc(arLabel)}
        <span style="color:${MUTED}; font-size:10.5px; font-weight:400; margin-right:6px;
                     direction:ltr; display:inline-block;">${esc(frLabel)}</span>
      </td>
      <td style="padding:8px 14px; border-bottom:1px solid ${BORDER};
                 text-align:left; direction:ltr; font-size:12.5px; font-weight:${opts.bold ? '700' : '600'};
                 color:${color}; white-space:nowrap; width:32%;">
        ${fmtAmt(amount)} <span style="font-size:10px; color:${MUTED}; font-weight:400;">MAD</span>
      </td>
    </tr>`;
  };

  const balanceColor = balanceToClient < 0 ? '#a8324a' : NAVY;

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>بيان التصفية — ${esc(stmt.statement_number)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet"/>
  <style>
    @page { size:A4 portrait; }
    * { box-sizing:border-box; margin:0; padding:0;
        letter-spacing:0 !important; word-spacing:0 !important; }
    body {
      font-family:'Cairo','Noto Kufi Arabic',Arial,sans-serif; font-size:12px;
      color:${DARK}; direction:rtl; background:${WHITE};
      -webkit-font-smoothing:antialiased;
    }
    #doc {
      width:210mm; min-height:271mm; padding:13mm 14mm 18mm 14mm;
      background-image: url("${guilloche}");
      background-size: cover; background-repeat: no-repeat;
      position: relative;
    }
    div, td, span, p { font-family:'Cairo','Noto Kufi Arabic',Arial,sans-serif; }
    .seal-code {
      font-family: monospace; font-size:9.5px; letter-spacing:1.5px !important;
      color:${ACCENT}; word-break:break-all; flex:1; text-align:center; direction:ltr;
    }
    .security-footer { page-break-before: avoid !important; break-before: avoid !important;
      page-break-inside: avoid !important; break-inside: avoid !important; }
    .sec-bar { page-break-inside: avoid !important; break-inside: avoid !important; }
  </style>
</head>
<body>
<div id="doc">

<!-- ══ HEADER ══ -->
<table width="100%" cellspacing="0" cellpadding="0">
  <tr>
    <td width="38%" style="text-align:right; vertical-align:top; padding-bottom:10px;">
      ${lawyerAr
        ? `<div style="font-size:15px; font-weight:700; color:${DARK};">الأستاذ ${esc(lawyerAr)}</div>
           <div style="font-size:12px; color:${ACCENT}; margin-top:4px;">${esc(barLineAr)}</div>
           ${phone ? `<div style="font-size:12px; color:${MUTED}; margin-top:3px;">رقم الهاتف:&nbsp;<span style="direction:ltr; unicode-bidi:embed; display:inline-block;">${esc(phone)}</span></div>` : ''}`
        : `<div style="font-size:12px; color:${MUTED};">— يرجى ربط الترويسة —</div>`}
    </td>
    <td width="24%" style="text-align:center; vertical-align:middle; padding:4px 0 10px 0;">
      ${legalIconSvg(lawyerFr || lawyerAr || 'avocat')}
    </td>
    <td width="38%" style="text-align:left; direction:ltr; vertical-align:top; padding-bottom:10px;">
      ${lawyerFr
        ? `<div style="font-size:15px; font-weight:700; color:${DARK};">Maître ${esc(lawyerFr)}</div>
           <div style="font-size:12px; color:${ACCENT}; margin-top:4px;">${esc(barLineFr)}</div>
           ${phone ? `<div style="font-size:12px; color:${MUTED}; margin-top:3px; direction:ltr;">Tél : ${esc(phone)}</div>` : ''}`
        : `<div style="font-size:12px; color:${MUTED};">— En-tête non lié —</div>`}
    </td>
  </tr>
</table>

<div style="border-top:2px solid ${ACCENT}; margin-bottom:10px;"></div>

<!-- ══ TITLE ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:8px;">
  <tr>
    <td width="36%" style="text-align:right; vertical-align:bottom;">
      <span style="font-size:22px; font-weight:bold; color:${DARK};">بيان التصفية</span>
    </td>
    <td width="28%" style="text-align:center; vertical-align:middle;">
      <span style="display:inline-block; background:${BG}; border:1px solid ${BORDER};
                   font-size:12px; font-weight:600; color:${ACCENT};
                   padding:3px 16px; border-radius:20px;">
        ${esc(stmt.statement_number)}
      </span>
    </td>
    <td width="36%" style="text-align:left; direction:ltr; vertical-align:bottom;">
      <span style="font-size:22px; font-weight:bold; color:${DARK};">État de liquidation</span>
    </td>
  </tr>
</table>

<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:10px;">
  <tr>
    <td style="text-align:right; font-size:11px; color:${MUTED};">
      ${cityInAr ? `${esc(cityInAr)}، ` : ''}${esc(arDate)}
    </td>
    <td style="text-align:left; direction:ltr; font-size:11px; color:${MUTED};">
      ${city ? `${esc(city)}, ` : ''}${esc(frDate)}
    </td>
  </tr>
</table>

<!-- ══ META TABLE (office ref / client / case type / execution N°) ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:14px; background:${WHITE};">
  ${metaRows}
</table>

<!-- ══ INTRO ══ -->
<div style="text-align:right; font-size:12.5px; color:${DARK}; line-height:1.9;
            margin-bottom:8px; direction:rtl;">
  إنّ مكتب الأستاذ <span style="font-weight:700; color:${NAVY};">${esc(lawyerAr || lawyerFr || '')}</span>
  ${cityInAr ? `، المحامي بهيئة المحامين بـ${esc(cityInAr)}،` : ''}
  يحدد مصاريف وأتعاب الملف المشار إليه أعلاه كما يلي:
</div>

<!-- ══ AMOUNTS ══ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:8px;">
  ${amountRow('أتعاب الدفاع',           'Honoraires de défense', lawyerFees, { bg: WHITE })}
  ${amountRow('المصاريف القضائية',       'Frais judiciaires',     courtFees,  { bg: BG })}
  ${amountRow('مصاريف التنقلات',         'Frais de déplacement',  travelFees, { bg: WHITE })}
  ${amountRow(`الضريبة على القيمة المضافة (${taxRate}%)`, `TVA (${taxRate}%)`, taxAmount, { bg: BG })}

  <tr style="background:${NAVY};">
    <td style="padding:11px 12px; color:${WHITE}; font-weight:700; font-size:13.5px;
               text-align:right; direction:rtl;">
      المجموع بالدرهم
      <span style="display:inline-block; direction:ltr; font-size:11px; font-weight:400;
                   opacity:0.85; margin-right:8px;">Total en MAD</span>
    </td>
    <td style="padding:11px 14px; color:${WHITE}; font-weight:700; font-size:14px;
               text-align:left; direction:ltr; white-space:nowrap;">
      ${fmtAmt(totalAmount)} MAD
    </td>
  </tr>

  <tr style="background:${WHITE};">
    <td style="padding:8px 12px; border-bottom:1px solid ${BORDER};
               text-align:right; font-size:12px; color:${DARK}; font-weight:600; direction:rtl;">
      مبلغ الوديعة
      <span style="color:${MUTED}; font-size:10.5px; font-weight:400; margin-right:6px;
                   direction:ltr; display:inline-block;">Montant du dépôt</span>
    </td>
    <td style="padding:8px 14px; border-bottom:1px solid ${BORDER};
               text-align:left; direction:ltr; font-size:12.5px; font-weight:600;
               color:${DARK}; white-space:nowrap;">
      ${fmtAmt(depositAmount)} <span style="font-size:10px; color:${MUTED}; font-weight:400;">MAD</span>
    </td>
  </tr>

  <tr style="background:${BG};">
    <td style="padding:11px 12px; color:${balanceColor}; font-weight:700; font-size:13.5px;
               text-align:right; direction:rtl; border-top:2px solid ${balanceColor};">
      المجموع المتبقي للموكل
      <span style="display:inline-block; direction:ltr; font-size:11px; font-weight:400;
                   color:${MUTED}; margin-right:8px;">Solde restant au client</span>
    </td>
    <td style="padding:11px 14px; color:${balanceColor}; font-weight:700; font-size:14px;
               text-align:left; direction:ltr; white-space:nowrap; border-top:2px solid ${balanceColor};">
      ${fmtAmt(balanceToClient)} MAD
    </td>
  </tr>
</table>

<!-- ══ AMOUNT IN WORDS ══ -->
<div style="background:${BG}; border-right:3px solid ${ACCENT};
            padding:8px 12px; font-size:11.5px; color:${DARK};
            margin-bottom:12px; line-height:1.7; text-align:right;">
  المبلغ المتبقي للموكل قدره: <span style="font-weight:700; color:${NAVY};">${esc(tafkeet)}</span> لا غير.
</div>

<!-- ══ BANK ACCOUNTS ══ -->
${(stmt.bank_account_general || stmt.bank_account_special) ? `
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:14px;">
  ${stmt.bank_account_general ? `
  <tr>
    <td style="width:40%; padding:7px 12px; border-bottom:1px solid ${BORDER};
               background:${BG}; text-align:right; font-size:11.5px; font-weight:700; color:${DARK};">
      الحساب البنكي العام للمكتب
      <span style="display:block; font-size:9.5px; font-weight:400; color:${MUTED};
                   direction:ltr; text-align:right;">Compte bancaire général (cabinet)</span>
    </td>
    <td style="padding:7px 12px; border-bottom:1px solid ${BORDER}; text-align:left;
               direction:ltr; font-family:monospace; font-size:12.5px; color:${DARK};">
      ${esc(stmt.bank_account_general)}
    </td>
  </tr>` : ''}
  ${stmt.bank_account_special ? `
  <tr>
    <td style="width:40%; padding:7px 12px; background:${BG};
               text-align:right; font-size:11.5px; font-weight:700; color:${DARK};">
      الحساب الخاص بالموكل
      <span style="display:block; font-size:9.5px; font-weight:400; color:${MUTED};
                   direction:ltr; text-align:right;">Compte spécial client (CARPA)</span>
    </td>
    <td style="padding:7px 12px; text-align:left;
               direction:ltr; font-family:monospace; font-size:12.5px; color:${DARK};">
      ${esc(stmt.bank_account_special)}
    </td>
  </tr>` : ''}
</table>` : ''}

${stmt.notes ? `
<div style="background:${BG}; border:1px solid ${BORDER}; border-right:3px solid ${ACCENT};
            padding:7px 11px; font-size:11px; color:${DARK}; margin-bottom:10px;
            line-height:1.6; text-align:right;">
  <span style="font-weight:bold;">ملاحظات:</span> ${esc(stmt.notes)}
</div>` : ''}

<!-- ══ ATTESTATION (اتفاق إشهاد) ══ -->
<div style="border:1px solid ${BORDER}; border-right:4px solid ${ACCENT};
            background:${BG}; padding:12px 16px; margin-bottom:14px;
            font-size:12.5px; color:${DARK}; text-align:right;
            line-height:1.95; direction:rtl;">
  <div style="font-size:14px; font-weight:700; color:${NAVY}; margin-bottom:6px; text-align:center;">
    اتفاق إشهاد
  </div>
  يشهد السيد(ة) <span style="font-weight:700; color:${NAVY};">${stmt.signatory_name ? esc(stmt.signatory_name) : '…………………………………'}</span>
  الحامل(ة) لبطاقة التعريف الوطنية عدد <span style="font-weight:700; color:${NAVY}; direction:ltr; unicode-bidi:embed; display:inline-block;">${stmt.signatory_cin ? esc(stmt.signatory_cin) : '…………………'}</span>،
  بصفته صاحب الوديعة موضوع الملف المشار إليه أعلاه، بأنه بعد إطلاعه على بيان التصفية المشار إليه أعلاه
  والمسلَّم له من طرف الأستاذ <span style="font-weight:700; color:${NAVY};">${esc(lawyerAr || lawyerFr || '')}</span>،
  أنّه وافق عليه دون أيّ تحفظ.
</div>

<!-- ══ SIGNATURES ══ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:8px;">
  <tr>
    <td style="width:50%; text-align:center; vertical-align:top; padding:6px 8px;">
      <div style="font-size:12px; color:${MUTED}; margin-bottom:2px;">إمضاء وخاتم المحامي</div>
      <div style="font-size:9.5px; color:${MUTED}; direction:ltr;">Signature & cachet de l'avocat</div>
      <div style="height:64px; border-bottom:1px dashed ${BORDER}; margin:4px 12px 0;"></div>
      <div style="font-size:12px; font-weight:700; color:${DARK}; margin-top:4px;">${esc(lawyerAr || lawyerFr || '')}</div>
    </td>
    <td style="width:50%; text-align:center; vertical-align:top; padding:6px 8px;">
      <div style="font-size:12px; color:${MUTED}; margin-bottom:2px;">إمضاء الموكل</div>
      <div style="font-size:9.5px; color:${MUTED}; direction:ltr;">Signature du client (nom complet)</div>
      <div style="height:64px; border-bottom:1px dashed ${BORDER}; margin:4px 12px 0;"></div>
      <div style="font-size:12px; font-weight:700; color:${DARK}; margin-top:4px;">${stmt.signatory_name ? esc(stmt.signatory_name) : esc(clientName)}</div>
    </td>
  </tr>
</table>

<!-- ══ FOOTER + SECURITY BAR ══ -->
<div class="security-footer" style="border-top:2px solid ${ACCENT}; margin-top:12px; padding-top:7px;">

  ${address || email
    ? `<div style="font-size:10px; color:${MUTED}; text-align:center; margin-bottom:4px; direction:ltr;">
        ${address ? esc(address) : ''}${address && email ? ' &nbsp;·&nbsp; ' : ''}${email ? esc(email) : ''}
      </div>`
    : ''}

  <div class="sec-bar" style="border:2px solid ${ACCENT}; border-radius:8px;
       margin-top:8px; background:${WHITE}; box-shadow:0 1px 4px rgba(0,0,0,0.07);">

    <table width="100%" cellspacing="0" cellpadding="0"
           style="background:${ACCENT}; border-radius:6px 6px 0 0;">
      <tr>
        <td style="padding:4px 12px; text-align:right; direction:rtl;">
          <span style="color:${WHITE}; font-size:8px; font-weight:700; letter-spacing:0.5px;">
            شريط التحقق الأمني — Bande de sécurité
          </span>
        </td>
        <td style="padding:4px 12px; text-align:left; direction:ltr;">
          <span style="color:${WHITE}; font-size:7.5px; opacity:0.85;">
            ${esc(stmt.statement_number)}
          </span>
        </td>
      </tr>
    </table>

    <table width="100%" cellspacing="0" cellpadding="0"
           style="border-collapse:collapse; page-break-inside:avoid; break-inside:avoid;">
      <tr>
        <td width="80" style="text-align:center; padding:8px 10px;
            border-right:1px solid ${BORDER}; background:${BG}; vertical-align:middle;">
          <img src="${sealQrUrl}" width="64" height="64" alt="Seal QR" style="display:block; margin:0 auto;"/>
          <div style="font-size:6px; color:${MUTED}; margin-top:3px; font-weight:600;">رمز التوثيق</div>
          <div style="font-size:5.5px; color:${MUTED}; direction:ltr;">Code d'authenticité</div>
        </td>
        <td style="text-align:center; padding:8px 10px; vertical-align:middle; direction:ltr;">
          <div style="font-size:7px; color:${MUTED}; font-weight:600; direction:rtl; margin-bottom:3px;">
            ختم التحقق الرقمي
          </div>
          <div class="seal-code" style="font-size:8.5px;">${seal}</div>
          <div style="width:100%; height:1px; background:${BORDER}; margin:4px 0;"></div>
          <div style="font-size:6px; color:#b0bcc8; direction:ltr; line-height:1.5;">
            وثيقة صادرة إلكترونياً — Document authentifié électroniquement
          </div>
        </td>
        <td width="80" style="text-align:center; padding:8px 10px;
            border-left:1px solid ${BORDER}; background:${BG}; vertical-align:middle;">
          <img src="${qrDataUrl}" width="64" height="64" alt="Verify QR" style="display:block; margin:0 auto;"/>
          <div style="font-size:6px; color:${MUTED}; margin-top:3px; font-weight:600;">رابط التحقق</div>
          <div style="font-size:5.5px; color:${MUTED}; direction:ltr;">Lien de vérification</div>
        </td>
      </tr>
    </table>
  </div>
</div>

</div>
</body>
</html>`;
}
