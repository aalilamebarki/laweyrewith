/**
 * Unified formatting utilities for the entire project.
 * Arabic locale with Western (Latin) numerals.
 */

const LOCALE = 'ar-u-nu-latn';

/**
 * استخراج اللغة النشطة للواجهة (ar أو fr)
 */
const getActiveUiLang = (explicitLang?: 'ar' | 'fr'): 'ar' | 'fr' => {
  if (explicitLang === 'ar' || explicitLang === 'fr') return explicitLang;
  if (typeof document !== 'undefined' && document.documentElement.lang === 'fr') return 'fr';
  if (typeof localStorage !== 'undefined') {
    try {
      if (localStorage.getItem('app_lang') === 'fr') return 'fr';
    } catch {
      /* ignore */
    }
  }
  return 'ar';
};

/**
 * تحليل رقم الملف القضائي المكون من ثلاثة أجزاء إلى { numero, code, annee }
 * بغض النظر عن كونه مخزنا بصيغة "93/1402/2026" أو "2026/1402/93".
 */
const extractCaseParts = (
  raw: string
): { numero: string; code: string; annee: string } | null => {
  const parts = raw.trim().split('/');
  if (parts.length !== 3) return null;
  const trimmed = parts.map(p => p.trim());
  if (!trimmed.every(p => /^\d+$/.test(p))) return null;

  const isYear = (s: string) => {
    if (!/^\d{4}$/.test(s)) return false;
    const n = parseInt(s, 10);
    return n >= 1990 && n <= 2100;
  };

  if (isYear(trimmed[0]) && !isYear(trimmed[2])) {
    return { annee: trimmed[0], code: trimmed[1], numero: trimmed[2] };
  }
  if (isYear(trimmed[2])) {
    return { numero: trimmed[0], code: trimmed[1], annee: trimmed[2] };
  }
  return null;
};

/**
 * عرض رقم الملف بصريا حسب لغة الواجهة:
 * - في اللغة العربية (ar): "سنة/رمز/رقم" مثل "2026/1402/93" ليظهر بصريا من اليمين إلى اليسار (93 في اليمين، 1402 في الوسط، 2026 في اليسار).
 * - في اللغة الفرنسية (fr): "رقم/رمز/سنة" مثل "93/1402/2026".
 */
export const displayCaseNumber = (
  caseNumber: string | null | undefined,
  lang?: 'ar' | 'fr'
): string => {
  if (!caseNumber) return '—';
  const parsed = extractCaseParts(caseNumber);
  if (!parsed) return caseNumber;
  const activeLang = getActiveUiLang(lang);
  return activeLang === 'fr'
    ? `${parsed.numero}/${parsed.code}/${parsed.annee}`
    : `${parsed.annee}/${parsed.code}/${parsed.numero}`;
};

/**
 * توحيد صيغة رقم الملف للتخزين في قاعدة البيانات: "رقم/رمز/سنة" (مثال: "93/1402/2026").
 */
export const normalizeCaseNumberForStorage = (
  caseNumber: string | null | undefined
): string => {
  if (!caseNumber) return '';
  const parsed = extractCaseParts(caseNumber);
  if (!parsed) return caseNumber.trim();
  return `${parsed.numero}/${parsed.code}/${parsed.annee}`;
};

/**
 * تحويل أي رقم ملف قضائي مدمج داخل نص (مثل العنوان أو الإشعارات) ليظهر بالصيغة البصرية الموافقة للغة.
 */
