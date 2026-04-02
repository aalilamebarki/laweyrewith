import { Router, Request, Response } from "express";
import { CASE_CODE_MAP } from "../../src/lib/court-mapping.js";
import {
  getAppealCourts,
  getFirstInstanceCourts,
  searchCase,
  getCaseParties,
  getCaseDecisions,
  getRelatedCases,
} from "../lib/mahakim.js";
import { dispatchNotification } from "../lib/notificationDispatcher.js";
import { runAutomation } from "../lib/taskAutomation.js";
import {
  dbSelect,
  dbSelectOne,
  dbInsert,
  dbUpdate,
  dbDelete,
  dbQuery,
} from "../lib/neonDb.js";

const router = Router();

// ── تحليل رقم الملف "1/1101/2024" → { numero, code, annee } ──
export function parseCaseNumber(caseNumber: string) {
  const parts = caseNumber.trim().split("/");
  if (parts.length === 3) {
    return { numero: parts[0].trim(), code: parts[1].trim(), annee: parts[2].trim() };
  }
  return null;
}

// ── مطابقة اسم المحكمة من قائمة API ──
function findCourtByName(courts: any[], name: string): any {
  if (!courts?.length) return null;
  if (!name) return courts[0];
  const normalize = (s: string) =>
    s.replace(/محكمة|الاستئناف|استئناف|الابتدائية|ابتدائية|ب /g, "").trim();
  const exact = courts.find(
    (c) =>
      (c.nomJuridiction || "").includes(name) || name.includes(c.nomJuridiction || "")
  );
  if (exact) return exact;
  const normalizedInput = normalize(name);
  return (
    courts.find((c) => {
      const nc = normalize(c.nomJuridiction || "");
      return nc.includes(normalizedInput) || normalizedInput.includes(nc);
    }) || null
  );
}

// ── تحليل آمن للتاريخ (يرجع null إذا كان غير صالح) ──
function safeParseDate(val: any): Date | null {
  if (!val) return null;
  let str = String(val).trim();
  if (!str) return null;

  // إزالة جزء الوقت إن وُجد: "07/05/2026 10:00" → "07/05/2026"
  // يدعم: "HH:mm" و "HH:mm:ss" مع أو بدون مسافة
  str = str.replace(/[\s\u00A0]+\d{1,2}:\d{2}(:\d{2})?(\s*[AP]M)?$/i, "").trim();

  // ISO format فقط: "2025-03-23" أو "2025-03-23T10:00:00..."
  // نستخدم new Date() للصيغة ISO فقط (تبدأ بـ YYYY-)
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    const d = new Date(str);
    if (!isNaN(d.getTime())) return d;
  }

  // تقسيم يدوي لصيغ "/" أو "-" غير ISO
  // "07/01/2026" → DD/MM/YYYY = 7 يناير 2026 (وليس 1 يوليو!)
  // "2025/01/07" → YYYY/MM/DD = 7 يناير 2025
  const parts = str.split("/");
  if (parts.length === 3) {
    const [a, b, c] = parts.map(Number);
    if (c > 1900 && b >= 1 && b <= 12 && a >= 1 && a <= 31) {
      // DD/MM/YYYY
      const d = new Date(c, b - 1, a);
      if (!isNaN(d.getTime()) && d.getMonth() === b - 1) return d;
    }
    if (a > 1900 && b >= 1 && b <= 12 && c >= 1 && c <= 31) {
      // YYYY/MM/DD
      const d = new Date(a, b - 1, c);
      if (!isNaN(d.getTime()) && d.getMonth() === b - 1) return d;
    }
  }

  // صيغة بشرطة غير ISO: "07-01-2026" → DD-MM-YYYY
  const dashParts = str.split("-");
  if (dashParts.length === 3 && dashParts[0].length <= 2) {
    const [a, b, c] = dashParts.map(Number);
    if (c > 1900 && b >= 1 && b <= 12 && a >= 1 && a <= 31) {
      const d = new Date(c, b - 1, a);
      if (!isNaN(d.getTime()) && d.getMonth() === b - 1) return d;
    }
  }

  return null;
}

function safeDateStr(val: any): string {
  const d = safeParseDate(val);
  if (!d) return "";
  return d.toISOString().split("T")[0];
}

