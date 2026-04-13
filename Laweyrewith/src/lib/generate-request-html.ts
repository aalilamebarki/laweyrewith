/**
 * generate-request-html.ts
 * طلبات قانونية — عربي فقط، بدون فرنسية
 */

import { formatDateArabic } from '@/lib/formatters';
import { guillochePattern, computeSecuritySeal } from '@/lib/generate-receipt-html';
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

function clientDisplayHtml(data: { clientName?: string }): string {
  const name = (data.clientName || "").trim();
  if (!name) return "—";
  const parts = name.split(/[،,]/).map(p => p.trim()).filter(Boolean);
  if (parts.length <= 1) return esc(parts[0] || name);
  return `${esc(parts[0])} ومن معه`;
}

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

type RequestType =
  | 'register_prosecution'
  | 'notify_judgment'
  | 'execute_judgment'
  | 'provisional_registration'
  | 'additional_time'
  | 'copy_judgment'
  | 'cert_no_appeal_opposition'
  | 'cert_no_appeal_cassation'
  | 'cert_judgment_ruling'
  | 'cert_case_status'
  | 'cert_appeals_status'
  | 'custom_request';

interface Opponent { name: string; role?: string; address?: string; }

interface LetterheadData {
  lawyer_name?: string;
  name_fr?: string;
  title_ar?: string;
  title_fr?: string;
  bar_name_ar?: string;
  bar_name_fr?: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
}

export interface CustomTemplateData {
  name: string;
  recipient_title: string;
  subject: string;
  body_text: string;
  attachments: string[];
}

export interface RequestHtmlData {
  requestType: RequestType;
  caseNumber: string;
  caseType: string;
  court: string;
  city: string;
  judge: string;
  nextSessionDate?: string;
  nextSessionRoom?: string;
  lastJudgmentDate?: string;
  wordMode?: boolean;
  lastJudgmentNumber?: string;
  clientName: string;
  clientRole: string;
  clientAddress?: string;
  opponents: Opponent[];
  lawyerName: string;
  internalRef?: string;
  date: string;
  extras: Record<string, string>;
  letterhead?: LetterheadData | null;
  customTemplate?: CustomTemplateData | null;
}

const REQUEST_TITLES: Record<RequestType, string> = {
  register_prosecution: 'طلب تسجيل النيابة',
  notify_judgment: 'طلب تبليغ حكم',
  execute_judgment: 'طلب صيغة التنفيذ',
  provisional_registration: 'طلب تقييد احتياطي',
  additional_time: 'طلب مهلة إضافية',
  copy_judgment: 'طلب نسخة حكم',
  cert_no_appeal_opposition: 'طلب شهادة بعدم الطعن بالتعرض أو الاستئناف',
  cert_no_appeal_cassation: 'طلب شهادة بعدم التعرض أو النقض',
  cert_judgment_ruling: 'طلب شهادة ضبطية بمنطوق حكم',
  cert_case_status: 'طلب شهادة ضبطية بوضعية الملف',
  cert_appeals_status: 'طلب شهادة ضبطية بوضعية استئنافات الملف',
  custom_request: '',
};

const RECIPIENT_TITLES: Record<RequestType, { prefix: string; suffix: string }> = {
  register_prosecution: { prefix: 'السيد رئيس', suffix: '' },
  notify_judgment: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  execute_judgment: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  provisional_registration: { prefix: 'السيد المحافظ على الأملاك العقارية', suffix: '' },
  additional_time: { prefix: 'السيد رئيس', suffix: '' },
  copy_judgment: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  cert_no_appeal_opposition: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  cert_no_appeal_cassation: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  cert_judgment_ruling: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  cert_case_status: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  cert_appeals_status: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  custom_request: { prefix: '', suffix: '' },
};

function extractCityFromCourt(court: string): string {
  const m = court.match(/ب[ـ]?(.+)$/);
  return m ? m[1].trim() : court;
}

function buildRecipient(type: RequestType, court: string): string {
  const r = RECIPIENT_TITLES[type];
  if (type === 'register_prosecution' || type === 'additional_time') {
    return court ? `${r.prefix} ${court}` : `${r.prefix} المحكمة`;
  }
  if (type === 'provisional_registration') {
    const city = court ? extractCityFromCourt(court) : '';
    return city ? `${r.prefix} بـ${city}` : r.prefix;
  }
  return court ? `${r.prefix}${court}` : `${r.prefix}المحكمة`;
}

function formatDateArLong(d?: string): string {
  if (!d) return '.../.../...';
  try {
    return formatDateArabic(d, { year: 'numeric', month: 'long', day: 'numeric' });
  } catch { return d; }
}

