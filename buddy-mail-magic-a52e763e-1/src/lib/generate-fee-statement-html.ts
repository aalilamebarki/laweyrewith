/**
 * generate-fee-statement-html.ts
 * بيان الأتعاب والمصاريف — نفس تصميم وصل الأداء حرفياً
 *
 * Identical palette, header, guilloche, security bar as generate-receipt-html.ts.
 * The key difference: fees & expenses are shown in a detailed per-case table
 * with lawyer fees + itemised expenses + per-case subtotals + financial summary.
 */

import type { FeeStatementRecord } from '@/hooks/useFeeStatements';
import { numberToArabicWords, formatDateArabic } from '@/lib/formatters';
import { computeSecuritySeal, guillochePattern } from '@/lib/generate-receipt-html';

// ─── Shared palette — IDENTICAL to generate-receipt-html.ts ──────────────────
const DARK   = '#2c3e50';
const ACCENT = '#5b7fa6';
const BORDER = '#d4dce8';
const BG     = '#f8f9fb';
const WHITE  = '#ffffff';
const MUTED  = '#8496aa';
const NAVY   = '#1a3a5c';

// ─── HTML escape ──────────────────────────────────────────────────────────────
function esc(s: string | null | undefined): string {
  return String(s ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ─── Amount formatter ─────────────────────────────────────────────────────────
function fmtAmt(n: number): string {
  return n.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ─── French date ──────────────────────────────────────────────────────────────
function dateFr(d: string | null | undefined): string {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('fr-MA', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return d ?? ''; }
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
  function b1000(x: number): string {
    const h = Math.floor(x / 100), r = x % 100;
    let s = '';
    if (h === 1) s = 'cent'; else if (h > 1) s = u[h] + ' cent' + (r === 0 ? 's' : '');
    return (s + (r > 0 ? (s ? ' ' : '') + b100(r) : '')).trim();
  }
  const M = Math.floor(n / 1_000_000), K = Math.floor((n % 1_000_000) / 1000), R = n % 1000;
  let out = '';
  if (M) out += (M === 1 ? 'un million' : b1000(M) + ' millions') + ' ';
  if (K) out += (K === 1 ? 'mille' : b1000(K) + ' mille') + ' ';
  if (R) out += b1000(R);
  const w = out.trim();
  return n <= 1 ? w + ' dirham' : w + ' dirhams';
}

// ─── Moroccan city → Arabic ───────────────────────────────────────────────────
const CITY_AR: Record<string, string> = {
  'rabat':'الرباط','sale':'سلا','salé':'سلا','casablanca':'الدار البيضاء',
  'dar el beida':'الدار البيضاء','fes':'فاس','fez':'فاس','fès':'فاس',
  'marrakech':'مراكش','marrakesh':'مراكش','tanger':'طنجة','tangier':'طنجة',
  'agadir':'أكادير','meknes':'مكناس','meknès':'مكناس','oujda':'وجدة',
  'kenitra':'القنيطرة','kénitra':'القنيطرة','tetouan':'تطوان','tétouan':'تطوان',
  'nador':'الناظور','khouribga':'خريبكة','beni mellal':'بني ملال',
  'settat':'سطات','safi':'آسفي','el jadida':'الجديدة',
};
function cityAr(c: string): string { return CITY_AR[c.toLowerCase().trim()] || c; }

// ─── Legal scales SVG icon (deterministic color from lawyer name) ─────────────
function legalIconSvg(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff;
  const hue  = 190 + (h % 50);
  const main = `hsl(${hue},55%,42%)`;
  const pan  = `hsl(${hue},40%,92%)`;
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

// ═══════════════════════════════════════════════════════════════════════════════
export async function generateFeeStatementHtml(stmt: FeeStatementRecord): Promise<string> {
  const lh = stmt.letterheads;

  // Lawyer / office info
  const lawyerAr = lh?.lawyer_name  || '';
  const lawyerFr = lh?.name_fr      || lawyerAr;
  const titleAr  = lh?.title_ar     || 'المحامي';
  const titleFr  = lh?.title_fr     || 'Avocat';
  const address  = lh?.address      || '';
  const city     = lh?.city         || '';
  const phone    = lh?.phone        || '';
  const email    = lh?.email        || '';

  const cityInAr  = city ? cityAr(city) : '';
  const barLineAr = city ? `المحامي بهيئة المحامين بـ${cityInAr}` : (titleAr || 'المحامي');
  const barLineFr = city ? `Avocat au Barreau de ${city}`          : (titleFr || 'Avocat');

  // Client
  const clientName = stmt.clients?.full_name || 'غير محدد';
  const clientCin  = stmt.clients?.cin       || '';

  // Grand totals (from stmt-level fields)
  const totalAmount  = Number(stmt.total_amount  || 0);
  const lawyerFeesHT = Number(stmt.lawyer_fees   || 0);
  const taxAmount    = Number(stmt.tax_amount     || 0);
  const taxRate      = Number(stmt.tax_rate       || 0);

  // All items across all cases
  const allItems = stmt.fee_statement_items ?? [];
  const totalExpenses = allItems.reduce((s, i) => s + Number(i.amount), 0);

  const tafkeet   = numberToArabicWords(totalAmount);
  const tafkeetFr = numberToFrenchWords(Math.round(totalAmount));
  const arDate    = formatDateArabic(stmt.created_at, { year: 'numeric', month: 'long', day: 'numeric' });
  const frDate    = dateFr(stmt.created_at);

  // ── Legal text ────────────────────────────────────────────────────────────
  const legalAr = `يشهد الأستاذ ${lawyerAr || 'المحامي'}${cityInAr ? ` بهيئة المحامين بـ${cityInAr}` : ''} بأنه تقدّم بخدماته القانونية إلى السيد(ة) ${clientName} وأن مبلغ الأتعاب والمصاريف القضائية المستحقة يبلغ ${fmtAmt(totalAmount)} درهماً مغربياً (${tafkeet})، ويُعتبر هذا البيان سنداً نهائياً بهذا المبلغ.`.replace(/\s+/g, ' ').trim();

  const legalFr = `Maître ${lawyerFr || lawyerAr || "l'Avocat"}${city ? `, Avocat au Barreau de ${city}` : ''}, certifie avoir fourni ses services juridiques à M./Mme ${clientName} pour un montant d'honoraires et de débours de ${fmtAmt(totalAmount)} dirhams marocains (${tafkeetFr}). La présente note d'honoraires vaut titre définitif dudit montant.`.replace(/\s+/g, ' ').trim();

  // ── QR codes & security seal ───────────────────────────────────────────────
  const verifyUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://app.local'}/verify-fee/${stmt.signature_uuid || ''}`;
  const QRCode    = (await import('qrcode')).default;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 100, margin: 1, color: { dark: DARK, light: WHITE } });

  const seal      = await computeSecuritySeal({
    invoice_number: stmt.statement_number,
    amount:         totalAmount,
    signature_uuid: stmt.signature_uuid,
    created_at:     stmt.created_at,
  });
  const sealQrUrl = await QRCode.toDataURL(seal, { width: 72, margin: 1, color: { dark: ACCENT, light: WHITE } });
  const guilloche = guillochePattern(`${ACCENT}18`);

  // ── Info table rows ────────────────────────────────────────────────────────
  const rows: { ar: string; fr: string; val: string; bold?: boolean }[] = [];
  if (clientName)                  rows.push({ ar: 'الموكِّل',         fr: 'Client',              val: clientName, bold: true });
  if (clientCin)                   rows.push({ ar: 'بطاقة التعريف',    fr: 'CIN',                 val: clientCin });
  if (stmt.power_of_attorney_date) rows.push({ ar: 'تاريخ الوكالة',    fr: 'Date de procuration', val: formatDateArabic(stmt.power_of_attorney_date, { year: 'numeric', month: 'long', day: 'numeric' }) });

  const hasCaseBlocks = (stmt.fee_statement_cases?.length ?? 0) > 0;
  const firstCase = hasCaseBlocks ? stmt.fee_statement_cases![0].cases : stmt.cases;

  if (firstCase?.case_number) rows.push({ ar: 'رقم الملف',     fr: 'N° Dossier', val: firstCase.case_number });
  if (firstCase?.court)       rows.push({ ar: 'المحكمة',        fr: 'Tribunal',   val: firstCase.court });
  if (firstCase?.case_type)   rows.push({ ar: 'طبيعة النزاع',   fr: 'Nature',     val: firstCase.case_type });
  if (hasCaseBlocks && (stmt.fee_statement_cases?.length ?? 0) > 1) {
    rows.push({ ar: 'عدد الملفات', fr: 'Nombre de dossiers', val: String(stmt.fee_statement_cases!.length) });
  }

  const infoRows = rows.map((r, i) => `
  <tr style="background:${i % 2 === 0 ? WHITE : BG};">
    <td style="width:30%; padding:8px 12px; border-bottom:1px solid ${BORDER};
               border-left:2px solid ${ACCENT}; text-align:right; vertical-align:middle;">
      <div style="font-weight:700; color:${DARK}; font-size:12px;">${esc(r.ar)}</div>
      <div style="color:${MUTED}; font-size:11px; direction:ltr; text-align:left; margin-top:1px;">${esc(r.fr)}</div>
    </td>
    <td style="padding:8px 14px; border-bottom:1px solid ${BORDER};
               text-align:${r.bold ? 'center' : 'right'};
               font-size:${r.bold ? '13px' : '12.5px'};
               font-weight:${r.bold ? '700' : '400'};
               color:${DARK}; vertical-align:middle;">
      ${esc(r.val)}
    </td>
  </tr>`).join('');

  // ── Fees & Expenses table body ─────────────────────────────────────────────
  //
  //  Structure per case:
  //    [case header row — NAVY, colspan=3]
  //    [lawyer fees row]
  //    [expense item rows — indented]
  //    [per-case subtotal row]
  //
  //  Then summary section:
  //    [total lawyer fees HT]
  //    [total expenses/débours]
  //    [TVA]
  //    [Total TTC — NAVY]
  //
  let feesBodyRows = '';

  if (hasCaseBlocks) {
    // ── Multiple cases (or 1 case via fee_statement_cases) ──────────────────
    for (let idx = 0; idx < stmt.fee_statement_cases!.length; idx++) {
      const fc       = stmt.fee_statement_cases![idx];
      const caseInfo = fc.cases;
      const fcItems  = allItems.filter(i => i.case_id === fc.case_id);
      const fcExpenses = fcItems.reduce((s, i) => s + Number(i.amount), 0);
      const fcFees     = Number(fc.lawyer_fees);

      // Case section header (NAVY background)
      const caseLabel = [
        caseInfo?.case_number ? `[${esc(caseInfo.case_number)}]` : '',
        caseInfo?.title        ? esc(caseInfo.title)             : '',
        caseInfo?.court        ? `— ${esc(caseInfo.court)}`      : '',
      ].filter(Boolean).join(' ');

      feesBodyRows += `
      <!-- ── Case header ── -->
      <tr>
        <td colspan="3" style="
          padding:7px 12px;
          background:#2a4a6e;
          color:${WHITE};
          font-weight:700;
          font-size:11.5px;
          text-align:right;
          border-bottom:1px solid rgba(255,255,255,0.15);
        ">
          ${caseLabel || `الملف ${idx + 1}`}
          ${caseInfo?.case_type ? `<span style="font-weight:400; font-size:10px; opacity:0.75; margin-right:8px;">${esc(caseInfo.case_type)}</span>` : ''}
        </td>
      </tr>`;

      // Lawyer fees row — always rendered (shows 0.00 when fees = 0)
      feesBodyRows += `
      <tr style="background:${idx % 2 === 0 ? WHITE : BG};">
        <td style="padding:7px 12px 7px 18px; border-bottom:1px solid ${BORDER};
                   text-align:right; font-size:12px; color:${DARK}; direction:rtl;">
          أتعاب المحاماة
          <span style="color:${MUTED}; font-size:10.5px; margin-right:6px; direction:ltr; display:inline-block;">
            Honoraires d'avocat HT
          </span>
        </td>
        <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                   text-align:left; direction:ltr; font-size:12px; color:${fcFees > 0 ? DARK : MUTED}; white-space:nowrap;">
          ${fcFees > 0 ? fmtAmt(fcFees) : '—'}
        </td>
        <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                   text-align:left; direction:ltr; font-size:12px; color:${MUTED};">
          —
        </td>
      </tr>`;

      // Expense item rows (indented)
      for (const item of fcItems) {
        feesBodyRows += `
      <tr style="background:${BG};">
        <td style="padding:5px 12px 5px 28px; border-bottom:1px solid ${BORDER};
                   text-align:right; font-size:11px; color:${DARK}; direction:rtl;">
          <span style="color:${ACCENT}; margin-left:4px;">·</span> ${esc(item.description)}
          <span style="color:${MUTED}; font-size:10px; margin-right:4px; direction:ltr; display:inline-block;">Débours</span>
        </td>
        <td style="padding:5px 10px; border-bottom:1px solid ${BORDER};
                   text-align:left; direction:ltr; font-size:11px; color:${MUTED};">
          —
        </td>
        <td style="padding:5px 10px; border-bottom:1px solid ${BORDER};
                   text-align:left; direction:ltr; font-size:11px; color:${DARK}; white-space:nowrap;">
          ${fmtAmt(Number(item.amount))}
        </td>
      </tr>`;
      }

      // Per-case subtotal row — always rendered for every case
      feesBodyRows += `
      <tr style="background:${BG}; border-top:1px solid ${BORDER};">
        <td style="padding:6px 12px; border-bottom:1.5px solid ${BORDER};
                   text-align:right; font-size:11px; font-weight:700; color:${DARK}; direction:rtl;">
          إجمالي الملف
          <span style="color:${MUTED}; font-size:10px; font-weight:400; margin-right:6px; direction:ltr; display:inline-block;">
            Sous-total dossier
          </span>
        </td>
        <td style="padding:6px 10px; border-bottom:1.5px solid ${BORDER};
                   text-align:left; direction:ltr; font-size:11px; font-weight:700; color:${DARK}; white-space:nowrap;">
          ${fmtAmt(fcFees)}
        </td>
        <td style="padding:6px 10px; border-bottom:1.5px solid ${BORDER};
                   text-align:left; direction:ltr; font-size:11px; font-weight:700; color:${DARK}; white-space:nowrap;">
          ${fmtAmt(fcExpenses)}
        </td>
      </tr>`;
    }

  } else if (allItems.length > 0) {
    // ── Single case, items only (no fee_statement_cases) ─────────────────────
    // Show lawyer fees row if present, then itemised expenses
    if (lawyerFeesHT > 0) {
      feesBodyRows += `
      <tr style="background:${WHITE};">
        <td style="padding:7px 12px; border-bottom:1px solid ${BORDER};
                   text-align:right; font-size:12px; color:${DARK}; direction:rtl;">
          أتعاب المحاماة
          <span style="color:${MUTED}; font-size:10.5px; margin-right:6px; direction:ltr; display:inline-block;">
            Honoraires d'avocat HT
          </span>
        </td>
        <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                   text-align:left; direction:ltr; font-size:12px; color:${DARK}; white-space:nowrap;">
          ${fmtAmt(lawyerFeesHT)}
        </td>
        <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                   text-align:left; direction:ltr; font-size:12px; color:${MUTED};">—</td>
      </tr>`;
    }
    for (let idx = 0; idx < allItems.length; idx++) {
      const item = allItems[idx];
      feesBodyRows += `
      <tr style="background:${idx % 2 === 0 ? BG : WHITE};">
        <td colspan="2" style="padding:7px 12px; border-bottom:1px solid ${BORDER};
                               text-align:right; font-size:12px; color:${DARK}; direction:rtl;">
          <span style="color:${ACCENT}; margin-left:4px;">·</span> ${esc(item.description)}
        </td>
        <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                   text-align:left; direction:ltr; font-size:12px; color:${DARK}; white-space:nowrap;">
          ${fmtAmt(Number(item.amount))}
        </td>
      </tr>`;
    }

  } else if (lawyerFeesHT > 0) {
    // ── Fees only, no case blocks and no items ────────────────────────────────
    feesBodyRows += `
    <tr style="background:${WHITE};">
      <td style="padding:8px 12px; border-bottom:1px solid ${BORDER};
                 text-align:right; font-size:12px; color:${DARK};">
        أتعاب المحاماة
        <span style="color:${MUTED}; font-size:10.5px; margin-right:6px; direction:ltr; display:inline-block;">
          Honoraires d'avocat HT
        </span>
      </td>
      <td style="padding:8px 10px; border-bottom:1px solid ${BORDER};
                 text-align:left; direction:ltr; font-size:12px; color:${DARK}; white-space:nowrap;">
        ${fmtAmt(lawyerFeesHT)}
      </td>
      <td style="padding:8px 10px; border-bottom:1px solid ${BORDER};
                 text-align:left; direction:ltr; font-size:12px; color:${MUTED};">
        —
      </td>
    </tr>`;
  }

  // ── Financial summary rows — all four rows always rendered ────────────────
  const summaryRows = `
    <!-- Separator before summary -->
    <tr><td colspan="3" style="height:4px; background:${BG};"></td></tr>

    <!-- Total lawyer fees HT — always shown -->
    <tr style="background:${BG};">
      <td style="padding:7px 12px; border-bottom:1px solid ${BORDER};
                 text-align:right; font-size:11.5px; font-weight:700; color:${DARK}; direction:rtl;">
        مجموع الأتعاب HT
        <span style="color:${MUTED}; font-size:10px; font-weight:400; margin-right:6px; direction:ltr; display:inline-block;">
          Total honoraires HT
        </span>
      </td>
      <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                 text-align:left; direction:ltr; font-size:12px; font-weight:700;
                 color:${lawyerFeesHT > 0 ? DARK : MUTED}; white-space:nowrap;">
        ${fmtAmt(lawyerFeesHT)}
      </td>
      <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                 text-align:left; direction:ltr; font-size:12px; color:${MUTED};">—</td>
    </tr>

    <!-- Total expenses / débours — always shown -->
    <tr style="background:${WHITE};">
      <td style="padding:7px 12px; border-bottom:1px solid ${BORDER};
                 text-align:right; font-size:11.5px; font-weight:700; color:${DARK}; direction:rtl;">
        مجموع المصاريف القضائية
        <span style="color:${MUTED}; font-size:10px; font-weight:400; margin-right:6px; direction:ltr; display:inline-block;">
          Total débours
        </span>
      </td>
      <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                 text-align:left; direction:ltr; font-size:12px; color:${MUTED};">—</td>
      <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                 text-align:left; direction:ltr; font-size:12px; font-weight:700;
                 color:${totalExpenses > 0 ? DARK : MUTED}; white-space:nowrap;">
        ${fmtAmt(totalExpenses)}
      </td>
    </tr>

    <!-- TVA — always shown (even if 0%) -->
    <tr style="background:${BG};">
      <td colspan="2" style="padding:6px 12px; border-bottom:1px solid ${BORDER};
                 text-align:right; font-size:11px; color:${MUTED}; direction:rtl;">
        الضريبة على القيمة المضافة ${taxRate > 0 ? taxRate : 0}%
        <span style="direction:ltr; display:inline-block; margin-right:6px;">TVA ${taxRate > 0 ? taxRate : 0}%</span>
      </td>
      <td style="padding:6px 10px; border-bottom:1px solid ${BORDER};
                 text-align:left; direction:ltr; font-size:11px; color:${MUTED}; white-space:nowrap;">
        ${fmtAmt(taxAmount)}
      </td>
    </tr>

    <!-- Total TTC — highlighted NAVY row — always shown -->
    <tr style="background:${NAVY};">
      <td colspan="2" style="padding:10px 12px; color:${WHITE}; font-weight:700; font-size:13px;
                             text-align:right; direction:rtl;">
        المجموع الإجمالي شاملاً الضريبة
        <span style="display:inline-block; direction:ltr; font-size:11px; font-weight:400;
                     opacity:0.8; margin-right:8px;">Total TTC</span>
      </td>
      <td style="padding:10px 14px; color:${WHITE}; font-weight:700; font-size:14px;
                 text-align:left; direction:ltr; white-space:nowrap;">
        ${fmtAmt(totalAmount)} MAD
      </td>
    </tr>`;

  // ── Assemble full HTML ─────────────────────────────────────────────────────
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
    body {
      font-family:'Cairo','Noto Kufi Arabic',Arial,sans-serif; font-size:12px;
      color:${DARK}; direction:rtl; background:${WHITE};
      -webkit-font-smoothing:antialiased;
    }
    #doc {
      width:210mm; min-height:297mm; padding:13mm 14mm;
      background-image: url("${guilloche}");
      background-size: cover; background-repeat: no-repeat;
      position: relative;
    }
    div, td, span, p { font-family:'Cairo','Noto Kufi Arabic',Arial,sans-serif; }
    .seal-code {
      font-family: monospace; font-size:9.5px; letter-spacing:1.5px !important;
      color:${ACCENT}; word-break:break-all; flex:1; text-align:center; direction:ltr;
    }
    .security-footer {
      page-break-before: avoid !important;
      break-before: avoid !important;
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      -webkit-column-break-inside: avoid;
    }
    .sec-bar {
      page-break-inside: avoid !important;
      break-inside: avoid !important;
      -webkit-column-break-inside: avoid;
    }
  </style>
</head>
<body>
<div id="doc">

<!-- ══════════════ HEADER — 3 columns ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0">
  <tr>
    <!-- RIGHT: Arabic lawyer info -->
    <td width="38%" style="text-align:right; vertical-align:top; padding-bottom:10px;">
      ${lawyerAr
        ? `<div style="font-size:15px; font-weight:700; color:${DARK};">الأستاذ ${esc(lawyerAr)}</div>
           <div style="font-size:12px; color:${ACCENT}; margin-top:4px;">${esc(barLineAr)}</div>
           ${phone ? `<div style="font-size:12px; color:${MUTED}; margin-top:3px; text-align:right;">رقم الهاتف:&nbsp;<span style="direction:ltr; unicode-bidi:embed; display:inline-block;">${esc(phone)}</span></div>` : ''}`
        : `<div style="font-size:12px; color:${MUTED};">— يرجى ربط الترويسة —</div>`}
    </td>
    <!-- CENTER: Scales of Justice icon -->
    <td width="24%" style="text-align:center; vertical-align:middle; padding:4px 0 10px 0;">
      ${legalIconSvg(lawyerFr || lawyerAr || 'avocat')}
    </td>
    <!-- LEFT: French lawyer info -->
    <td width="38%" style="text-align:left; direction:ltr; vertical-align:top; padding-bottom:10px;">
      ${lawyerFr
        ? `<div style="font-size:15px; font-weight:700; color:${DARK};">Maître ${esc(lawyerFr)}</div>
           <div style="font-size:12px; color:${ACCENT}; margin-top:4px;">${esc(barLineFr)}</div>
           ${phone ? `<div style="font-size:12px; color:${MUTED}; margin-top:3px; direction:ltr;">Tél : ${esc(phone)}</div>` : ''}`
        : `<div style="font-size:12px; color:${MUTED};">— En-tête non lié —</div>`}
    </td>
  </tr>
</table>

<!-- ══════════════ ACCENT SEPARATOR ══════════════ -->
<div style="border-top:2px solid ${ACCENT}; margin-bottom:10px;"></div>

<!-- ══════════════ TITLE ROW ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:8px;">
  <tr>
    <td width="36%" style="text-align:right; vertical-align:bottom;">
      <span style="font-size:20px; font-weight:bold; color:${DARK};">بيان الأتعاب</span>
    </td>
    <td width="28%" style="text-align:center; vertical-align:middle;">
      <span style="display:inline-block; background:${BG}; border:1px solid ${BORDER};
                   font-size:12px; font-weight:600; color:${ACCENT};
                   padding:3px 16px; border-radius:20px;">
        ${esc(stmt.statement_number)}
      </span>
    </td>
    <td width="36%" style="text-align:left; direction:ltr; vertical-align:bottom;">
      <span style="font-size:20px; font-weight:bold; color:${DARK};">Note d'honoraires</span>
    </td>
  </tr>
</table>

<!-- ══════════════ DATE ══════════════ -->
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

<!-- ══════════════ INFO TABLE ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:10px;">
  ${infoRows}
</table>

<!-- ══════════════ FEES & EXPENSES TABLE ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0"
       style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:8px;">

  <!-- Table header -->
  <tr style="background:${NAVY};">
    <td style="padding:8px 12px; color:${WHITE}; font-weight:700; font-size:11.5px;
               text-align:right; direction:rtl; width:52%;">
      البيان / Désignation
    </td>
    <td style="padding:8px 10px; color:${WHITE}; font-weight:700; font-size:11.5px;
               text-align:left; direction:ltr; width:24%;">
      الأتعاب HT
    </td>
    <td style="padding:8px 10px; color:${WHITE}; font-weight:700; font-size:11.5px;
               text-align:left; direction:ltr; width:24%;">
      المصاريف
    </td>
  </tr>

  ${feesBodyRows}
  ${summaryRows}

</table>

<!-- ══════════════ AMOUNT IN WORDS ══════════════ -->
<div style="background:${BG}; border-right:3px solid ${ACCENT};
            padding:7px 11px; font-size:11px; color:${DARK};
            margin-bottom:4px; line-height:1.6; text-align:right;">
  مبلغ قدره: <span style="font-weight:bold; color:${NAVY};">${esc(tafkeet)}</span> لا غير.
</div>
<div style="background:${BG}; border-left:3px solid ${ACCENT};
            padding:7px 11px; font-size:11px; color:${DARK};
            margin-bottom:10px; line-height:1.6; text-align:left; direction:ltr;">
  Montant en lettres&nbsp;: <span style="font-weight:bold; color:${NAVY};">${esc(tafkeetFr)}</span>.
</div>

${stmt.notes ? `
<!-- ══════════════ NOTES ══════════════ -->
<div style="background:${BG}; border:1px solid ${BORDER}; border-right:3px solid ${ACCENT};
            padding:7px 11px; font-size:11px; color:${DARK}; margin-bottom:10px;
            line-height:1.6; text-align:right;">
  <span style="font-weight:bold;">ملاحظات:</span> ${esc(stmt.notes)}
</div>` : ''}

<!-- ══════════════ SEPARATOR ══════════════ -->
<div style="border-top:1px solid ${BORDER}; margin:10px 0;"></div>

<!-- ══════════════ LEGAL STATEMENT ══════════════ -->
<div style="border:1px solid ${BORDER}; border-right:4px solid ${ACCENT};
            background:${BG}; padding:12px 16px; margin-bottom:10px;
            font-size:13px; color:${DARK}; text-align:right;
            line-height:1.9; direction:rtl;">
  ${esc(legalAr)}
</div>
<div style="border:1px solid ${BORDER}; border-left:4px solid ${ACCENT};
            background:${WHITE}; padding:12px 16px; margin-bottom:14px;
            font-size:13px; color:${DARK}; text-align:left;
            line-height:1.9; direction:ltr;">
  ${esc(legalFr)}
</div>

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
<div class="security-footer" style="border-top:2px solid ${ACCENT}; margin-top:12px; padding-top:7px;">

  ${address || email
    ? `<div style="font-size:10px; color:${MUTED}; text-align:center; margin-bottom:4px; direction:ltr;">
        ${address ? esc(address) : ''}${address && email ? ' &nbsp;·&nbsp; ' : ''}${email ? esc(email) : ''}
      </div>`
    : ''}

  <!-- ══ UNIFIED SECURITY BAR ══ -->
  <div class="sec-bar" style="border:2px solid ${ACCENT}; border-radius:8px;
       margin-top:8px; background:${WHITE}; box-shadow:0 1px 4px rgba(0,0,0,0.07);">

    <!-- Top label bar -->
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

    <!-- QRs + Seal code row — TABLE layout for reliable print page-break -->
    <table width="100%" cellspacing="0" cellpadding="0"
           style="border-collapse:collapse; page-break-inside:avoid; break-inside:avoid;">
      <tr>

        <!-- LEFT: Seal QR -->
        <td width="80" style="text-align:center; padding:8px 10px;
            border-right:1px solid ${BORDER}; background:${BG}; vertical-align:middle;">
          <img src="${sealQrUrl}" width="64" height="64" alt="Seal QR"
               style="display:block; margin:0 auto;"/>
          <div style="font-size:6px; color:${MUTED}; margin-top:3px; font-weight:600;">رمز التوثيق</div>
          <div style="font-size:5.5px; color:${MUTED}; direction:ltr;">Code d'authenticité</div>
        </td>

        <!-- CENTER: Seal info -->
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

        <!-- RIGHT: Verify QR -->
        <td width="80" style="text-align:center; padding:8px 10px;
            border-left:1px solid ${BORDER}; background:${BG}; vertical-align:middle;">
          <img src="${qrDataUrl}" width="64" height="64" alt="Verify QR"
               style="display:block; margin:0 auto;"/>
          <div style="font-size:6px; color:${MUTED}; margin-top:3px; font-weight:600;">رابط التحقق</div>
          <div style="font-size:5.5px; color:${MUTED}; direction:ltr;">Lien de vérification</div>
        </td>

      </tr>
    </table><!-- end QR row -->

  </div><!-- end security bar -->

</div><!-- footer -->

</div><!-- #doc -->
</body>
</html>`;
}
