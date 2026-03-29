/**
 * generate-fee-statement-html.ts
 * Bilingual Arabic/French legal fee statement — A4, same security features as receipt.
 */

import type { FeeStatementRecord } from '@/hooks/useFeeStatements';
import { numberToArabicWords, formatDateArabic } from '@/lib/formatters';
import { computeSecuritySeal, guillochePattern } from '@/lib/generate-receipt-html';

// ─── HTML escaping ────────────────────────────────────────────────────────────
function esc(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── French date ──────────────────────────────────────────────────────────────
function dateFr(d: string | null | undefined): string {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('fr-MA', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return d; }
}

// ─── Format amount ────────────────────────────────────────────────────────────
function fmtAmt(n: number): string {
  return n.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ─── French number words ──────────────────────────────────────────────────────
function numberToFrenchWords(n: number): string {
  const u = ['','un','deux','trois','quatre','cinq','six','sept','huit','neuf',
             'dix','onze','douze','treize','quatorze','quinze','seize',
             'dix-sept','dix-huit','dix-neuf'];
  if (n === 0) return 'zéro dirham';
  function b100(x: number): string {
    if (x < 20) return u[x];
    const d = Math.floor(x / 10), r = x % 10;
    if (d === 2) return r === 0 ? 'vingt' : `vingt-${u[r]}`;
    if (d === 3) return r === 0 ? 'trente' : `trente-${u[r]}`;
    if (d === 4) return r === 0 ? 'quarante' : `quarante-${u[r]}`;
    if (d === 5) return r === 0 ? 'cinquante' : `cinquante-${u[r]}`;
    if (d === 6) return r === 0 ? 'soixante' : `soixante-${u[r]}`;
    if (d === 7) return r === 0 ? 'soixante-dix' : `soixante-${u[10+r]}`;
    if (d === 8) return r === 0 ? 'quatre-vingts' : `quatre-vingt-${u[r]}`;
    return r === 0 ? 'quatre-vingt-dix' : `quatre-vingt-${u[10+r]}`;
  }
  const int = Math.round(n);
  const cents = Math.round((n - int) * 100);
  let result = '';
  if (int >= 1000) { const m = Math.floor(int / 1000); result += (m === 1 ? 'mille' : `${b100(m)} mille`) + ' '; }
  const r = int % 1000;
  if (r >= 100) { result += (Math.floor(r/100) === 1 ? 'cent' : `${u[Math.floor(r/100)]} cents`) + ' '; }
  const r2 = r % 100;
  if (r2 > 0) result += b100(r2) + ' ';
  result = result.trim() + (int > 1 ? ' dirhams' : ' dirham');
  if (cents > 0) result += ` et ${b100(cents)} centime${cents > 1 ? 's' : ''}`;
  return result;
}

// ─── Unique color hue from lawyer name ───────────────────────────────────────
function nameHue(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  return 190 + (h % 50);
}
function hsl(hue: number, s: number, l: number) { return `hsl(${hue},${s}%,${l}%)`; }

function hslToHex(hue: number, s: number, l: number): string {
  const sl = s / 100, ll = l / 100;
  const a = sl * Math.min(ll, 1 - ll);
  const f = (n: number) => {
    const k = (n + hue / 30) % 12;
    const color = ll - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

// ─── Legal icon SVG ───────────────────────────────────────────────────────────
function legalIconSvg(lawyerName: string): string {
  const hue = nameHue(lawyerName);
  const main = hsl(hue, 55, 42);
  const pan  = hsl(hue, 40, 92);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 110"
       width="82" height="90" style="display:block; margin:0 auto;">
    <rect x="47.5" y="22" width="5" height="62" rx="2" fill="${main}"/>
    <rect x="26" y="81" width="48" height="6" rx="3" fill="${main}"/>
    <rect x="10" y="20" width="80" height="4" rx="2" fill="${main}"/>
    <circle cx="50" cy="22" r="6" fill="${main}"/>
    <line x1="19" y1="24" x2="19" y2="46" stroke="${main}" stroke-width="2"/>
    <line x1="81" y1="24" x2="81" y2="46" stroke="${main}" stroke-width="2"/>
    <line x1="6"  y1="46" x2="32" y2="46" stroke="${main}" stroke-width="2"/>
    <line x1="68" y1="46" x2="94" y2="46" stroke="${main}" stroke-width="2"/>
    <path d="M6 46 Q19 64 32 46" fill="${pan}" stroke="${main}" stroke-width="1.8"/>
    <path d="M68 46 Q81 64 94 46" fill="${pan}" stroke="${main}" stroke-width="1.8"/>
  </svg>`;
}

// ─── Moroccan city → Arabic ───────────────────────────────────────────────────
const CITY_AR: Record<string, string> = {
  'rabat':'الرباط','sale':'سلا','salé':'سلا','casablanca':'الدار البيضاء',
  'fes':'فاس','fez':'فاس','fès':'فاس','marrakech':'مراكش','tanger':'طنجة',
  'agadir':'أكادير','meknes':'مكناس','meknès':'مكناس','oujda':'وجدة',
  'kenitra':'القنيطرة','kénitra':'القنيطرة','tetouan':'تطوان','tétouan':'تطوان',
};
function cityAr(c: string): string { return CITY_AR[c.toLowerCase().trim()] || c; }

// ═══════════════════════════════════════════════════════════════════════════════
export async function generateFeeStatementHtml(stmt: FeeStatementRecord): Promise<string> {
  const lh = stmt.letterheads;
  const lawyerAr  = lh?.lawyer_name   ?? '';
  const lawyerFr  = lh?.name_fr       ?? '';
  const titleAr   = lh?.title_ar      ?? '';
  const titleFr   = lh?.title_fr      ?? '';
  const barAr     = lh?.bar_name_ar   ?? '';
  const barFr     = lh?.bar_name_fr   ?? '';
  const city      = lh?.city          ?? '';
  const address   = lh?.address       ?? '';
  const phone     = lh?.phone         ?? '';
  const email     = lh?.email         ?? '';
  const cityInAr  = city ? cityAr(city) : '';

  const clientName = stmt.clients?.full_name ?? '';
  const clientCin  = stmt.clients?.cin       ?? '';

  const hue    = nameHue(lawyerAr || lawyerFr || 'lawyer');
  const ACCENT = hsl(hue, 55, 42);
  const ACCENT_HEX = hslToHex(hue, 55, 42);
  const DARK   = '#1a2435';
  const MUTED  = '#6b7b8d';
  const BORDER = '#dde4ed';
  const BG     = hsl(hue, 30, 97);
  const WHITE  = '#ffffff';

  const barLineAr = [titleAr, barAr ? `هيئة المحامين بـ${barAr}` : ''].filter(Boolean).join(' — ');
  const barLineFr = [titleFr, barFr ? `Barreau de ${barFr}` : (city ? `Barreau de ${city}` : '')].filter(Boolean).join(' — ');

  const arDate = formatDateArabic(stmt.created_at, { year: 'numeric', month: 'long', day: 'numeric' });
  const frDate = dateFr(stmt.created_at);

  const totalAmount  = Number(stmt.total_amount);
  const lawyerFees   = Number(stmt.lawyer_fees);
  const taxAmount    = Number(stmt.tax_amount);
  const taxRate      = Number(stmt.tax_rate);

  const tafkeet   = numberToArabicWords(totalAmount);
  const tafkeetFr = numberToFrenchWords(totalAmount);

  const verifyUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://app.local'}/verify-fee/${stmt.signature_uuid || ''}`;
  const QRCode    = (await import('qrcode')).default;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 100, margin: 1, color: { dark: DARK, light: WHITE } });

  const seal      = await computeSecuritySeal({
    invoice_number: stmt.statement_number,
    amount:         totalAmount,
    signature_uuid: stmt.signature_uuid,
    created_at:     stmt.created_at,
  });
  const sealQrUrl = await QRCode.toDataURL(seal, { width: 72, margin: 1, color: { dark: ACCENT_HEX, light: WHITE } });
  const guilloche = guillochePattern(`${ACCENT}18`);

  // ── Cases / expense rows ────────────────────────────────────────────────────
  const hasCaseBlocks = (stmt.fee_statement_cases?.length ?? 0) > 0;
  const hasItems      = (stmt.fee_statement_items?.length ?? 0) > 0;

  let casesHtml = '';

  if (hasCaseBlocks) {
    // Multi-case
    casesHtml = (stmt.fee_statement_cases ?? []).map((fc, idx) => {
      const caseInfo = fc.cases;
      const fcItems  = stmt.fee_statement_items?.filter(i => i.case_id === fc.case_id) ?? [];
      const expTotal = fcItems.reduce((s, i) => s + Number(i.amount), 0);
      const bgRow    = idx % 2 === 0 ? WHITE : BG;

      const itemsHtml = fcItems.length > 0 ? fcItems.map(i => `
        <tr style="background:${BG};">
          <td colspan="2" style="padding:4px 14px 4px 24px; border-bottom:1px solid ${BORDER};
              font-size:11px; color:${MUTED}; direction:rtl;">↳ ${esc(i.description)}</td>
          <td style="padding:4px 10px; border-bottom:1px solid ${BORDER};
              text-align:left; font-size:11px; color:${DARK}; direction:ltr; white-space:nowrap;">
            ${fmtAmt(Number(i.amount))}
          </td>
        </tr>`).join('') : '';

      return `
      <tr style="background:${bgRow};">
        <td style="padding:8px 14px; border-bottom:1px solid ${BORDER}; direction:rtl; vertical-align:top;">
          <div style="font-weight:700; font-size:12px; color:${DARK};">${esc(caseInfo?.title ?? '—')}</div>
          ${caseInfo?.case_number ? `<div style="font-size:10px; color:${MUTED}; direction:ltr;">${esc(caseInfo.case_number)}</div>` : ''}
          ${caseInfo?.court ? `<div style="font-size:10px; color:${MUTED};">${esc(caseInfo.court)}</div>` : ''}
        </td>
        <td style="padding:8px 10px; border-bottom:1px solid ${BORDER}; text-align:left; direction:ltr;
            font-size:12px; color:${DARK}; white-space:nowrap;">
          ${fmtAmt(Number(fc.lawyer_fees))}
        </td>
        <td style="padding:8px 10px; border-bottom:1px solid ${BORDER}; text-align:left; direction:ltr;
            font-size:12px; color:${DARK}; white-space:nowrap;">
          ${expTotal > 0 ? fmtAmt(expTotal) : '—'}
        </td>
      </tr>
      ${itemsHtml}`;
    }).join('');
  } else if (hasItems) {
    // Single case with items
    casesHtml = (stmt.fee_statement_items ?? []).map((item, idx) => `
    <tr style="background:${idx % 2 === 0 ? WHITE : BG};">
      <td colspan="2" style="padding:8px 14px; border-bottom:1px solid ${BORDER}; direction:rtl; font-size:12px; color:${DARK};">
        ${esc(item.description)}
      </td>
      <td style="padding:8px 10px; border-bottom:1px solid ${BORDER}; text-align:left; direction:ltr;
          font-size:12px; color:${DARK}; white-space:nowrap;">
        ${fmtAmt(Number(item.amount))}
      </td>
    </tr>`).join('');
  }

  // ── Single case header row ──
  const singleCase = stmt.cases;

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>بيان الأتعاب — ${esc(stmt.statement_number)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet"/>
  <style>
    @page { size:A4 portrait; margin:0; }
    * { box-sizing:border-box; margin:0; padding:0;
        letter-spacing:0 !important; word-spacing:0 !important; }
    body { font-family:'Cairo',Arial,sans-serif; font-size:12px;
           color:${DARK}; direction:rtl; background:${WHITE};
           -webkit-font-smoothing:antialiased; }
    #doc {
      width:210mm; min-height:297mm; padding:13mm 14mm;
      background-image: url("${guilloche}");
      background-size: cover; background-repeat: no-repeat;
      position: relative;
    }
    div, td, span, p { font-family:'Cairo',Arial,sans-serif; }
    .seal-box {
      display:flex; align-items:center; gap:10px;
      border:1.5px solid ${BORDER}; border-radius:6px;
      padding:7px 10px; background:${BG}; margin-top:10px;
    }
    .seal-code {
      font-family:monospace; font-size:9.5px; letter-spacing:1.5px !important;
      color:${ACCENT}; word-break:break-all; flex:1; text-align:center; direction:ltr;
    }
    table { border-collapse:collapse; }
  </style>
</head>
<body>
<div id="doc">

<!-- ══════════════ HEADER ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0">
  <tr>
    <!-- RIGHT: Arabic info -->
    <td width="38%" style="text-align:right; vertical-align:top; padding-bottom:10px;">
      ${lawyerAr
        ? `<div style="font-size:15px; font-weight:700; color:${DARK};">الأستاذ ${esc(lawyerAr)}</div>
           <div style="font-size:12px; color:${ACCENT}; margin-top:4px;">${esc(barLineAr)}</div>
           ${phone ? `<div style="font-size:11px; color:${MUTED}; margin-top:3px; direction:ltr;">هاتف: ${esc(phone)}</div>` : ''}`
        : `<div style="font-size:13px; color:${MUTED};">المحامي</div>`}
    </td>

    <!-- CENTER: Icon -->
    <td width="24%" style="text-align:center; vertical-align:middle; padding-bottom:10px;">
      ${legalIconSvg(lawyerAr || lawyerFr || 'L')}
    </td>

    <!-- LEFT: French info -->
    <td width="38%" style="text-align:left; vertical-align:top; padding-bottom:10px; direction:ltr;">
      ${lawyerFr || lawyerAr
        ? `<div style="font-size:15px; font-weight:700; color:${DARK};">Maître ${esc(lawyerFr || lawyerAr)}</div>
           <div style="font-size:12px; color:${ACCENT}; margin-top:4px;">${esc(barLineFr)}</div>
           ${phone ? `<div style="font-size:11px; color:${MUTED}; margin-top:3px;">Tél. ${esc(phone)}</div>` : ''}`
        : ''}
    </td>
  </tr>
</table>

<!-- ── Separator ── -->
<div style="height:2px; background:linear-gradient(to left, transparent, ${ACCENT}, transparent); margin-bottom:10px;"></div>

<!-- ══════════════ TITLE BAND ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:12px;">
  <tr>
    <td style="text-align:right; vertical-align:middle;">
      <div style="font-size:17px; font-weight:700; color:${DARK};">بيان الأتعاب والمصاريف</div>
      <div style="font-size:11px; color:${MUTED}; direction:ltr; text-align:left;">Note d'honoraires et débours</div>
    </td>
    <td style="text-align:center; vertical-align:middle;">
      <div style="display:inline-block; border:1.5px solid ${ACCENT}; border-radius:5px;
           padding:4px 12px; font-size:11px; font-weight:700; color:${ACCENT};
           font-family:monospace; letter-spacing:0.5px; direction:ltr;">
        ${esc(stmt.statement_number)}
      </div>
    </td>
    <td style="text-align:left; direction:ltr; vertical-align:middle;">
      <div style="font-size:11px; color:${MUTED};">${frDate}</div>
      <div style="font-size:11px; color:${MUTED}; direction:rtl; text-align:right;">${arDate}</div>
    </td>
  </tr>
</table>

<!-- ══════════════ CLIENT + CASE INFO ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border:1px solid ${BORDER}; border-radius:6px; overflow:hidden; margin-bottom:12px;">
  <tr style="background:${BG};">
    <td style="width:30%; padding:8px 12px; border-bottom:1px solid ${BORDER};
               border-left:2px solid ${ACCENT}; text-align:right; vertical-align:middle;">
      <div style="font-weight:700; font-size:12px; color:${DARK};">الموكِّل</div>
      <div style="color:${MUTED}; font-size:11px; direction:ltr; text-align:left;">Client</div>
    </td>
    <td style="padding:8px 14px; border-bottom:1px solid ${BORDER}; font-size:13px; font-weight:700; color:${DARK}; text-align:center;">
      ${esc(clientName)}${clientCin ? `<span style="font-size:10px; color:${MUTED}; font-weight:400; margin-right:8px; direction:ltr;"> CIN: ${esc(clientCin)}</span>` : ''}
    </td>
  </tr>
  ${singleCase && !hasCaseBlocks ? `
  <tr style="background:${WHITE};">
    <td style="width:30%; padding:8px 12px; border-bottom:1px solid ${BORDER};
               border-left:2px solid ${ACCENT}; text-align:right; vertical-align:middle;">
      <div style="font-weight:700; font-size:12px; color:${DARK};">الملف</div>
      <div style="color:${MUTED}; font-size:11px; direction:ltr; text-align:left;">Dossier</div>
    </td>
    <td style="padding:8px 14px; border-bottom:1px solid ${BORDER}; font-size:12px; color:${DARK};">
      ${esc(singleCase.title || '')}
      ${singleCase.case_number ? `<span style="color:${MUTED}; font-size:10px; direction:ltr; margin-right:8px;">${esc(singleCase.case_number)}</span>` : ''}
      ${singleCase.court ? `<span style="color:${MUTED}; font-size:10px;"> — ${esc(singleCase.court)}</span>` : ''}
    </td>
  </tr>` : ''}
  ${stmt.power_of_attorney_date ? `
  <tr style="background:${hasCaseBlocks || singleCase ? BG : WHITE};">
    <td style="width:30%; padding:8px 12px; border-left:2px solid ${ACCENT}; text-align:right; vertical-align:middle;">
      <div style="font-weight:700; font-size:12px; color:${DARK};">تاريخ التوكيل</div>
      <div style="color:${MUTED}; font-size:11px; direction:ltr; text-align:left;">Date de procuration</div>
    </td>
    <td style="padding:8px 14px; font-size:12px; color:${DARK};">
      ${formatDateArabic(stmt.power_of_attorney_date, { year: 'numeric', month: 'long', day: 'numeric' })}
      <span style="color:${MUTED}; font-size:11px; margin-right:8px; direction:ltr;">${dateFr(stmt.power_of_attorney_date)}</span>
    </td>
  </tr>` : ''}
</table>

<!-- ══════════════ FEES TABLE ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border:1px solid ${BORDER}; border-radius:6px; overflow:hidden; margin-bottom:12px;">

  <!-- Table header -->
  <tr style="background:${ACCENT};">
    <td style="padding:8px 14px; color:${WHITE}; font-weight:700; font-size:11.5px; text-align:right; width:55%;">
      البيان / Désignation
    </td>
    <td style="padding:8px 10px; color:${WHITE}; font-weight:700; font-size:11.5px; text-align:left; direction:ltr; width:22%;">
      الأتعاب HT
    </td>
    <td style="padding:8px 10px; color:${WHITE}; font-weight:700; font-size:11.5px; text-align:left; direction:ltr; width:23%;">
      المصاريف
    </td>
  </tr>

  ${casesHtml}

  <!-- Subtotal -->
  <tr style="background:${BG}; border-top:2px solid ${BORDER};">
    <td colspan="2" style="padding:7px 14px; font-size:11.5px; font-weight:700; color:${DARK}; text-align:right; direction:ltr;">
      <span style="direction:rtl; display:inline-block;">المجموع قبل الضريبة</span>
      <span style="color:${MUTED}; font-size:10px; margin-right:6px;">Sous-total HT</span>
    </td>
    <td style="padding:7px 10px; font-size:12px; font-weight:700; color:${DARK}; text-align:left; direction:ltr;">
      ${fmtAmt(lawyerFees)}
    </td>
  </tr>

  <!-- TVA -->
  <tr style="background:${WHITE};">
    <td colspan="2" style="padding:7px 14px; font-size:11.5px; color:${MUTED}; text-align:right; direction:ltr;">
      <span style="direction:rtl; display:inline-block;">الضريبة على القيمة المضافة ${taxRate}%</span>
      <span style="font-size:10px; margin-right:6px;">TVA ${taxRate}%</span>
    </td>
    <td style="padding:7px 10px; font-size:12px; color:${MUTED}; text-align:left; direction:ltr;">
      ${fmtAmt(taxAmount)}
    </td>
  </tr>

  <!-- Total TTC -->
  <tr style="background:${ACCENT};">
    <td colspan="2" style="padding:9px 14px; color:${WHITE}; font-weight:700; font-size:13px; text-align:right;">
      المجموع الإجمالي شاملاً الضريبة &nbsp;|&nbsp; <span style="direction:ltr;">Total TTC</span>
    </td>
    <td style="padding:9px 10px; color:${WHITE}; font-weight:700; font-size:14px; text-align:left; direction:ltr;">
      ${fmtAmt(totalAmount)}
    </td>
  </tr>
</table>

<!-- ══════════════ AMOUNT IN WORDS ══════════════ -->
<div style="border:1px solid ${BORDER}; border-right:4px solid ${ACCENT}; background:${BG};
            padding:10px 14px; margin-bottom:12px; direction:rtl;">
  <div style="font-size:11px; color:${MUTED}; margin-bottom:2px;">المبلغ بالحروف / Montant en lettres</div>
  <div style="font-size:12.5px; font-weight:700; color:${DARK};">${tafkeet} (${fmtAmt(totalAmount)} درهماً مغربياً)</div>
  <div style="font-size:11.5px; color:${MUTED}; margin-top:3px; direction:ltr; text-align:left;">
    ${tafkeetFr} (${fmtAmt(totalAmount)} MAD)
  </div>
</div>

<!-- ══════════════ LEGAL PARAGRAPH ══════════════ -->
<div style="border:1px solid ${BORDER}; border-right:4px solid ${ACCENT};
            background:${WHITE}; padding:10px 14px; margin-bottom:10px;
            font-size:12px; color:${DARK}; text-align:right; line-height:1.85; direction:rtl;">
  يشهد الأستاذ ${esc(lawyerAr || 'المحامي')}${cityInAr ? ` بهيئة المحامين بـ${cityInAr}` : ''} بأنه استلم من السيد(ة) ${esc(clientName)} مبلغ أتعاب المحاماة والمصاريف البالغ ${fmtAmt(totalAmount)} درهماً مغربياً (${tafkeet})، ويُعتبر هذا البيان سنداً قانونياً نهائياً بهذا المبلغ.
</div>
<div style="border:1px solid ${BORDER}; border-left:4px solid ${ACCENT};
            background:${WHITE}; padding:10px 14px; margin-bottom:12px;
            font-size:12px; color:${DARK}; text-align:left; line-height:1.85; direction:ltr;">
  Maître ${esc(lawyerFr || lawyerAr || "l'Avocat")}${city ? `, Avocat au Barreau de ${esc(city)}` : ''}, certifie avoir reçu de M./Mme ${esc(clientName)} la somme de ${fmtAmt(totalAmount)} dirhams marocains (${tafkeetFr}), au titre de ses honoraires et débours. La présente note vaut titre définitif.
</div>

${stmt.notes ? `
<!-- ══════════════ NOTES ══════════════ -->
<div style="border:1px solid ${BORDER}; border-radius:5px; background:${BG};
            padding:8px 12px; margin-bottom:12px; font-size:11.5px; color:${MUTED}; direction:rtl;">
  <span style="font-weight:700; color:${DARK};">ملاحظات:</span> ${esc(stmt.notes)}
</div>` : ''}

<!-- ══════════════ SIGNATURE ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0">
  <tr>
    <td style="text-align:center; vertical-align:top; padding:6px 0 2px;">
      <div style="font-size:12px; color:${MUTED}; margin-bottom:2px;">وقعه الأستاذ</div>
      <div style="font-size:13px; font-weight:700; color:${DARK};">${esc(lawyerAr || lawyerFr || '')}</div>
      <div style="height:62px;"></div>
    </td>
  </tr>
</table>

<!-- ══════════════ FOOTER ══════════════ -->
<div style="border-top:2px solid ${ACCENT}; margin-top:10px; padding-top:7px;">

  ${address || email ? `
  <div style="font-size:10px; color:${MUTED}; text-align:center; margin-bottom:4px; direction:ltr;">
    ${address ? esc(address) : ''}${address && email ? ' &nbsp;·&nbsp; ' : ''}${email ? esc(email) : ''}
  </div>` : ''}

  <!-- ══ UNIFIED SECURITY BAR ══ -->
  <div style="border:2px solid ${ACCENT}; border-radius:8px; overflow:hidden;
       margin-top:8px; background:${WHITE}; box-shadow:0 1px 4px rgba(0,0,0,0.07);">

    <div style="background:${ACCENT}; padding:4px 12px; display:flex;
         align-items:center; justify-content:space-between; direction:rtl;">
      <span style="color:${WHITE}; font-size:8px; font-weight:700; letter-spacing:0.5px;">
        شريط التحقق الأمني — Bande de sécurité
      </span>
      <span style="color:${WHITE}; font-size:7.5px; opacity:0.85; direction:ltr;">
        ${esc(stmt.statement_number)}
      </span>
    </div>

    <div style="display:flex; align-items:stretch; direction:ltr;">

      <div style="flex-shrink:0; text-align:center; padding:8px 10px;
           border-right:1px solid ${BORDER}; background:${BG};">
        <img src="${sealQrUrl}" width="64" height="64" alt="Seal QR"
             style="display:block; margin:0 auto;"/>
        <div style="font-size:6px; color:${MUTED}; margin-top:3px; font-weight:600;">رمز التوثيق</div>
        <div style="font-size:5.5px; color:${MUTED}; direction:ltr;">Code d'authenticité</div>
      </div>

      <div style="flex:1; text-align:center; padding:8px 10px; display:flex;
           flex-direction:column; justify-content:center; gap:4px;">
        <div style="font-size:7px; color:${MUTED}; font-weight:600; direction:rtl;">ختم التحقق الرقمي</div>
        <div class="seal-code" style="font-size:8.5px;">${seal}</div>
        <div style="width:100%; height:1px; background:${BORDER}; margin:3px 0;"></div>
        <div style="font-size:6px; color:#b0bcc8; direction:ltr; line-height:1.5;">
          بيان صادر إلكترونياً — Note générée électroniquement
        </div>
      </div>

      <div style="flex-shrink:0; text-align:center; padding:8px 10px;
           border-left:1px solid ${BORDER}; background:${BG};">
        <img src="${qrDataUrl}" width="64" height="64" alt="Verify QR"
             style="display:block; margin:0 auto;"/>
        <div style="font-size:6px; color:${MUTED}; margin-top:3px; font-weight:600;">رابط التحقق</div>
        <div style="font-size:5.5px; color:${MUTED}; direction:ltr;">Lien de vérification</div>
      </div>

    </div>
  </div>

</div>

</div><!-- #doc -->
</body>
</html>`;
}