function buildBodyHtml(data: RequestHtmlData): string {
  const t = data.requestType;
  const opponents = data.opponents ?? [];
  const extras = data.extras ?? {};

  if (t === 'register_prosecution') {
    let html = `<p style="margin:0 0 8px; line-height:2;">في الملف المشار إليه أعلاه، نلتمس منكم بكل احترام وتقدير العمل على تسجيل نيابتنا`;
    if (opponents.length) {
      html += ` في مواجهة:</p>`;
      for (const op of opponents) {
        html += `<p style="margin:0 0 4px; padding-right:20px; line-height:1.8;">- <strong>${esc(op.name)}</strong></p>`;
      }
      html += `<p style="margin:8px 0; line-height:2;">مع مهلة قصد الاطلاع وإعداد الدفاع.</p>`;
    } else {
      html += ` مع مهلة قصد الاطلاع وإعداد الدفاع.</p>`;
    }
    html += `<p style="margin:0; line-height:2;">واعلامنا بكل ما يصح قانوناً.</p>`;
    return html;
  }
  if (t === 'notify_judgment') {
    const jDate = formatDateArLong(extras.judgmentDate || data.lastJudgmentDate);
    let html = `<p style="margin:0 0 8px; line-height:2;">في الملف المشار إليه أعلاه، نلتمس منكم بكل احترام وتقدير العمل على تبليغ الحكم الصادر بتاريخ <strong>${esc(jDate)}</strong> إلى`;
    if (opponents.length) {
      html += `:</p>`;
      for (const op of opponents) {
        html += `<p style="margin:0 0 4px; padding-right:20px; line-height:1.8;">- <strong>${esc(op.name)}</strong>${op.address ? ` — ${esc(op.address)}` : ''}</p>`;
      }
    } else {
      html += ` الطرف الخصم.</p>`;
    }
    return html;
  }
  if (t === 'execute_judgment') {
    const jDate = formatDateArLong(extras.judgmentDate || data.lastJudgmentDate);
    let html = `<p style="margin:0 0 8px; line-height:2;">في الملف المشار إليه أعلاه، وبعد صدور الحكم بتاريخ <strong>${esc(jDate)}</strong> وأصبح قابلاً للتنفيذ، نلتمس منكم بكل احترام وتقدير استصدار الصيغة التنفيذية اللازمة لمباشرة إجراءات التنفيذ الجبري`;
    if (opponents.length) {
      html += ` ضد:</p>`;
      for (const op of opponents) {
        html += `<p style="margin:0 0 4px; padding-right:20px; line-height:1.8;">- <strong>${esc(op.name)}</strong></p>`;
      }
    } else {
      html += `.</p>`;
    }
    return html;
  }
  if (t === 'provisional_registration') {
    const { propertyRef, notes } = extras;
    let html = `<p style="margin:0 0 8px; line-height:2;">في الملف المشار إليه أعلاه، وخشية من أي تصرف في العقار${propertyRef ? ` ذي المرجع <strong>${esc(propertyRef)}</strong>` : ''} قبل صدور الحكم النهائي، نلتمس منكم بكل احترام وتقدير العمل على إجراء التقييد الاحتياطي اللازم صوناً لحقوق موكلنا.</p>`;
    if (notes) html += `<p style="margin:8px 0; line-height:2;">${esc(notes)}</p>`;
    return html;
  }
  if (t === 'additional_time') {
    const { reason } = extras;
    const sessionPart = data.nextSessionDate
      ? ` المبرمج للبت فيه بجلسة <strong>${esc(formatDateArLong(data.nextSessionDate))}${data.nextSessionRoom ? ' — ' + esc(data.nextSessionRoom) : ''}</strong>`
      : '';
    let html = `<p style="margin:0 0 8px; line-height:2;">في الملف المشار إليه أعلاه${sessionPart}، نلتمس منكم بكل احترام وتقدير التكرم بمنحنا مهلة إضافية للإدلاء بمذكراتنا وحججنا.</p>`;
    if (reason) html += `<p style="margin:8px 0; line-height:2;">${esc(reason)}</p>`;
    return html;
  }
  if (t === 'copy_judgment') {
    const jDate = formatDateArLong(extras.judgmentDate || data.lastJudgmentDate);
    const jNum = extras.judgmentNumber || data.lastJudgmentNumber;
    const copyTypes: string[] = [];
    if (extras.copyNormal !== 'false') copyTypes.push('نسخة عادية');
    if (extras.copyExecutable === 'true') copyTypes.push('نسخة تنفيذية');
    if (extras.copyNotification === 'true') copyTypes.push('نسخة تبليغية');
    if (copyTypes.length === 0) copyTypes.push('نسخة عادية');
    return `<p style="margin:0; line-height:2;">في الملف المشار إليه أعلاه، نلتمس منكم بكل احترام وتقدير التكرم بتمكيننا من <strong>${esc(copyTypes.join(' و'))}</strong> من الحكم${jNum ? ` رقم <strong>${esc(jNum)}</strong>` : ''} الصادر بتاريخ <strong>${esc(jDate)}</strong>.</p>`;
  }

  return '';
}

