/**
 * Unified formatting utilities for the entire project.
 * Arabic locale with Western (Latin) numerals.
 */

const LOCALE = 'ar-u-nu-latn';

/**
 * عرض رقم الملف بالصيغة الصحيحة: رقم الملف / الرمز / السنة
 * مثال: 764/2601/2026 (الرقم على اليمين، السنة على اليسار)
 *
 * التخزين قد يكون "764/2601/2026" أو "2026/2601/764".
 * الإخراج دائماً: رقم/رمز/سنة (رقم الملف أولاً).
 */
// يعرض رقم الملف دائماً بالترتيب: رقم/رمز/سنة (المعيار المغربي للمحاكم)
// مثال: 15/1201/2026 — الرقم على اليسار، السنة على اليمين عند القراءة LTR
export const displayCaseNumber = (caseNumber: string | null | undefined): string => {
  if (!caseNumber) return '—';
  const parts = caseNumber.trim().split('/');
  if (parts.length !== 3) return caseNumber;
  const trimmed = parts.map(p => p.trim());
  const allNumeric = trimmed.every(p => /^\d+$/.test(p));
  if (!allNumeric) return caseNumber;
  const yearIdx = trimmed.findIndex(p => /^\d{4}$/.test(p) && parseInt(p) >= 2000);
  if (yearIdx === -1) return caseNumber;
  // الإخراج المطلوب دائماً: رقم/رمز/سنة (رقم الملف أولاً)
  if (yearIdx === 0) {
    // مُخزَّن كـ سنة/رمز/رقم → اعكس للعرض
    return [...trimmed].reverse().join('/');
  }
  // مُخزَّن مسبقاً كـ رقم/رمز/سنة → أرجع كما هو
  return trimmed.join('/');
};

/** Format a date string or Date to Arabic weekday + date with Latin numerals */
export const formatDateArabic = (
  date: string | Date | null | undefined,
  options: Intl.DateTimeFormatOptions = { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }
): string => {
  if (!date) return '—';
  try {
    const d = typeof date === 'string' ? new Date(date.includes('T') ? date : date + 'T00:00:00') : date;
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString(LOCALE, options);
  } catch {
    return '—';
  }
};

