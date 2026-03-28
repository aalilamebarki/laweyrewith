import { Router, Request, Response } from "express";
import { db } from "../db.js";
import {
  cases,
  caseProcedures,
  mahakim_sync_jobs,
  caseOpponents,
  courtSessions,
  notifications,
} from "../../shared/schema.js";
import { eq, isNotNull, and, desc, lt, ne } from "drizzle-orm";
import {
  getAppealCourts,
  getFirstInstanceCourts,
  searchCase,
  getCaseParties,
  getCaseDecisions,
} from "../lib/mahakim.js";
import { dispatchNotification } from "../lib/notificationDispatcher.js";
import { runAutomation } from "../lib/taskAutomation.js";

const router = Router();

// ── تحليل رقم الملف "1/1101/2024" → { numero, code, annee } ──
function parseCaseNumber(caseNumber: string) {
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

// ── الاستدعاء المباشر لـ API محاكم (middleware مشفر بـ AES) ──
async function callMahakimAPI(payload: {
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
  } else {
    // ملف استئنافي: نستخدم ID محكمة الاستئناف مباشرة
    const appealCourt = findCourtByName(appealCourts, court);
    if (!appealCourt) {
      throw new Error(`لم يتم العثور على محكمة الاستئناف: "${court}"`);
    }
    courtId = String(appealCourt.idJuridiction);
  }

  // الخطوة 2: البحث عن الملف
  const card = await searchCase(code, annee, numero, courtId);
  if (!card || !card.idDossierCivil) {
    return {
      status: "no_results",
      error: "لم يتم العثور على الملف في بوابة محاكم",
    };
  }

  const dossierId = String(card.idDossierCivil);
  const affaire = card.affaire || "DC";

  // الخطوة 3: جلب الأطراف والقرارات بالتوازي
  const [parties, decisions] = await Promise.all([
    getCaseParties(dossierId, affaire).catch(() => []),
    getCaseDecisions(dossierId, affaire).catch(() => []),
  ]);

  // الخطوة 4: تحديد تاريخ الجلسة القادمة والوقت المصاحب
  // نقارن بالتاريخ فقط (بدون وقت) لتضمين جلسات اليوم
  const today = new Date().toISOString().split("T")[0];
  let nextSessionDate: string | null = null;
  let nextSessionTime: string | null = null;
  for (const d of decisions) {
    if (d.dateTimeNextAudience) {
      const dt = safeParseDate(d.dateTimeNextAudience);
      const dateStr = dt ? dt.toISOString().split("T")[0] : null;
      const timeStr = safeTimeStr(d.dateTimeNextAudience);
      console.log(`[mahakim] dateTimeNextAudience raw="${d.dateTimeNextAudience}" → date="${dateStr}" time="${timeStr}" included=${!!(dateStr && dateStr >= today)}`);
      if (dt && dateStr && dateStr >= today) {
        if (!nextSessionDate || dateStr < nextSessionDate) {
          nextSessionDate = dateStr;
          nextSessionTime = timeStr;
        }
      }
    }
  }
  console.log(`[mahakim] ✅ nextSessionDate="${nextSessionDate}" nextSessionTime="${nextSessionTime}" (from ${decisions.length} decisions)`);

  // الخطوة 5: تحويل الأطراف
  const structuredParties = parties
    .map((p: any, i: number) => ({
      name: p.nomPrenomPartie || "",
      party_type: mapRoleToType(p.rolePartie || ""),
      sort_order: i,
    }))
    .filter((p: any) => p.name.trim());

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
    case_card: {
      judge: card.jugeRapporteur || "",
      department: card.libEntite || "",
      case_type: card.affaire || "",
      subject: card.objetDossier || "",
      registration_date: card.dateEnregistrementDossierDansRegistre || "",
      last_judgment: card.libelleDernierJugement || "",
      national_number: dossierId,
      session_time: nextSessionTime || "",
      court_room: "",
      raw_api: card,
    },
    procedures,
    parties: parties.map((p: any) => p.nomPrenomPartie || "").filter(Boolean),
    structured_parties: structuredParties,
    next_session_date: nextSessionDate,
    next_session_time: nextSessionTime,
    next_session_room: null,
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
function resolveAppealCourtFromName(courtName: string | null | undefined): string | null {
  if (!courtName) return null;
  const name = courtName.trim();
  for (const entry of COURT_TO_APPEAL_MAP) {
    if (entry.keywords.some(k => name.includes(k))) {
      return entry.appealLabel;
    }
  }
  return null;
}

// ── بناء بيانات الطلب من بيانات الملف ──
function buildSearchPayload(c: typeof cases.$inferSelect) {
  if (!c.case_number) return null;
  const parsed = parseCaseNumber(c.case_number);
  if (!parsed) return null;

  const isFirstInstance = c.court_level === "first_instance";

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

// ── Supabase REST API helper ──
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "";

async function supabaseRequest(
  method: string,
  path: string,
  body: any,
  accessToken: string,
  extra: Record<string, string> = {}
) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_ANON,
      Authorization: `Bearer ${accessToken}`,
      Prefer: "return=minimal",
      ...extra,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    console.warn(`[supabase] ${method} ${path} → ${res.status}: ${text}`);
  }
  return res;
}

// ── حفظ نتائج المزامنة في قاعدة البيانات ──
async function saveScraperResult(
  caseId: string,
  scraperResult: any,
  userId?: string,
  accessToken?: string,
  appealCourt?: string
) {
  const card = scraperResult.case_card || {};
  const procedures: any[] = scraperResult.procedures || [];
  const partiesRaw: string[] = scraperResult.parties || [];

  // استخراج تاريخ الجلسة المقبلة: أولاً من الـ API مباشرة، ثم من آخر إجراء يحتوي على جلسة مقبلة
  const todayStr = new Date().toISOString().split("T")[0];
  let nextSessionDate: string | null = scraperResult.next_session_date || null;
  if (!nextSessionDate) {
    // البحث في الإجراءات عن أقرب جلسة مستقبلية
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

  // ── 1. تحديث بيانات الملف الرئيسية ──
  // تحقق هل الملف موجود في Neon DB (قد يكون في Supabase فقط)
  const [existingCase] = await db
    .select({ mahakim_status: cases.mahakim_status })
    .from(cases)
    .where(eq(cases.id, caseId))
    .catch(() => [undefined]);
  const caseExistsInNeon = !!existingCase;

  const previousJudgment = existingCase?.mahakim_status || null;
  const judgmentChanged =
    lastJudgment && previousJudgment && lastJudgment !== previousJudgment;

  if (caseExistsInNeon) {
    const updateData: Partial<typeof cases.$inferInsert> = {
      last_synced_at: new Date(),
      last_sync_result: scraperResult as any,
    };
    if (department) updateData.mahakim_department = department;
    if (nationalNumber) updateData.mahakim_national_number = nationalNumber;
    if (lastJudgment) updateData.mahakim_status = lastJudgment;
    if (judge) updateData.mahakim_judge = judge;
    if (caseType) updateData.mahakim_case_type = caseType;
    if (subject) updateData.mahakim_subject = subject;
    if (registrationDate) updateData.mahakim_registration_date = registrationDate;
    if (participationType) updateData.mahakim_participation_type = participationType;
    await db.update(cases).set(updateData).where(eq(cases.id, caseId)).catch(() => {});
  } else {
    console.log(`[saveScraperResult] الملف ${caseId} غير موجود في Neon — سيتم الحفظ في Supabase فقط`);
  }

  if (accessToken) {
    // تحديث حقول الملف المُستخرجة من بوابة محاكم
    // ملاحظة: فقط الأعمدة الموجودة في Supabase تُرسَل هنا
    // (mahakim_national_number وأعمدة أخرى موسّعة تحتاج migration منفصل)
    const supaUpdateData: Record<string, any> = {
      last_synced_at: new Date().toISOString(),
      last_sync_result: scraperResult,
    };
    if (department) supaUpdateData.mahakim_department = department;
    if (lastJudgment) supaUpdateData.mahakim_status = lastJudgment;
    if (judge) supaUpdateData.mahakim_judge = judge;
    await supabaseRequest(
      "PATCH",
      `cases?id=eq.${caseId}`,
      supaUpdateData,
      accessToken
    ).catch(() => {});

    // حذف الإجراءات القديمة المصدرها محاكم فوراً قبل إدراج الجديدة
    await supabaseRequest(
      "DELETE",
      `case_procedures?case_id=eq.${caseId}&source=eq.mahakim`,
      null,
      accessToken
    ).catch(() => {});
  }

  // ── 2. حفظ الإجراءات ──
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

    // Neon DB — فقط إذا كان الملف موجوداً (لتجنب FK violation)
    if (caseExistsInNeon && validProcedureRows.length > 0) {
      await db
        .delete(caseProcedures)
        .where(
          and(
            eq(caseProcedures.case_id, caseId),
            eq(caseProcedures.source, "mahakim")
          )
        )
        .catch(() => {});
      await db.insert(caseProcedures).values(validProcedureRows).catch(() => {});
    }

    // الإدراج في Supabase (الحذف القديم تم بالفعل في بداية التحديث)
    if (accessToken && validProcedureRows.length > 0) {
      await supabaseRequest(
        "POST",
        "case_procedures",
        validProcedureRows,
        accessToken
      ).catch(() => {});
    }
  }

  // ── 3. حفظ الأطراف ──
  const structuredParties: any[] = scraperResult.structured_parties || [];
  const allPartiesToSave =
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
        sort_order: i,
      }));

    const firstDefendant =
      newOpponents.find((o: any) => o.party_type === "defendant") ||
      newOpponents[0];

    // Neon DB — فقط إذا كان الملف موجوداً (لتجنب FK violation)
    if (caseExistsInNeon && newOpponents.length > 0) {
      await db.delete(caseOpponents).where(eq(caseOpponents.case_id, caseId)).catch(() => {});
      await db.insert(caseOpponents).values(newOpponents).catch(() => {});
      if (firstDefendant) {
        await db
          .update(cases)
          .set({ opposing_party: firstDefendant.name })
          .where(eq(cases.id, caseId))
          .catch(() => {});
      }
    }

    if (accessToken && newOpponents.length > 0) {
      await supabaseRequest(
        "DELETE",
        `case_opponents?case_id=eq.${caseId}`,
        null,
        accessToken
      ).catch((e: any) => console.error("[supabase] DELETE case_opponents:", e));
      const insertRes = await supabaseRequest(
        "POST",
        "case_opponents",
        newOpponents,
        accessToken
      ).catch((e: any) => { console.error("[supabase] POST case_opponents:", e); return null; });
      if (insertRes && !insertRes.ok) {
        const txt = await insertRes.text().catch(() => "");
        console.error(`[supabase] POST case_opponents failed ${insertRes.status}: ${txt}`);
      } else {
        console.log(`[supabase] ✓ حُفظت ${newOpponents.length} أطراف في Supabase`);
      }
      if (firstDefendant) {
        await supabaseRequest(
          "PATCH",
          `cases?id=eq.${caseId}`,
          { opposing_party: firstDefendant.name },
          accessToken
        ).catch((e: any) => console.error("[supabase] PATCH cases opposing_party:", e));
      }
    }
  }

  // ── 4. الجلسات ──
  let sessionId: string | null = null;
  const today = new Date().toISOString().split("T")[0];

  // استخراج الجلسات من Neon فقط إذا كان الملف موجوداً
  const existingSessions = caseExistsInNeon
    ? await db
        .select({
          id: courtSessions.id,
          user_id: courtSessions.user_id,
          session_date: courtSessions.session_date,
          status: courtSessions.status,
        })
        .from(courtSessions)
        .where(eq(courtSessions.case_id, caseId))
        .catch(() => [])
    : [];

  // إذا لم يُرسَل userId (مزامنة تلقائية)، نجلبه من الجلسات الموجودة
  if (!userId && existingSessions.length > 0) {
    userId = existingSessions[0].user_id ?? undefined;
  }

  const pastScheduled = existingSessions.filter(
    (s) => s.session_date < today && s.status === "scheduled"
  );

  // تحديث الجلسات الماضية في Neon
  if (caseExistsInNeon) {
    for (const ps of pastScheduled) {
      await db
        .update(courtSessions)
        .set({ status: "held", updated_at: new Date() } as any)
        .where(eq(courtSessions.id, ps.id))
        .catch(() => {});
    }
  }

  // تحديث الجلسات الماضية في Supabase
  // للملفات الموجودة في Neon: تحديث من خلال الـ IDs المعروفة
  // للملفات الموجودة في Supabase فقط: نجلب الجلسات ونحدّثها
  if (accessToken) {
    if (caseExistsInNeon && pastScheduled.length > 0) {
      for (const ps of pastScheduled) {
        await supabaseRequest(
          "PATCH",
          `court_sessions?id=eq.${ps.id}`,
          { status: "held" },
          accessToken
        ).catch(() => {});
      }
    } else if (!caseExistsInNeon) {
      // جلب الجلسات الماضية المجدولة من Supabase ثم تحديثها
      await supabaseRequest(
        "PATCH",
        `court_sessions?case_id=eq.${caseId}&session_date=lt.${today}&status=eq.scheduled`,
        { status: "held" },
        accessToken
      ).catch(() => {});
    }
  }

  // إنشاء/تحديث الجلسة المقبلة — يعمل أيضاً في المزامنة التلقائية (userId من الجلسات الموجودة)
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

    // Neon DB — فقط إذا كان الملف موجوداً
    if (caseExistsInNeon) {
      const existingSession = existingSessions.find(
        (s) => s.session_date === nextSessionDate
      );
      if (existingSession) {
        const updateFields: Record<string, any> = {
          updated_at: new Date(),
          status: "scheduled",
        };
        if (nextSessionTime) updateFields.session_time = nextSessionTime;
        if (nextSessionRoom) updateFields.court_room = nextSessionRoom;
        await db
          .update(courtSessions)
          .set(updateFields)
          .where(eq(courtSessions.id, existingSession.id))
          .catch(() => {});
        sessionId = existingSession.id;
        console.log(`[session] ✅ تحديث جلسة موجودة — ${nextSessionDate} (ملف ${caseId})`);
      } else {
        const [newSession] = await db
          .insert(courtSessions)
          .values(sessionData as any)
          .returning({ id: courtSessions.id })
          .catch(() => [null]);
        sessionId = newSession?.id || null;
        if (sessionId) {
          console.log(`[session] 📅 جلسة مقبلة جديدة أُضيفت تلقائياً — ${nextSessionDate} (ملف ${caseId})`);
        }
      }
    }

    if (accessToken) {
      const supaCheckRes = await fetch(
        `${SUPABASE_URL}/rest/v1/court_sessions?case_id=eq.${caseId}&session_date=eq.${nextSessionDate}&select=id`,
        {
          headers: {
            apikey: SUPABASE_ANON,
            Authorization: `Bearer ${accessToken}`,
          },
        }
      ).catch(() => null);
      const existingSupaSessions = supaCheckRes?.ok
        ? await supaCheckRes.json().catch(() => [])
        : [];

      if (existingSupaSessions.length > 0) {
        const supaUpdateFields: Record<string, any> = { status: "scheduled" };
        if (nextSessionTime) supaUpdateFields.session_time = nextSessionTime;
        if (nextSessionRoom) supaUpdateFields.court_room = nextSessionRoom;
        await supabaseRequest(
          "PATCH",
          `court_sessions?case_id=eq.${caseId}&session_date=eq.${nextSessionDate}`,
          supaUpdateFields,
          accessToken
        ).catch(() => {});
      } else {
        await supabaseRequest(
          "POST",
          "court_sessions",
          sessionData,
          accessToken
        ).catch(() => {});
        sessionId = sessionId || "created-in-supabase";
      }
    }
  }

  // ── 5. إشعارات ──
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

    if (caseExistsInNeon && notifMessages.length > 0) {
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
    } else if (caseExistsInNeon && nextSessionDate && sessionId) {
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
      }).catch((e) => console.warn("[mahakim] dispatch error:", e));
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
    const [job] = await db
      .select()
      .from(mahakim_sync_jobs)
      .where(eq(mahakim_sync_jobs.case_id, req.params.caseId))
      .orderBy(desc(mahakim_sync_jobs.created_at))
      .limit(1);
    return res.json(job || null);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/sync/:caseId — مزامنة ملف واحد مع قاعدة البيانات