export async function generateRequestHtml(data: RequestHtmlData): Promise<string> {
  const lh = data.letterhead;

  const lawyerAr = lh?.lawyer_name || data.lawyerName || '';
  const lawyerFr = lh?.name_fr || lawyerAr;
  const titleAr  = lh?.title_ar || 'المحامي';
  const titleFr  = lh?.title_fr || 'Avocat';
  const address  = lh?.address || '';
  const city     = lh?.city || data.city || '';
  const phone    = lh?.phone || '';
  const email    = lh?.email || '';

  const cityInAr  = city ? cityAr(city) : '';
  const barLineAr = city ? `المحامي بهيئة المحامين بـ${cityInAr}` : (titleAr || 'المحامي');
  const barLineFr = city ? `Avocat au Barreau de ${city}` : (titleFr || 'Avocat');

  const ct = data.customTemplate;
  const title = data.requestType === 'custom_request' && ct ? ct.subject : REQUEST_TITLES[data.requestType];
  const recipientPrefix = data.requestType === 'custom_request' && ct ? ct.recipient_title : RECIPIENT_TITLES[data.requestType].prefix;
  const arDate = formatDateArLong(data.date);

  // تصفية تاريخ الجلسة — لا يُقبل تاريخ ماضٍ
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const rawSession = data.nextSessionDate || '';
  const sessionValid = rawSession && new Date(rawSession) >= today;
  const nextSessionDate = sessionValid ? rawSession : '';

  const wordMode = !!data.wordMode;
  const guilloche = wordMode ? '' : guillochePattern(`${ACCENT}18`);

  const extras = data.extras ?? {};
  const isJudgmentType = ['notify_judgment', 'execute_judgment', 'copy_judgment', 'cert_no_appeal_opposition', 'cert_no_appeal_cassation', 'cert_judgment_ruling'].includes(data.requestType);
  const judgmentDate = isJudgmentType ? formatDateArLong(extras.judgmentDate || data.lastJudgmentDate) : '';
  const judgmentNumber = data.lastJudgmentNumber || extras.judgmentNumber || '';

  const copyTypes: string[] = [];
  if (data.requestType === 'copy_judgment') {
    if (extras.copyNormal !== 'false') copyTypes.push('نسخة عادية');
    if (extras.copyExecutable === 'true') copyTypes.push('نسخة تنفيذية');
    if (extras.copyNotification === 'true') copyTypes.push('نسخة تبليغية');
    if (copyTypes.length === 0) copyTypes.push('نسخة عادية');
  }

  const isAppealCourt = /استئناف|النقض/i.test(data.court || '');
  const rapporteurAr = isAppealCourt ? 'المستشار المقرر' : 'القاضي المقرر';
  const rapporteurFr = isAppealCourt ? 'Cons. Rapporteur' : 'Juge Rapporteur';

  const jDateRaw = extras.judgmentDate || data.lastJudgmentDate || '';
  const jDateFmt = jDateRaw ? formatDateArLong(jDateRaw) : '—';

  function dayOfWeekAr(ds: string): string {
    if (!ds) return '';
    try {
      const d = new Date(ds);
      if (isNaN(d.getTime())) return '';
      return ['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][d.getDay()] || '';
    } catch { return ''; }
  }
  const chamberName = jDateRaw ? `غرفة ${dayOfWeekAr(jDateRaw)}` : '';

  const GROUP_A: RequestType[] = ['register_prosecution', 'provisional_registration', 'additional_time'];
  const GROUP_B: RequestType[] = ['notify_judgment', 'execute_judgment'];
  const GROUP_C: RequestType[] = ['copy_judgment', 'cert_judgment_ruling', 'cert_no_appeal_opposition', 'cert_no_appeal_cassation', 'cert_appeals_status'];

  // ── QR + Security seal (PDF only — skipped in wordMode) ─────────────────────
  let seal = '';
  let sealQrUrl = '';
  let qrDataUrl = '';
  if (!wordMode) {
    const QRCode = (await import('qrcode')).default;
    const sealInput = { invoice_number: data.caseNumber, amount: 0, signature_uuid: data.internalRef || data.caseNumber, created_at: data.date };
    seal      = await computeSecuritySeal(sealInput);
    sealQrUrl = await QRCode.toDataURL(seal, { width: 72, margin: 1, color: { dark: ACCENT, light: WHITE } });
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://app.local';
    const verifyUrl = `${origin}/verify-request/${encodeURIComponent(seal)}`;
    qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 100, margin: 1, color: { dark: DARK, light: WHITE } });
  }

  const infoRowsData: { label: string; val: string; bold?: boolean }[] = [];
  if (data.clientName) infoRowsData.push({ label: 'الموكِّل', val: `${data.clientName}${data.clientRole ? ` (${data.clientRole})` : ''}`, bold: true });
  if (data.caseNumber) infoRowsData.push({ label: 'رقم الملف', val: data.caseNumber });
  if (data.court) infoRowsData.push({ label: 'المحكمة', val: data.court });
  if (data.caseType) infoRowsData.push({ label: 'طبيعة النزاع', val: data.caseType });
  if (data.judge) infoRowsData.push({ label: 'القاضي المقرر', val: data.judge });
  if (nextSessionDate) infoRowsData.push({ label: 'الجلسة', val: formatDateArLong(nextSessionDate) + (data.nextSessionRoom ? ` — ${data.nextSessionRoom}` : '') });

  const infoRows = infoRowsData.map((r, i) => `
  <tr style="background:${i % 2 === 0 ? WHITE : BG};">
    <td style="width:30%; padding:8px 12px; border-bottom:1px solid ${BORDER};
               border-left:2px solid ${ACCENT}; text-align:right; vertical-align:middle;">
      <div style="font-weight:700; color:${DARK}; font-size:12px;">${esc(r.label)}</div>
    </td>
    <td style="padding:8px 14px; border-bottom:1px solid ${BORDER};
               text-align:${r.bold ? 'center' : 'right'};
               font-size:${r.bold ? '13px' : '12.5px'};
               font-weight:${r.bold ? '700' : '400'};
               color:${DARK}; vertical-align:middle;
               ${r.label === 'رقم الملف' ? 'direction:rtl; unicode-bidi:isolate-override;' : ''}">
      ${esc(r.val)}
    </td>
  </tr>`).join('');

  let opponentsHtml = '';
  if (data.opponents?.length > 0) {
    let oppRows = '';
    for (let i = 0; i < data.opponents.length; i++) {
      const op = data.opponents[i];
      oppRows += `
      <tr style="background:${i % 2 === 0 ? WHITE : BG};">
        <td style="padding:4px 8px; border-bottom:1px solid ${BORDER};
                   text-align:right; font-size:11px; color:${DARK}; direction:rtl;">
          ${esc(op.name)}
          ${op.role ? `<span style="color:${MUTED}; font-size:9.5px; margin-right:4px;">(${esc(op.role)})</span>` : ''}
        </td>
        <td style="padding:4px 8px; border-bottom:1px solid ${BORDER};
                   text-align:right; font-size:10px; color:${MUTED};">
          ${op.address ? esc(op.address) : '—'}
        </td>
      </tr>`;
    }

    opponentsHtml = `
    <table width="100%" cellspacing="0" cellpadding="0"
           style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:6px;">
      <tr style="background:${NAVY};">
        <td style="padding:4px 8px; color:${WHITE}; font-weight:700; font-size:10px;
                   text-align:right; direction:rtl; width:50%;">
          الأطراف الخصوم
        </td>
        <td style="padding:4px 8px; color:${WHITE}; font-weight:700; font-size:10px;
                   text-align:right; direction:rtl; width:50%;">
          العنوان
        </td>
      </tr>
      ${oppRows}
    </table>`;
  }


  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>${esc(title)}</title>
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700&display=swap" rel="stylesheet"/>
  <style>
    @page { size:A4 portrait; }
    * { box-sizing:border-box; margin:0; padding:0;
        letter-spacing:0 !important; word-spacing:0 !important;${wordMode ? '' : ' text-justify:inter-word !important;'} }
    body {
      font-family:'Cairo','Noto Kufi Arabic',Arial,sans-serif; font-size:12px;
      color:${DARK}; direction:rtl; background:${WHITE};
      -webkit-font-smoothing:antialiased;
    }
    #doc {
      width:210mm; ${wordMode ? 'padding:6mm 14mm 10mm 14mm;' : `max-height:271mm; min-height:271mm; padding:10mm 14mm 38mm 14mm; overflow:hidden;
      background-image: url("${guilloche}");
      background-size: cover; background-repeat: no-repeat;`}
      position: relative;
    }
    #security-footer {
      position: fixed;
      bottom: 0; left: 0; right: 0;
      width: 210mm;
      background: ${WHITE};
      padding: 0 14mm 4mm 14mm;
      z-index: 999;
    }
    div, td, span, p { font-family:'Cairo','Noto Kufi Arabic',Arial,sans-serif; }
  </style>
