import { Router, Request, Response } from "express";
import { db } from "../db.js";
import { cases, caseProcedures, mahakim_sync_jobs, caseOpponents, courtSessions, notifications } from "../../shared/schema.js";
import { eq, isNotNull, and, desc, lt, ne } from "drizzle-orm";

const router = Router();

// ── تحليل رقم الملف "1/1611/2026" → { numero, code, annee } ──
function parseCaseNumber(caseNumber: string) {
  const parts = caseNumber.trim().split("/");
  if (parts.length === 3) {
    return { numero: parts[0].trim(), code: parts[1].trim(), annee: parts[2].trim() };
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
    // للمحاكم الابتدائية نحتاج محكمة الاستئناف + اسم المحكمة الابتدائية
    const appellateCourt = c.mahakim_appellate_court || "";
    if (!appellateCourt) return null; // لا يمكن البحث بدون محكمة الاستئناف

    return {
      ...parsed,
      court: appellateCourt,
      search_primary: true,
      primary_court: c.court || "",
    };
  } else {
    // محاكم الاستئناف مباشرة
    return {
      ...parsed,
      court: c.court || "",
      search_primary: false,
    };
  }
}

// ── استدعاء سكريبر Python عبر HTTP ──
const PYTHON_SCRAPER_URL = process.env.SCRAPER_URL || "http://localhost:8000";
const GAS_BRIDGE_URL    = process.env.GAS_BRIDGE_URL || "";

// ── تحويل استجابة GAS إلى نفس صيغة استجابة Python scraper ──
function normalizeGasResponse(gasResult: any, payload: any): any {
  const ci = gasResult.caseInfo || {};

  const judge =
    ci.juge || ci.magistrat || ci.juge_instructeur || ci.rapporteur ||
    ci.judge || ci["القاضي"] || ci["المقرر"] || ci["المستشار"] || "";

  const caseType =
    ci.typeAffaire || ci.typeDossier || ci.type_affaire ||
    ci.type || ci["نوع"] || ci["نوع الملف"] || "";

  const subject =
    ci.objet || ci.subject || ci.description ||
    ci["الموضوع"] || ci["الموضوع"] || "";

  const registrationDate =
    ci.dateEnregistrement || ci.date_enregistrement ||
    ci["تاريخ التسجيل"] || "";

  const nationalNumber =
    ci.numeroNational || ci.numero_national ||
    ci["الرقم الوطني"] || ci["الرقم الوطني للملف"] || "";

  const lastJudgment =
    ci.dernierJugement || ci.dernierDecision || ci.decision ||
    ci["آخر حكم"] || ci["آخر قرار"] || "";

  const department =
    ci.section || ci.chambre || ci["الشعبة"] || ci["div"] || "";

  const procedures = (gasResult.procedures || []).map((p: any, i: number) => ({
    date: p.date || null,
    hearing_date: p.date || null,
    session_type: p.action || "",
    action_type: p.action || "",
    decision: p.decision || "",
    next_session_date: p.nextDate || null,
    sort_order: i + 1,
  }));

  return {
    status: "success",
    source: gasResult.source || "gas_bridge",
    case_number: `${(payload as any).numero}/${(payload as any).code}/${(payload as any).annee}`,
    case_card: {
      department,
      national_number: nationalNumber,
      last_judgment:   lastJudgment,
      judge,
      case_type:       caseType,
      subject,
      registration_date: registrationDate,
      session_time:    ci.heure   || ci["الساعة"]  || "",
      court_room:      ci.salle   || ci["القاعة"]  || "",
    },
    procedures,
    parties: [],
    structured_parties: [],
    next_session_date: gasResult.nextSessionDate || null,
    next_session_time: ci.heure || ci["الساعة"] || "",
    next_session_room: ci.salle || ci["القاعة"] || "",
    api_responses:     [{ url: "gas_bridge", status: 200, body: JSON.stringify(ci).slice(0, 800) }],
    gas_logs:          gasResult.logs || [],
    raw_caseInfo:      ci,
  };
}

// ── استدعاء Google Apps Script Bridge ──
async function callGasBridge(payload: Record<string, unknown>): Promise<any> {
  console.log(`[GAS] Calling bridge: ${payload.numero}/${payload.code}/${payload.annee}`);

  const gasPayload: Record<string, unknown> = {
    action: "search",
    numero: payload.numero,
    code:   payload.code,
    annee:  payload.annee,
  };

  if (payload.search_primary && payload.primary_court) {
    gasPayload.appealCourt   = payload.court;
    gasPayload.primaryCourt  = payload.primary_court;
  } else {
    gasPayload.appealCourt   = payload.court;
  }

  const controller = new AbortController();
  const timer      = setTimeout(() => controller.abort(), 120_000);

  try {
    const res = await fetch(GAS_BRIDGE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body:    JSON.stringify(gasPayload),
      signal:  controller.signal,
    });

    clearTimeout(timer);

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`GAS Bridge HTTP ${res.status}: ${text.slice(0, 200)}`);
    }

    const gasResult = await res.json();
    console.log(`[GAS] status=${gasResult.status} source=${gasResult.source}`);
    if (gasResult.logs) console.log(`[GAS] Logs: ${gasResult.logs.slice(-5).join(" | ")}`);

    if (gasResult.status === "success") {
      return normalizeGasResponse(gasResult, payload);
    }

    throw new Error(
      `GAS: ${gasResult.error || gasResult.reason || "no_data"} | ` +
      `${(gasResult.logs || []).slice(-3).join(", ")}`
    );
  } finally {
    clearTimeout(timer);
  }
}