// ═══════════════════════════════════════════════════════════════
router.post("/sync/:caseId", async (req: Request, res: Response) => {
  const { caseId } = req.params;
  const { userId, accessToken, appealCourt, firstInstanceCourt, caseNumber } = req.body;

  try {
    // البحث عن الملف في Neon DB (اختياري — قد يكون الملف في Supabase فقط)
    const [caseRow] = await db
      .select()
      .from(cases)
      .where(eq(cases.id, caseId))
      .catch(() => [undefined]);

    // بناء الـ payload: نأخذ من الـ body أولاً، ثم من DB كاحتياط
    let payload: any = null;
    const effectiveCaseNumber = caseNumber || caseRow?.case_number || "";

    if (appealCourt && effectiveCaseNumber) {
      // استخدام محكمة الاستئناف المُرسَلة من الـ frontend
      const parsed = parseCaseNumber(effectiveCaseNumber);
      if (parsed) {
        payload = {
          ...parsed,
          court: appealCourt,
          search_primary: !!firstInstanceCourt,
          primary_court: firstInstanceCourt || "",
        };
      }
    } else if (caseRow) {
      // الملف موجود في Neon — buildSearchPayload يحسب محكمة الاستئناف تلقائياً
      payload = buildSearchPayload(caseRow);
    } else if (!appealCourt && effectiveCaseNumber && accessToken) {
      // الملف في Supabase فقط — نجلب بياناته لمعرفة المحكمة
      try {
        const supaRes = await supabaseRequest("GET", `cases?id=eq.${caseId}&select=court,court_level,mahakim_appellate_court`, null, accessToken);
        if (supaRes.ok) {
          const supaData = await supaRes.json();
          const supaCase = Array.isArray(supaData) ? supaData[0] : supaData;
          if (supaCase) {
            const resolvedAppeal = supaCase.mahakim_appellate_court || resolveAppealCourtFromName(supaCase.court);
            if (resolvedAppeal && effectiveCaseNumber) {
              const parsed = parseCaseNumber(effectiveCaseNumber);
              if (parsed) {
                const isFirstInstance = (supaCase.court_level || "first_instance") === "first_instance";
                payload = {
                  ...parsed,
                  court: resolvedAppeal,
                  search_primary: isFirstInstance,
                  primary_court: isFirstInstance ? (supaCase.court || "") : "",
                };
              }
            }
          }
        }
      } catch (_e) { /* تجاهل أخطاء جلب Supabase */ }
    }

    // محاولة أخيرة: حساب محكمة الاستئناف من رقم الملف فقط إن أمكن
    if (!payload && effectiveCaseNumber) {
      const parsed = parseCaseNumber(effectiveCaseNumber);
      if (parsed && caseRow?.court) {
        const autoAppeal = resolveAppealCourtFromName(caseRow.court);
        if (autoAppeal) {
          payload = { ...parsed, court: autoAppeal, search_primary: true, primary_court: caseRow.court };
        }
      }
    }

    if (!payload)
      return res.status(400).json({
        error: "لم يتم التعرف على محكمة الاستئناف — تحقق من أن اسم المحكمة مُدرَج بشكل صحيح في بيانات الملف",
      });

    // UUID صالح كقيمة افتراضية إذا لم يُرسَل userId
    const isValidUUID = (s: string) =>
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
    const effectiveUserId =
      userId && isValidUUID(userId)
        ? userId
        : "00000000-0000-0000-0000-000000000000";

    // إنشاء مهمة مزامنة في DB بحالة "running"
    const [job] = await db
      .insert(mahakim_sync_jobs)
      .values({
        case_id: caseId,
        user_id: effectiveUserId,
        case_number: effectiveCaseNumber,
        status: "running",
        request_payload: payload as any,
      })
      .returning();

    // إرجاع jobId فوراً للـ hook ليبدأ الاستقصاء
    res.json({ success: true, jobId: job.id });

    // تشغيل المزامنة في الخلفية
    (async () => {
      try {
        const result = await callMahakimAPI(payload!);

        if (result.status !== "success") {
          await db
            .update(mahakim_sync_jobs)
            .set({
              status: "failed",
              error_message: result.error || "لم يُعثر على الملف في بوابة محاكم",
              updated_at: new Date(),
              completed_at: new Date(),
            })
            .where(eq(mahakim_sync_jobs.id, job.id));
          return;
        }

        const saved = await saveScraperResult(caseId, result, effectiveUserId, accessToken, payload?.court);

        await db
          .update(mahakim_sync_jobs)
          .set({
            status: "completed",
            result_data: saved as any,
            next_session_date: saved.next_session_date,
            updated_at: new Date(),
            completed_at: new Date(),
          })
          .where(eq(mahakim_sync_jobs.id, job.id));
      } catch (err: any) {
        console.error("[sync]", err.message);
        await db
          .update(mahakim_sync_jobs)
          .set({
            status: "failed",
            error_message: err.message,
            updated_at: new Date(),
            completed_at: new Date(),
          })
          .where(eq(mahakim_sync_jobs.id, job.id));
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
router.post("/sync-all", async (req: Request, res: Response) => {
  const { userId: rawUserId, accessToken } = req.body;
  const isValidUUID = (s: string) =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
  const userId =
    rawUserId && isValidUUID(rawUserId) ? rawUserId : undefined;

  try {
    const allCases = await db
      .select()
      .from(cases)
      .where(and(isNotNull(cases.case_number), eq(cases.status, "active")));

    const results: any[] = [];

    for (const c of allCases) {
      const payload = buildSearchPayload(c);
      if (!payload) {
        results.push({
          case_id: c.id,
          status: "skipped",
          reason: "بيانات غير مكتملة",
        });
        continue;
      }

      try {
        const result = await callMahakimAPI(payload);
        if (result.status === "success") {
          const saved = await saveScraperResult(
            c.id,
            result,
            userId,
            accessToken
          );
          results.push({
            case_id: c.id,
            case_number: c.case_number,
            status: "success",
            ...saved,
          });
        } else {
          results.push({
            case_id: c.id,
            case_number: c.case_number,
            status: result.status,
            error: result.error,
          });
        }
      } catch (err: any) {
        results.push({
          case_id: c.id,
          case_number: c.case_number,
          status: "error",
          error: err.message,
        });
      }
    }

    return res.json({
      total: allCases.length,
      synced: results.filter((r) => r.status === "success").length,
      failed: results.filter((r) => r.status === "error").length,
      skipped: results.filter((r) => r.status === "skipped").length,
      results,
    });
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

    const expiredSessions = await db
      .select({
        case_id: courtSessions.case_id,
        session_date: courtSessions.session_date,
      })
      .from(courtSessions)
      .where(
        and(
          lt(courtSessions.session_date, today),
          eq(courtSessions.status, "scheduled")
        )
      );

    if (expiredSessions.length === 0) {
      return res.json({
        message: "لا توجد جلسات منتهية تحتاج مزامنة",
        checked: 0,
        synced: 0,
      });
    }

    const latestExpiredByCase = new Map<string, string>();
    for (const s of expiredSessions) {
      const current = latestExpiredByCase.get(s.case_id);
      if (!current || s.session_date > current) {
        latestExpiredByCase.set(s.case_id, s.session_date);
      }
    }

    const caseIds = [...latestExpiredByCase.keys()];
    const allCases = await db.select().from(cases).where(isNotNull(cases.case_number));
    const toSync = allCases.filter((c) => caseIds.includes(c.id));

    if (toSync.length === 0) {
      return res.json({
        message: "جميع الملفات المتأثرة مُزامَنة وفق الجدول الزمني المحدد",
        checked: latestExpiredByCase.size,
        synced: 0,
      });
    }

    const now = new Date();
    const results: any[] = [];

    for (const c of toSync) {
      const payload = buildSearchPayload(c as any);
      if (!payload) {
        results.push({
          case_id: c.id,
          status: "skipped",
          reason: "بيانات المحكمة ناقصة",
        });
        continue;
      }

      const latestDate = latestExpiredByCase.get(c.id)!;
      const sessionDt = new Date(latestDate + "T00:00:00");
      const hoursElapsed = Math.round(
        (now.getTime() - sessionDt.getTime()) / (60 * 60 * 1000)
      );
      const attempt = hoursElapsed >= 48 ? 2 : 1;

      try {
        const result = await callMahakimAPI(payload);
        if (result.status === "success") {
          const saved = await saveScraperResult(c.id, result);
          console.log(
            `[auto-sync] ملف ${c.case_number} | محاولة ${attempt} (بعد ${hoursElapsed}ساعة): جلسات أُغلقت=${saved.sessions_closed}, جلسة قادمة=${saved.next_session_date || "لا"}, حكم تغيّر=${saved.judgment_changed}`
          );
          results.push({
            case_id: c.id,
            case_number: c.case_number,
            attempt,
            hours_since_session: hoursElapsed,
            status: "success",
            sessions_closed: saved.sessions_closed,
            next_session_date: saved.next_session_date,
            judgment_changed: saved.judgment_changed,
          });
        } else {
          results.push({
            case_id: c.id,
            attempt,
            status: result.status,
            error: result.error,
          });
        }
      } catch (err: any) {
        results.push({ case_id: c.id, attempt, status: "error", error: err.message });
      }
    }

    return res.json({
      checked: latestExpiredByCase.size,
      synced: toSync.length,
      results,
    });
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
    // ── 1. PING: فحص الاتصال قبل أي جلب ──────────────────────────────────
    // نستخدم getAppealCourts كـ ping خفيف (لا يحمّل السيرفر)
    try {
      await getAppealCourts("1101");
    } catch (_pingErr) {
      console.warn("[retry] ⛔ ping فشل — mahakim.ma غير متاح، تأجيل الجلب");
      return res.json({
        retried: 0,
        skipped: true,
        reason: "API غير متاح حالياً، سيُعاد المحاولة في الدورة القادمة",
      });
    }

    // ── 2. جلب الملفات الفاشلة (شبكة فقط، > 25 دقيقة) ───────────────────
    const MIN_RETRY_GAP_MS = 25 * 60 * 1000;
    const cutoff = new Date(Date.now() - MIN_RETRY_GAP_MS);

    const failedJobs = await db
      .select({
        case_id: mahakim_sync_jobs.case_id,
        error_message: mahakim_sync_jobs.error_message,
        updated_at: mahakim_sync_jobs.updated_at,
      })
      .from(mahakim_sync_jobs)
      .where(
        and(
          eq(mahakim_sync_jobs.status, "failed"),
          lt(mahakim_sync_jobs.updated_at, cutoff)
        )
      )
      .orderBy(desc(mahakim_sync_jobs.updated_at));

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
        job.error_message.includes("socket");
      if (isNetworkError) networkFailedCases.push(job.case_id);
    }

    if (networkFailedCases.length === 0) {
      return res.json({ retried: 0, message: "لا توجد ملفات تحتاج إعادة محاولة" });
    }

    // أقصى 5 ملفات في كل دورة
    const toRetry = networkFailedCases.slice(0, 5);

    const caseRows = await db
      .select()
      .from(cases)
      .where(and(isNotNull(cases.case_number), eq(cases.status, "active")));

    const matchedCases = caseRows.filter((c) => toRetry.includes(c.id));

    const results: any[] = [];

    for (const c of matchedCases) {
      const payload = buildSearchPayload(c as any);
      if (!payload) {
        results.push({ case_id: c.id, status: "skipped", reason: "بيانات المحكمة ناقصة" });
        continue;
      }

      const [job] = await db
        .insert(mahakim_sync_jobs)
        .values({
          case_id: c.id,
          user_id: "00000000-0000-0000-0000-000000000000",
          case_number: c.case_number || "",
          status: "running",
          request_payload: payload as any,
        })
        .returning();

      try {
        const result = await callMahakimAPI(payload);

        if (result.status === "success") {
          const saved = await saveScraperResult(c.id, result);

          await db
            .update(mahakim_sync_jobs)
            .set({
              status: "completed",
              result_data: saved as any,
              next_session_date: saved.next_session_date,
              updated_at: new Date(),
              completed_at: new Date(),
            })
            .where(eq(mahakim_sync_jobs.id, job.id));

          // ── 3. شرط 24 ساعة: إذا الجلسة القادمة خلال 24 ساعة ─────────────
          const nextDateStr = saved.next_session_date;
          const msUntilNext = nextDateStr
            ? new Date(nextDateStr + "T00:00:00").getTime() - Date.now()
            : null;
          const sessionWithin24h =
            msUntilNext !== null &&
            msUntilNext > 0 &&
            msUntilNext <= 24 * 60 * 60 * 1000;

          if (sessionWithin24h) {
            // توقف إعادة المحاولة لهذا الملف — الجلسة قريبة جداً
            // جلب فوري إضافي للحصول على أحدث بيانات الجلسة المقبلة
            console.log(
              `[retry] ⏰ ${c.case_number} — جلسة خلال 24 ساعة (${nextDateStr})، جلب فوري للتحديث`
            );

            try {
              const freshResult = await callMahakimAPI(payload);
              if (freshResult.status === "success") {
                const freshSaved = await saveScraperResult(c.id, freshResult);
                console.log(
                  `[retry] 🔄 ${c.case_number} — تحديث الجلسة القادمة تم، الجلسة: ${freshSaved.next_session_date}`
                );
                results.push({
                  case_id: c.id,
                  case_number: c.case_number,
                  status: "success",
                  note: "session_within_24h_refreshed",
                  next_session_date: freshSaved.next_session_date,
                });
              } else {
                results.push({
                  case_id: c.id,
                  case_number: c.case_number,
                  status: "success",
                  note: "session_within_24h_refresh_failed",
                  next_session_date: nextDateStr,
                });
              }
            } catch (_freshErr) {
              results.push({
                case_id: c.id,
                case_number: c.case_number,
                status: "success",
                note: "session_within_24h_refresh_error",
                next_session_date: nextDateStr,
              });
            }
          } else {
            results.push({
              case_id: c.id,
              case_number: c.case_number,
              status: "success",
              next_session_date: nextDateStr,
            });
            console.log(`[retry] ✅ ${c.case_number} — نجح الجلب`);
          }
        } else {
          await db
            .update(mahakim_sync_jobs)
            .set({
              status: "failed",
              error_message: result.error || "لا نتائج",
              updated_at: new Date(),
              completed_at: new Date(),
            })
            .where(eq(mahakim_sync_jobs.id, job.id));
          results.push({ case_id: c.id, status: result.status });
        }
      } catch (err: any) {
        await db
          .update(mahakim_sync_jobs)
          .set({
            status: "failed",
            error_message: err.message,
            updated_at: new Date(),
            completed_at: new Date(),
          })
          .where(eq(mahakim_sync_jobs.id, job.id));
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
    const jobs = await db
      .select()
      .from(mahakim_sync_jobs)
      .orderBy(mahakim_sync_jobs.created_at);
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
    const procs = await db
      .select()
      .from(caseProcedures)
      .where(eq(caseProcedures.case_id, req.params.caseId))
      .orderBy(caseProcedures.action_date);
    return res.json(procs);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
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