</head>
<body>
<div id="doc">

${wordMode ? '' : `<!-- ══════════════ HEADER — lawyer info + icon ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0">
  <tr>
    <td width="38%" style="text-align:right; vertical-align:top; padding-bottom:6px;">
      ${lawyerAr
        ? `<div style="font-size:13px; font-weight:700; color:${DARK};">الأستاذ ${esc(lawyerAr)}</div>
           <div style="font-size:11px; color:${ACCENT}; margin-top:2px;">${esc(barLineAr)}</div>
           ${phone ? `<div style="font-size:11px; color:${MUTED}; margin-top:2px; text-align:right;">رقم الهاتف:&nbsp;<span style="direction:ltr; unicode-bidi:embed; display:inline-block;">${esc(phone)}</span></div>` : ''}`
        : `<div style="font-size:11px; color:${MUTED};">— يرجى ربط الترويسة —</div>`}
    </td>
    <td width="24%" style="text-align:center; vertical-align:middle; padding:2px 0 6px 0;">
      ${legalIconSvg(lawyerAr || 'محامي')}
    </td>
    <td width="38%" style="text-align:left; direction:ltr; vertical-align:top; padding-bottom:6px;">
      ${lawyerFr
        ? `<div style="font-size:13px; font-weight:700; color:${DARK};">Maître ${esc(lawyerFr)}</div>
           <div style="font-size:11px; color:${ACCENT}; margin-top:2px;">${esc(barLineFr)}</div>
           ${phone ? `<div style="font-size:11px; color:${MUTED}; margin-top:2px; direction:ltr;">Tél : ${esc(phone)}</div>` : ''}`
        : `<div style="font-size:11px; color:${MUTED};">— En-tête non lié —</div>`}
    </td>
  </tr>
</table>

<!-- ══════════════ ACCENT SEPARATOR ══════════════ -->
<div style="border-top:2px solid ${ACCENT}; margin-bottom:8px;"></div>`}