async function callScraper(payload: object): Promise<any> {
  // ── أولوية: GAS Bridge (يعمل من أي موقع جغرافي) ──
  if (GAS_BRIDGE_URL) {
    return callGasBridge(payload as Record<string, unknown>);
  }
  // ── احتياطي: Python Playwright scraper (يحتاج IP مغربي) ──
  const res = await fetch(`${PYTHON_SCRAPER_URL}/api/search`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`Python scraper error ${res.status}: ${text.slice(0, 200)}`);
  }
  return res.json();
}

// ── الكشف عن الحكم النهائي ──
function isFinalJudgment(text: string | null | undefined): boolean {
  if (!text) return false;
  const finalKeywords = ["حكم نهائي", "قرار نهائي", "قضى نهائيا", "البت نهائيا", "حكم بات", "حكم قطعي", "حائز لقوة الشيء المقضي", "حكم حضوري قابل للتنفيذ"];
  return finalKeywords.some(kw => text.includes(kw));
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
      "apikey": SUPABASE_ANON,
      "Authorization": `Bearer ${accessToken}`,
      "Prefer": "return=minimal",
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
async function saveScraperResult(caseId: string, scraperResult: any, userId?: string, accessToken?: string) {
  const card = scraperResult.case_card || {};
  const rawApi: any = card.raw_api || {};
  const procedures: any[] = scraperResult.procedures || [];
  const partiesRaw: string[] = scraperResult.parties || [];
  const nextSessionDate: string | null = scraperResult.next_session_date || null;
  const nextSessionTime: string | null = scraperResult.next_session_time || null;
  const nextSessionRoom: string | null = scraperResult.next_session_room || null;

  // دالة مساعدة لإيجاد قيمة في raw_api بمطابقة جزئية
  const apiVal = (...keys: string[]): string => {
    for (const k of keys) {
      for (const [ak, av] of Object.entries(rawApi)) {
        if (ak.toLowerCase().includes(k.toLowerCase()) || k.toLowerCase().includes(ak.toLowerCase())) {
          return av != null ? String(av) : "";
        }
      }
    }
    return "";
  };

  const department        = card.department         || apiVal("section", "chambre", "شعبة", "div");
  const nationalNumber    = card.national_number    || apiVal("numeroNational", "national", "numero_national");
  const lastJudgment      = card.last_judgment      || apiVal("dernierDecision", "derniereDecision", "decision", "jugement");
  const judge             = card.judge              || apiVal("juge", "judge", "القاضي", "المقرر");
  const subject           = card.subject            || apiVal("subject", "objet", "الموضوع", "sujet");
  const caseType          = card.case_type          || apiVal("typeAffaire", "typeDossier", "نوع", "type");
  const registrationDate  = card.registration_date  || apiVal("dateEnregistrement", "dateInscription", "تسجيل");
  const participationType = card.participation_type || scraperResult.participation_type || "";

  // ── 1. تحديث بيانات الملف الرئيسية (Neon DB) ──
  // نقرأ الحالة القديمة للكشف عن التغييرات (الأحكام الجديدة)
  const [existingCase] = await db.select({
    mahakim_status: cases.mahakim_status,
  }).from(cases).where(eq(cases.id, caseId));
  const previousJudgment = existingCase?.mahakim_status || null;
  const judgmentChanged = lastJudgment && previousJudgment && lastJudgment !== previousJudgment;

  const updateData: Partial<typeof cases.$inferInsert> = {
    last_synced_at: new Date(),
    last_sync_result: scraperResult as any,
  };

  if (department)        updateData.mahakim_department        = department;
  if (nationalNumber)    updateData.mahakim_national_number   = nationalNumber;
  if (lastJudgment)      updateData.mahakim_status            = lastJudgment;
  if (judge)             updateData.mahakim_judge              = judge;
  if (caseType)          updateData.mahakim_case_type          = caseType;
  if (subject)           updateData.mahakim_subject            = subject;
  if (registrationDate)  updateData.mahakim_registration_date  = registrationDate;
  if (participationType) updateData.mahakim_participation_type = participationType;

  await db.update(cases).set(updateData).where(eq(cases.id, caseId));

  // تحديث بيانات الملف في Supabase (فقط الأعمدة الموجودة في Supabase)
  if (accessToken) {
    const supaUpdateData: Record<string, any> = { last_synced_at: new Date().toISOString() };
    if (department)   supaUpdateData.mahakim_department = department;
    if (lastJudgment) supaUpdateData.mahakim_status = lastJudgment;
    if (judge)        supaUpdateData.mahakim_judge = judge;
    // ملاحظة: mahakim_national_number غير موجود في Supabase cases table
    await supabaseRequest("PATCH", `cases?id=eq.${caseId}`, supaUpdateData, accessToken).catch(() => {});
  }

  // ── 2. حفظ الإجراءات (احذف القديمة وأعد الإدراج) ──
  if (procedures.length > 0) {
    await db.delete(caseProcedures)
      .where(and(eq(caseProcedures.case_id, caseId), eq(caseProcedures.source, "mahakim")));

    const procedureRows = procedures.map((proc: any) => {
      const actionType   = proc["نوع الإجراء"] || proc["الإجراء"] || proc["col_1"] || "";
      const actionDate   = proc["تاريخ الإجراء"] || proc["التاريخ"] || proc["col_0"] || "";
      const decision     = proc["القرار"] || proc["الحكم"] || proc["col_2"] || "";
      const nextSession  = proc["تاريخ الجلسة المقبلة"] || proc["الجلسة القادمة"] || proc["col_3"] || "";
      return {
        case_id: caseId,
        action_type: actionType,
        action_date: actionDate,
        decision: decision,
        next_session_date: nextSession || null,
        source: "mahakim",
        is_manual: false,
      };
    }).filter((r: any) => r.action_type || r.action_date);

    // فلترة الصفوف الفارغة أو رسائل "لا توجد / لا يوجد نتيجة"
    const noResultPattern = /^لا (توج|يوج)/;
    const validProcedureRows = procedureRows.filter((r: any) => 
      (r.action_type || r.action_date) &&
      !noResultPattern.test(String(r.action_date || "")) &&
      !noResultPattern.test(String(r.action_type || ""))
    );
    if (validProcedureRows.length > 0) {
      await db.insert(caseProcedures).values(validProcedureRows);
    }

    // حفظ الإجراءات في Supabase أيضاً
    if (accessToken && validProcedureRows.length > 0) {
      // احذف القديمة أولاً
      await supabaseRequest("DELETE", `case_procedures?case_id=eq.${caseId}&source=eq.mahakim`, null, accessToken).catch(() => {});
      // أضف الجديدة
      await supabaseRequest("POST", "case_procedures", validProcedureRows, accessToken).catch(() => {});
    }
  }

  // ── 3. حفظ الأطراف — احذف القديمة وأعد الإدراج بالكامل عند كل مزامنة ──
  const structuredParties: any[] = scraperResult.structured_parties || [];
  const allPartiesToSave = structuredParties.length > 0
    ? structuredParties
    : partiesRaw.map((p: string, i: number) => ({ name: p, party_type: "defendant", sort_order: i }));

  if (allPartiesToSave.length > 0) {
    // احذف جميع الأطراف القديمة لهذا الملف
    await db.delete(caseOpponents).where(eq(caseOpponents.case_id, caseId));

    // أعد إدراج الأطراف الجديدة
    const newOpponents = allPartiesToSave
      .filter((p: any) => p.name && p.name.trim())
      .map((p: any, i: number) => ({
        case_id: caseId,
        name: p.name.trim(),
        party_type: p.party_type || "defendant",
        sort_order: i,
      }));

    if (newOpponents.length > 0) {
      await db.insert(caseOpponents).values(newOpponents);

      // تحديث opposing_party في cases بأول مدعى عليه
      const firstDefendant = newOpponents.find((o: any) => o.party_type === "defendant") || newOpponents[0];
      if (firstDefendant) {
        await db.update(cases).set({ opposing_party: firstDefendant.name }).where(eq(cases.id, caseId));
      }

      // مزامنة مع Supabase — احذف القديمة وأعد الإدراج
      if (accessToken) {
        await supabaseRequest("DELETE", `case_opponents?case_id=eq.${caseId}`, null, accessToken).catch(() => {});
        await supabaseRequest("POST", "case_opponents", newOpponents, accessToken).catch(() => {});
        if (firstDefendant) {
          await supabaseRequest("PATCH", `cases?id=eq.${caseId}`, { opposing_party: firstDefendant.name }, accessToken).catch(() => {});
        }
      }
    }
  }

  // ── 4. الجلسات — تمييز المنتهية + تحديث/إنشاء الجلسة القادمة ──
  let sessionId: string | null = null;
  const today = new Date().toISOString().split("T")[0]; // "YYYY-MM-DD"

  // جلب جميع جلسات هذا الملف
  const existingSessions = await db
    .select({ id: courtSessions.id, session_date: courtSessions.session_date, status: courtSessions.status })
    .from(courtSessions)
    .where(eq(courtSessions.case_id, caseId));

  // ❶ الجلسات التي مضى تاريخها وما زالت "scheduled" → حوّلها لـ "held"
  const pastScheduled = existingSessions.filter(
    s => s.session_date < today && s.status === "scheduled"
  );
  for (const ps of pastScheduled) {
    await db.update(courtSessions)
      .set({ status: "held", updated_at: new Date() } as any)
      .where(eq(courtSessions.id, ps.id));
  }
  // مزامنة الجلسات المنتهية مع Supabase
  if (accessToken && pastScheduled.length > 0) {
    for (const ps of pastScheduled) {
      await supabaseRequest(
        "PATCH",
        `court_sessions?id=eq.${ps.id}`,
        { status: "held" },
        accessToken
      ).catch(() => {});
    }
  }

  // ❷ إنشاء / تحديث الجلسة القادمة الجديدة
  if (nextSessionDate && userId) {
    const sessionNotes = subject ? `جلسة بشأن: ${subject}` : "جلسة تلقائية من بوابة محاكم";

    const sessionData: Record<string, any> = {
      case_id: caseId,
      user_id: userId,
      session_date: nextSessionDate,
      required_action: "attend",
      status: "scheduled",
      notes: sessionNotes,
    };
    if (nextSessionTime) sessionData.session_time = nextSessionTime;
    if (nextSessionRoom) sessionData.court_room   = nextSessionRoom;

    const existingSession = existingSessions.find(s => s.session_date === nextSessionDate);

    if (existingSession) {
      // حدّث الجلسة الموجودة بأحدث البيانات (الساعة / القاعة)
      const updateFields: Record<string, any> = { updated_at: new Date(), status: "scheduled" };
      if (nextSessionTime) updateFields.session_time = nextSessionTime;
      if (nextSessionRoom) updateFields.court_room   = nextSessionRoom;
      await db.update(courtSessions).set(updateFields).where(eq(courtSessions.id, existingSession.id));
      sessionId = existingSession.id;
    } else {
      // أنشئ جلسة جديدة
      const [newSession] = await db.insert(courtSessions).values(sessionData as any).returning({ id: courtSessions.id });
      sessionId = newSession?.id || null;
    }

    // مزامنة مع Supabase — تحديث أو إنشاء
    if (accessToken) {
      const supaCheckRes = await fetch(
        `${SUPABASE_URL}/rest/v1/court_sessions?case_id=eq.${caseId}&session_date=eq.${nextSessionDate}&select=id`,
        { headers: { "apikey": SUPABASE_ANON, "Authorization": `Bearer ${accessToken}` } }
      ).catch(() => null);
      const existingSupaSessions = supaCheckRes?.ok ? await supaCheckRes.json().catch(() => []) : [];

      if (existingSupaSessions.length > 0) {
        const supaUpdateFields: Record<string, any> = { status: "scheduled" };
        if (nextSessionTime) supaUpdateFields.session_time = nextSessionTime;
        if (nextSessionRoom) supaUpdateFields.court_room   = nextSessionRoom;
        await supabaseRequest(
          "PATCH",
          `court_sessions?case_id=eq.${caseId}&session_date=eq.${nextSessionDate}`,
          supaUpdateFields,
          accessToken
        ).catch(() => {});
      } else {
        await supabaseRequest("POST", "court_sessions", sessionData, accessToken).catch(() => {});
        sessionId = sessionId || "created-in-supabase";
      }
    }
  }

  // ── 5. إشعارات تلقائية ──
  if (userId) {
    const notifMessages: string[] = [];

    // ❶ إشعار الجلسة المقبلة الجديدة
    if (nextSessionDate && sessionId) {
      const timeStr = nextSessionTime ? ` الساعة ${nextSessionTime}` : "";
      const roomStr = nextSessionRoom ? ` قاعة ${nextSessionRoom}` : "";
      notifMessages.push(`📅 جلسة مقبلة: ${nextSessionDate}${timeStr}${roomStr}${subject ? ` — ${subject}` : ""}`);
    }

    // ❷ إشعار الجلسات التي أُغلقت تلقائياً
    if (pastScheduled.length > 0) {
      notifMessages.push(`🔔 تم إغلاق ${pastScheduled.length} جلسة منتهية تلقائياً`);
    }

    // ❸ إشعار تغيّر الحكم (حكم تمهيدي جديد أو حكم قطعي)
    if (judgmentChanged) {
      const isNowFinal = isFinalJudgment(lastJudgment);
      const emoji = isNowFinal ? "⚖️" : "📋";
      const label = isNowFinal ? "حكم قطعي" : "حكم جديد";
      notifMessages.push(`${emoji} ${label}: ${lastJudgment}`);
    } else if (lastJudgment && !previousJudgment && isFinalJudgment(lastJudgment)) {
      // أول مزامنة وفيها حكم نهائي
      notifMessages.push(`⚖️ تنبيه: الملف صدر فيه حكم نهائي — ${lastJudgment}`);
    }

    // ❹ إشعار عام إذا لا جلسة قادمة (ملف في انتظار)
    if (procedures.length > 0 && !nextSessionDate && !lastJudgment) {
      notifMessages.push(`✅ تم تحديث ${procedures.length} إجراء من بوابة محاكم`);
    }

    for (const message of notifMessages) {
      await db.insert(notifications).values({
        user_id: userId,
        case_id: caseId,
        ...(sessionId ? { session_id: sessionId } : {}),
        message,
        is_read: false,
      });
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
// POST /api/mahakim/preview — معاينة الملف قبل الاستيراد (بدون حفظ)
// ═══════════════════════════════════════════════════════════════
router.post("/preview", async (req: Request, res: Response) => {
  const { caseNumber, appealCourt, firstInstanceCourt } = req.body;

  if (!caseNumber) return res.status(400).json({ error: "رقم الملف مطلوب" });
  if (!appealCourt) return res.status(400).json({ error: "محكمة الاستئناف مطلوبة" });

  const parsed = parseCaseNumber(caseNumber);
  if (!parsed) return res.status(400).json({ error: "رقم الملف غير صالح — الصيغة المطلوبة: رقم/رمز/سنة" });

  const payload = {
    ...parsed,
    court: appealCourt,
    search_primary: !!firstInstanceCourt,
    primary_court: firstInstanceCourt || "",
  };

  try {
    const result = await callScraper(payload);

    if (result.status !== "success") {
      const msg =
        result.status === "no_results"
          ? "لم يتم العثور على هذا الملف في بوابة محاكم — تحقق من رقم الملف والمحكمة"
          : result.status === "blocked"
          ? "تم حظر الوصول مؤقتاً من بوابة محاكم — حاول مجدداً بعد قليل"
          : result.error || "حدث خطأ أثناء البحث";
      return res.status(200).json({ status: result.status || "error", message: msg });
    }

    return res.json({
      status: "success",
      case_card: result.case_card || {},
      parties: result.structured_parties || [],
      procedures: result.procedures || [],
      next_session_date: result.next_session_date || null,
      next_session_time: result.next_session_time || null,
      next_session_room: result.next_session_room || null,
      raw_result: result,
    });
  } catch (err: any) {
    console.error("[preview] scraper error:", err);
    return res.status(500).json({ error: err.message || "خطأ في الاتصال بخدمة المحاكم" });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/save-preview/:caseId — حفظ نتيجة معاينة مسبقة
// ═══════════════════════════════════════════════════════════════
router.post("/save-preview/:caseId", async (req: Request, res: Response) => {
  const { caseId } = req.params;
  const { rawResult, userId, accessToken } = req.body;

  if (!rawResult) return res.status(400).json({ error: "rawResult مطلوب" });

  try {
    await saveScraperResult(caseId, rawResult, userId, accessToken);

    const card = rawResult.case_card || {};
    const structuredParties: any[] = rawResult.structured_parties || [];
    const procedures: any[] = rawResult.procedures || [];

    return res.json({
      status: "success",
      procedures_saved: procedures.length,
      opponents_saved: structuredParties.length,
      national_number: card.national_number || null,
      session_created: !!rawResult.next_session_date,
      last_judgment: card.last_judgment || null,
      is_final_judgment: isFinalJudgment(card.last_judgment),
    });
  } catch (err: any) {
    console.error("[save-preview] error:", err);
    return res.status(500).json({ error: err.message || "خطأ في الحفظ" });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// POST /api/mahakim/quick-import
// يحفظ الملف في قاعدة البيانات فوراً ويشغّل السكريبر في الخلفية
// الاستجابة خلال ثانية واحدة — الجلب يستمر حتى بعد إغلاق الصفحة
// ═══════════════════════════════════════════════════════════════════════
router.post("/quick-import", async (req: Request, res: Response) => {
  const { caseId, caseNumber, appealCourt, firstInstanceCourt, userId, accessToken } = req.body;

  if (!caseId)      return res.status(400).json({ error: "caseId مطلوب" });
  if (!caseNumber)  return res.status(400).json({ error: "رقم الملف مطلوب" });
  if (!appealCourt) return res.status(400).json({ error: "محكمة الاستئناف مطلوبة" });
  if (!userId)      return res.status(400).json({ error: "userId مطلوب" });

  const parsed = parseCaseNumber(caseNumber);
  if (!parsed) return res.status(400).json({ error: "رقم الملف غير صالح" });

  const payload = {
    ...parsed,
    court: appealCourt,
    search_primary: !!firstInstanceCourt,
    primary_court: firstInstanceCourt || "",
  };

  // ── 1. تأكيد وجود الملف في Neon DB (أو إنشاؤه) ──
  try {
    let [caseRow] = await db.select({ id: cases.id }).from(cases).where(eq(cases.id, caseId as any));
    if (!caseRow) {
      const courtLabel = firstInstanceCourt || appealCourt;
      await db.insert(cases).values({
        id: caseId as any,
        title: `ملف ${caseNumber} - ${courtLabel}`,
        case_number: caseNumber,
        court: courtLabel,
        court_level: firstInstanceCourt ? "first_instance" : "appellate",
        mahakim_appellate_court: appealCourt,
        status: "active",
        assigned_to: userId as any,
      }).onConflictDoNothing();
    }
  } catch (dbErr: any) {
    console.warn("[quick-import] Neon insert skipped:", dbErr.message);
  }

  // ── 2. إنشاء مهمة مزامنة ──
  let jobId: string | null = null;
  try {
    const [job] = await db.insert(mahakim_sync_jobs).values({
      case_id: caseId as any,
      user_id: userId,
      case_number: caseNumber,
      status: "running",
      request_payload: payload as any,
    }).returning({ id: mahakim_sync_jobs.id });
    jobId = job?.id || null;
  } catch (jobErr: any) {
    console.warn("[quick-import] sync job insert failed:", jobErr.message);
  }

  // ── 3. استجابة فورية للمستخدم ──
  res.json({ status: "started", caseId, jobId });

  // ── 4. جلب البيانات في الخلفية (بعد إرسال الاستجابة) ──
  setImmediate(async () => {
    console.log(`[quick-import] 🔄 بدء الجلب في الخلفية للملف ${caseNumber}`);
    try {
      const result = await callScraper(payload);

      if (result.status === "success") {
        await saveScraperResult(caseId, result, userId, accessToken);
        console.log(`[quick-import] ✅ اكتمل الجلب للملف ${caseNumber} — ${(result.structured_parties || []).length} طرف، ${(result.procedures || []).length} إجراء`);

        if (jobId) {
          await db.update(mahakim_sync_jobs)
            .set({
              status: "completed",
              result_data: result as any,
              completed_at: new Date(),
              updated_at: new Date(),
              next_session_date: result.next_session_date || null,
            })
            .where(eq(mahakim_sync_jobs.id, jobId));
        }
      } else {
        const errMsg = result.error || result.message || result.status || "فشل الجلب";
        console.warn(`[quick-import] ⚠️ فشل الجلب للملف ${caseNumber}: ${errMsg}`);
        // تحديث last_synced_at حتى يختفي badge "جاري الجلب" حتى عند الفشل
        await db.update(cases).set({ last_synced_at: new Date() }).where(eq(cases.id, caseId)).catch(() => {});
        if (accessToken) {
          await supabaseRequest("PATCH", `cases?id=eq.${caseId}`, { last_synced_at: new Date().toISOString() }, accessToken).catch(() => {});
        }
        if (jobId) {
          await db.update(mahakim_sync_jobs)
            .set({ status: "failed", error_message: errMsg, updated_at: new Date(), completed_at: new Date() })
            .where(eq(mahakim_sync_jobs.id, jobId));
        }
      }
    } catch (err: any) {
      console.error(`[quick-import] ❌ خطأ في الجلب الخلفي للملف ${caseNumber}:`, err.message);
      await db.update(cases).set({ last_synced_at: new Date() }).where(eq(cases.id, caseId)).catch(() => {});
      if (accessToken) {
        await supabaseRequest("PATCH", `cases?id=eq.${caseId}`, { last_synced_at: new Date().toISOString() }, accessToken).catch(() => {});
      }
      if (jobId) {
        await db.update(mahakim_sync_jobs)
          .set({ status: "failed", error_message: err.message, updated_at: new Date(), completed_at: new Date() })
          .where(eq(mahakim_sync_jobs.id, jobId));
      }
    }
  });
});

// ══════════════════════════════════════════════════════════════════
// GET /api/mahakim/case/:caseId/latest-job  — آخر مهمة لملف
// ══════════════════════════════════════════════════════════════════
router.get("/case/:caseId/latest-job", async (req: Request, res: Response) => {
  try {
    const jobs = await db
      .select()
      .from(mahakim_sync_jobs)
      .where(eq(mahakim_sync_jobs.case_id, req.params.caseId))
      .orderBy(desc(mahakim_sync_jobs.created_at))
      .limit(1);
    return res.json(jobs[0] || null);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════
// POST /api/mahakim/sync/:caseId  — مزامنة ملف واحد (غير متزامنة)
// يعود فوراً برقم المهمة — المزامنة تعمل في الخلفية
// ═══════════════════════════════════════════════════
router.post("/sync/:caseId", async (req: Request, res: Response) => {
  const { caseId } = req.params;
  const { appealCourt, firstInstanceCourt, caseNumber: bodyNumber, userId: bodyUserId, accessToken: bodyToken } = req.body || {};
  const authHeader = req.headers["authorization"] || "";
  const accessToken: string | undefined = bodyToken || (authHeader.startsWith("Bearer ") ? authHeader.slice(7) : undefined);

  try {
    let [caseRow] = await db.select().from(cases).where(eq(cases.id, caseId));

    if (!caseRow) {
      if (!bodyNumber) {
        return res.status(400).json({ error: "رقم الملف مطلوب" });
      }
      const isFirstInstance = !!firstInstanceCourt;
      const courtLabel = isFirstInstance ? firstInstanceCourt : (appealCourt || "");
      const [inserted] = await db.insert(cases).values({
        id: caseId as any,
        title: `ملف ${bodyNumber} - ${courtLabel}`,
        case_number: bodyNumber,
        court: courtLabel,
        court_level: isFirstInstance ? "first_instance" : "appellate",
        mahakim_appellate_court: appealCourt || null,
        status: "active",
      }).returning();
      caseRow = inserted;
    }

    const effectiveCaseNumber = bodyNumber || caseRow.case_number;
    if (!effectiveCaseNumber) {
      return res.status(400).json({ error: "الملف لا يحتوي على رقم قضية" });
    }

    let payload: any;
    if (appealCourt) {
      const parsed = parseCaseNumber(effectiveCaseNumber);
      if (!parsed) return res.status(400).json({ error: "تعذّر تحليل رقم الملف" });
      payload = {
        ...parsed,
        court: appealCourt,
        search_primary: !!firstInstanceCourt,
        primary_court: firstInstanceCourt || "",
      };
    } else {
      const caseWithNumber = { ...caseRow, case_number: effectiveCaseNumber };
      payload = buildSearchPayload(caseWithNumber as any);
    }

    if (!payload) {
      return res.status(400).json({
        error:
          caseRow.court_level === "first_instance"
            ? "يجب تحديد محكمة الاستئناف للمحاكم الابتدائية"
            : "تعذّر تحليل رقم الملف",
      });
    }

    const effectiveUserId = bodyUserId || (req as any).user?.id || "00000000-0000-0000-0000-000000000000";

    if (appealCourt) {
      await db.update(cases).set({ mahakim_appellate_court: appealCourt }).where(eq(cases.id, caseId));
    }

    // سجّل مهمة المزامنة
    const [job] = await db.insert(mahakim_sync_jobs).values({
      case_id: caseId,
      user_id: effectiveUserId,
      case_number: effectiveCaseNumber,
      status: "running",
      request_payload: payload as any,
    }).returning();

    // ── استجابة فورية — الجلب يبدأ في الخلفية ──
    res.json({ status: "started", caseId, jobId: job.id });

    // ── جلب البيانات في الخلفية بعد إرسال الاستجابة ──
    setImmediate(async () => {
      console.log(`[sync] 🔄 بدء مزامنة الملف ${effectiveCaseNumber}`);
      try {
        const scraperResult = await callScraper(payload);

        if (scraperResult.status === "success") {
          await saveScraperResult(caseId, scraperResult, effectiveUserId, accessToken);
          console.log(`[sync] ✅ اكتملت مزامنة ${effectiveCaseNumber} — ${(scraperResult.structured_parties || []).length} طرف، ${(scraperResult.procedures || []).length} إجراء`);
          await db.update(mahakim_sync_jobs).set({
            status: "completed",
            result_data: scraperResult as any,
            next_session_date: scraperResult.next_session_date || null,
            error_message: null,
            completed_at: new Date(),
            updated_at: new Date(),
          }).where(eq(mahakim_sync_jobs.id, job.id));
        } else {
          const errMsg = scraperResult.error || scraperResult.status || "فشل الجلب";
          console.warn(`[sync] ⚠️ فشلت مزامنة ${effectiveCaseNumber}: ${errMsg}`);
          await db.update(cases).set({ last_synced_at: new Date() }).where(eq(cases.id, caseId)).catch(() => {});
          if (accessToken) {
            await supabaseRequest("PATCH", `cases?id=eq.${caseId}`, { last_synced_at: new Date().toISOString() }, accessToken).catch(() => {});
          }
          await db.update(mahakim_sync_jobs).set({
            status: "failed",
            error_message: errMsg,
            completed_at: new Date(),
            updated_at: new Date(),
          }).where(eq(mahakim_sync_jobs.id, job.id));
        }
      } catch (err: any) {
        console.error(`[sync] ❌ خطأ في مزامنة ${effectiveCaseNumber}:`, err.message);
        await db.update(cases).set({ last_synced_at: new Date() }).where(eq(cases.id, caseId)).catch(() => {});
        if (accessToken) {
          await supabaseRequest("PATCH", `cases?id=eq.${caseId}`, { last_synced_at: new Date().toISOString() }, accessToken).catch(() => {});
        }
        await db.update(mahakim_sync_jobs).set({
          status: "failed",
          error_message: err.message,
          completed_at: new Date(),
          updated_at: new Date(),
        }).where(eq(mahakim_sync_jobs.id, job.id)).catch(() => {});
      }
    });

  } catch (err: any) {
    console.error("[mahakim sync]", err);
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════
// POST /api/mahakim/sync-all  — مزامنة جميع الملفات
// ═══════════════════════════════════════════════════════════════
router.post("/sync-all", async (req: Request, res: Response) => {
  try {
    const allCases = await db
      .select()
      .from(cases)
      .where(isNotNull(cases.case_number));

    if (allCases.length === 0) {
      return res.json({ message: "لا توجد ملفات مسجّلة برقم قضية", total: 0 });
    }

    const results: any[] = [];

    for (const c of allCases) {
      const payload = buildSearchPayload(c);
      if (!payload) {
        results.push({
          case_id: c.id,
          title: c.title,
          case_number: c.case_number,
          status: "skipped",
          reason:
            c.court_level === "first_instance"
              ? "يجب إضافة محكمة الاستئناف"
              : "رقم الملف غير قابل للتحليل",
        });
        continue;
      }

      try {
        const scraperResult = await callScraper(payload);
        const saved = await saveScraperResult(c.id, scraperResult);
        results.push({
          case_id: c.id,
          title: c.title,
          case_number: c.case_number,
          status: scraperResult.status,
          ...saved,
        });
      } catch (err: any) {
        results.push({
          case_id: c.id,
          title: c.title,
          case_number: c.case_number,
          status: "error",
          error: err.message,
        });
      }
    }

    const summary = {
      total: allCases.length,
      success: results.filter((r) => r.status === "success").length,
      no_results: results.filter((r) => r.status === "no_results").length,
      skipped: results.filter((r) => r.status === "skipped").length,
      errors: results.filter((r) => r.status === "error").length,
      results,
    };

    return res.json(summary);
  } catch (err: any) {
    console.error("[mahakim sync-all]", err);
    return res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════════════════════════════════
// POST /api/mahakim/sync-expired  — مزامنة تلقائية للملفات المنتهية جلساتها
// ═══════════════════════════════════════════════════════════════════════
router.post("/sync-expired", async (req: Request, res: Response) => {
  /**
   * منطق المزامنة الذكية لكل ملف على حدة:
   *
   * المحاولة الأولى  (24h): بعد 24 ساعة من تاريخ الجلسة المنتهية
   * المحاولة الثانية (48h): بعد 48 ساعة إذا لم تُعثر المزامنة الأولى على جلسة قادمة
   *
   * الملفات التي وجدت بالفعل جلسة قادمة → لا تُعاد مزامنتها
   */
  try {
    const now     = new Date();
    const today   = now.toISOString().split("T")[0];
    const H24_MS  = 24 * 60 * 60 * 1000;
    const H48_MS  = 48 * 60 * 60 * 1000;

    // الجلسات المجدولة التي مضى تاريخها (ما زالت scheduled في DB)
    const expiredSessions = await db
      .select({ case_id: courtSessions.case_id, session_date: courtSessions.session_date })
      .from(courtSessions)
      .where(and(lt(courtSessions.session_date, today), eq(courtSessions.status, "scheduled")));

    if (expiredSessions.length === 0) {
      return res.json({ message: "لا توجد جلسات منتهية تحتاج تحديثاً", checked: 0, synced: 0 });
    }

    // أحدث جلسة منتهية لكل ملف
    const latestExpiredByCase = new Map<string, string>();
    for (const s of expiredSessions) {
      const prev = latestExpiredByCase.get(s.case_id);
      if (!prev || s.session_date > prev) latestExpiredByCase.set(s.case_id, s.session_date);
    }

    // بيانات الملفات
    const allCases = await db
      .select({
        id:               cases.id,
        case_number:      cases.case_number,
        court:            cases.court,
        court_level:      cases.court_level,
        mahakim_appellate_court: cases.mahakim_appellate_court,
        status:           cases.status,
        last_synced_at:   cases.last_synced_at,
        last_sync_result: cases.last_sync_result,
      })
      .from(cases)
      .where(and(isNotNull(cases.case_number), eq(cases.status, "active")));

    // تصفية: أي ملف يستحق المزامنة الآن؟
    const toSync = allCases.filter(c => {
      const latestDate = latestExpiredByCase.get(c.id);
      if (!latestDate) return false;

      const sessionDt   = new Date(latestDate + "T00:00:00");
      const after24h    = new Date(sessionDt.getTime() + H24_MS);
      const after48h    = new Date(sessionDt.getTime() + H48_MS);
      const lastSync    = c.last_synced_at ? new Date(c.last_synced_at) : null;
      const lastResult  = (c.last_sync_result as any) || {};
      const hadNextSession = !!lastResult.next_session_date;

      // لم تمض 24 ساعة بعد → تجاوز
      if (now < after24h) return false;

      // ❶ المحاولة الأولى (24h):
      //    لم تُجرَ مزامنة بعد الجلسة أصلاً، أو كانت قبل مرور 24h
      if (!lastSync || lastSync < after24h) return true;

      // ❷ المحاولة الثانية (48h):
      //    مرّت 48 ساعة + المزامنة السابقة لم تجد جلسة قادمة
      if (now >= after48h && lastSync < after48h && !hadNextSession) return true;

      return false;
    });

    if (toSync.length === 0) {
      return res.json({
        message: "جميع الملفات المتأثرة مُزامَنة وفق الجدول الزمني المحدد",
        checked: latestExpiredByCase.size,
        synced: 0,
      });
    }

    const results: any[] = [];
    for (const c of toSync) {
      const payload = buildSearchPayload(c as any);
      if (!payload) {
        results.push({ case_id: c.id, status: "skipped", reason: "بيانات المحكمة ناقصة" });
        continue;
      }

      const latestDate   = latestExpiredByCase.get(c.id)!;
      const sessionDt    = new Date(latestDate + "T00:00:00");
      const hoursElapsed = Math.round((now.getTime() - sessionDt.getTime()) / (60 * 60 * 1000));
      const attempt      = hoursElapsed >= 48 ? 2 : 1;

      try {
        const scraperResult = await callScraper(payload);
        const saved = await saveScraperResult(c.id, scraperResult);
        const log = `[auto-sync] ملف ${c.case_number} | محاولة ${attempt} (بعد ${hoursElapsed}ساعة): جلسات أُغلقت=${saved.sessions_closed}, جلسة قادمة=${saved.next_session_date || "لا"}, حكم تغيّر=${saved.judgment_changed}`;
        console.log(log);
        results.push({
          case_id: c.id,
          case_number: c.case_number,
          attempt,
          hours_since_session: hoursElapsed,
          status: scraperResult.status,
          sessions_closed: saved.sessions_closed,
          next_session_date: saved.next_session_date,
          judgment_changed: saved.judgment_changed,
        });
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

// ══════════════════════════════════════════════════════════
// GET /api/mahakim/jobs  — سجل مهام المزامنة
// ══════════════════════════════════════════════════════════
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

// ══════════════════════════════════════════════════════════════════
// GET /api/mahakim/case/:caseId/procedures  — إجراءات ملف من DB
// ══════════════════════════════════════════════════════════════════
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

// ── GET /api/mahakim/gas-status — حالة اتصال GAS Bridge ──
router.get("/gas-status", async (_req: Request, res: Response) => {
  if (!GAS_BRIDGE_URL) {
    return res.json({
      configured: false,
      message: "GAS_BRIDGE_URL غير مضبوط",
      instructions: "أنشئ Google Apps Script وضع رابطه في المتغير GAS_BRIDGE_URL",
    });
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    const r = await fetch(GAS_BRIDGE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ping" }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const data = await r.json().catch(() => ({}));
    return res.json({ configured: true, reachable: r.ok, status: r.status, response: data });
  } catch (err: any) {
    return res.json({ configured: true, reachable: false, error: err.message });
  }
});

// ── POST /api/mahakim/gas-diagnose — تشخيص وصول GAS لـ mahakim.ma ──
router.post("/gas-diagnose", async (_req: Request, res: Response) => {
  if (!GAS_BRIDGE_URL) {
    return res.status(400).json({ error: "GAS_BRIDGE_URL غير مضبوط" });
  }
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 60_000);
    const r = await fetch(GAS_BRIDGE_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "diagnose" }),
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    const data = await r.json().catch(() => ({}));
    return res.json(data);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
