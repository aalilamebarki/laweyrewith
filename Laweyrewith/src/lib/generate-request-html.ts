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
  | 'copy_judgment';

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
  lastJudgmentNumber?: string;
  clientName: string;
  clientRole: string;
  opponents: Opponent[];
  lawyerName: string;
  internalRef?: string;
  date: string;
  extras: Record<string, string>;
  letterhead?: LetterheadData | null;
}

const REQUEST_TITLES: Record<RequestType, string> = {
  register_prosecution: 'طلب تسجيل النيابة',
  notify_judgment: 'طلب تبليغ حكم',
  execute_judgment: 'طلب صيغة التنفيذ',
  provisional_registration: 'طلب تقييد احتياطي',
  additional_time: 'طلب مهلة إضافية',
  copy_judgment: 'طلب نسخة حكم',
};

const RECIPIENT_TITLES: Record<RequestType, { prefix: string; suffix: string }> = {
  register_prosecution: { prefix: 'السيد رئيس', suffix: '' },
  notify_judgment: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  execute_judgment: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  provisional_registration: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
  additional_time: { prefix: 'السيد رئيس', suffix: '' },
  copy_judgment: { prefix: 'السيد رئيس كتابة الضبط بـ', suffix: '' },
};

function buildRecipient(type: RequestType, court: string): string {
  const r = RECIPIENT_TITLES[type];
  if (type === 'register_prosecution' || type === 'additional_time') {
    return court ? `${r.prefix} ${court}` : `${r.prefix} المحكمة`;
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

  const title = REQUEST_TITLES[data.requestType];
  const recipientFull = buildRecipient(data.requestType, data.court);
  const arDate = formatDateArLong(data.date);

  // تصفية تاريخ الجلسة — لا يُقبل تاريخ ماضٍ
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const rawSession = data.nextSessionDate || '';
  const sessionValid = rawSession && new Date(rawSession) >= today;
  const nextSessionDate = sessionValid ? rawSession : '';

  const guilloche = guillochePattern(`${ACCENT}18`);

  // ── QR + Security seal ───────────────────────────────────────────────────────
  const QRCode    = (await import('qrcode')).default;
  const sealInput = { invoice_number: data.caseNumber, amount: 0, signature_uuid: data.internalRef || data.caseNumber, created_at: data.date };
  const seal      = await computeSecuritySeal(sealInput);
  const sealQrUrl = await QRCode.toDataURL(seal, { width: 72, margin: 1, color: { dark: ACCENT, light: WHITE } });
  const verifyUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://app.local'}/cases`;
  const qrDataUrl = await QRCode.toDataURL(verifyUrl, { width: 100, margin: 1, color: { dark: DARK, light: WHITE } });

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
               color:${DARK}; vertical-align:middle;">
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
        <td style="padding:7px 12px; border-bottom:1px solid ${BORDER};
                   text-align:right; font-size:12px; color:${DARK}; direction:rtl;">
          ${esc(op.name)}
          ${op.role ? `<span style="color:${MUTED}; font-size:10.5px; margin-right:6px;">(${esc(op.role)})</span>` : ''}
        </td>
        <td style="padding:7px 10px; border-bottom:1px solid ${BORDER};
                   text-align:right; font-size:11px; color:${MUTED};">
          ${op.address ? esc(op.address) : '—'}
        </td>
      </tr>`;
    }

    opponentsHtml = `
    <table width="100%" cellspacing="0" cellpadding="0"
           style="border-collapse:collapse; border:1px solid ${BORDER}; margin-bottom:10px;">
      <tr style="background:${NAVY};">
        <td style="padding:8px 12px; color:${WHITE}; font-weight:700; font-size:11.5px;
                   text-align:right; direction:rtl; width:50%;">
          الأطراف الخصوم
        </td>
        <td style="padding:8px 10px; color:${WHITE}; font-weight:700; font-size:11.5px;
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
  <link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet"/>
  <style>
    @page { size:A4 portrait; margin:0; }
    * { box-sizing:border-box; margin:0; padding:0; }
    body { font-family:'Cairo',Arial,sans-serif; color:${DARK}; direction:rtl; background:${WHITE}; -webkit-font-smoothing:antialiased; }
    #doc { width:210mm; min-height:271mm; padding-bottom:52mm; background-image:url("${guilloche}"); background-size:cover; background-repeat:no-repeat; }
    #security-footer { position:fixed; bottom:0; left:0; right:0; width:210mm; background:${WHITE}; padding:0 12mm 5mm 12mm; z-index:999; }
  </style>
</head>
<body>
<div id="doc">

<!-- ══════════════ HEADER — full-width navy band ══════════════ -->
<div style="background:${NAVY}; padding:14px 18px 12px 18px; direction:rtl;">
  <table width="100%" cellspacing="0" cellpadding="0">
    <tr>
      <!-- Arabic info -->
      <td width="38%" style="vertical-align:middle; text-align:right;">
        ${lawyerAr
          ? `<div style="font-size:16px; font-weight:800; color:#ffffff; line-height:1.4;">الأستاذ ${esc(lawyerAr)}</div>
             <div style="font-size:11px; color:#a8c4e0; margin-top:3px;">${esc(barLineAr)}</div>
             ${phone ? `<div style="font-size:10.5px; color:#7fa8c8; margin-top:2px; direction:ltr; text-align:right;">${esc(phone)}</div>` : ''}`
          : `<div style="font-size:12px; color:#7fa8c8;">— يرجى ربط الترويسة —</div>`}
      </td>
      <!-- Icon center -->
      <td width="24%" style="text-align:center; vertical-align:middle;">
        <div style="filter:brightness(0) invert(1) opacity(0.9);">
          ${legalIconSvg(lawyerAr || 'محامي')}
        </div>
      </td>
      <!-- French info -->
      <td width="38%" style="vertical-align:middle; text-align:left; direction:ltr;">
        ${lawyerFr
          ? `<div style="font-size:16px; font-weight:800; color:#ffffff; line-height:1.4;">Maître ${esc(lawyerFr)}</div>
             <div style="font-size:11px; color:#a8c4e0; margin-top:3px;">${esc(barLineFr)}</div>
             ${phone ? `<div style="font-size:10.5px; color:#7fa8c8; margin-top:2px;">Tél : ${esc(phone)}</div>` : ''}`
          : `<div style="font-size:12px; color:#7fa8c8;">— En-tête non lié —</div>`}
      </td>
    </tr>
  </table>
</div>

<!-- ══════════════ ACCENT STRIPE ══════════════ -->
<div style="height:4px; background:linear-gradient(to left, ${ACCENT}, #c9a84c, ${ACCENT});"></div>

<!-- ══════════════ CONTENT ══════════════ -->
<div style="padding:10mm 14mm 0 14mm;">

<!-- Date + Reference row -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:10px;">
  <tr>
    <td style="text-align:right; font-size:12px; color:${MUTED}; direction:rtl;">
      <span style="font-weight:700; color:${DARK};">المرجع:</span>
      <span style="font-family:monospace; color:${ACCENT}; font-weight:700; margin-right:4px;">${esc(data.internalRef || '—')}</span>
    </td>
    <td style="text-align:left; font-size:12px; color:${MUTED}; direction:ltr;">
      ${arDate}
    </td>
  </tr>
</table>

<!-- ══════════════ TITLE BOX ══════════════ -->
<div style="background:${BG}; border:1.5px solid ${BORDER}; border-right:4px solid ${NAVY}; border-radius:6px; padding:14px 18px 12px 14px; margin-bottom:14px; direction:rtl;">
  <div style="font-size:11px; font-weight:700; color:${ACCENT}; letter-spacing:1px; margin-bottom:6px; text-transform:uppercase;">وثيقة قانونية رسمية</div>
  <div style="font-size:18px; font-weight:800; color:${NAVY}; line-height:1.6; text-align:center; margin-bottom:8px;">
    طلب رامٍ إلى ${esc(title.replace(/^طلب\s*/,''))}
  </div>
  <div style="border-top:1px solid ${BORDER}; padding-top:8px; margin-top:4px;">
    <table width="100%" cellspacing="0" cellpadding="0">
      <tr>
        <td style="font-size:12px; color:${MUTED}; text-align:right; direction:rtl; white-space:nowrap; padding-left:8px;">مرفوع إلى:</td>
        <td style="font-size:14px; font-weight:700; color:${DARK}; text-align:right; direction:rtl;">${esc(recipientFull)}</td>
      </tr>
    </table>
  </div>
</div>

<!-- ══════════════ INFO CARD + BODY LAYOUT ══════════════ -->
<table width="100%" cellspacing="0" cellpadding="0" style="margin-bottom:16px;">
  <tr>
    <!-- RIGHT: info card -->
    <td width="30%" style="vertical-align:top; padding-left:12px;">
      <div style="background:${NAVY}; border-radius:6px 6px 0 0; padding:6px 12px;">
        <span style="font-size:10px; font-weight:700; color:#a8c4e0; letter-spacing:0.5px;">بيانات الملف</span>
      </div>
      <div style="border:1.5px solid ${NAVY}; border-top:none; border-radius:0 0 6px 6px; overflow:hidden; direction:rtl;">
        ${[
          { label: 'نوع الملف', val: data.caseType || '—' },
          { label: 'عدد الملف', val: data.caseNumber || '—' },
          (data.requestType === 'execute_judgment' || data.requestType === 'copy_judgment' || data.requestType === 'notify_judgment')
            ? { label: 'حكم عدد', val: data.lastJudgmentNumber || '—' }
            : { label: 'الجلسة', val: nextSessionDate ? formatDateArLong(nextSessionDate) : '—' },
          ...(data.judge ? [{ label: 'القاضي', val: data.judge }] : []),
        ].map((r, i) => `
        <div style="display:flex; justify-content:space-between; align-items:center;
             background:${i % 2 === 0 ? WHITE : BG};
             padding:6px 10px; border-bottom:1px solid ${BORDER};">
          <span style="font-size:10.5px; font-weight:700; color:${ACCENT}; white-space:nowrap;">${r.label}</span>
          <span style="font-size:10.5px; color:${DARK}; text-align:right; margin-right:6px; font-weight:${r.label === 'عدد الملف' ? '700' : '400'};">${esc(r.val)}</span>
        </div>`).join('')}
      </div>
    </td>
    <!-- LEFT: body text -->
    <td width="70%" style="vertical-align:top; padding-top:2px;">
      <div style="font-size:15.5px; color:${DARK}; text-align:right; line-height:2.3; direction:rtl;">
        في إطار الدفاع عن حقوق ومصالح موكلي(تي) السيد(ة)
        <span style="font-weight:700;">${esc(data.clientName || '')}</span>${(data.clientName || '').includes('،') ? '، ومن معه،' : '،'}
        ضد
        <span style="font-weight:700;">${data.opponents?.length ? data.opponents.map((o: {name:string}) => esc(o.name)).join(' و') : '—'}</span>،
        في الملف
        <span style="font-weight:700;">${esc(data.caseType || '')}</span>
        عدد
        <span style="font-weight:700;">${esc(data.caseNumber || '')}</span>،
        المدرج بجلسة
        <span style="font-weight:700; color:${NAVY};">${esc(nextSessionDate ? formatDateArLong(nextSessionDate) : '—')}</span>؛
        <br/>
        التمس منكم — بكل احترام وتقدير — العمل على
        ${data.requestType === 'register_prosecution'
          ? `<span style="font-weight:700; color:${NAVY};">تسجيل نيابتنا في الملف، مع مهلة قصد الاطلاع وإعداد الدفاع.</span>`
          : `<span style="font-weight:700; color:${NAVY};">${esc(title.replace(/^طلب\s*/, ''))}</span>.`
        }
      </div>
      <div style="margin-top:18px; font-size:15.5px; color:${DARK}; text-align:right; line-height:2.3; direction:rtl;">
        في انتظار ذلك، تقبلوا — سيدي الرئيس — فائق التقدير والاحترام.
      </div>
    </td>
  </tr>
</table>

<!-- ══════════════ تحت سائر التحفظات ══════════════ -->
<div style="margin-top:10px; padding:8px 14px; background:${BG}; border-right:3px solid ${ACCENT}; border-radius:4px; direction:rtl;">
  <span style="font-size:12px; font-weight:700; color:${DARK};">تحت سائر التحفظات</span>
</div>

</div><!-- content -->
</div><!-- #doc -->

<!-- ══════════════ FIXED SECURITY FOOTER ══════════════ -->
<div id="security-footer">
  <div style="border:1.5px solid ${NAVY}; border-radius:8px; overflow:hidden; box-shadow:0 1px 6px rgba(26,58,92,0.12);">
    <!-- Top bar -->
    <table width="100%" cellspacing="0" cellpadding="0" style="background:${NAVY};">
      <tr>
        <td style="padding:4px 12px; text-align:right; direction:rtl;">
          <span style="color:#a8c4e0; font-size:7.5px; font-weight:700; letter-spacing:0.5px;">شريط التحقق الأمني</span>
        </td>
        <td style="padding:4px 12px; text-align:center;">
          <span style="color:#c9a84c; font-size:7px; font-weight:700;">✦ محاماة ذكية ✦</span>
        </td>
        <td style="padding:4px 12px; text-align:left; direction:ltr;">
          <span style="color:#7fa8c8; font-size:7px;">${esc(data.caseNumber || '')}</span>
        </td>
      </tr>
    </table>
    <!-- QR + seal row -->
    <table width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse; background:${WHITE};">
      <tr>
        <td width="80" style="text-align:center; padding:7px 10px; border-left:1px solid ${BORDER}; background:${BG}; vertical-align:middle;">
          <img src="${sealQrUrl}" width="56" height="56" alt="Seal QR" style="display:block; margin:0 auto;"/>
          <div style="font-size:6px; color:${MUTED}; margin-top:2px; font-weight:600;">رمز التوثيق</div>
        </td>
        <td style="text-align:center; padding:7px 12px; vertical-align:middle;">
          <div style="font-size:7px; color:${MUTED}; font-weight:700; direction:rtl; margin-bottom:2px;">ختم التحقق الرقمي</div>
          <div style="font-family:monospace; font-size:8px; color:${ACCENT}; word-break:break-all; text-align:center; padding:3px 6px; background:${BG}; border-radius:3px;">${seal}</div>
          <div style="font-size:6px; color:#b0bcc8; direction:rtl; margin-top:3px;">وثيقة صادرة إلكترونياً — محاماة ذكية</div>
        </td>
        <td width="80" style="text-align:center; padding:7px 10px; border-right:1px solid ${BORDER}; background:${BG}; vertical-align:middle;">
          <img src="${qrDataUrl}" width="56" height="56" alt="Verify QR" style="display:block; margin:0 auto;"/>
          <div style="font-size:6px; color:${MUTED}; margin-top:2px; font-weight:600;">رابط التحقق</div>
        </td>
      </tr>
    </table>
    ${address || email ? `
    <!-- Address bar -->
    <div style="background:${BG}; border-top:1px solid ${BORDER}; padding:5px 14px; text-align:center; direction:rtl;">
      ${address ? `<span style="font-size:11px; font-weight:700; color:${DARK};">📍 ${esc(address)}</span>` : ''}
      ${address && email ? `<span style="color:${ACCENT}; margin:0 10px; font-size:11px;">|</span>` : ''}
      ${email ? `<span style="font-size:11px; font-weight:700; color:${ACCENT};">✉ ${esc(email)}</span>` : ''}
    </div>` : ''}
  </div>
</div>

</body>
</html>`;
}