<!-- ══════════════ DATE — right-aligned ══════════════ -->
<div style="text-align:left; direction:rtl; margin-bottom:10px;">
  <span style="font-size:11px; color:${MUTED};">بتاريخ:</span>
  <span style="font-size:11px; font-weight:600; color:${DARK}; direction:rtl; unicode-bidi:embed;">${esc(arDate)}</span>
</div>

<!-- ══════════════ TITLE ROW: info box (right) + title (left) ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:6px;">
  <tr>
    <!-- RIGHT: bilingual reference info (plain text, no borders) -->
    <td width="38%" style="vertical-align:top; text-align:right; padding-left:12px;">
      <table cellspacing="0" cellpadding="0" style="font-size:12px; color:${DARK}; line-height:1.7; direction:rtl; width:100%;">
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">مرجعنا:</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;">${esc(data.internalRef || '—')}</td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">N/Réf:</td>
        </tr>
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">ملف:</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;">${esc(data.caseType || '—')}</td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">Dossier:</td>
        </tr>
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">عدد:</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;"><span style="direction:rtl; unicode-bidi:bidi-override;">${esc(data.caseNumber || '—')}</span></td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">N°:</td>
        </tr>
        ${GROUP_A.includes(data.requestType) ? `
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">الجلسة:</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;">${esc(nextSessionDate ? formatDateArLong(nextSessionDate) : '—')}</td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">Audience:</td>
        </tr>
        ${data.judge ? `<tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">${rapporteurAr}:</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;">${esc(data.judge)}</td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">${rapporteurFr}:</td>
        </tr>` : ''}
        ` : ''}
        ${GROUP_B.includes(data.requestType) ? `
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">حكم عدد:</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;"><span style="direction:rtl; unicode-bidi:bidi-override;">${esc(judgmentNumber || '—')}</span></td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">Jugement N°:</td>
        </tr>
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">تاريخ الحكم:</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;">${esc(jDateFmt)}</td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">Date Jug.:</td>
        </tr>
        ` : ''}
        ${GROUP_C.includes(data.requestType) ? `
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">حكم عدد:</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;"><span style="direction:rtl; unicode-bidi:bidi-override;">${esc(judgmentNumber || '—')}</span></td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">Jugement N°:</td>
        </tr>
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">تاريخ الحكم:</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;">${esc(jDateFmt)}</td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">Date Jug.:</td>
        </tr>
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">${data.judge ? `${rapporteurAr}:` : 'الغرفة:'}</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;">${esc(data.judge || chamberName || '—')}</td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">${data.judge ? `${rapporteurFr}:` : 'Chambre:'}</td>
        </tr>
        ` : ''}
        ${data.requestType === 'cert_case_status' ? `
        <tr>
          ${judgmentNumber
            ? `<td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">حكم عدد:</td>
               <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;"><span style="direction:rtl; unicode-bidi:bidi-override;">${esc(judgmentNumber)}</span></td>
               <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">Jugement N°:</td>`
            : `<td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">آخر إجراء:</td>
               <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;">${esc(nextSessionDate ? formatDateArLong(nextSessionDate) : '—')}</td>
               <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">Dern. acte:</td>`
          }
        </tr>
        <tr>
          <td style="font-weight:700; white-space:nowrap; padding-left:4px; vertical-align:top; color:${NAVY};">${data.judge ? `${rapporteurAr}:` : (chamberName ? 'الغرفة:' : `${rapporteurAr}:`)}</td>
          <td style="white-space:nowrap; vertical-align:top; padding:0 3px; direction:rtl; unicode-bidi:embed;">${esc(data.judge || chamberName || '—')}</td>
          <td style="font-weight:700; white-space:nowrap; padding-right:4px; vertical-align:top; text-align:left; direction:ltr; color:${ACCENT};">${data.judge ? `${rapporteurFr}:` : (chamberName ? 'Chambre:' : `${rapporteurFr}:`)}</td>
        </tr>
        ` : ''}
      </table>
    </td>
    <!-- LEFT: title on two lines, fully left-aligned -->
    <td width="62%" style="vertical-align:middle; padding:0 10px; text-align:left; direction:rtl;">
      <div style="font-size:17px; font-weight:700; color:${NAVY}; line-height:1.5;">طلب إلى ${esc(recipientPrefix)}</div>
      <div style="font-size:17px; font-weight:700; color:${NAVY}; margin-top:2px; line-height:1.5;">${esc(data.requestType === 'custom_request' ? '' : data.requestType === 'provisional_registration' ? (data.court ? `بـ${extractCityFromCourt(data.court)}` : '') : (data.court || 'المحكمة'))}</div>
    </td>
  </tr>
</table>

<!-- ══════════════ SUBJECT — centered ══════════════ -->
<div style="text-align:center; margin:28px 0 14px 0; direction:rtl;">
  <span style="font-size:15px; font-weight:700; color:${NAVY};">الموضوع:</span>
  <span style="font-size:15px; font-weight:700; color:${DARK}; border-bottom:2px solid ${ACCENT}; padding-bottom:3px; margin-right:6px;">${esc(title)}</span>
</div>

<!-- ══════════════ DECORATIVE LINE ══════════════ -->
<div style="display:flex; align-items:center; margin:10px 0 14px 0; direction:ltr;">
  <div style="flex:1; height:0; border-top:1px dashed ${ACCENT};"></div>
  <div style="margin:0 6px; color:${ACCENT}; font-size:9px; line-height:1;">&#10041;</div>
  <div style="flex:1; height:0; border-top:1px solid ${ACCENT};"></div>
  <div style="margin:0 6px; color:${NAVY}; font-size:8px; line-height:1;">&#9876;</div>
  <div style="flex:1; height:0; border-top:1px dashed ${ACCENT};"></div>
</div>

<!-- ══════════════ BODY — فقرات الطلب ══════════════ -->
${data.requestType === 'custom_request' && ct ? `
<div style="margin-top:4px; font-size:13px; color:${DARK}; text-align:justify; text-align-last:right; line-height:1.9; direction:rtl; padding:0 4px;">
  ${ct.body_text && ct.body_text.trim().startsWith('<')
    ? ct.body_text
    : ct.body_text.split('\n').map((line: string) => line.trim()).filter((line: string) => line).map((line: string) => `<p style="margin:0 0 6px;">${esc(line)}</p>`).join('\n  ')}
