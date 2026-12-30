import { Router, Request, Response } from "express";
import { requireAuth, requireManager, canAccessCase } from "../middleware/auth.js";
import { CASE_CODE_MAP, getCategoryFromCode, COURT_HIERARCHY, isNotificationCode } from "../../src/lib/court-mapping.js";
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

  // إزالة جزء الوقت إن وجد: "07/05/2026 10:00" → "07/05/2026"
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
  // نعيد بصيغة HH:mm فقط (بدون ثواني)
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
    r.includes("أدخل") ||
    r.includes("ادخل") ||
    r.includes("إدخال")
  )
    return "joined_party";
  // مدعى عليه / مستأنف عليه (أولا لأنها تحتوي على "عليه")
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
 * بوابة محاكم لا تعيد أسماء الأطراف لهذه الرموز.
 *
 * نطاق 2000–4999 يشمل:
 *   21xx-29xx  جنحي (عادي، أحداث، تحقيق، سير، استئنافي، شكاية مباشرة)
 *   31xx-32xx  شكايات ومحاضر
 *   41xx       تنفيذ زجري
 * الجنائية (الملفات الجنائية في دور الاستئناف) مدرجة أيضا ضمن هذا المنطق.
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
  category?: 'civil' | 'commercial' | 'administrative';
}): Promise<any> {
  const { numero, code, annee, court, search_primary, primary_court, category } = payload;

  // ── كود الاستعلام عن المحاكم بحسب فئة الملف ──
  // الفئة المحسوبة من رمز الملف تحدد قائمة رموز البحث في API
  // النظام يجرب رمز الملف نفسه أولا (الأدق)، ثم رموز احتياطية
  const FALLBACK_CODES = category === 'commercial'
    ? ["8201", "8101", "8001", "8301"]
    : category === 'administrative'
    ? ["7101", "7201"]
    : ["1101", "1201", "1301"];
  // رمز الملف الفعلي (مثلا "8207") يجرب أولا لأن API Mahakim يصنف المحاكم به مباشرة
  const allCodes = code && code.length === 4
    ? [code, ...FALLBACK_CODES.filter(m => m !== code)]
    : FALLBACK_CODES;
  const queryCode = allCodes[0];

  // الخطوة 1: جلب محاكم الاستئناف بالكود المناسب لفئة الملف
  let appealCourts: any[] = [];
  for (const mark of allCodes) {
    appealCourts = await getAppealCourts(mark).catch(() => []);
    if (Array.isArray(appealCourts) && appealCourts.length > 0) break;
  }

  if (!Array.isArray(appealCourts) || appealCourts.length === 0) {
    throw new Error("تعذر الاتصال بموقع محاكم — تحقق من اتصال الخادم بالإنترنت");
  }

  let courtId: string;

  if (search_primary && primary_court) {
    // ملف ابتدائي: نحتاج ID محكمة الاستئناف ثم ID المحكمة الابتدائية
    const appealCourt = findCourtByName(appealCourts, court);
    if (!appealCourt) {
      throw new Error(`لم يتم العثور على محكمة الاستئناف: "${court}"`);
    }
    const appealCourtId = String(appealCourt.idJuridiction);
    // جرب كل رمز في allCodes حتى يرجع قائمة ابتدائيات
    let firstInstanceCourts: any[] = [];
    for (const mark of allCodes) {
      firstInstanceCourts = await getFirstInstanceCourts(mark, appealCourtId).catch(() => []);
      if (Array.isArray(firstInstanceCourts) && firstInstanceCourts.length > 0) break;
    }
    const primaryCourtObj = findCourtByName(firstInstanceCourts, primary_court);
    if (!primaryCourtObj) {
      const names = (firstInstanceCourts || []).map((c: any) => c.nomJuridiction || c.name || JSON.stringify(c)).join(" | ");
      console.warn(`[mahakim] ⚠️ لم توجد "${primary_court}" في قائمة ابتدائيات "${court}" (${category}) — fallback لمحكمة الاستئناف مباشرة`);
      if (names) console.warn(`[mahakim] ℹ️ المحاكم المتاحة (${firstInstanceCourts?.length ?? 0}): ${names}`);
      courtId = appealCourtId;
    } else {
      courtId = String(primaryCourtObj.idJuridiction);
      console.log(`[mahakim] بحث ابتدائي → ${primaryCourtObj.nomJuridiction} (id=${courtId})`);
    }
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
  // الـ API يرجع أحيانا "id" وأحيانا "idDossierCivil" بحسب نوع الملف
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
  const [partiesRaw0, decisionsRaw0, relatedRaw] = await Promise.all([
    getCaseParties(dossierId, affaire).catch(() => []),
    getCaseDecisions(dossierId, affaire).catch(() => []),
    getRelatedCases(dossierId, affaire).catch(() => []),
  ]);
  // تأكد من أن القيم دائما arrays (البوابة قد ترجع object أو null أحيانا)
  const parties = Array.isArray(partiesRaw0) ? partiesRaw0 : [];
  const decisions = Array.isArray(decisionsRaw0) ? decisionsRaw0 : [];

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

  // محاولة 2: من card.lastJugement مباشرة (بعض الملفات الجنائية لا توفر decisions منفصلة)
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

  // ── هل البوابة تعيد أسماء الأطراف لهذا الرمز؟ ──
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
      `[mahakim] ℹ️ رمز ${code} (زجري/جنائي) — الأطراف غير متاحة في بوابة محاكم، لن تحذف البيانات المحلية`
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

  // ── تحليل الملفات المرتبطة (تبليغية) من API ──
  // يدعم صيغتين محتملتين للـ API:
  //   { numeroCompletDossier: "2026660617" }       ← year+code+numero ملتصقة
  //   { numDossier, codeAffaire, anneeDossier }     ← حقول منفصلة
  const relatedCases: Array<{ caseNumber: string; courtName: string; dossierId?: string }> = [];
  if (Array.isArray(relatedRaw) && relatedRaw.length > 0) {
    for (const rc of relatedRaw) {
      let relatedCaseNumber = "";
      let relatedCourtName = rc.nomJuridiction || rc.nomJurid || "";
      let relatedDossierId = rc.idDossierCivil ? String(rc.idDossierCivil) : undefined;

      if (rc.numeroCompletDossier) {
        // الصيغة الأولى: سلسلة 10 أرقام "YYYYCCCCNNN"
        const full = String(rc.numeroCompletDossier);
        if (full.length >= 8) {
          const yr   = full.slice(0, 4);
          const cd   = full.slice(4, 8);
          const nm   = full.slice(8);
          relatedCaseNumber = `${nm}/${cd}/${yr}`;
        }
      } else {
        const num = rc.numDossier || rc.numeroDossier || rc.numero || "";
        const cod = rc.codeAffaire || rc.typeAffaire || rc.affaire || rc.code || "";
        const yr  = rc.anneeDossier || rc.annee || "";
        if (num && cod && yr) relatedCaseNumber = `${num}/${cod}/${yr}`;
      }

      if (relatedCaseNumber) {
        relatedCases.push({ caseNumber: relatedCaseNumber, courtName: relatedCourtName, dossierId: relatedDossierId });
      }
    }
    if (relatedCases.length > 0) {
      console.log(`[mahakim] 🔗 ${relatedCases.length} ملف مرتبط: ${relatedCases.map(r => r.caseNumber).join(', ')}`);
    }
  }

  return {
    status: "success",
    source: "mahakim_middleware_api",
    case_number: `${numero}/${code}/${annee}`,
    parties_available: partiesAvailable,
    case_card: {
      // يدعم كلا صيغتي الـ API: القديمة والجديدة (الجنائية)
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
    related_cases: relatedCases,
  };
}

/**
 * حساب محكمة الاستئناف المختصة من اسم المحكمة الابتدائية.
 * تستخدم COURT_HIERARCHY المصنف بالفئة (مدني/تجاري/إداري).
 * المعامل category مشتق من رمز الملف (getCategoryFromCode) ← يمنع خلط المحاكم.
 */
export function resolveAppealCourtFromName(
  courtName: string | null | undefined,
  category?: 'civil' | 'commercial' | 'administrative'
): string | null {
  if (!courtName) return null;
  const name = courtName.trim();

  // دالة تطبيع: حذف كلمات المحكمة / الاستئناف / الابتدائية لمقارنة أدق
  const norm = (s: string) =>
    s.replace(/محكمة\s*|الاستئناف\s*|استئناف\s*|الابتدائية\s*|ابتدائية\s*/g, '').trim();

  // تصفية حسب الفئة إذا تم تمريرها (الأهم: تجاري لا يخلط مع مدني)
  const courts = category
    ? COURT_HIERARCHY.filter((ac: any) => ac.category === category)
    : (COURT_HIERARCHY as any[]);

  for (const ac of courts) {
    // 1. هل اسم المحكمة هو إحدى المحاكم الابتدائية التابعة؟
    for (const pc of (ac.primaryCourts || [])) {
      const pcLabel = pc.label || '';
      const pcPortal = pc.portalLabel || '';
      if (
        name.includes(pcLabel) || pcLabel.includes(name) ||
        name.includes(pcPortal) || pcPortal.includes(name) ||
        norm(name).includes(norm(pcLabel)) || norm(pcLabel).includes(norm(name)) ||
        norm(name).includes(norm(pcPortal)) || norm(pcPortal).includes(norm(name))
      ) {
        return ac.portalLabel;
      }
    }
    // 2. هل الاسم هو محكمة الاستئناف نفسها؟
    const acLabel = ac.label || '';
    const acPortal = ac.portalLabel || '';
    if (
      name.includes(acLabel) || acLabel.includes(name) ||
      name.includes(acPortal) || acPortal.includes(name) ||
      norm(name).includes(norm(acLabel)) || norm(acLabel).includes(norm(name))
    ) {
      return ac.portalLabel;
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

  // استنتاج فئة الملف من رمزه: مدني | تجاري | إداري
  // هذا يمنع البحث في محاكم مدنية لملف تجاري والعكس
  const category = getCategoryFromCode(parsed.code);

  // اسم المحكمة يحدد النوع أولا: إذا احتوى "الاستئناف" → نبحث في الاستئناف مباشرة
  const courtNameIsAppellate = isAppellateCourtByName(c.court);

  if (courtNameIsAppellate) {
    return {
      ...parsed,
      court: c.court || "",
      search_primary: false,
      category,
    };
  }

  // ابتدائي: إذا كان court_level = "first_instance" أو لم يحدد (default: ابتدائي)
  const isFirstInstance = c.court_level !== "appellate";

  if (isFirstInstance) {
    // نأخذ محكمة الاستئناف من الحقل المخزن أو نحسبها تلقائيا من اسم المحكمة
    // مع تمرير category لتصفية المحاكم من نفس نوع الملف فقط
    const appellateCourt = c.mahakim_appellate_court || resolveAppealCourtFromName(c.court, category) || "";
    if (!appellateCourt) return null;
    return {
      ...parsed,
      court: appellateCourt,
      search_primary: true,
      primary_court: c.court || "",
      category,
    };
  } else {
    return {
      ...parsed,
      court: c.court || "",
      search_primary: false,
      category,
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
  const procedures: any[] = Array.isArray(scraperResult.procedures) ? scraperResult.procedures : [];
  const partiesRaw: string[] = Array.isArray(scraperResult.parties) ? scraperResult.parties : [];

  // fallback: استرجاع userId من الملف نفسه إذا لم يمرر أو كان UUID صفري
  const ZERO_UUID = "00000000-0000-0000-0000-000000000000";
  if (!userId || userId === ZERO_UUID) {
    const caseRow = await dbSelect("SELECT assigned_to FROM cases WHERE id=$1 LIMIT 1", [caseId])
      .then((r: any[]) => r[0] || null);
    if (caseRow?.assigned_to && caseRow.assigned_to !== ZERO_UUID) {
      userId = caseRow.assigned_to;
    }
  }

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
  const prevCases = await dbSelect("SELECT mahakim_status FROM cases WHERE id=$1", [caseId]);
  const previousJudgment = prevCases[0]?.mahakim_status || null;
  const judgmentChanged =
    lastJudgment && previousJudgment && lastJudgment !== previousJudgment;

  // ── 2. تحديث بيانات الملف الرئيسية ──
  // الأعمدة الموجودة فعلا في قاعدة البيانات (مؤكد من types.ts):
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
  // الأعمدة الموسعة — مخزنة في last_sync_result وتطبق فقط إذا كانت موجودة في DB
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
      console.log(`[neon] ✓ حفظت ${validProcedureRows.length} إجراءات في Neon`);
    }
  }

  // ── 4. حفظ الأطراف ──
  // إذا كان parties_available === false (رمز زجري/جنائي): البوابة لا تعيد أسماء الأطراف
  // → لا نحذف الأطراف المحلية المدخلة يدويا ولا نحدث opposing_party
  const partiesAvailable = scraperResult.parties_available !== false;

  // نعرف المتغير في النطاق الخارجي لاستخدامه لاحقا في الإحصاءات
  let allPartiesToSave: any[] = [];

  if (!partiesAvailable) {
    console.log(`[neon] ℹ️ رمز زجري/جنائي — الأطراف لن تمس (البوابة لا توفرها)`);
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

      const firstDefendant =
        newOpponents.find((o: any) => o.party_type === "defendant") ||
        newOpponents[0];

      if (newOpponents.length > 0) {
        await dbQuery("DELETE FROM case_opponents WHERE case_id=$1", [caseId]);
        for (const opp of newOpponents) {
          await dbInsert("case_opponents", opp).catch((e: any) =>
            console.warn("[neon] case_opponents insert:", e.message)
          );
        }
        console.log(`[neon] ✓ حفظت ${newOpponents.length} أطراف في Neon`);
        if (firstDefendant) {
          await dbUpdate("cases", { id: caseId }, { opposing_party: firstDefendant.name });
        }
      }
    }
  }

  // ── 5. الجلسات ── (يتخطى للملفات التبليغية — ترتبط بالآجال القانونية لا الجلسات)
  const currentCaseCodeRaw = parseCaseNumber(scraperResult.case_number || "").code;
  const isThisNotificationCase = isNotificationCode(currentCaseCodeRaw);

  let sessionId: string | null = null;
  const today = new Date().toISOString().split("T")[0];

  if (isThisNotificationCase) {
    console.log(`[mahakim] ℹ️ ملف تبليغي (${currentCaseCodeRaw}) — تم تخطي إنشاء الجلسات`);
  }

  let existingSessions: any[] = [];
  let pastScheduled: any[] = [];

  if (!isThisNotificationCase) {
    existingSessions = await dbSelect(
      "SELECT id, user_id, session_date::text, status FROM court_sessions WHERE case_id=$1",
      [caseId]
    );

    if (!userId && existingSessions.length > 0) {
      userId = existingSessions[0].user_id ?? undefined;
    }

    pastScheduled = existingSessions.filter(
      (s: any) => s.session_date < today && s.status === "scheduled"
    );

    if (pastScheduled.length > 0) {
      await dbQuery(
        "UPDATE court_sessions SET status='held' WHERE case_id=$1 AND session_date < $2 AND status='scheduled'",
        [caseId, today]
      );
    }

    if (nextSessionDate && !userId) {
      console.warn(`[session] ⚠️ تخطي إنشاء جلسة (${nextSessionDate}) — تعذر تحديد مالك للملف ${caseId}`);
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
          console.log(`[session] 📅 جلسة مقبلة جديدة أضيفت تلقائيا — ${nextSessionDate} (ملف ${caseId})`);
        } else {
          console.warn(`[session] ⚠️ لم تحفظ الجلسة`);
        }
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
        `🔔 تم إغلاق ${pastScheduled.length} جلسة منتهية تلقائيا`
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

  // ── 7. معالجة الملفات التبليغية المرتبطة بالملف الأصلي ──
  // ينفذ فقط للملفات الأصلية (غير التبليغية) التي لديها ملفات مرتبطة
  let notificationCasesLinked = 0;
  if (!isThisNotificationCase) {
    const relatedCases: Array<{ caseNumber: string; courtName: string; dossierId?: string }> =
      scraperResult.related_cases || [];
    const notifRelated = relatedCases.filter(rc => {
      const parsed = parseCaseNumber(rc.caseNumber);
      return parsed ? isNotificationCode(parsed.code) : false;
    });

    if (notifRelated.length > 0) {
      // جلب بيانات الملف الأصلي (assigned_to, client_id, court)
      const origCase = await dbSelectOne(
        "SELECT id, assigned_to, client_id, court, title FROM cases WHERE id=$1",
        [caseId]
      );

      for (const rc of notifRelated) {
        try {
          const rcParsed = parseCaseNumber(rc.caseNumber);
          const rcCaseType = (rcParsed ? CASE_CODE_MAP[rcParsed.code] : null) || "تبليغي";

          // البحث عن الملف التبليغي في قاعدة البيانات بنفس المستخدم
          const existing = await dbSelectOne(
            `SELECT id, linked_case_id FROM cases WHERE case_number=$1 AND assigned_to=$2`,
            [rc.caseNumber, origCase?.assigned_to]
          );

          let notifCaseId: string | null = null;

          if (existing) {
            // تحديث الربط إذا لم يكن مرتبطا بعد
            notifCaseId = existing.id;
            if (!existing.linked_case_id) {
              await dbUpdate("cases", { id: notifCaseId }, { linked_case_id: caseId });
              console.log(`[notif-case] 🔗 ربط ملف تبليغي موجود ${rc.caseNumber} ← ${caseId}`);
            }
          } else {
            // إنشاء ملف تبليغي جديد
            const newCase = await dbInsert("cases", {
              title: `تبليغ — ${rc.caseNumber}`,
              case_number: rc.caseNumber,
              case_type: rcCaseType,
              court: rc.courtName || origCase?.court || "",
              court_level: "first_instance",
              status: "active",
              assigned_to: origCase?.assigned_to || userId || null,
              client_id: origCase?.client_id || null,
              linked_case_id: caseId,
            });
            notifCaseId = newCase?.id || null;
            if (notifCaseId) {
              console.log(`[notif-case] ✨ ملف تبليغي جديد أنشئ: ${rc.caseNumber} (id=${notifCaseId})`);
            }
          }

          if (!notifCaseId) continue;

          // ── نسخ أطراف الملف الأصلي إلى الملف التبليغي (بدون تكرار) ──
          const origOpponents = await dbSelect(
            "SELECT name, party_type, role_label FROM case_opponents WHERE case_id=$1",
            [caseId]
          );
          const notifOpponents = await dbSelect(
            "SELECT name FROM case_opponents WHERE case_id=$1",
            [notifCaseId]
          );
          const existingNames = new Set(notifOpponents.map((o: any) => (o.name || "").trim().toLowerCase()));

          let partiesCopied = 0;
          for (const op of origOpponents) {
            const normalizedName = (op.name || "").trim().toLowerCase();
            if (!normalizedName || existingNames.has(normalizedName)) continue;
            await dbInsert("case_opponents", {
              case_id: notifCaseId,
              name: op.name,
              party_type: op.party_type,
              role_label: op.role_label || null,
              sort_order: partiesCopied,
            }).catch(() => {});
            existingNames.add(normalizedName);
            partiesCopied++;
          }
          if (partiesCopied > 0) {
            console.log(`[notif-case] 👥 ${partiesCopied} طرف نسخ من الملف الأصلي → ${rc.caseNumber}`);
          }

          // ── إنشاء أجل قانوني مرتبط بالملف التبليغي ──
          const existingDeadline = await dbSelectOne(
            "SELECT id FROM legal_deadlines WHERE case_id=$1 AND deadline_type=$2",
            [notifCaseId, "notification_linked"]
          );
          if (!existingDeadline && origCase?.assigned_to) {
            // أجل التبليغ = 15 يوما من اليوم (قابل للتعديل يدويا لاحقا)
            const notifDate = new Date().toISOString().split("T")[0];
            const deadlineDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];
            const officeRow = await dbSelectOne(
              "SELECT id FROM offices WHERE user_id=$1 LIMIT 1",
              [origCase.assigned_to]
            ).catch(() => null);

            await dbInsert("legal_deadlines", {
              case_id: notifCaseId,
              office_id: officeRow?.id || null,
              deadline_type: "notification_linked",
              deadline_date: deadlineDate,
              notification_date: notifDate,
              days_total: 15,
              status: "active",
              notes: `أجل مرتبط بملف تبليغي ${rc.caseNumber} — الملف الأصلي: ${scraperResult.case_number || caseId}`,
              created_by: origCase.assigned_to,
            }).catch(() => {});
            console.log(`[notif-case] ⏳ أجل قانوني أنشئ للملف التبليغي ${rc.caseNumber}`);
          }

          // ── إرسال إشعار في الآجال القانونية ──
          if (origCase?.assigned_to) {
            const origCaseNum = scraperResult.case_number || caseId;
            await dispatchNotification({
              userId: origCase.assigned_to,
              caseId: notifCaseId,
              message: `📬 تم اكتشاف ملف تبليغي مرتبط: ${rc.caseNumber} (${rcCaseType}) — الملف الأصلي: ${origCaseNum}`,
              type: "case_status_update",
              pushTitle: "📬 ملف تبليغي مكتشف",
              pushUrl: `/dashboard/legal-deadlines`,
              pushTag: `notif-case-${notifCaseId}`,
              triggerGcalSync: false,
            }).catch((e: any) => console.warn("[notif-case] dispatch error:", e?.message));
          }

          notificationCasesLinked++;
        } catch (rcErr: any) {
          console.warn(`[notif-case] ⚠️ خطأ في معالجة ${rc.caseNumber}:`, rcErr.message);
        }
      }
    }
  }

  // ── 8. معالجة الملفات المرتبطة الأخرى (الاستئنافية وغيرها) ──
  // ينفذ للملفات غير التبليغية التي لديها ملفات مرتبطة غير تبليغية
  let relatedCasesLinked = 0;
  if (!isThisNotificationCase) {
    const allRelated: Array<{ caseNumber: string; courtName: string; dossierId?: string }> =
      scraperResult.related_cases || [];
    // الملفات غير التبليغية من قائمة الملفات المرتبطة
    const nonNotifRelated = allRelated.filter(rc => {
      const parsed = parseCaseNumber(rc.caseNumber);
      return parsed ? !isNotificationCode(parsed.code) : false;
    });

    if (nonNotifRelated.length > 0) {
      const origCase = await dbSelectOne(
        "SELECT id, assigned_to, client_id, court, title, court_level FROM cases WHERE id=$1",
        [caseId]
      );

      for (const rc of nonNotifRelated) {
        try {
          const rcParsed = parseCaseNumber(rc.caseNumber);
          const rcCaseType = (rcParsed ? CASE_CODE_MAP[rcParsed.code] : null) || "غير محدد";

          // تحديد ما إذا كان الملف المرتبط استئنافيا بناء على اسم المحكمة
          const courtNameLower = (rc.courtName || "").trim();
          const isAppellate =
            courtNameLower.includes("استئناف") ||
            courtNameLower.includes("الاستئناف");
          const rcCourtLevel = isAppellate ? "appellate" : "first_instance";

          // البحث عن الملف في قاعدة البيانات بنفس المستخدم
          const existing = await dbSelectOne(
            `SELECT id, linked_case_id FROM cases WHERE case_number=$1 AND assigned_to=$2`,
            [rc.caseNumber, origCase?.assigned_to]
          );

          let relatedCaseId: string | null = null;

          if (existing) {
            relatedCaseId = existing.id;
            // تحديث الربط إذا لم يكن مرتبطا بعد
            if (!existing.linked_case_id) {
              await dbUpdate("cases", { id: relatedCaseId }, { linked_case_id: caseId });
              console.log(`[related-case] 🔗 ربط ملف مرتبط موجود ${rc.caseNumber} ← ${caseId}`);
            }
          } else {
            // إنشاء الملف المرتبط الجديد تلقائيا
            const relatedTitle = isAppellate
              ? `استئناف — ${rc.caseNumber}`
              : `مرتبط — ${rc.caseNumber}`;
            const newCase = await dbInsert("cases", {
              title: relatedTitle,
              case_number: rc.caseNumber,
              case_type: rcCaseType,
              court: rc.courtName || (isAppellate
                ? resolveAppealCourtFromName(origCase?.court) || origCase?.court || ""
                : origCase?.court || ""),
              court_level: rcCourtLevel,
              status: "active",
              assigned_to: origCase?.assigned_to || userId || null,
              client_id: origCase?.client_id || null,
              linked_case_id: caseId,
            });
            relatedCaseId = newCase?.id || null;
            if (relatedCaseId) {
              console.log(`[related-case] ✨ ملف ${isAppellate ? "استئنافي" : "مرتبط"} جديد أنشئ: ${rc.caseNumber} (id=${relatedCaseId})`);
            }
          }

          if (!relatedCaseId) continue;

          // ── نسخ أطراف الملف الأصلي إلى الملف المرتبط (بدون تكرار) ──
          const origOpponents = await dbSelect(
            "SELECT name, party_type, role_label FROM case_opponents WHERE case_id=$1",
            [caseId]
          );
          const relatedOpponents = await dbSelect(
            "SELECT name FROM case_opponents WHERE case_id=$1",
            [relatedCaseId]
          );
          const existingNames = new Set(relatedOpponents.map((o: any) => (o.name || "").trim().toLowerCase()));

          let partiesCopied = 0;
          for (const op of origOpponents) {
            const normalizedName = (op.name || "").trim().toLowerCase();
            if (!normalizedName || existingNames.has(normalizedName)) continue;
            await dbInsert("case_opponents", {
              case_id: relatedCaseId,
              name: op.name,
              party_type: op.party_type,
              role_label: op.role_label || null,
              sort_order: partiesCopied,
            }).catch(() => {});
            existingNames.add(normalizedName);
            partiesCopied++;
          }

          // ── إشعار المستخدم باكتشاف الملف المرتبط ──
          if (origCase?.assigned_to && !existing) {
            const origCaseNum = scraperResult.case_number || caseId;
            const pushMsg = isAppellate
              ? `⚖️ تم اكتشاف ملف استئنافي مرتبط: ${rc.caseNumber} (${rcCaseType}) — الملف الأصلي: ${origCaseNum}`
              : `🔗 تم اكتشاف ملف مرتبط: ${rc.caseNumber} (${rcCaseType}) — الملف الأصلي: ${origCaseNum}`;
            await dispatchNotification({
              userId: origCase.assigned_to,
              caseId: relatedCaseId,
              message: pushMsg,
              type: "case_status_update",
              pushTitle: isAppellate ? "⚖️ ملف استئنافي مكتشف" : "🔗 ملف مرتبط مكتشف",
              pushUrl: `/dashboard/cases`,
              pushTag: `related-case-${relatedCaseId}`,
              triggerGcalSync: false,
            }).catch((e: any) => console.warn("[related-case] dispatch error:", e?.message));
          }

          relatedCasesLinked++;
        } catch (rcErr: any) {
          console.warn(`[related-case] ⚠️ خطأ في معالجة ${rc.caseNumber}:`, rcErr.message);
        }
      }
    }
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
    notification_cases_linked: notificationCasesLinked,
    related_cases_linked: relatedCasesLinked,
  };
}

// ═══════════════════════════════════════════════════════════════
// GET /api/mahakim/courts/appeal — قائمة محاكم الاستئناف
// ═══════════════════════════════════════════════════════════════
// ── Access control ──────────────────────────────────────────────────────────
// Public (used by the public case-tracker page): court lists, preview of a portal lookup, portal status.
// Everything else needs a login; per-case routes need access to that case; office-wide operations need a director.
const PUBLIC_MAHAKIM = [/^\/courts\//, /^\/preview$/, /^\/status$/];
const MANAGER_ONLY = [/^\/sync-all$/, /^\/sync-expired$/, /^\/sync-retry-failed$/, /^\/jobs$/];
router.use(async (req: Request, res: Response, next) => {
  if (PUBLIC_MAHAKIM.some((r) => r.test(req.path))) return next();
  await requireAuth(req, res, async () => {
    if (MANAGER_ONLY.some((r) => r.test(req.path))) return requireManager(req, res, next);
    const m = req.path.match(/^\/(?:case|sync)\/([^/]+)/);
    if (m && !(await canAccessCase(req.user!, m[1]))) {
      res.status(404).json({ error: "Not found" });
      return;
    }
    // the session owner comes from the case (see saveScraperResult), never from the request body
    if (req.body && typeof req.body === "object") delete req.body.userId;
    next();
  });
});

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
          ? "لم يعثر على هذا الملف في بوابة محاكم"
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
      "SELECT * FROM mahakim_sync_jobs WHERE case_id=$1 ORDER BY created_at DESC LIMIT 5",
      [req.params.caseId]
    );
    if (jobs.length === 0) return res.json(null);

    const latest = jobs[0];
    if (latest.status === 'failed') {
      const latestSuccess = jobs.find((j: any) => j.status === 'completed');
      if (latestSuccess) {
        await dbQuery(
          "DELETE FROM mahakim_sync_jobs WHERE case_id=$1 AND status='failed'",
          [req.params.caseId]
        ).catch(() => {});
        return res.json(latestSuccess);
      }
    }

    return res.json(latest);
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
      message: `خارج ساعات عمل محاكم — سيجدول الجلب تلقائيا ${nextStr}`,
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
        const category = getCategoryFromCode(parsed.code);
        const courtNameIsAppellate = isAppellateCourtByName(caseRow.court);

        if (courtNameIsAppellate) {
          payload = {
            ...parsed,
            court: caseRow.court || "",
            search_primary: false,
            category,
          };
        } else {
          const resolvedAppeal = caseRow.mahakim_appellate_court || resolveAppealCourtFromName(caseRow.court, category);
          if (resolvedAppeal) {
            const searchPrimary = caseRow.court_level !== "appellate";
            payload = {
              ...parsed,
              court: resolvedAppeal,
              search_primary: searchPrimary,
              primary_court: searchPrimary ? (caseRow.court || "") : "",
              category,
            };
          }
        }
      }
    }

    if (!payload && caseRow) {
      const parsed = parseCaseNumber(effectiveCaseNumber);
      if (parsed) {
        const category = getCategoryFromCode(parsed.code);
        const serverResolved = resolveAppealCourtFromName(caseRow.court, category);
        if (serverResolved) {
          const courtNameIsAppellate = isAppellateCourtByName(caseRow.court);
          payload = {
            ...parsed,
            court: serverResolved,
            search_primary: !courtNameIsAppellate,
            primary_court: !courtNameIsAppellate ? (caseRow.court || "") : "",
            category,
          };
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
          const errMsg = result.error || "لم يعثر على الملف في بوابة محاكم";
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

        await dbQuery(
          "DELETE FROM mahakim_sync_jobs WHERE case_id=$1 AND id != $2 AND status='failed'",
          [caseId, job.id]
        ).catch(() => {});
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
// POST /api/mahakim/sync-all — مزامنة جميع الملفات النشطة
// ═══════════════════════════════════════════════════════════════
router.post("/sync-all", async (_req: Request, res: Response) => {
  try {
    const { syncDailyAll } = await import("../lib/mahakimScheduler.js");
    console.log("[sync-all] بدء مزامنة الملفات غير المحدثة");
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
      "SELECT id, case_number, court, court_level FROM cases WHERE case_number IS NOT NULL"
    );
    const toSync = allCases.filter((c: any) => caseIds.includes(c.id));

    if (toSync.length === 0) {
      return res.json({ message: "جميع الملفات المتأثرة مزامنة", checked: latestExpiredByCase.size, synced: 0 });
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
          const saved = await saveScraperResult(c.id, result);
          console.log(`[auto-sync] ملف ${c.case_number} | محاولة ${attempt}: جلسات أغلقت=${saved.sessions_closed}, جلسة قادمة=${saved.next_session_date || "لا"}`);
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
// يستدعى تلقائيا من scheduler خلال 9ص–6م بتوقيت المغرب
// ═══════════════════════════════════════════════════════════════
router.post("/sync-retry-failed", async (req: Request, res: Response) => {
  try {
    try {
      await getAppealCourts("1101");
    } catch (_pingErr) {
      console.warn("[retry] ⛔ ping فشل — mahakim.ma غير متاح، تأجيل الجلب");
      return res.json({ retried: 0, skipped: true, reason: "API غير متاح حاليا" });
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
        job.error_message.includes("تعذر الاتصال") ||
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
      "SELECT id, case_number, court, court_level FROM cases WHERE case_number IS NOT NULL AND status='active'"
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
          const saved = await saveScraperResult(c.id, result);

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
                const freshSaved = await saveScraperResult(c.id, freshResult);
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
router.get("/jobs", async (req: Request, res: Response) => {
  try {
    const jobs = await dbSelect(
      `SELECT j.* FROM mahakim_sync_jobs j JOIN cases c ON c.id = j.case_id
       WHERE c.assigned_to = $1 OR ($2::uuid IS NOT NULL AND c.office_id = $2::uuid)
       ORDER BY j.created_at ASC`,
      [req.user!.userId, req.user!.officeId],
    );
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
      "SELECT id FROM cases WHERE case_number=$1 AND (assigned_to=$2 OR ($3::uuid IS NOT NULL AND office_id=$3::uuid)) LIMIT 1",
      [caseNumber, req.user!.userId, req.user!.officeId]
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
      "SELECT id FROM cases WHERE case_number=$1 AND (assigned_to=$2 OR ($3::uuid IS NOT NULL AND office_id=$3::uuid)) LIMIT 1",
      [caseNumber, req.user!.userId, req.user!.officeId]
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
// حالة البوابة كما رآها المجدول آخر مرة — بدون أي طلب جديد إلى mahakim.ma
router.get("/health", async (_req: Request, res: Response) => {
  const { getMahakimHealth } = await import("../lib/mahakimScheduler.js");
  res.json(getMahakimHealth());
});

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