export const formatCaseNumbersInText = (
  text: string | null | undefined,
  lang?: 'ar' | 'fr'
): string => {
  if (!text) return '';
  return text.replace(/\b(\d{1,6})\/(\d{4})\/(\d{1,6})\b/g, (match) => {
    const parsed = extractCaseParts(match);
    if (!parsed) return match;
    return displayCaseNumber(match, lang);
  });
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

/**
 * تنسيق تاريخ الجلسة القضائية:
 * في اللغة العربية (ar): اليوم ثم الشهر ثم السنة حصرا (اليوم ثم الشهر ثم السنة، وليس العكس)
 * - numeric: "02/12/2026"
 * - short: "2 ديسمبر 2026"
 * - full: "الأربعاء، 2 ديسمبر 2026"
 * في اللغة الفرنسية (fr):
 * - numeric: "02/12/2026"
 * - short: "2 décembre 2026"
 * - full: "mercredi 2 décembre 2026"
 */
export const formatSessionDate = (
  date: string | Date | null | undefined,
  lang?: 'ar' | 'fr',
  mode: 'numeric' | 'short' | 'full' = 'numeric'
): string => {
  if (!date) return '—';
  try {
    const rawStr = typeof date === 'string' ? date : '';
    const dateOnly = rawStr ? rawStr.split('T')[0] : '';
    let year: number;
    let month: number;
    let day: number;
    let d: Date;
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateOnly)) {
      const parts = dateOnly.split('-');
      year = parseInt(parts[0], 10);
      month = parseInt(parts[1], 10);
      day = parseInt(parts[2], 10);
      d = new Date(year, month - 1, day);
    } else {
      d = typeof date === 'string' ? new Date(date) : date;
      if (isNaN(d.getTime())) return '—';
      year = d.getFullYear();
      month = d.getMonth() + 1;
      day = d.getDate();
    }

    const activeLang = getActiveUiLang(lang);

    if (mode === 'numeric') {
      const dd = String(day).padStart(2, '0');
      const mm = String(month).padStart(2, '0');
      const yyyy = String(year);
      return `${dd}/${mm}/${yyyy}`;
    }

    if (activeLang === 'fr') {
      if (mode === 'full') {
        return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      }
      return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    }

    if (mode === 'full') {
      return d.toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    }
    return d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return '—';
  }
};

/** Get session status badge info */
export const getSessionStatus = (sessionDate: string): { label: string; type: 'today' | 'upcoming' | 'past' } => {
  const today = new Date().toISOString().split('T')[0];
  if (sessionDate === today) return { label: 'اليوم', type: 'today' };
  if (sessionDate > today) return { label: 'قادمة', type: 'upcoming' };
  return { label: 'منتهية', type: 'past' };
};

/** Format case number for display with LTR direction indicator */
export const formatCaseNumber = (caseNumber: string | null | undefined, lang?: 'ar' | 'fr'): string => {
  return displayCaseNumber(caseNumber, lang);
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
 * يكتشف جنس الاسم العربي بناء على نهايته، ويرجع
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

/**
 * إزالة التشكيل (الحركات والتنوين والشدة) من النصوص العربية
 * Strips Arabic diacritics / tashkeel from text
 */
export function removeArabicDiacritics(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/نِـبـراس/g, 'نبراس')
    .replace(/نِبْراس/g, 'نبراس')
    .replace(/نِبراس/g, 'نبراس')
    .replace(/نـبـراس/g, 'نبراس')
    .replace(/جارٍ/g, 'جاري')
    .replace(/مدعٍ/g, 'مدعي')
    .replace(/متبقٍ/g, 'متبقي')
    .replace(/منتهٍ/g, 'منتهي')
    .replace(/ماضٍ/g, 'ماضي')
    .replace(/بمحامٍ/g, 'بمحام')
    .replace(/محامٍ/g, 'محامي')
    .replace(/[\u064B-\u065F\u0670]/g, '');
}

export const stripTashkeel = removeArabicDiacritics;

/**
 * A DATE column as a local Date at midnight. The API may send "YYYY-MM-DD" or a full ISO
 * timestamp ("2026-12-20T00:00:00.000Z"); only the date part is used (same rule as formatSessionDate).
 * Returns an Invalid Date (never throws) when the value is empty or unreadable.
 */
export const toLocalDate = (value: string | Date | null | undefined): Date => {
  if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  return new Date(String(value || '').split('T')[0] + 'T00:00:00');
};