</div>
${ct.attachments && ct.attachments.length > 0 ? `
<div style="margin-top:10px; font-size:12px; color:${DARK}; line-height:1.8; direction:rtl; padding:0 4px;">
  <div style="font-weight:700; color:${NAVY}; margin-bottom:3px; text-decoration:underline;">المرفقات:</div>
  ${ct.attachments.map(a => `<div style="margin-bottom:2px;">- ${esc(a)}</div>`).join('\n  ')}
</div>` : ''}`
: `${(data.requestType === 'register_prosecution' || data.requestType === 'additional_time')
  ? `<div style="margin-top:4px; font-size:13px; color:${DARK}; text-align:justify; text-align-last:right; line-height:1.9; direction:rtl; padding:0 4px;">
  يشرفني سيدي الرئيس أن أحيطكم علماً أننا كُلفنا من قبل السيد(ة)
  <span style="font-weight:700; color:${NAVY};">${clientDisplayHtml(data)}</span>
  للدفاع عنه(ها) بالملف
  <span style="font-weight:700; color:${NAVY};">${esc(data.caseType || '—')}</span>
  عدد
  <span style="font-weight:700; color:${NAVY};">${esc(data.caseNumber || '—')}</span>.
</div>`
  : `<div style="margin-top:4px; font-size:13px; color:${DARK}; text-align:justify; text-align-last:right; line-height:1.9; direction:rtl; padding:0 4px;">
  يشرفني ${data.requestType === 'provisional_registration' ? 'سيدي المحافظ' : 'سيدي الرئيس'} أن أحيطكم علماً أننا كُلفنا بالدفاع عن حقوق ومصالح موكلي(تي) السيد(ة)
  <span style="font-weight:700; color:${NAVY};">${clientDisplayHtml(data)}</span>
  في الملف
  <span style="font-weight:700; color:${NAVY};">${esc(data.caseType || '—')}</span>
  عدد
  <span style="font-weight:700; color:${NAVY};">${esc(data.caseNumber || '—')}</span>${isJudgmentType
    ? `، والذي صدر فيه حكم رقم
  <span style="font-weight:700; color:${NAVY};">${esc(judgmentNumber || '—')}</span>
  بتاريخ
  <span style="font-weight:700; color:${NAVY};">${esc(judgmentDate || '—')}</span>.`
    : `.`}
</div>`
}