/** Format date for full display (long weekday + full month) */
export const formatDateFull = (date: string | Date): string => {
  return formatDateArabic(date, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
};

/** Format date + time */
export const formatDateTime = (date: string | Date): string => {
  return formatDateArabic(date, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};

/** Format date short (no weekday) */
export const formatDateShort = (date: string | Date): string => {
  return formatDateArabic(date, { year: 'numeric', month: 'short', day: 'numeric' });
};

export const formatDateFr = (d: string | null | undefined): string => {
  if (!d) return '';
  try { return new Date(d).toLocaleDateString('fr-MA', { year: 'numeric', month: 'long', day: 'numeric' }); }
  catch { return d; }
};

/** Get session status badge info */
export const getSessionStatus = (sessionDate: string): { label: string; type: 'today' | 'upcoming' | 'past' } => {
  const today = new Date().toISOString().split('T')[0];
  if (sessionDate === today) return { label: 'اليوم', type: 'today' };
  if (sessionDate > today) return { label: 'قادمة', type: 'upcoming' };
  return { label: 'منتهية', type: 'past' };
};

/** Format case number for display with LTR direction indicator */
export const formatCaseNumber = (caseNumber: string | null | undefined): string => {
  return caseNumber || '—';
};

/**
 * Format a Moroccan phone number to international format (+212...).
 * Converts 06XXXXXXXX / 07XXXXXXXX → +2126XXXXXXXX / +2127XXXXXXXX
 * Handles spaces, dashes, and dots as separators.
 * If already in +212 format, normalizes it.
 */
export const formatPhoneMA = (phone: string): string => {
  // Strip all non-digit characters except leading +
  const cleaned = phone.replace(/[\s\-.()]/g, '');

  // Already international +212...
  if (/^\+212\d{9}$/.test(cleaned)) return cleaned;

  // 00212... format
  if (/^00212\d{9}$/.test(cleaned)) return '+' + cleaned.slice(2);

  // Local 0X format (06, 07, 05, etc.)
  if (/^0[5-7]\d{8}$/.test(cleaned)) return '+212' + cleaned.slice(1);

  // Return as-is if unrecognized
  return phone.trim();
};

/**
 * Strict E.164 normalization for Moroccan phones, used for duplicate detection.
 * Returns null when the value cannot be normalized to a valid +212 number.
 */
export const normalizeMoroccanPhone = (phone: string | null | undefined): string | null => {
  if (!phone) return null;
  const cleaned = phone.replace(/[\s\-.()]/g, '');
  if (/^\+212\d{9}$/.test(cleaned)) return cleaned;
  if (/^00212\d{9}$/.test(cleaned)) return '+' + cleaned.slice(2);
  if (/^0[5-7]\d{8}$/.test(cleaned)) return '+212' + cleaned.slice(1);
  if (/^212\d{9}$/.test(cleaned)) return '+' + cleaned;
  return null;
};

/**
 * Canonical form for a Moroccan CIN, used for duplicate detection.
 * - Strips whitespace, dashes, dots and similar separators
 * - Upper-cases the latin letter prefix
 * Returns null when nothing meaningful is left.
 */
export const normalizeCIN = (cin: string | null | undefined): string | null => {
  if (!cin) return null;
  const cleaned = String(cin).replace(/[\s\-._/\\]/g, '').toUpperCase();
  if (!cleaned) return null;
  return cleaned;
};

// ─── Currency / Amount formatters ────────────────────────────────────────────
// Two locales are used across the project:
//   LOCALE ('ar-u-nu-latn') → UI components  (commas, dot decimal: 11,396.00)
//   'fr-MA'                  → PDF / DOCX docs (spaces, comma decimal: 11 396,00)

/** UI number — Arabic locale, Latin numerals, no suffix. 8000 → "8,000" */
export const formatAmount = (n: number | string | null | undefined): string => {
  const num = typeof n === 'string' ? parseFloat(n) || 0 : Number(n) || 0;
  return num.toLocaleString(LOCALE);
};

/** UI number — 2 decimal places. 11396 → "11,396.00" */
export const formatAmountDecimal = (n: number | string | null | undefined): string => {
  const num = typeof n === 'string' ? parseFloat(n) || 0 : Number(n) || 0;
  return num.toLocaleString(LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

/** UI currency with "د.م" suffix. 8000 → "8,000 د.م" */
export const formatCurrency = (n: number | string): string =>
  formatAmount(n) + ' د.م';

/** UI currency with 2 decimals + "د.م". 11396 → "11,396.00 د.م" */
export const formatCurrencyDecimal = (n: number | string): string =>
  formatAmountDecimal(n) + ' د.م';

/** Document formatter (fr-MA): 2 decimal places. 11396 → "11 396,00" */
export const fmtMoney = (n: number | string | null | undefined): string => {
  const num = typeof n === 'string' ? parseFloat(n) || 0 : Number(n) || 0;
  return num.toLocaleString('fr-MA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const numberToArabicWords = (num: number): string => {
  if (num === 0) return 'صفر درهم';
  const ones = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة'];
  const teens = ['عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
  const hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
  const parts: string[] = [];
  const mil = Math.floor(num / 1000000), th = Math.floor((num % 1000000) / 1000), rem = Math.floor(num % 1000);
  if (mil > 0) { if (mil === 1) parts.push('مليون'); else if (mil === 2) parts.push('مليونان'); else parts.push(`${ones[mil]} ملايين`); }
  if (th > 0) {
    if (th === 1) parts.push('ألف'); else if (th === 2) parts.push('ألفان');
    else if (th >= 3 && th <= 10) parts.push(`${ones[th]} آلاف`);
    else {
      const tH = Math.floor(th / 100), tR = th % 100, tP: string[] = [];
      if (tH > 0) tP.push(hundreds[tH]);
      if (tR >= 10 && tR < 20) tP.push(teens[tR - 10]);
      else { const tO = tR % 10, tT = Math.floor(tR / 10); if (tO > 0) tP.push(ones[tO]); if (tT > 0) tP.push(tens[tT]); }
      parts.push(tP.join(' و') + ' ألف');
    }
  }
  if (rem > 0) {
    const rH = Math.floor(rem / 100), rR = rem % 100;
    if (rH > 0) parts.push(hundreds[rH]);
    if (rR >= 10 && rR < 20) parts.push(teens[rR - 10]);
    else {
      const rO = rR % 10, rT = Math.floor(rR / 10);
      if (rO > 0 && rT > 0) parts.push(`${ones[rO]} و${tens[rT]}`);
      else if (rO > 0) parts.push(ones[rO]);
      else if (rT > 0) parts.push(tens[rT]);
    }
  }
  return `فقط ${parts.join(' و')} درهم مغربي لا غير.`;
};

/**
 * يكتشف جنس الاسم العربي بناءً على نهايته، ويُرجع
 * "ومن معها" للأسماء الأنثوية أو "ومن معه" للأسماء المذكرة.
 *
 * مؤشرات الأنوثة في اللغة العربية:
 *  - التاء المربوطة (ة): عائشة، فاطمة، خديجة، زهرة
 *  - الألف المقصورة (ى): سلمى، ليلى، منى
 *  - المد المنتهي بهمزة (اء): أسماء، سماء، وفاء
 */
export function arabicAndThoseWith(name: string): string {
  if (!name || !name.trim()) return 'ومن معه';
  const clean = name.trim();
  const lastChar = clean[clean.length - 1];
  const lastTwo = clean.length >= 2 ? clean.slice(-2) : '';
  const isFeminine =
    lastChar === 'ة' ||
    lastChar === 'ى' ||
    lastTwo === 'اء';
  return isFeminine ? 'ومن معها' : 'ومن معه';
}