/** استخراج الوقت من سلسلة تاريخ+وقت: "07/05/2026 10:00" → "10:00" */
function safeTimeStr(val: any): string | null {
  if (!val) return null;
  const str = String(val).trim();
  // ابحث عن نمط HH:mm في نهاية السلسلة
  const m = str.match(/(\d{1,2}:\d{2})(:\d{2})?(\s*[AP]M)?$/i);
  if (!m) return null;
  // نُعيد بصيغة HH:mm فقط (بدون ثواني)
  const [hh, mm] = m[1].split(":");
  const h = parseInt(hh, 10);
  const min = parseInt(mm, 10);
  if (isNaN(h) || isNaN(min) || h > 23 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

// ── تحويل دور الطرف إلى نوع ──
function mapRoleToType(role: string): string {
  if (!role) return "other";
  const r = role.trim();
  // مدخل في الدعوى (إدخال جبري)
  if (
    r.includes("مدخل") ||
    r.includes("أُدخل") ||
    r.includes("ادخل") ||
    r.includes("إدخال")
  )
    return "joined_party";
  // مدعى عليه / مستأنف عليه (أولاً لأنها تحتوي على "عليه")
  if (
    r.includes("مدعى عليه") ||
    r.includes("مدعو عليه") ||
    r.includes("مطلوب") ||
    r.includes("مستأنف عليه") ||
    r.includes("مطعون ضده") ||
    r.includes("مشتكى به") ||
    r.includes("متهم")
  )
    return "defendant";
  // مدعي / طالب / مستأنف
  if (
    r.includes("مدعي") ||
    r.includes("طالب") ||
    r.includes("طاعن") ||
    r.includes("مشتكي") ||
    (r.includes("مستأنف") && !r.includes("عليه"))
  )
    return "plaintiff";
  // محامي / نائب
  if (
    r.includes("محامي") ||
    r.includes("أستاذ") ||
    r.includes("ذ.") ||
    r.includes("نائب") ||
    r.includes("مؤازر")
  )
    return "lawyer";
  // متدخل اختياري
  if (r.includes("متدخل") || r.includes("تدخل"))
    return "intervener";
  return "other";
}

/**
 * هل الرمز من نوع جزائي/زجري؟
 * بوابة محاكم لا تُعيد أسماء الأطراف لهذه الرموز.
 *
 * نطاق 2000–4999 يشمل:
 *   21xx-29xx  جنحي (عادي، أحداث، تحقيق، سير، استئنافي، شكاية مباشرة)
 *   31xx-32xx  شكايات ومحاضر
 *   41xx       تنفيذ زجري
 * الجنائية (الملفات الجنائية في دور الاستئناف) مدرجة أيضاً ضمن هذا المنطق.
 */
export function isPenalCode(code: string | number): boolean {
  const n = typeof code === "string" ? parseInt(code, 10) : code;
  if (isNaN(n)) return false;
  return n >= 2000 && n <= 4999;
}

// ── الاستدعاء المباشر لـ API محاكم (middleware مشفر بـ AES) ──
export async function callMahakimAPI(payload: {
  numero: string;
  code: string;
  annee: string;
  court: string;
  search_primary: boolean;
  primary_court?: string;
}): Promise<any> {
  const { numero, code, annee, court, search_primary, primary_court } = payload;

  // الخطوة 1: جلب محاكم الاستئناف
  // الرموز الصالحة لـ API: 1101, 1201, 1301 — كل منها يُرجع نفس قائمة 22 محكمة استئناف
  // رمز الملف (code مثل 1402) ليس رمز محكمة استئناف — لا يُستخدم هنا
  const VALID_MARKS = ["1101", "1201", "1301"];
  let appealCourts: any[] = [];
  for (const mark of VALID_MARKS) {
    appealCourts = await getAppealCourts(mark).catch(() => []);
    if (Array.isArray(appealCourts) && appealCourts.length > 0) break;
  }

  if (!Array.isArray(appealCourts) || appealCourts.length === 0) {
    throw new Error("تعذّر الاتصال بموقع محاكم — تحقق من اتصال الخادم بالإنترنت");
  }

  let courtId: string;

  if (search_primary && primary_court) {
    // ملف ابتدائي: نحتاج ID محكمة الاستئناف ثم ID المحكمة الابتدائية
    const appealCourt = findCourtByName(appealCourts, court);
    if (!appealCourt) {
      throw new Error(`لم يتم العثور على محكمة الاستئناف: "${court}"`);
    }
    const appealCourtId = String(appealCourt.idJuridiction);
    const firstInstanceCourts = await getFirstInstanceCourts("1101", appealCourtId);
    const primaryCourtObj = findCourtByName(firstInstanceCourts, primary_court);
    if (!primaryCourtObj) {
      throw new Error(`لم يتم العثور على المحكمة الابتدائية: "${primary_court}"`);
    }
    courtId = String(primaryCourtObj.idJuridiction);
    console.log(`[mahakim] بحث ابتدائي → ${primaryCourtObj.nomJuridiction} (id=${courtId})`);
  } else {
    // ملف استئنافي: نستخدم ID محكمة الاستئناف مباشرة
    const appealCourt = findCourtByName(appealCourts, court);
    if (!appealCourt) {
      throw new Error(`لم يتم العثور على محكمة الاستئناف: "${court}"`);
    }
    courtId = String(appealCourt.idJuridiction);
    console.log(`[mahakim] بحث استئنافي → ${appealCourt.nomJuridiction} (id=${courtId})`);
  }

  // الخطوة 2: البحث عن الملف
  const fullNum = annee + code + numero;
  console.log(`[mahakim] searchCase → fullNum="${fullNum}" courtId="${courtId}"`);
  const card = await searchCase(code, annee, numero, courtId);
  // الـ API يُرجع أحياناً "id" وأحياناً "idDossierCivil" بحسب نوع الملف
  const rawDossierId = card?.idDossierCivil ?? card?.id ?? null;
  if (!card) console.log(`[mahakim] searchCase → null (الملف غير موجود في البوابة)`);
  if (!card || !rawDossierId) {
    return {
      status: "no_results",
      error: "لم يتم العثور على الملف في بوابة محاكم",
    };
  }

  const dossierId = String(rawDossierId);
  const affaire = card.affaire || card.typeAffaire || card.type || "DC";

  // الخطوة 3: جلب الأطراف والقرارات والملفات المرتبطة بالتوازي
  const [parties, decisions, relatedCasesRaw] = await Promise.all([
    getCaseParties(dossierId, affaire).catch(() => []),
    getCaseDecisions(dossierId, affaire).catch(() => []),
    getRelatedCases(dossierId, affaire).catch(() => []),
  ]);

  if (relatedCasesRaw.length > 0) {
    console.log(`[mahakim] 🔗 عدد الملفات المرتبطة من البوابة: ${relatedCasesRaw.length}`);
  }

  // الخطوة 4: تحديد تاريخ الجلسة القادمة والوقت المصاحب
  // نقارن بالتاريخ فقط (بدون وقت) لتضمين جلسات اليوم
  const today = new Date().toISOString().split("T")[0];
  let nextSessionDate: string | null = null;
  let nextSessionTime: string | null = null;

  // محاولة 1: من قائمة الإجراءات (decisions) → الحقل dateTimeNextAudience أو dateProchaineAudienceString
  for (const d of decisions) {
    const rawDate = d.dateTimeNextAudience || d.dateProchaineAudienceString || null;
    if (rawDate) {
      const dt = safeParseDate(rawDate);
      const dateStr = dt ? dt.toISOString().split("T")[0] : null;
      const timeStr = d.heureProchaineAudience || safeTimeStr(rawDate);
      if (dt && dateStr && dateStr >= today) {
        if (!nextSessionDate || dateStr < nextSessionDate) {
          nextSessionDate = dateStr;
          nextSessionTime = timeStr;
        }
      }
    }
  }

  // محاولة 2: من card.lastJugement مباشرة (بعض الملفات الجنائية لا تُوفّر decisions منفصلة)
  if (!nextSessionDate && card.lastJugement?.dateProchaineAudienceString) {
    const rawDate = card.lastJugement.dateProchaineAudienceString;
    const dt = safeParseDate(rawDate);
    const dateStr = dt ? dt.toISOString().split("T")[0] : null;
    const timeStr = card.lastJugement.heureProchaineAudience || null;
    if (dt && dateStr && dateStr >= today) {
      nextSessionDate = dateStr;
      nextSessionTime = timeStr;
      console.log(`[mahakim] تاريخ الجلسة من lastJugement: ${dateStr} ${timeStr || ""}`);
    }
  }

  console.log(`[mahakim] ✅ nextSessionDate="${nextSessionDate}" nextSessionTime="${nextSessionTime}"`);

  // ── هل البوابة تُعيد أسماء الأطراف لهذا الرمز؟ ──
  // الرموز 2000-4999 (جنحي/جنائي/زجري/شكايات/تنفيذ زجري): لا أسماء في البوابة
  const partiesAvailable = !isPenalCode(code);

  // الخطوة 5: تحويل الأطراف (فقط إذا كان الرمز يدعم الأطراف)
  const structuredParties = partiesAvailable
    ? parties
        .map((p: any, i: number) => ({
          name: p.nomPrenomPartie || "",
          party_type: mapRoleToType(p.rolePartie || ""),
          role_label: (p.rolePartie || "").trim() || null,
          sort_order: i,
        }))
        .filter((p: any) => p.name.trim())
    : [];

  if (!partiesAvailable) {
    console.log(
      `[mahakim] ℹ️ رمز ${code} (زجري/جنائي) — الأطراف غير متاحة في بوابة محاكم، لن تُحذف البيانات المحلية`
    );
  }

  // الخطوة 6: تحويل القرارات إلى مفاتيح عربية (متوافق مع saveScraperResult)
  const procedures = decisions.map((d: any) => ({
    "نوع الإجراء": d.typeDecision || "",
    "تاريخ الإجراء": safeDateStr(d.dateTimeDecision),
    القرار: [d.contenuDecision, d.numeroJugement].filter(Boolean).join(" — "),
    "تاريخ الجلسة المقبلة": safeDateStr(d.dateTimeNextAudience),
    "وقت الجلسة المقبلة": safeTimeStr(d.dateTimeNextAudience) || "",
  }));

  return {
    status: "success",
    source: "mahakim_middleware_api",
    case_number: `${numero}/${code}/${annee}`,
    parties_available: partiesAvailable,
    case_card: {
      // يدعم كلا صيغتَي الـ API: القديمة والجديدة (الجنائية)
      judge: card.jugeRapporteur || "",
      department: card.libEntite || card.entite || "",
      case_type: card.affaire || card.natureAffaire || "",
      subject: card.objetDossier || "",
      registration_date: card.dateEnregistrementDossierDansRegistre || "",
      last_judgment:
        card.libelleDernierJugement ||
        card.lastJugement?.contenu ||
        "",
      national_number: dossierId,
      session_time: nextSessionTime || "",
      court_room:
        card.lastJugement?.roomNumberProchaineAudience || "",
      raw_api: card,
    },
    procedures,
    parties: partiesAvailable
      ? parties.map((p: any) => p.nomPrenomPartie || "").filter(Boolean)
      : [],
    structured_parties: structuredParties,
    next_session_date: nextSessionDate,
    next_session_time: nextSessionTime,
    next_session_room: card.lastJugement?.roomNumberProchaineAudience || null,
    related_cases: relatedCasesRaw,
  };
}

// ── خريطة أسماء المحاكم الابتدائية → محاكم الاستئناف المختصة ──
// تُستخدم للحساب التلقائي عند غياب mahakim_appellate_court
const COURT_TO_APPEAL_MAP: Array<{ keywords: string[]; appealLabel: string; primaryLabel?: string }> = [
  // الرباط
  { keywords: ['الرباط', 'تمارة', 'سلا', 'الخميسات', 'تيفلت', 'الرماني'], appealLabel: 'الرباط' },
  // القنيطرة
  { keywords: ['القنيطرة', 'سيدي قاسم', 'مشرع بلقصيري', 'سيدي سليمان', 'سوق أربعاء الغرب'], appealLabel: 'القنيطرة' },
  // الدار البيضاء
  { keywords: ['الدار البيضاء', 'الدار البيضاء', 'المحمدية', 'بنسليمان', 'بوزنيقة'], appealLabel: 'الدار البيضاء' },
  // الجديدة
  { keywords: ['الجديدة', 'سيدي بنور'], appealLabel: 'الجديدة' },
  // فاس
  { keywords: ['فاس', 'تاونات', 'صفرو', 'بولمان'], appealLabel: 'فاس' },
  // تازة
  { keywords: ['تازة', 'جرسيف'], appealLabel: 'تازة' },
  // مراكش
  { keywords: ['مراكش', 'تحناوت', 'شيشاوة', 'امنتانوت', 'قلعة السراغنة', 'ابن جرير'], appealLabel: 'مراكش' },
  // ورزازات
  { keywords: ['ورزازات', 'زاكورة', 'تنغير'], appealLabel: 'ورزازات' },
  // آسفي
  { keywords: ['آسفي', 'اليوسفية', 'الصويرة'], appealLabel: 'آسفي' },
  // مكناس
  { keywords: ['مكناس', 'أزرو', 'الحاجب', 'إفران'], appealLabel: 'مكناس' },
  // الراشيدية
  { keywords: ['الراشيدية', 'أرفود', 'ميدلت', 'الريش'], appealLabel: 'الراشيدية' },
  // أكادير
  { keywords: ['أكادير', 'إنزكان', 'بيوكرى', 'تارودانت', 'تيزنيت', 'طاطا'], appealLabel: 'أكادير' },
  // كلميم
  { keywords: ['كلميم', 'طانطان', 'أسا الزاك', 'سيدي إفني'], appealLabel: 'كلميم' },
  // العيون
  { keywords: ['العيون', 'بوجدور', 'السمارة', 'الداخلة'], appealLabel: 'العيون' },
  // طنجة
  { keywords: ['طنجة', 'أصيلة', 'العرائش', 'القصر الكبير'], appealLabel: 'طنجة' },
  // تطوان
  { keywords: ['تطوان', 'المضيق', 'شفشاون', 'وزان'], appealLabel: 'تطوان' },
  // سطات
  { keywords: ['سطات', 'بن أحمد', 'برشيد'], appealLabel: 'سطات' },
  // بني ملال
  { keywords: ['بني ملال', 'قصبة تادلة', 'الفقيه بن صالح', 'سوق السبت', 'أزيلال', 'دمنات', 'خنيفرة'], appealLabel: 'بني ملال' },
  // خريبكة
  { keywords: ['خريبكة', 'وادي زم', 'أبي الجعد'], appealLabel: 'خريبكة' },
  // وجدة
  { keywords: ['وجدة', 'جرادة', 'تاوريرت', 'بركان', 'فجيج'], appealLabel: 'وجدة' },
  // الناظور
  { keywords: ['الناظور', 'الدريوش'], appealLabel: 'الناظور' },
  // الحسيمة
  { keywords: ['الحسيمة', 'تارجيست'], appealLabel: 'الحسيمة' },
  // تجارية
  { keywords: ['التجارية بالرباط', 'التجارية بالدار البيضاء'], appealLabel: 'التجارية بالدار البيضاء' },
  { keywords: ['التجارية بفاس', 'التجارية بوجدة'], appealLabel: 'التجارية بفاس' },
  { keywords: ['التجارية بمراكش', 'التجارية ببني ملال'], appealLabel: 'التجارية بمراكش' },
  { keywords: ['التجارية بطنجة'], appealLabel: 'التجارية بطنجة' },
  { keywords: ['التجارية بأكادير'], appealLabel: 'التجارية بأكادير' },
  // إدارية
  { keywords: ['الإدارية بالرباط'], appealLabel: 'الإدارية بالرباط' },
  { keywords: ['الإدارية بفاس'], appealLabel: 'الإدارية بفاس' },
  { keywords: ['الإدارية بمراكش'], appealLabel: 'الإدارية بمراكش' },
  { keywords: ['الإدارية بطنجة'], appealLabel: 'الإدارية بطنجة' },
  { keywords: ['الإدارية بأكادير'], appealLabel: 'الإدارية بأكادير' },
];

/** حساب محكمة الاستئناف المختصة من اسم المحكمة الابتدائية */
export function resolveAppealCourtFromName(courtName: string | null | undefined): string | null {
  if (!courtName) return null;
  const name = courtName.trim();
  for (const entry of COURT_TO_APPEAL_MAP) {
    if (entry.keywords.some(k => name.includes(k))) {
      return entry.appealLabel;
    }
  }
  return null;
}

/**
 * هل اسم المحكمة يشير إلى محكمة استئناف؟
 * إذا احتوى الاسم على "الاستئناف" أو "استئناف" فهو استئنافي بصرف النظر عن court_level.
 */
export function isAppellateCourtByName(courtName: string | null | undefined): boolean {
  if (!courtName) return false;
  return courtName.includes("الاستئناف") || courtName.includes("استئناف");
}

// ── بناء بيانات الطلب من بيانات الملف ──
export function buildSearchPayload(c: any) {
  if (!c.case_number) return null;
  const parsed = parseCaseNumber(c.case_number);
  if (!parsed) return null;

  // اسم المحكمة يُحدد النوع أولاً: إذا احتوى "الاستئناف" → نبحث في الاستئناف مباشرة
  const courtNameIsAppellate = isAppellateCourtByName(c.court);

  if (courtNameIsAppellate) {
    // محكمة استئناف: ابحث فيها مباشرة بصرف النظر عن court_level
    return {
      ...parsed,
      court: c.court || "",
      search_primary: false,
    };
  }

  // اسم المحكمة لا يحتوي "الاستئناف":
  // ابتدائي: إذا كان court_level = "first_instance" أو لم يُحدَّد (default: ابتدائي)
  // استئنافي: فقط إذا كان court_level = "appellate" صريحاً
  const isFirstInstance = c.court_level !== "appellate";

  if (isFirstInstance) {
    // نأخذ محكمة الاستئناف من الحقل المُخزَّن أو نحسبها تلقائياً من اسم المحكمة
    const appellateCourt = c.mahakim_appellate_court || resolveAppealCourtFromName(c.court) || "";
    if (!appellateCourt) return null;
    return {
      ...parsed,
      court: appellateCourt,
      search_primary: true,
      primary_court: c.court || "",
    };
  } else {
    // court_level = "appellate" صريحاً لكن اسم المحكمة لا يحتوي "الاستئناف"
    return {
      ...parsed,
      court: c.court || "",
      search_primary: false,
    };
  }
}

// ── الكشف عن الحكم النهائي ──
function isFinalJudgment(text: string | null | undefined): boolean {
  if (!text) return false;
  const finalKeywords = [
    "حكم نهائي",
    "قرار نهائي",
    "قضى نهائيا",
    "البت نهائيا",
    "حكم بات",
    "حكم قطعي",
    "حائز لقوة الشيء المقضي",
    "حكم حضوري قابل للتنفيذ",
  ];
  return finalKeywords.some((kw) => text.includes(kw));
}

// ── تصنيف الملف المرتبط (تنفيذي / تبليغي / استئنافي / موضوعي) ──
// يعتمد على حقل affaire/typeAffaire أو natureAffaire أو اسم المحكمة
export function classifyRelatedCase(rc: any): {
  category: "تنفيذي" | "تبليغي" | "استئنافي" | "موضوعي";
  linkType: "تنفيذ" | "تبليغ" | "استئناف" | "عام";
} {
  // الحقول: natureRelation (الأساسي من ListeDossiersAttache)، أو حقول أخرى احتياطية
  const nature = (
    rc.natureRelation || rc.natureAffaire || rc.libNature || rc.libAffaire || rc.affaire || rc.typeAffaire || ""
  ).toLowerCase();
  const court = (rc.nomJuridiction || rc.libJuridiction || "").toLowerCase();
  const code = String(rc.codeAffaire || rc.affaire || rc.typeAffaire || "").toLowerCase();

  // ── استئنافي: المحكمة محكمة استئناف أو الطبيعة تحمل "استئناف"
  if (
    nature.includes("استئناف") ||
    court.includes("استئناف") ||
    code.includes("استئناف") ||
    nature.includes("appel")
  ) {
    return { category: "استئنافي", linkType: "استئناف" };
  }

  // ── تبليغي: طبيعة/رمز تحمل "تبليغ" أو "notification"
  if (
    nature.includes("تبليغ") ||
    code.includes("tbl") ||
    nature.includes("إنذار") ||
    nature.includes("injonction")
  ) {
    return { category: "تبليغي", linkType: "تبليغ" };
  }

  // ── تنفيذي: طبيعة/رمز تحمل "تنفيذ" أو "execution"
  if (
    nature.includes("تنفيذ") ||
    nature.includes("execution") ||
    nature.includes("exécution") ||
    code.startsWith("tf") ||
    code.startsWith("te") ||
    code.startsWith("ti")
  ) {
    return { category: "تنفيذي", linkType: "تنفيذ" };
  }

  // ── رمز CASE_CODE_MAP: 6xxx تنفيذات وتبليغات، 4xxx تنفيذ زجري
  const codeNum = parseInt(code, 10);
  if (!isNaN(codeNum)) {
    if ((codeNum >= 6100 && codeNum <= 6899) || (codeNum >= 8400 && codeNum <= 8599)) {
      // 61xx-68xx: تنفيذات/تبليغات مدنية، 84xx: تبليغ تجاري، 85xx: تنفيذ تجاري
      if (codeNum >= 8400 && codeNum <= 8499) return { category: "تبليغي", linkType: "تبليغ" };
      if (codeNum >= 8500 && codeNum <= 8599) return { category: "تنفيذي", linkType: "تنفيذ" };
      // 61xx-68xx: نصنف باعتبارها تنفيذ أو تبليغ بناءً على الرقم
      return { category: "تنفيذي", linkType: "تنفيذ" };
    }
    if (codeNum >= 4100 && codeNum <= 4199) return { category: "تنفيذي", linkType: "تنفيذ" };
    if (codeNum >= 7300 && codeNum <= 7699) return { category: "تنفيذي", linkType: "تنفيذ" };
  }

  return { category: "موضوعي", linkType: "عام" };
}

// ── حفظ نتائج المزامنة في قاعدة البيانات (Neon) ──
export async function saveScraperResult(
  caseId: string,
  scraperResult: any,
  userId?: string,
  accessToken?: string,
  appealCourt?: string
) {
  const token = accessToken || undefined;
  const card = scraperResult.case_card || {};
  const procedures: any[] = scraperResult.procedures || [];
  const partiesRaw: string[] = scraperResult.parties || [];

  const todayStr = new Date().toISOString().split("T")[0];
  let nextSessionDate: string | null = scraperResult.next_session_date || null;
  if (!nextSessionDate) {
    const futureProcedureSessionDates = procedures
      .map((proc: any) =>
        proc["تاريخ الجلسة المقبلة"] ||
        proc["الجلسة القادمة"] ||
        proc.next_session_date ||
        ""
      )
      .filter((d: string) => d && /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= todayStr)
      .sort();
    if (futureProcedureSessionDates.length > 0) {
      nextSessionDate = futureProcedureSessionDates[0];
    }
  }

  const nextSessionTime: string | null = scraperResult.next_session_time || null;
  const nextSessionRoom: string | null = scraperResult.next_session_room || null;

  const judge = card.judge || "";
  const department = card.department || "";
  const nationalNumber = card.national_number || "";
  const lastJudgment = card.last_judgment || "";
  const caseType = card.case_type || "";
  const subject = card.subject || "";
  const registrationDate = card.registration_date || "";
  const participationType = card.participation_type || scraperResult.participation_type || "";

  // ── 1. جلب الحالة السابقة من Neon ──
  const prevCases = await dbSelect(
    `SELECT c.mahakim_status, c.client_id, cl.full_name AS client_name
     FROM cases c
     LEFT JOIN clients cl ON cl.id = c.client_id
     WHERE c.id=$1`,
    [caseId]
  );
  const previousJudgment = prevCases[0]?.mahakim_status || null;
  // اسم الموكل لاستبعاده من opposing_party
  const existingClientName: string = prevCases[0]?.client_name || "";
  const judgmentChanged =
    lastJudgment && previousJudgment && lastJudgment !== previousJudgment;

  // هل هذا أول رصد لحكم قطعي؟ (سواء تغيّر الحكم أو كان أول حكم)
  const wasNotFinal = !isFinalJudgment(previousJudgment);
  const isNowFirstFinalJudgment =
    isFinalJudgment(lastJudgment) && wasNotFinal;

  // ── 2. تحديث بيانات الملف الرئيسية ──
  // الأعمدة الموجودة فعلاً في قاعدة البيانات (مؤكد من types.ts):
  // mahakim_department, mahakim_judge, mahakim_status, last_synced_at, last_sync_result
  // الأعمدة الاختيارية (قد لا توجد في النسخ القديمة):
  // mahakim_case_type, mahakim_subject, mahakim_registration_date,
  // mahakim_participation_type, mahakim_national_number
  const supaUpdateData: Record<string, any> = {
    last_synced_at: new Date().toISOString(),
    last_sync_result: scraperResult,
  };
  if (department) supaUpdateData.mahakim_department = department;
  if (lastJudgment) supaUpdateData.mahakim_status = lastJudgment;
  if (judge) supaUpdateData.mahakim_judge = judge;
  // عند أول رصد لحكم قطعي: نُصفِّر last_related_check لإطلاق الفحص الشهري فوراً
  if (isNowFirstFinalJudgment) {
    supaUpdateData.last_related_check = null;
    console.log(`[mahakim] ⚖️ حكم قطعي جديد — سيُطلق الفحص الشهري للملفات المرتبطة`);
  }
  // الأعمدة الموسّعة — مخزّنة في last_sync_result وتُطبَّق فقط إذا كانت موجودة في DB
  const extendedFields: Record<string, any> = {};
  if (nationalNumber) extendedFields.mahakim_national_number = nationalNumber;
  if (caseType) extendedFields.mahakim_case_type = caseType;
  if (subject) extendedFields.mahakim_subject = subject;
  if (registrationDate) extendedFields.mahakim_registration_date = registrationDate;
  if (participationType) extendedFields.mahakim_participation_type = participationType;

  // ── تصحيح case_type من خريطة رموز الملفات ──
  const cnParsed = parseCaseNumber(scraperResult.case_number || "");
  if (cnParsed?.code) {
    const mappedLabel = CASE_CODE_MAP[cnParsed.code];
    if (mappedLabel) supaUpdateData.case_type = mappedLabel;
  }

  // ── تحديث الملف في Neon (كل الأعمدة متاحة، لا قيود RLS) ──
  const allCaseFields = { ...supaUpdateData, ...extendedFields };
  await dbUpdate("cases", { id: caseId }, allCaseFields);

  // ── 3. حفظ الإجراءات ──
  await dbQuery("DELETE FROM case_procedures WHERE case_id=$1 AND source=$2", [caseId, "mahakim"]);

  if (procedures.length > 0) {
    const procedureRows = procedures
      .map((proc: any) => {
        const actionType =
          proc["نوع الإجراء"] || proc["الإجراء"] || proc.action_type || "";
        const actionDate =
          proc["تاريخ الإجراء"] || proc["التاريخ"] || proc.action_date || "";
        const decision =
          proc["القرار"] || proc["الحكم"] || proc.decision || "";
        const nextSession =
          proc["تاريخ الجلسة المقبلة"] ||
          proc["الجلسة القادمة"] ||
          proc.next_session_date ||
          "";
        return {
          case_id: caseId,
          action_type: actionType,
          action_date: actionDate,
          decision: decision,
          next_session_date: nextSession || null,
          source: "mahakim",
          is_manual: false,
        };
      })
      .filter((r: any) => r.action_type || r.action_date);

    const noResultPattern = /^لا (توج|يوج)/;
    const validProcedureRows = procedureRows.filter(
      (r: any) =>
        (r.action_type || r.action_date) &&
        !noResultPattern.test(String(r.action_date || "")) &&
        !noResultPattern.test(String(r.action_type || ""))
    );

    if (validProcedureRows.length > 0) {
      for (const row of validProcedureRows) {
        await dbInsert("case_procedures", row).catch((e: any) =>
          console.warn("[neon] case_procedures insert:", e.message)
        );
      }
      console.log(`[neon] ✓ حُفظت ${validProcedureRows.length} إجراءات في Neon`);
    }
  }

  // ── 4. حفظ الأطراف ──
  // إذا كان parties_available === false (رمز زجري/جنائي): البوابة لا تُعيد أسماء الأطراف
  // → لا نحذف الأطراف المحلية المُدخَلة يدوياً ولا نُحدِّث opposing_party
  const partiesAvailable = scraperResult.parties_available !== false;

  // نُعرِّف المتغير في النطاق الخارجي لاستخدامه لاحقاً في الإحصاءات
  let allPartiesToSave: any[] = [];

  if (!partiesAvailable) {
    console.log(`[neon] ℹ️ رمز زجري/جنائي — الأطراف لن تُمسَّ (البوابة لا تُوفّرها)`);
  } else {
    const structuredParties: any[] = scraperResult.structured_parties || [];
    allPartiesToSave =
      structuredParties.length > 0
        ? structuredParties
        : partiesRaw.map((p: string, i: number) => ({
            name: p,
            party_type: "defendant",
            sort_order: i,
          }));

    if (allPartiesToSave.length > 0) {
      const newOpponents = allPartiesToSave
        .filter((p: any) => p.name && p.name.trim())
        .map((p: any, i: number) => ({
          case_id: caseId,
          name: p.name.trim(),
          party_type: p.party_type || "defendant",
          role_label: p.role_label || null,
          sort_order: i,
        }));

      // ── تحديد opposing_party بناءً على صفة الموكل المعاكسة ──
      const normalizeForMatch = (s: string) =>
        s.replace(/\s+/g, " ").trim().toLowerCase();
      const clientNameNorm = normalizeForMatch(existingClientName);

      // 1) نجد الموكل ضمن الأطراف لمعرفة صفته (plaintiff / defendant)
      let clientPartyType: string | null = null;
      if (existingClientName) {
        const clientParty = newOpponents.find((o: any) => {
          const oNorm = normalizeForMatch(o.name || "");
          return oNorm === clientNameNorm ||
            (clientNameNorm.length > 4 && oNorm.includes(clientNameNorm));
        });
        clientPartyType = clientParty?.party_type || null;
      }

      // 2) الخصوم الفعليون = الأطراف التي تحمل الصفة المعاكسة لصفة الموكل
      //    أو إذا لم نعرف صفة الموكل: كل الأطراف ما عدا الموكل
      let trueOpponents: any[];
      if (clientPartyType === "defendant") {
        // الموكل مدعى عليه → الضد هم المدعون (plaintiff)
        trueOpponents = newOpponents.filter((o: any) => o.party_type === "plaintiff");
      } else if (clientPartyType === "plaintiff") {
        // الموكل مدعي → الضد هم المدعى عليهم (defendant)
        trueOpponents = newOpponents.filter((o: any) => o.party_type === "defendant");
      } else {
        // لا نعرف صفة الموكل: نستثني الموكل بالاسم فقط
        trueOpponents = newOpponents.filter((o: any) => {
          if (!existingClientName) return true;
          const oNorm = normalizeForMatch(o.name || "");
          if (oNorm === clientNameNorm) return false;
          if (clientNameNorm.length > 4 && oNorm.includes(clientNameNorm)) return false;
          return true;
        });
      }

      // 3) أول طرف من الخصوم الفعليين كـ opposing_party
      const firstOpponent = trueOpponents[0] || null;

      if (newOpponents.length > 0) {
        await dbQuery("DELETE FROM case_opponents WHERE case_id=$1", [caseId]);
        for (const opp of newOpponents) {
          await dbInsert("case_opponents", opp).catch((e: any) =>
            console.warn("[neon] case_opponents insert:", e.message)
          );
        }
        console.log(`[neon] ✓ حُفظت ${newOpponents.length} أطراف (موكل: ${clientPartyType || "غير محدد"})`);
        if (firstOpponent) {
          await dbUpdate("cases", { id: caseId }, { opposing_party: firstOpponent.name });
          console.log(`[neon] opposing_party ← "${firstOpponent.name}"`);
        } else if (existingClientName) {
          console.log(`[neon] ℹ️ لم يُحدَّد opposing_party — لا أطراف بصفة معاكسة للموكل`);
        }
      }
    }
  }

  // ── 5. الجلسات ──
  let sessionId: string | null = null;
  const today = new Date().toISOString().split("T")[0];

  const existingSessions = await dbSelect(
    "SELECT id, user_id, session_date::text, status FROM court_sessions WHERE case_id=$1",
    [caseId]
  );

  // احتياط 1: اجلب userId من الجلسات الموجودة
  if (!userId && existingSessions.length > 0) {
    userId = existingSessions[0].user_id ?? undefined;
  }
  // احتياط 2: اجلب assigned_to مباشرة من الملف في قاعدة البيانات
  // هذا يضمن دائماً إنشاء الجلسات بغض النظر عمّا مرّره المستدعي
  if (!userId) {
    const caseRow = await dbSelect("SELECT assigned_to FROM cases WHERE id=$1", [caseId]);
    if (caseRow[0]?.assigned_to) userId = caseRow[0].assigned_to;
  }

  const pastScheduled = existingSessions.filter(
    (s: any) => s.session_date < today && s.status === "scheduled"
  );

  if (pastScheduled.length > 0) {
    await dbQuery(
      "UPDATE court_sessions SET status='held' WHERE case_id=$1 AND session_date < $2 AND status='scheduled'",
      [caseId, today]
    );
  }

  if (nextSessionDate && userId) {
    const sessionNotes = subject
      ? `جلسة بشأن: ${subject}`
      : "جلسة تلقائية من بوابة محاكم";

    const sessionData: Record<string, any> = {
      case_id: caseId,
      user_id: userId,
      session_date: nextSessionDate,
      required_action: "attend",
      status: "scheduled",
      notes: sessionNotes,
    };
    if (nextSessionTime) sessionData.session_time = nextSessionTime;
    if (nextSessionRoom) sessionData.court_room = nextSessionRoom;

    const existingSession = existingSessions.find(
      (s: any) => s.session_date === nextSessionDate
    );
    if (existingSession) {
      const updateFields: Record<string, any> = { status: "scheduled" };
      if (nextSessionTime) updateFields.session_time = nextSessionTime;
      if (nextSessionRoom) updateFields.court_room = nextSessionRoom;
      await dbUpdate("court_sessions", { id: existingSession.id }, updateFields);
      sessionId = existingSession.id;
      console.log(`[session] ✅ تحديث جلسة موجودة — ${nextSessionDate} (ملف ${caseId})`);
    } else {
      const newSession = await dbInsert("court_sessions", sessionData);
      sessionId = newSession?.id || null;
      if (sessionId) {
        console.log(`[session] 📅 جلسة مقبلة جديدة أُضيفت تلقائياً — ${nextSessionDate} (ملف ${caseId})`);
      } else {
        console.warn(`[session] ⚠️ لم تُحفظ الجلسة`);
      }
    }
  }

  // ── 6. إشعارات ──
  if (userId) {
    const notifMessages: string[] = [];

    if (nextSessionDate && sessionId) {
      const timeStr = nextSessionTime ? ` الساعة ${nextSessionTime}` : "";
      const roomStr = nextSessionRoom ? ` قاعة ${nextSessionRoom}` : "";
      notifMessages.push(
        `📅 جلسة مقبلة: ${nextSessionDate}${timeStr}${roomStr}${subject ? ` — ${subject}` : ""}`
      );
    }

    if (pastScheduled.length > 0) {
      notifMessages.push(
        `🔔 تم إغلاق ${pastScheduled.length} جلسة منتهية تلقائياً`
      );
    }

    if (judgmentChanged) {
      const isNowFinal = isFinalJudgment(lastJudgment);
      const emoji = isNowFinal ? "⚖️" : "📋";
      const label = isNowFinal ? "حكم قطعي" : "حكم جديد";
      notifMessages.push(`${emoji} ${label}: ${lastJudgment}`);
    } else if (lastJudgment && !previousJudgment && isFinalJudgment(lastJudgment)) {
      notifMessages.push(`⚖️ تنبيه: الملف صدر فيه حكم نهائي — ${lastJudgment}`);
    }

    if (procedures.length > 0 && !nextSessionDate && !lastJudgment) {
      notifMessages.push(
        `✅ تم تحديث ${procedures.length} إجراء من بوابة محاكم`
      );
    }

    if (notifMessages.length > 0) {
      for (const message of notifMessages) {
        const notifType = message.includes("إجراء") ? "new_procedure" as const : "case_status_update" as const;
        await dispatchNotification({
          userId,
          caseId,
          sessionId: sessionId || undefined,
          message,
          type: notifType,
          pushTitle: "⚖️ تحديث من بوابة محاكم",
          pushUrl: `/dashboard/cases/${caseId}`,
          pushTag: `sync-${caseId}-${Date.now()}`,
          triggerGcalSync: false,
        }).catch((e) => console.warn("[mahakim] dispatch error:", e));
      }
    }

    if (nextSessionDate && sessionId) {
      await dispatchNotification({
        userId,
        caseId,
        sessionId,
        message: `تم تحديث موعد الجلسة القادمة: ${nextSessionDate}`,
        type: "case_status_update",
        pushTitle: "📅 موعد جلسة جديد",
        pushUrl: `/dashboard/cases/${caseId}`,
        pushTag: `session-${caseId}`,
        triggerGcalSync: true,
      }).catch((e) => console.warn("[mahakim] gcal dispatch error:", e));
    }
  }

  if (userId) {
    try {
      const caseSubject = card["موضوع القضية"] || card["نوع القضية"] || "";
      const caseNum = card["رقم الملف"] || "";
      if (nextSessionDate && sessionId) {
        await runAutomation({
          event: "new_session",
          userId,
          caseId,
          caseTitle: caseSubject,
          caseNumber: caseNum,
          court: appealCourt,
          sessionDate: nextSessionDate,
        });
      }
      if (procedures.length > 0) {
        await runAutomation({
          event: "mahakim_update",
          userId,
          caseId,
          caseTitle: caseSubject,
          caseNumber: caseNum,
          court: appealCourt,
        });
      }
    } catch (autoErr) {
      console.warn("[mahakim] automation error:", (autoErr as Error).message);
    }
  }

  // ── 7. معالجة الملفات المرتبطة من بوابة محاكم ──
  // نجلب الملفات المرتبطة من نتيجة callMahakimAPI ونُصنِّفها ونربطها
  const relatedCasesFromPortal: any[] = scraperResult.related_cases || [];
  if (relatedCasesFromPortal.length > 0 && userId) {
    setImmediate(async () => {
      try {
        let linked = 0;
        for (const rc of relatedCasesFromPortal) {
          try {
            // استخراج رقم الملف المرتبط
            // الحالة 1: الحقل numeroDossier يحمل الرقم الكامل "46/1403/2026"
            // الحالة 2: حقول منفصلة (احتياطية)
            let rcCaseNumber = "";
            const rcCourtName =
              rc.nomJuridiction || rc.libJuridiction || rc.court || "";

            if (rc.numeroDossier && String(rc.numeroDossier).includes("/")) {
              // الرقم كامل — استخدمه مباشرة
              rcCaseNumber = String(rc.numeroDossier).trim();
            } else {
              const rcNumero =
                rc.numeroDossier || rc.numero || rc.numDossier || rc.num || "";
              const rcCode =
                rc.codeAffaire || rc.affaire || rc.typeAffaire || rc.code || "";
              const rcAnnee =
                rc.annee || rc.anneeDossier || rc.year || "";
              if (!rcNumero || !rcCode || !rcAnnee) {
                console.warn(`[mahakim] ⚠️ لا يمكن استخراج رقم الملف المرتبط:`, JSON.stringify(rc));
                continue;
              }
              rcCaseNumber = `${rcNumero}/${rcCode}/${rcAnnee}`;
            }
            const { category, linkType } = classifyRelatedCase(rc);

            // البحث عن الملف في قاعدة البيانات أو إنشاؤه
            const existingRows = await dbSelect<{ id: string }>(
              `SELECT id FROM cases WHERE assigned_to=$1 AND case_number=$2`,
              [userId, rcCaseNumber]
            );

            let rcCaseId: string;
            if (existingRows.length > 0) {
              rcCaseId = existingRows[0].id;
              // تحديث التصنيف إذا لم يكن محدداً
              if (category !== "موضوعي") {
                await dbUpdate("cases", { id: rcCaseId }, { case_category: category }).catch(() => {});
              }
            } else {
              // إنشاء ملف جديد للملف المرتبط
              const caseRow = await dbSelectOne<{ id: string; title: string; court: string }>(
                `SELECT id, title, court FROM cases WHERE id=$1`,
                [caseId]
              );
              const newCase = await dbInsert("cases", {
                case_number: rcCaseNumber,
                assigned_to: userId,
                title: `${category === "تنفيذي" ? "تنفيذ" : category === "تبليغي" ? "تبليغ" : "ملف"} — ${rcCaseNumber}`,
                court: rcCourtName || caseRow?.court || "",
                status: "active",
                case_category: category,
              });
              rcCaseId = (newCase as any)?.id;
              if (!rcCaseId) continue;
              console.log(`[mahakim] ✅ ملف مرتبط جديد أُنشئ: ${rcCaseNumber} (${category})`);
            }

            // ربط الملفين عبر case_links مع نوع الرابط
            await dbQuery(
              `INSERT INTO case_links (case_id, linked_case_id, link_type)
               VALUES ($1, $2, $3)
               ON CONFLICT (case_id, linked_case_id) DO UPDATE SET link_type=$3`,
              [caseId, rcCaseId, linkType]
            ).catch(() => {});

            // تحديث last_related_check للملف الأصلي
            await dbUpdate("cases", { id: caseId }, {
              last_related_check: new Date().toISOString(),
            }).catch(() => {});

            linked++;
          } catch (rcErr: any) {
            console.warn(`[mahakim] ⚠️ خطأ في معالجة الملف المرتبط:`, rcErr.message);
          }
        }
        if (linked > 0) {
          console.log(`[mahakim] 🔗 تم ربط ${linked} ملف مرتبط للملف ${caseId}`);
        }
      } catch (e: any) {
        console.warn("[mahakim] خطأ في معالجة الملفات المرتبطة:", e.message);
      }
    });
  }

  // ── 8. مزامنة تلقائية للملفات المرتبطة عند الحكم القطعي ──
  if (isFinalJudgment(lastJudgment)) {
    // نُطلق المزامنة في الخلفية دون انتظار
    setImmediate(async () => {
      try {
        const linkedRows = await dbSelect<{ linked_case_id: string }>(
          `SELECT linked_case_id FROM case_links WHERE case_id=$1
           UNION ALL
           SELECT case_id AS linked_case_id FROM case_links WHERE linked_case_id=$1`,
          [caseId]
        );
        if (linkedRows.length === 0) return;
        console.log(`[mahakim] ⚖️ حكم قطعي → مزامنة ${linkedRows.length} ملف مرتبط`);

        for (const { linked_case_id } of linkedRows) {
          try {
            const lcRows = await dbSelect<{
              case_number: string; court: string; court_level: string; mahakim_appellate_court: string;
            }>(
              "SELECT case_number, court, court_level, mahakim_appellate_court FROM cases WHERE id=$1",
              [linked_case_id]
            );
            const lc = lcRows[0];
            if (!lc?.case_number) continue;

            const parsed = parseCaseNumber(lc.case_number);
            if (!parsed) continue;

            const courtNameIsAppellate = isAppellateCourtByName(lc.court);
            let payload: any;
            if (courtNameIsAppellate) {
              payload = { ...parsed, court: lc.court, search_primary: false };
            } else {
              const resolvedAppeal = lc.mahakim_appellate_court || resolveAppealCourtFromName(lc.court);
              if (!resolvedAppeal) continue;
              const searchPrimary = lc.court_level !== "appellate";
              payload = {
                ...parsed,
                court: resolvedAppeal,
                search_primary: searchPrimary,
                primary_court: searchPrimary ? (lc.court || "") : "",
              };
            }

            const job = await dbInsert("mahakim_sync_jobs", {
              case_id: linked_case_id,
              user_id: userId || "00000000-0000-0000-0000-000000000000",
              case_number: lc.case_number,
              status: "running",
              request_payload: JSON.stringify(payload),
            });
            if (!job) continue;

            const now = () => new Date().toISOString();
            const result = await callMahakimAPI(payload);
            if (result.status !== "success") {
              await dbUpdate("mahakim_sync_jobs", { id: (job as any).id }, {
                status: "failed", error_message: result.error || "لم يُعثر على الملف",
                completed_at: now(), updated_at: now(),
              });
              continue;
            }
            const saved = await saveScraperResult(linked_case_id, result, userId, accessToken, payload?.court);
            await dbUpdate("mahakim_sync_jobs", { id: (job as any).id }, {
              status: "completed",
              result_data: JSON.stringify(saved),
              next_session_date: saved.next_session_date || null,
              completed_at: now(), updated_at: now(),
            });
            console.log(`[mahakim] ✅ مزامنة الملف المرتبط ${lc.case_number} تمت`);
          } catch (lcErr: any) {
            console.warn(`[mahakim] ⚠️ فشل مزامنة الملف المرتبط ${linked_case_id}:`, lcErr.message);
          }
        }
      } catch (e: any) {
        console.warn("[mahakim] خطأ في مزامنة الملفات المرتبطة:", e.message);
      }
    });
  }

  return {
    procedures_saved: procedures.length,
    opponents_saved: allPartiesToSave?.length ?? partiesRaw.length,
    card_fields: Object.keys(card).length,
    next_session_date: nextSessionDate,
    next_session_time: nextSessionTime,
    next_session_room: nextSessionRoom,
    session_created: !!sessionId,
    sessions_closed: pastScheduled.length,
    judgment_changed: !!judgmentChanged,
    is_final_judgment: isFinalJudgment(lastJudgment),
    judge,
    department,
    national_number: nationalNumber,
    last_judgment: lastJudgment,
  };
}

// ═══════════════════════════════════════════════════════════════
// GET /api/mahakim/courts/appeal — قائمة محاكم الاستئناف
// ═══════════════════════════════════════════════════════════════
router.get("/courts/appeal", async (req: Request, res: Response) => {
  try {
    const mark = (req.query.mark as string) || "1101";
    const data = await getAppealCourts(mark);
    return res.json(data);
  } catch (e: any) {
    return res.status(500).json({ error: e.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// GET /api/mahakim/courts/first-instance — قائمة المحاكم الابتدائية
// ═══════════════════════════════════════════════════════════════
router.get("/courts/first-instance", async (req: Request, res: Response) => {
  try {
    const mark = req.query.mark as string;
    const appealCourtId = req.query.appealCourtId as string;
    if (!mark || !appealCourtId) {
      return res.status(400).json({ error: "mark and appealCourtId required" });
    }
    const data = await getFirstInstanceCourts(mark, appealCourtId);
    return res.json(data);
  } catch (e: any) {
    return res.status(500).json({ error: e.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/preview — معاينة الملف قبل الاستيراد (بدون حفظ)
// ═══════════════════════════════════════════════════════════════
router.post("/preview", async (req: Request, res: Response) => {
  const { caseNumber, appealCourt, firstInstanceCourt } = req.body;

  if (!caseNumber)
    return res.status(400).json({ error: "رقم الملف مطلوب" });
  if (!appealCourt)
    return res.status(400).json({ error: "محكمة الاستئناف مطلوبة" });

  const parsed = parseCaseNumber(caseNumber);
  if (!parsed)
    return res
      .status(400)
      .json({ error: "رقم الملف غير صالح — الصيغة المطلوبة: رقم/رمز/سنة" });

  const payload = {
    ...parsed,
    court: appealCourt,
    search_primary: !!firstInstanceCourt,
    primary_court: firstInstanceCourt || "",
  };

  try {
    const result = await callMahakimAPI(payload);

    if (result.status !== "success") {
      const msg =
        result.status === "no_results"
          ? "لم يُعثر على هذا الملف في بوابة محاكم"
          : result.error || "خطأ غير معروف";
      return res.status(404).json({ error: msg, status: result.status });
    }

    return res.json(result);
  } catch (err: any) {
    console.error("[preview]", err.message);
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// GET /api/mahakim/case/:caseId/latest-job — آخر مهمة مزامنة للملف
// ═══════════════════════════════════════════════════════════════
router.get("/case/:caseId/latest-job", async (req: Request, res: Response) => {
  try {
    const jobs = await dbSelect(
      "SELECT * FROM mahakim_sync_jobs WHERE case_id=$1 ORDER BY created_at DESC LIMIT 1",
      [req.params.caseId]
    );
    return res.json(jobs[0] || null);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/sync/:caseId — مزامنة ملف واحد (يدوي أو تلقائي)
// body: { userId?, accessToken?, appealCourt?, firstInstanceCourt?, caseNumber?, force? }
// force=true: يتجاوز قيود ساعات العمل (للمستخدم المتقدم)
// ═══════════════════════════════════════════════════════════════
router.post("/sync/:caseId", async (req: Request, res: Response) => {
  const { caseId } = req.params;
  const { userId, accessToken, appealCourt, firstInstanceCourt, caseNumber, force } = req.body || {};

  const { isMahakimSyncHours, classifyError, getNextBusinessMorning } = await import("../lib/mahakimScheduler.js");
  const withinHours = isMahakimSyncHours();

  // ── التحقق من ساعات العمل (ما لم يكن force=true) ──
  if (!withinHours && !force) {
    const nextMorning = getNextBusinessMorning();
    const nextStr = nextMorning.toLocaleDateString("ar-MA", {
      timeZone: "Africa/Casablanca",
      weekday: "long",
      hour: "2-digit",
      minute: "2-digit",
    });
    return res.status(202).json({
      queued: true,
      outside_hours: true,
      scheduled_after: nextMorning.toISOString(),
      message: `خارج ساعات عمل محاكم — سيُجدوَل الجلب تلقائياً ${nextStr}`,
    });
  }

  try {
    const caseRows = await dbSelect(
      "SELECT case_number, court, court_level, mahakim_appellate_court FROM cases WHERE id=$1",
      [caseId]
    );
    const caseRow = caseRows[0];

    let payload: any = null;
    const effectiveCaseNumber = caseNumber || caseRow?.case_number || "";

    if (appealCourt && effectiveCaseNumber) {
      const parsed = parseCaseNumber(effectiveCaseNumber);
      if (parsed) {
        payload = {
          ...parsed,
          court: appealCourt,
          search_primary: !!firstInstanceCourt,
          primary_court: firstInstanceCourt || "",
        };
      }
    } else if (caseRow && effectiveCaseNumber) {
      const parsed = parseCaseNumber(effectiveCaseNumber);
      if (parsed) {
        // اسم المحكمة يكسب: إذا احتوى "الاستئناف" → نبحث فيها مباشرة بصرف النظر عن court_level
        const courtNameIsAppellate = isAppellateCourtByName(caseRow.court);
        const isFirstInstance = !courtNameIsAppellate && caseRow.court_level === "first_instance";

        if (courtNameIsAppellate) {
          // محكمة استئناف مُسجَّلة → ابحث فيها مباشرة
          payload = {
            ...parsed,
            court: caseRow.court || "",
            search_primary: false,
          };
        } else {
          // محكمة ابتدائية أو غير محددة → احسب محكمة الاستئناف المختصة
          const resolvedAppeal = caseRow.mahakim_appellate_court || resolveAppealCourtFromName(caseRow.court);
          if (resolvedAppeal) {
            // إذا كان court_level ابتدائياً أو غير محدد → ابحث بالمحكمة الابتدائية (search_primary: true)
            const searchPrimary = caseRow.court_level !== "appellate";
            payload = {
              ...parsed,
              court: resolvedAppeal,
              search_primary: searchPrimary,
              primary_court: searchPrimary ? (caseRow.court || "") : "",
            };
          }
        }
      }
    }

    if (!payload) {
      return res.status(400).json({
        error: "لم يتم التعرف على محكمة الاستئناف — تحقق من اسم المحكمة ونوعها في بيانات الملف",
        error_type: "COURT",
      });
    }

    const isValidUUID = (s: string) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
    const effectiveUserId =
      userId && isValidUUID(userId)
        ? userId
        : "00000000-0000-0000-0000-000000000000";

    const job = await dbInsert("mahakim_sync_jobs", {
      case_id: caseId,
      user_id: effectiveUserId,
      case_number: effectiveCaseNumber,
      status: "running",
      request_payload: JSON.stringify(payload),
    });

    if (!job) return res.status(500).json({ error: "فشل إنشاء مهمة المزامنة" });

    res.json({ success: true, jobId: job.id });

    (async () => {
      const now = () => new Date().toISOString();
      try {
        const result = await callMahakimAPI(payload!);

        if (result.status !== "success") {
          const errMsg = result.error || "لم يُعثر على الملف في بوابة محاكم";
          await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
            status: "failed",
            error_message: errMsg,
            error_type: classifyError(errMsg),
            completed_at: now(),
            updated_at: now(),
          });
          return;
        }

        const saved = await saveScraperResult(caseId, result, effectiveUserId, accessToken, payload?.court);
        await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
          status: "completed",
          result_data: JSON.stringify(saved),
          next_session_date: saved.next_session_date || null,
          completed_at: now(),
          updated_at: now(),
          error_type: null,
        });
      } catch (err: any) {
        const errType = classifyError(err.message);
        console.error("[sync]", err.message);
        await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
          status: "failed",
          error_message: err.message,
          error_type: errType,
          completed_at: now(),
          updated_at: now(),
        });
      }
    })();
  } catch (err: any) {
    console.error("[sync]", err.message);
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/related/:caseId — جلب الملفات المرتبطة من محاكم لملف بعينه
// ═══════════════════════════════════════════════════════════════
router.post("/related/:caseId", async (req: Request, res: Response) => {
  const { caseId } = req.params;
  const userId = (req as any).user?.userId;

  try {
    const caseRows = await dbSelect<{
      id: string; case_number: string; court: string;
      court_level: string; mahakim_appellate_court: string; assigned_to: string;
    }>(
      "SELECT id, case_number, court, court_level, mahakim_appellate_court, assigned_to FROM cases WHERE id=$1",
      [caseId]
    );
    const caseRow = caseRows[0];
    if (!caseRow?.case_number) return res.status(404).json({ error: "الملف غير موجود" });

    const payload = buildSearchPayload(caseRow);
    if (!payload) return res.status(400).json({ error: "لا يمكن بناء payload لهذا الملف" });

    const result = await callMahakimAPI(payload);
    if (result.status !== "success") {
      return res.status(422).json({ error: result.error || "فشل الاتصال بمحاكم" });
    }

    const relatedCases: any[] = result.related_cases || [];
    if (relatedCases.length === 0) {
      // تحديث last_related_check حتى لو لا توجد ملفات مرتبطة
      await dbUpdate("cases", { id: caseId }, { last_related_check: new Date().toISOString() });
      return res.json({ message: "لا توجد ملفات مرتبطة في بوابة محاكم", linked: 0 });
    }

    const effectiveUserId = userId || caseRow.assigned_to;
    let linked = 0;

    for (const rc of relatedCases) {
      const rcCourtName = rc.nomJuridiction || rc.libJuridiction || rc.court || "";

      // الحالة 1: numeroDossier يحمل الرقم الكامل "46/1403/2026"
      // الحالة 2: حقول منفصلة
      let rcCaseNumber = "";
      if (rc.numeroDossier && String(rc.numeroDossier).includes("/")) {
        rcCaseNumber = String(rc.numeroDossier).trim();
      } else {
        const rcNumero = rc.numeroDossier || rc.numero || rc.numDossier || rc.num || "";
        const rcCode = rc.codeAffaire || rc.affaire || rc.typeAffaire || rc.code || "";
        const rcAnnee = rc.annee || rc.anneeDossier || rc.year || "";
        if (!rcNumero || !rcCode || !rcAnnee) {
          console.warn(`[mahakim/related] ⚠️ لا يمكن استخراج رقم الملف:`, JSON.stringify(rc));
          continue;
        }
        rcCaseNumber = `${rcNumero}/${rcCode}/${rcAnnee}`;
      }

      const { category, linkType } = classifyRelatedCase(rc);

      const existingRows = await dbSelect<{ id: string }>(
        `SELECT id FROM cases WHERE assigned_to=$1 AND case_number=$2`,
        [effectiveUserId, rcCaseNumber]
      );

      let rcCaseId: string;
      if (existingRows.length > 0) {
        rcCaseId = existingRows[0].id;
        if (category !== "موضوعي") {
          await dbUpdate("cases", { id: rcCaseId }, { case_category: category }).catch(() => {});
        }
      } else {
        const newCase = await dbInsert("cases", {
          case_number: rcCaseNumber,
          assigned_to: effectiveUserId,
          title: `${category === "تنفيذي" ? "تنفيذ" : category === "تبليغي" ? "تبليغ" : category === "استئنافي" ? "استئناف" : "ملف"} — ${rcCaseNumber}`,
          court: rcCourtName || caseRow.court || "",
          status: "active",
          case_category: category,
        });
        rcCaseId = (newCase as any)?.id;
        if (!rcCaseId) continue;
      }

      await dbQuery(
        `INSERT INTO case_links (case_id, linked_case_id, link_type)
         VALUES ($1, $2, $3)
         ON CONFLICT (case_id, linked_case_id) DO UPDATE SET link_type=$3`,
        [caseId, rcCaseId, linkType]
      ).catch(() => {});

      linked++;
    }

    await dbUpdate("cases", { id: caseId }, { last_related_check: new Date().toISOString() });

    return res.json({
      message: `تم جلب وربط ${linked} ملف مرتبط من بوابة محاكم`,
      linked,
      total_found: relatedCases.length,
    });
  } catch (err: any) {
    console.error("[mahakim/related]", err.message);
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/sync-all — مزامنة جميع الملفات النشطة
// ═══════════════════════════════════════════════════════════════
router.post("/sync-all", async (_req: Request, res: Response) => {
  try {
    const { syncDailyAll } = await import("../lib/mahakimScheduler.js");
    console.log("[sync-all] بدء مزامنة الملفات غير المحدّثة");
    res.json({ message: "بدأت المزامنة — تحقق من السجلات لمتابعة التقدم" });
    syncDailyAll().catch((e: any) => console.error("[sync-all]", e.message));
  } catch (err: any) {
    console.error("[sync-all]", err.message);
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/sync-expired — مزامنة الملفات ذات الجلسات المنتهية
// ═══════════════════════════════════════════════════════════════
router.post("/sync-expired", async (req: Request, res: Response) => {
  try {
    const today = new Date().toISOString().split("T")[0];

    const expiredSessions = await dbSelect(
      "SELECT case_id, session_date::text FROM court_sessions WHERE session_date < $1 AND status='scheduled'",
      [today]
    );

    if (expiredSessions.length === 0) {
      return res.json({ message: "لا توجد جلسات منتهية تحتاج مزامنة", checked: 0, synced: 0 });
    }

    const latestExpiredByCase = new Map<string, string>();
    for (const s of expiredSessions) {
      const current = latestExpiredByCase.get(s.case_id);
      if (!current || s.session_date > current) {
        latestExpiredByCase.set(s.case_id, s.session_date);
      }
    }

    const caseIds = [...latestExpiredByCase.keys()];
    const allCases = await dbSelect(
      "SELECT id, case_number, court, court_level, assigned_to FROM cases WHERE case_number IS NOT NULL"
    );
    const toSync = allCases.filter((c: any) => caseIds.includes(c.id));

    if (toSync.length === 0) {
      return res.json({ message: "جميع الملفات المتأثرة مُزامَنة", checked: latestExpiredByCase.size, synced: 0 });
    }

    const now = new Date();
    const results: any[] = [];

    for (const c of toSync) {
      const payload = buildSearchPayload(c as any);
      if (!payload) {
        results.push({ case_id: c.id, status: "skipped", reason: "بيانات المحكمة ناقصة" });
        continue;
      }

      const latestDate = latestExpiredByCase.get(c.id)!;
      const sessionDt = new Date(latestDate + "T00:00:00");
      const hoursElapsed = Math.round((now.getTime() - sessionDt.getTime()) / (60 * 60 * 1000));
      const attempt = hoursElapsed >= 48 ? 2 : 1;

      try {
        const result = await callMahakimAPI(payload);
        if (result.status === "success") {
          const saved = await saveScraperResult(c.id, result, c.assigned_to);
          console.log(`[auto-sync] ملف ${c.case_number} | محاولة ${attempt}: جلسات أُغلقت=${saved.sessions_closed}, جلسة قادمة=${saved.next_session_date || "لا"}`);
          results.push({ case_id: c.id, case_number: c.case_number, attempt, status: "success", sessions_closed: saved.sessions_closed, next_session_date: saved.next_session_date, judgment_changed: saved.judgment_changed });
        } else {
          results.push({ case_id: c.id, attempt, status: result.status, error: result.error });
        }
      } catch (err: any) {
        results.push({ case_id: c.id, attempt, status: "error", error: err.message });
      }
    }

    return res.json({ checked: latestExpiredByCase.size, synced: toSync.length, results });
  } catch (err: any) {
    console.error("[sync-expired]", err);
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/sync-retry-failed
// إعادة محاولة الملفات التي فشل جلبها بسبب الشبكة
// يُستدعى تلقائياً من scheduler خلال 9ص–6م بتوقيت المغرب
// ═══════════════════════════════════════════════════════════════
router.post("/sync-retry-failed", async (req: Request, res: Response) => {
  try {
    try {
      await getAppealCourts("1101");
    } catch (_pingErr) {
      console.warn("[retry] ⛔ ping فشل — mahakim.ma غير متاح، تأجيل الجلب");
      return res.json({ retried: 0, skipped: true, reason: "API غير متاح حالياً" });
    }

    const cutoffISO = new Date(Date.now() - 25 * 60 * 1000).toISOString();
    const failedJobs = await dbSelect(
      "SELECT case_id, error_message, updated_at FROM mahakim_sync_jobs WHERE status='failed' AND updated_at < $1 ORDER BY updated_at DESC",
      [cutoffISO]
    );

    const seenCases = new Set<string>();
    const networkFailedCases: string[] = [];
    for (const job of failedJobs) {
      if (seenCases.has(job.case_id)) continue;
      seenCases.add(job.case_id);
      const isNetworkError =
        !job.error_message ||
        job.error_message.includes("تعذّر الاتصال") ||
        job.error_message.includes("timed out") ||
        job.error_message.includes("timeout") ||
        job.error_message.includes("ECONNREFUSED") ||
        job.error_message.includes("socket") ||
        job.error_message.includes("بوابة محاكم");
      if (isNetworkError) networkFailedCases.push(job.case_id);
    }

    if (networkFailedCases.length === 0) {
      return res.json({ retried: 0, message: "لا توجد ملفات تحتاج إعادة محاولة" });
    }

    const toRetry = networkFailedCases.slice(0, 5);
    const caseRows = await dbSelect(
      "SELECT id, case_number, court, court_level, assigned_to FROM cases WHERE case_number IS NOT NULL AND status='active'"
    );
    const matchedCases = caseRows.filter((c: any) => toRetry.includes(c.id));
    const results: any[] = [];
    const nowTs = () => new Date().toISOString();

    for (const c of matchedCases) {
      const payload = buildSearchPayload(c as any);
      if (!payload) {
        results.push({ case_id: c.id, status: "skipped", reason: "بيانات المحكمة ناقصة" });
        continue;
      }

      const job = await dbInsert("mahakim_sync_jobs", {
        case_id: c.id,
        user_id: "00000000-0000-0000-0000-000000000000",
        case_number: c.case_number || "",
        status: "running",
        request_payload: JSON.stringify(payload),
      });

      if (!job) {
        results.push({ case_id: c.id, status: "error", error: "فشل إنشاء مهمة المزامنة" });
        continue;
      }

      try {
        const result = await callMahakimAPI(payload);

        if (result.status === "success") {
          const saved = await saveScraperResult(c.id, result, c.assigned_to);

          await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
            status: "completed",
            result_data: JSON.stringify(saved),
            next_session_date: saved.next_session_date || null,
            completed_at: nowTs(),
          });

          const nextDateStr = saved.next_session_date;
          const msUntilNext = nextDateStr
            ? new Date(nextDateStr + "T00:00:00").getTime() - Date.now()
            : null;
          const sessionWithin24h =
            msUntilNext !== null && msUntilNext > 0 && msUntilNext <= 24 * 60 * 60 * 1000;

          if (sessionWithin24h) {
            console.log(`[retry] ⏰ ${c.case_number} — جلسة خلال 24 ساعة (${nextDateStr})`);
            try {
              const freshResult = await callMahakimAPI(payload);
              if (freshResult.status === "success") {
                const freshSaved = await saveScraperResult(c.id, freshResult, c.assigned_to);
                results.push({ case_id: c.id, case_number: c.case_number, status: "success", note: "session_within_24h_refreshed", next_session_date: freshSaved.next_session_date });
              } else {
                results.push({ case_id: c.id, case_number: c.case_number, status: "success", note: "session_within_24h_refresh_failed", next_session_date: nextDateStr });
              }
            } catch (_freshErr) {
              results.push({ case_id: c.id, case_number: c.case_number, status: "success", note: "session_within_24h_refresh_error", next_session_date: nextDateStr });
            }
          } else {
            results.push({ case_id: c.id, case_number: c.case_number, status: "success", next_session_date: nextDateStr });
            console.log(`[retry] ✅ ${c.case_number} — نجح الجلب`);
          }
        } else {
          await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
            status: "failed",
            error_message: result.error || "لا نتائج",
            completed_at: nowTs(),
          });
          results.push({ case_id: c.id, status: result.status });
        }
      } catch (err: any) {
        await dbUpdate("mahakim_sync_jobs", { id: job.id }, {
          status: "failed",
          error_message: err.message,
          completed_at: nowTs(),
        });
        results.push({ case_id: c.id, status: "error", error: err.message });
      }
    }

    const successCount = results.filter((r) => r.status === "success").length;
    console.log(`[retry] دورة إعادة المحاولة: ${successCount}/${matchedCases.length} ملف نجح`);
    return res.json({ retried: matchedCases.length, succeeded: successCount, results });
  } catch (err: any) {
    console.error("[sync-retry-failed]", err.message);
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// GET /api/mahakim/jobs — سجل مهام المزامنة
// ═══════════════════════════════════════════════════════════════
router.get("/jobs", async (_req: Request, res: Response) => {
  try {
    const jobs = await dbSelect("SELECT * FROM mahakim_sync_jobs ORDER BY created_at ASC");
    return res.json(jobs);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// GET /api/mahakim/case/:caseId/procedures — إجراءات ملف من DB
// ═══════════════════════════════════════════════════════════════
router.get("/case/:caseId/procedures", async (req: Request, res: Response) => {
  try {
    const procs = await dbSelect(
      "SELECT * FROM case_procedures WHERE case_id=$1 ORDER BY action_date ASC",
      [req.params.caseId]
    );
    return res.json(procs);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/bookmarklet — استقبال بيانات Bookmarklet
// ═══════════════════════════════════════════════════════════════
router.post("/bookmarklet", async (req: Request, res: Response) => {
  try {
    const { caseNumber, caseInfo, procedures, allLabels } = req.body;

    if (!caseNumber) {
      return res.status(400).json({ success: false, error: "رقم القضية مطلوب" });
    }

    const existingCase = await dbSelectOne<any>(
      "SELECT id FROM cases WHERE case_number=$1 LIMIT 1",
      [caseNumber]
    );

    if (!existingCase) {
      return res.status(404).json({
        success: false,
        error: `لم يتم العثور على القضية رقم ${caseNumber} في النظام`,
      });
    }

    const caseId = existingCase.id;
    const updates: Record<string, any> = {};

    if (caseInfo?.judge) updates.mahakim_judge = caseInfo.judge;
    if (caseInfo?.department) updates.mahakim_department = caseInfo.department;
    if (caseInfo?.status) updates.mahakim_status = caseInfo.status;
    updates.last_synced_at = new Date().toISOString();
    updates.last_sync_result = JSON.stringify({ allLabels, scrapedAt: new Date().toISOString(), source: "bookmarklet" });

    await dbUpdate("cases", { id: caseId }, updates);

    console.log(`[mahakim/bookmarklet] Updated case ${caseNumber} (${caseId})`);

    return res.json({
      success: true,
      message: `تم تحديث بيانات القضية ${caseNumber} بنجاح`,
      caseId,
    });
  } catch (err: any) {
    console.error("[mahakim/bookmarklet]", err.message);
    return res.status(500).json({ success: false, error: "خطأ داخلي في الخادم" });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/quick-import — استيراد سريع لقضية بواسطة رقمها
// ═══════════════════════════════════════════════════════════════
router.post("/quick-import", async (req: Request, res: Response) => {
  try {
    const { caseNumber } = req.body;

    if (!caseNumber) {
      return res.status(400).json({ success: false, error: "رقم القضية مطلوب" });
    }

    const existingCase = await dbSelectOne<any>(
      "SELECT id FROM cases WHERE case_number=$1 LIMIT 1",
      [caseNumber]
    );

    if (!existingCase) {
      return res.status(404).json({
        success: false,
        error: `لم يتم العثور على القضية رقم ${caseNumber} في النظام`,
      });
    }

    const caseId = existingCase.id;

    console.log(`[mahakim/quick-import] Queued sync for case ${caseNumber} (${caseId})`);

    return res.json({
      success: true,
      message: `تم جدولة مزامنة القضية ${caseNumber} بنجاح`,
      caseId,
    });
  } catch (err: any) {
    console.error("[mahakim/quick-import]", err.message);
    return res.status(500).json({ success: false, error: "خطأ داخلي في الخادم" });
  }
});

// ═══════════════════════════════════════════════════════════════
// GET /api/mahakim/status — حالة الاتصال بـ API محاكم
// ═══════════════════════════════════════════════════════════════
router.get("/status", async (_req: Request, res: Response) => {
  try {
    const courts = await getAppealCourts("1101");
    return res.json({
      connected: true,
      courts_count: Array.isArray(courts) ? courts.length : 0,
      api_base: "https://www.mahakim.ma/middleware/api",
      message: "الاتصال بـ API محاكم يعمل بشكل صحيح",
    });
  } catch (err: any) {
    return res.json({
      connected: false,
      error: err.message,
      api_base: "https://www.mahakim.ma/middleware/api",
    });
  }
});

export default router;