<div style="margin-top:8px; font-size:13px; color:${DARK}; text-align:justify; text-align-last:right; line-height:1.9; direction:rtl; padding:0 4px;">
  لذلك نلتمس منكم ${data.requestType === 'provisional_registration' ? 'سيدي المحافظ' : 'سيدي الرئيس'} بكل احترام وتقدير
  ${data.requestType === 'register_prosecution'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">تسجيل نيابتنا بالملف مع مهلة قصد الاطلاع وإعداد الدفاع.</span>`
    : data.requestType === 'notify_judgment'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">تبليغ الحكم المذكور إلى المحكوم عليه وفق المسطرة القانونية المعمول بها.</span>${extras.includeExecution === 'true' ? `</div><div style="margin-top:4px; font-size:13px; color:${DARK}; text-align:justify; text-align-last:right; line-height:1.9; direction:rtl; padding:0 4px;">مع العمل على <span style="font-weight:700; color:${NAVY};">تذييل الحكم المذكور بالصيغة التنفيذية قصد تنفيذه.</span>` : ''}`
    : data.requestType === 'execute_judgment'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">تنفيذ الحكم أعلاه :</span>`
    : data.requestType === 'provisional_registration'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">إجراء تقييد احتياطي على الملف المذكور حفاظاً على حقوق موكلي(تي).</span>`
    : data.requestType === 'additional_time'
    ? `<span style="font-weight:700; color:${NAVY};">منحنا مهلة إضافية قصد الاطلاع على وثائق الملف وإعداد الدفاع.</span>`
    : data.requestType === 'copy_judgment'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">تمكيننا من ${esc(copyTypes.join(' و'))} من الحكم المذكور.</span>`
    : data.requestType === 'cert_no_appeal_opposition'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">تسليمنا شهادة بعدم الطعن بالتعرض أو الاستئناف في الحكم المذكور.</span>`
    : data.requestType === 'cert_no_appeal_cassation'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">تسليمنا شهادة بعدم التعرض أو النقض في الحكم المذكور.</span>`
    : data.requestType === 'cert_judgment_ruling'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">تسليمنا شهادة ضبطية بمنطوق الحكم الصادر في الملف المذكور.</span>`
    : data.requestType === 'cert_case_status'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">تسليمنا شهادة ضبطية بوضعية الملف المذكور.</span>`
    : data.requestType === 'cert_appeals_status'
    ? `العمل على <span style="font-weight:700; color:${NAVY};">تسليمنا شهادة ضبطية بوضعية استئنافات الملف المذكور.</span>`
    : `العمل على <span style="font-weight:700; color:${NAVY};">${esc(title.replace(/^طلب\s*/, ''))}</span>.`
  }
</div>

${!['notify_judgment', 'execute_judgment'].includes(data.requestType) ? `<div style="margin-top:10px; font-size:13px; color:${DARK}; text-align:right; line-height:1.9; direction:rtl; padding:0 4px;">
  وفي انتظار ذلك تقبلوا ${data.requestType === 'provisional_registration' ? 'سيدي المحافظ' : 'سيدي الرئيس'} فائق التقدير والاحترام!
</div>` : ''}`
}

${['cert_no_appeal_opposition', 'cert_no_appeal_cassation'].includes(data.requestType) ? `
<!-- ══════════════ المرفقات — شهادات عدم الطعن ══════════════ -->
<div style="margin-top:10px; font-size:12px; color:${DARK}; line-height:1.8; direction:rtl; padding:0 4px;">
  <div style="font-weight:700; color:${NAVY}; margin-bottom:3px; text-decoration:underline;">المرفقات:</div>
  <div style="margin-bottom:2px;">- نسخة من الحكم</div>
  ${!/جنح|جنائ|زجر/i.test(data.caseType || '') ? `<div style="margin-bottom:2px;">- شواهد التسليم</div>` : ''}
  ${data.requestType === 'cert_no_appeal_cassation' ? `<div style="margin-bottom:2px;">- شهادة بعدم التعرض أو الاستئناف</div>` : ''}
  ${extras.otherAttachments ? extras.otherAttachments.split('\n').filter((l: string) => l.trim()).map((l: string) => `<div style="margin-bottom:2px;">- ${esc(l.trim())}</div>`).join('\n  ') : ''}
</div>` : ''}

${data.requestType === 'cert_appeals_status' ? `
<!-- ══════════════ المرفقات — شهادة استئنافات ══════════════ -->
<div style="margin-top:10px; font-size:12px; color:${DARK}; line-height:1.8; direction:rtl; padding:0 4px;">
  <div style="font-weight:700; color:${NAVY}; margin-bottom:3px; text-decoration:underline;">المرفقات:</div>
  <div style="margin-bottom:2px;">- نسخة مطابقة للأصل من شواهد التسليم</div>
  ${extras.otherAttachments ? extras.otherAttachments.split('\n').filter((l: string) => l.trim()).map((l: string) => `<div style="margin-bottom:2px;">- ${esc(l.trim())}</div>`).join('\n  ') : ''}
</div>` : ''}

${['notify_judgment', 'execute_judgment'].includes(data.requestType) ? `
<!-- ══════════════ لفائدة / ضد ══════════════ -->
<div style="margin-top:12px; font-size:12px; color:${DARK}; line-height:1.8; direction:rtl; padding:0 4px;">
  <div style="margin-bottom:2px;">
    <span style="font-weight:700; color:${NAVY};">لفائدة:</span>
    <span style="margin-right:6px;">${clientDisplayHtml(data)}</span>
  </div>
  <div style="margin-bottom:6px;">
    <span style="font-weight:700; color:${NAVY};">الكائن(ة) بعنوان:</span>
    <span style="margin-right:6px;">${esc(data.clientAddress || '—')}</span>
  </div>
  ${(() => {
    const ops = data.opponents ?? [];
    const adversaries = ops.filter(op => !/مصلحة|من له/.test(op.role || ""));
    if (!adversaries.length) return '';
    const first = adversaries[0];
    return `<div style="margin-bottom:2px;">
    <span style="font-weight:700; color:${NAVY};">ضد:</span>
    <span style="margin-right:6px;">${esc(first.name)}${adversaries.length > 1 ? ' ومن معه(ها)' : ''}</span>
  </div>
  <div>
    <span style="font-weight:700; color:${NAVY};">الكائن(ة) بعنوان:</span>
    <span style="margin-right:6px;">${esc(first.address || '—')}</span>
  </div>`;
  })()}
</div>

<!-- ══════════════ المرفقات ══════════════ -->
<div style="margin-top:10px; font-size:12px; color:${DARK}; line-height:1.8; direction:rtl; padding:0 4px;">
  <div style="font-weight:700; color:${NAVY}; margin-bottom:3px; text-decoration:underline;">المرفقات:</div>
  ${data.requestType === 'notify_judgment' && extras.includeExecution === 'true'
    ? `<div style="margin-bottom:2px;">- نسخة تبليغية وصورة منها</div>
  <div style="margin-bottom:2px;">- نسخة تنفيذية وصورة منها</div>`
    : data.requestType === 'notify_judgment'
    ? `<div style="margin-bottom:2px;">- نسخة تبليغية وصورة منها</div>`
    : `<div style="margin-bottom:2px;">- نسخة تنفيذية وصورة منها</div>`
  }
  ${extras.otherAttachments ? extras.otherAttachments.split('\n').filter((l: string) => l.trim()).map((l: string) => `<div style="margin-bottom:2px;">- ${esc(l.trim())}</div>`).join('\n  ') : ''}
</div>
<div style="margin-top:10px; font-size:13px; color:${DARK}; text-align:right; line-height:1.9; direction:rtl; padding:0 4px;">
  وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!
</div>` : ''}

${extras.notes ? `
<!-- ══════════════ ملاحظات إضافية ══════════════ -->
<div style="margin-top:8px; font-size:12px; color:${DARK}; line-height:1.8; direction:rtl; padding:0 4px;">
  <span style="font-weight:700; color:${NAVY};">ملاحظة:</span>
  <span style="margin-right:4px;">${esc(extras.notes)}</span>
</div>` : ''}

<!-- ══════════════ تحت سائر التحفظات ══════════════ -->
<div style="margin-top:12px; text-align:left; font-size:12px; color:${DARK}; font-weight:700; text-decoration:underline; direction:ltr;">
  تحت سائر التحفظات:
</div>

</div><!-- #doc -->

${wordMode ? '' : `<!-- ══════════════ FIXED SECURITY FOOTER ══════════════ -->
<div id="security-footer">
  <!-- Security bar -->
  <div style="border:2px solid ${ACCENT}; border-radius:8px; background:${WHITE}; box-shadow:0 1px 4px rgba(0,0,0,0.07);">
    <table width="100%" cellspacing="0" cellpadding="0" style="background:${ACCENT}; border-radius:6px 6px 0 0;">
      <tr>
        <td style="padding:4px 12px; text-align:right; direction:rtl;">
          <span style="color:${WHITE}; font-size:8px; font-weight:700;">شريط التحقق الأمني</span>
        </td>
        <td style="padding:4px 12px; text-align:left; direction:ltr;">
          <span style="color:${WHITE}; font-size:7.5px; opacity:0.85;">${esc(data.caseNumber || '')}</span>
        </td>
      </tr>
    </table>
    <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
      <tr>
        <td width="65" style="text-align:center; padding:5px 6px; border-right:1px solid ${BORDER}; background:${BG}; vertical-align:middle;">
          <img src="${sealQrUrl}" width="50" height="50" alt="Seal QR" style="display:block; margin:0 auto;"/>
          <div style="font-size:5px; color:${MUTED}; margin-top:2px; font-weight:600;">رمز التوثيق</div>
        </td>
        <td style="text-align:center; padding:5px 8px; vertical-align:middle; direction:ltr;">
          <div style="font-size:6px; color:${MUTED}; font-weight:600; direction:rtl; margin-bottom:2px;">ختم التحقق الرقمي</div>
          <div style="font-family:monospace; font-size:7.5px; color:${ACCENT}; word-break:break-all; text-align:center;">${seal}</div>
          <div style="width:100%; height:1px; background:${BORDER}; margin:3px 0;"></div>
          <div style="font-size:5px; color:#b0bcc8; direction:rtl;">وثيقة صادرة إلكترونياً</div>
        </td>
        <td width="65" style="text-align:center; padding:5px 6px; border-left:1px solid ${BORDER}; background:${BG}; vertical-align:middle;">
          <img src="${qrDataUrl}" width="50" height="50" alt="Verify QR" style="display:block; margin:0 auto;"/>
          <div style="font-size:5px; color:${MUTED}; margin-top:2px; font-weight:600;">رابط التحقق</div>
        </td>
      </tr>
    </table>
  </div>
  <!-- Separator + address -->
  ${address || email ? `
  <div style="border-top:2px solid ${ACCENT}; margin-top:4px; padding-top:3px; text-align:center; direction:rtl;">
    ${address ? `<span style="font-size:10px; font-weight:700; color:${DARK}; letter-spacing:0.3px;">📍 ${esc(address)}</span>` : ''}
    ${address && email ? `<span style="color:${ACCENT}; margin:0 6px;">|</span>` : ''}
    ${email ? `<span style="font-size:10px; font-weight:700; color:${ACCENT};">✉ ${esc(email)}</span>` : ''}
  </div>` : ''}
</div>
`}

</body>
</html>`;
}
