/**
 * /api/requests
 *
 * GET  /prefill/:caseId  — إرجاع البيانات المُعبَّأة مسبقاً من الملف
 * POST /generate         — إنشاء ملف Word (docx) لطلب قانوني
 */
import express from "express";
import { createRequire } from "module";
import { dbSelectOne, dbSelect } from "../lib/neonDb.js";

const require = createRequire(import.meta.url);
const HTMLtoDOCX = require("html-to-docx") as (
  html: string,
  header: null,
  options: Record<string, unknown>,
  footer: string
) => Promise<Buffer>;
const JSZip = require("jszip") as typeof import("jszip");

// إعادة تجميع ملف DOCX بـ JSZip لضمان صلاحيته في جميع إصدارات Word
async function repackDocx(buffer: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(buffer);
  // nodebuffer هو النوع الصحيح في بيئة Node.js — arraybuffer يُفسد الملف
  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

const router = express.Router();

// ── أنواع الطلبات ──────────────────────────────────────────────────────────
export type RequestType =
  | "register_prosecution"   // طلب رامي الى سجل نيابة
  | "notify_judgment"        // طلب رامي الى تبليغ حكم
  | "execute_judgment"       // طلب رامي الى تنفيذ حكم
  | "provisional_registration" // طلب رامي الى إجراء تقييد احتياطي
  | "additional_time"        // طلب رامي الى منح مهلة إضافية
  | "copy_judgment";         // طلب رامي الى الحصول على نسخة حكم

interface RequestMeta {
  label: string;
  subject: string;
  recipientTitle: string;
  recipientType: "judicial" | "administrative";
  /** إخفاء كتلة الأطراف العامة — الجسم يتكفل بعرضهم بصيغته الخاصة */
  hideParties?: boolean;
  /** إخفاء سطر "وعليه، يتشرف المحامي ملتمساً ..." العام */
  hideTailLine?: boolean;
  bodyTemplate: (d: PrefillData, extras: Record<string, string>) => string;
  tailTemplate: (extras: Record<string, string>) => string;
}

interface PrefillData {
  caseNumber: string;
  court: string;
  city: string;
  judge: string;
  nextSessionDate: string;
  nextSessionRoom: string;
  lastJudgmentDate: string;
  lastJudgmentText: string;
  clientName: string;
  clientRole: string;
  clientAddress: string;
  opponents: { name: string; role: string; address: string }[];
  lawyerName: string;
  todayDate: string;
}

// ── مساعد: استخراج المدينة من اسم المحكمة ──────────────────────────────────
function extractCity(court: string): string {
  const m = court.match(/ب([^،()]+)$/);
  if (m) return m[1].trim();
  const parts = court.split(" ");
  return parts[parts.length - 1] || "المغرب";
}

// ── مساعد: تنسيق التاريخ بالعربية ─────────────────────────────────────────
function formatDateAr(dateStr: string): string {
  if (!dateStr) return "";
  try {
    return new Date(dateStr + "T00:00:00").toLocaleDateString("ar-MA", {
      year: "numeric", month: "long", day: "numeric",
    });
  } catch { return dateStr; }
}

// ── مساعد: اليوم بالعربية ──────────────────────────────────────────────────
function todayAr(): string {
  return new Date().toLocaleDateString("ar-MA", {
    year: "numeric", month: "long", day: "numeric",
  });
}

// ── تعريف كل طلب ───────────────────────────────────────────────────────────
const REQUEST_META: Record<RequestType, RequestMeta> = {
  register_prosecution: {
    label: "طلب تسجيل النيابة",
    subject: "طلب رامٍ إلى تسجيل النيابة",
    recipientTitle: "السيد رئيس المحكمة",
    recipientType: "judicial",
    // الأطراف مدمجون في نص الجسم — لا نعرض كتلة الأطراف العامة
    hideParties: true,
    // لا نستخدم سطر "وعليه يتشرف..." العام — الجسم ينهي بتحت سائري التحفظات
    hideTailLine: true,
    bodyTemplate: (d) => {
      const clientRef = d.clientName
        ? `السيد(ة)/الساده: <strong>${d.clientName}</strong>`
        : "الموكل";
      const opponentLines = d.opponents.length > 0
        ? d.opponents.map(o => `<p style="padding-right:2em">- <strong>${o.name}</strong></p>`).join("")
        : "";
      return `
        <p>${clientRef}، المشار إليه(م) في الملف المشار إليه أعلاه؛</p>
        <br/>
        <p>فإنني أتشرف بتقديم هذا الطلب إلى سيادتكم ملتمساً التكرم بتسجيل نيابتي عن الساده المذكورين أعلاه في مواجهة${d.opponents.length > 0 ? ":" : " الطرف الخصم."}</p>
        ${opponentLines}
        ${d.opponents.length > 0 ? "<p>والآخرين.</p>" : ""}
        <br/>
        <p><strong>تحت سائري التحفظات.</strong></p>
      `;
    },
    tailTemplate: () => "",
  },

  notify_judgment: {
    label: "طلب رامي الى تبليغ حكم",
    subject: "طلب رامي إلى تبليغ الحكم الصادر",
    recipientTitle: "السيد رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate: (d, extras) => `
      <p>يتشرف المحامي المُوقِّع أسفله، نيابةً عن موكله ${d.clientName}، بعرض ما يلي:</p>
      <br>
      <p>بتاريخ <strong>${extras.judgmentDate ? formatDateAr(extras.judgmentDate) : d.lastJudgmentDate ? formatDateAr(d.lastJudgmentDate) : "......"}</strong>، أصدرت المحكمة الموقرة حكمها في الملف عدد <strong>${d.caseNumber}</strong>.</p>
      <br>
      <p>ولما كان من الواجب القانوني تبليغ هذا الحكم إلى الطرف${d.opponents.length > 1 ? "ين" : ""} المدعى عليه${d.opponents.length > 1 ? "م" : ""}، يلتمس وكيل الدفاع من سيادتكم التكرم بإجراء التبليغ القانوني اللازم في أقرب وقت ممكن.</p>
      <br>
      <p>أسماء وعناوين الأطراف المراد تبليغهم:</p>
      ${d.opponents.map(o => `<p style="padding-right: 2em;">- <strong>${o.name}</strong>${o.address ? " — " + o.address : ""}</p>`).join("")}
    `,
    tailTemplate: () => "إجراء التبليغ القانوني للحكم الصادر",
  },

  execute_judgment: {
    label: "طلب رامي الى تنفيذ حكم",
    subject: "طلب رامي إلى استصدار صيغة التنفيذ",
    recipientTitle: "السيد رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate: (d, extras) => `
      <p>يتشرف المحامي المُوقِّع أسفله، نيابةً عن موكله ${d.clientName}، بعرض ما يلي:</p>
      <br>
      <p>بتاريخ <strong>${extras.judgmentDate ? formatDateAr(extras.judgmentDate) : d.lastJudgmentDate ? formatDateAr(d.lastJudgmentDate) : "......"}</strong>، أصدرت المحكمة الموقرة حكمها في الملف عدد <strong>${d.caseNumber}</strong>، وقد أصبح هذا الحكم قابلاً للتنفيذ.</p>
      <br>
      <p>يلتمس وكيل الدفاع من سيادتكم التكرم باستصدار الصيغة التنفيذية اللازمة، وذلك لمباشرة إجراءات التنفيذ الجبري ضد:</p>
      ${d.opponents.map(o => `<p style="padding-right: 2em;">- <strong>${o.name}</strong>${o.address ? " — " + o.address : ""}</p>`).join("")}
    `,
    tailTemplate: () => "استصدار الصيغة التنفيذية للحكم الصادر",
  },

  provisional_registration: {
    label: "طلب رامي الى إجراء تقييد احتياطي",
    subject: "طلب رامي إلى إجراء التقييد الاحتياطي",
    recipientTitle: "السيد رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate: (d, extras) => `
      <p>يتشرف المحامي المُوقِّع أسفله، نيابةً عن موكله ${d.clientName}، بعرض ما يلي:</p>
      <br>
      <p>إن موكله يخشى من نقل ملكية العقار${extras.propertyRef ? " ذي المرجع " + extras.propertyRef : ""} أو تصرف الطرف الخصم فيه بأي وجه كان قبل صدور الحكم النهائي في الملف عدد <strong>${d.caseNumber}</strong>.</p>
      <br>
      <p>لذا، يلتمس وكيل الدفاع من سيادتكم التكرم بإجراء التقييد الاحتياطي اللازم على العقار المذكور صوناً لحقوق موكله وحفاظاً على مصالحه المشروعة.</p>
      ${extras.notes ? `<br><p>${extras.notes}</p>` : ""}
    `,
    tailTemplate: () => "إجراء التقييد الاحتياطي اللازم صوناً لحقوق الموكل",
  },

  additional_time: {
    label: "طلب رامي الى منح مهلة إضافية",
    subject: "طلب رامي إلى منح مهلة إضافية للإدلاء بمذكرة",
    recipientTitle: "السيد رئيس المحكمة",
    recipientType: "judicial",
    bodyTemplate: (d, extras) => `
      <p>يتشرف المحامي المُوقِّع أسفله، نيابةً عن موكله ${d.clientName}، بعرض ما يلي:</p>
      <br>
      <p>بخصوص الملف عدد <strong>${d.caseNumber}</strong> المبرمج للبت فيه بجلسة <strong>${d.nextSessionDate ? formatDateAr(d.nextSessionDate) : "......"}</strong>${d.nextSessionRoom ? " بـ" + d.nextSessionRoom : ""}، يلتمس وكيل الدفاع من سيادتكم التكرم بمنح موكله مهلة إضافية للإدلاء بمذكراته وحججه.</p>
      <br>
      <p>${extras.reason || "وذلك راجع إلى حداثة توصله بالإجراءات وضرورة استيفاء الإجراءات القانونية اللازمة."}</p>
    `,
    tailTemplate: () => "منح مهلة إضافية للإدلاء بالمذكرات والحجج",
  },

  copy_judgment: {
    label: "طلب رامي الى الحصول على نسخة حكم",
    subject: "طلب رامي إلى تسليم نسخة من الحكم الصادر",
    recipientTitle: "السيد رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate: (d, extras) => {
      const copyTypes: string[] = [];
      if (extras.copyNormal === "true") copyTypes.push("نسخة عادية");
      if (extras.copyExecutable === "true") copyTypes.push("نسخة تنفيذية");
      if (extras.copyNotification === "true") copyTypes.push("نسخة تبليغية");
      if (copyTypes.length === 0) copyTypes.push("نسخة عادية");
      return `
        <p>يتشرف المحامي المُوقِّع أسفله، نيابةً عن موكله ${d.clientName}، بعرض ما يلي:</p>
        <br>
        <p>بتاريخ <strong>${extras.judgmentDate ? formatDateAr(extras.judgmentDate) : d.lastJudgmentDate ? formatDateAr(d.lastJudgmentDate) : "......"}</strong>، أصدرت المحكمة الموقرة حكمها في الملف عدد <strong>${d.caseNumber}</strong>.</p>
        <br>
        <p>يلتمس وكيل الدفاع من سيادتكم التكرم بتسليم: <strong>${copyTypes.join(" — ")}</strong> من هذا الحكم، وذلك لاستعمالها في الإجراءات القانونية اللازمة.</p>
      `;
    },
    tailTemplate: (extras) => {
      const copyTypes: string[] = [];
      if (extras.copyNormal === "true") copyTypes.push("نسخة عادية");
      if (extras.copyExecutable === "true") copyTypes.push("نسخة تنفيذية");
      if (extras.copyNotification === "true") copyTypes.push("نسخة تبليغية");
      if (copyTypes.length === 0) copyTypes.push("نسخة عادية");
      return `تسليم ${copyTypes.join(" و")} من الحكم الصادر`;
    },
  },
};

// ── DOCX options ────────────────────────────────────────────────────────────
const DOCX_OPTIONS = {
  orientation: "portrait",
  margins: { top: 1418, right: 1814, bottom: 1418, left: 1814 },
  font: "Arial",
  fontSize: 24,
  complexScriptsFont: "Arial",
  table: { row: { cantSplit: true } },
  footer: false,
  pageNumber: false,
  decodeUnicode: true,
};

// ── مولِّد HTML الطلب ────────────────────────────────────────────────────────
function buildRequestHtml(
  meta: RequestMeta,
  d: PrefillData,
  extras: Record<string, string>
): string {
  const referenceLines: string[] = [
    `<p>المرجع: الملف عدد <strong>${d.caseNumber || "—"}</strong></p>`,
  ];
  if (d.nextSessionDate) {
    let line = `الجلسة المقبلة: ${formatDateAr(d.nextSessionDate)}`;
    if (d.nextSessionRoom) line += ` — ${d.nextSessionRoom}`;
    referenceLines.push(`<p>${line}</p>`);
  }
  if (d.judge) {
    referenceLines.push(`<p>القاضي المقرر: ${d.judge}</p>`);
  }

  const partiesHtml = [
    d.clientName
      ? `<p>- <u>الطالب (${d.clientRole || "موكل"})</u>: <strong>${d.clientName}</strong>${d.clientAddress ? " — " + d.clientAddress : ""}</p>`
      : "",
    ...d.opponents.map(
      (o) =>
        `<p>- <u>${o.role || "خصم"}</u>: <strong>${o.name}</strong>${o.address ? " — " + o.address : ""}</p>`
    ),
  ]
    .filter(Boolean)
    .join("");

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8"/>
<style>
  body {
    font-family: Arial, sans-serif;
    font-size: 13pt;
    direction: rtl;
    text-align: right;
    line-height: 1.9;
    margin: 0;
    padding: 0;
  }
  p { margin: 0.25em 0; }
  .ltr { direction: ltr; display: inline; }
  .left { text-align: left; direction: ltr; }
  strong { font-weight: bold; }
  u { text-decoration: underline; }
  .section { margin-bottom: 1em; }
  .divider { border: none; border-top: 1px solid #999; margin: 1.2em 0; }
</style>
</head>
<body>

<!-- التاريخ والمدينة — يسار -->
<p class="left">${extras.city || d.city || ""} في ${extras.date || d.todayDate}</p>

<br/>

<!-- المُرسَل إليه -->
<div class="section">
  <p>إلى</p>
  <p>${meta.recipientTitle}</p>
  <p>بـ <strong>${extras.court || d.court || ""}</strong></p>
</div>

<br/>

<!-- الموضوع والمرجع -->
<div class="section">
  <p><strong>الموضوع</strong>: ${meta.subject}</p>
  ${referenceLines.join("\n  ")}
</div>

<hr class="divider"/>

<!-- الأطراف — تُعرض فقط إذا لم يحدد القالب hideParties -->
${!meta.hideParties && partiesHtml ? `<div class="section">${partiesHtml}</div><hr class="divider"/>` : ""}

<!-- التحية -->
<p>تحية واحتراماً وبعد،</p>
<br/>

<!-- جسم الطلب -->
<div class="section">
  ${meta.bodyTemplate(d, extras)}
</div>

<br/>

<!-- الخاتمة العامة — تُعرض فقط إذا لم يحدد القالب hideTailLine -->
${!meta.hideTailLine ? `<p>وعليه، يتشرف المحامي بالتقدم إلى سيادتكم بهذا الطلب، ملتمساً <strong>${meta.tailTemplate(extras)}</strong>.</p><br/>` : ""}
<p>وتفضلوا بقبول فائق الاحترام والتقدير.</p>

<br/><br/>

<!-- التوقيع — يسار -->
<div class="left">
  <p>المحامي(ة): <strong>${extras.lawyerName || d.lawyerName || ""}</strong></p>
  <p>التاريخ: ${extras.date || d.todayDate}</p>
  <br/>
  <p>التوقيع: ___________________________</p>
</div>

</body>
</html>`;
}

// ── GET /api/requests/prefill/:caseId ───────────────────────────────────────
router.get("/prefill/:caseId", async (req, res) => {
  const userId = req.user!.userId;
  const { caseId } = req.params;

  try {
    // بيانات الملف
    const caseRow = await dbSelectOne<any>(
      `SELECT c.*, 
        json_build_object('full_name', cl.full_name, 'address', cl.address, 'phone', cl.phone) as clients
       FROM cases c LEFT JOIN clients cl ON cl.id = c.client_id
       WHERE c.id = $1 AND c.assigned_to = $2`,
      [caseId, userId]
    );
    if (!caseRow) return res.status(404).json({ error: "الملف غير موجود" });

    // بيانات المحامي
    const userRow = await dbSelectOne<any>(
      `SELECT full_name FROM auth_users WHERE id = $1`,
      [userId]
    );

    // الخصم الرئيسي من حقل opposing_party في جدول cases
    // (لا نستخدم case_opponents لأن الرسالة تحتاج الخصم الأساسي فقط وليس جميع الأطراف)

    // الجلسة القادمة
    const nextSession = await dbSelectOne<any>(
      `SELECT session_date, court_room FROM court_sessions 
       WHERE case_id = $1 AND session_date >= CURRENT_DATE 
       ORDER BY session_date ASC LIMIT 1`,
      [caseId]
    );

    // آخر إجراء بحكم (نهائي)
    const lastJudgment = await dbSelectOne<any>(
      `SELECT action_date, decision FROM case_procedures 
       WHERE case_id = $1 AND decision IS NOT NULL AND decision != '' 
       ORDER BY action_date DESC LIMIT 1`,
      [caseId]
    );

    const court = caseRow.court || "";
    const data: PrefillData = {
      caseNumber: caseRow.case_number || "",
      court,
      city: extractCity(court),
      judge: caseRow.mahakim_judge || "",
      nextSessionDate: nextSession?.session_date || "",
      nextSessionRoom: nextSession?.court_room || "",
      lastJudgmentDate: lastJudgment?.action_date || "",
      lastJudgmentText: lastJudgment?.decision || "",
      clientName: caseRow.clients?.full_name || "",
      clientRole: caseRow.client_role || "موكل",
      clientAddress: caseRow.clients?.address || "",
      // الخصم الرئيسي فقط من حقل opposing_party (وليس كل الأطراف من case_opponents)
      opponents: caseRow.opposing_party
        ? [{ name: caseRow.opposing_party, role: "خصم", address: caseRow.opposing_party_address || "" }]
        : [],
      lawyerName: userRow?.full_name || "",
      todayDate: todayAr(),
    };

    res.json({ data });
  } catch (err: any) {
    console.error("[requests/prefill]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

// ── POST /api/requests/generate ─────────────────────────────────────────────
router.post("/generate", async (req, res) => {
  const userId = req.user!.userId;
  const {
    caseId,
    requestType,
    prefillData,
    extras = {},
    letterheadId,
  } = req.body as {
    caseId: string;
    requestType: RequestType;
    prefillData: PrefillData;
    extras: Record<string, string>;
    letterheadId?: string;
  };

  if (!caseId || !requestType || !REQUEST_META[requestType]) {
    return res.status(400).json({ error: "بيانات غير مكتملة" });
  }

  // التحقق من ملكية الملف
  const caseRow = await dbSelectOne<any>(
    `SELECT id, case_number FROM cases WHERE id = $1 AND assigned_to = $2`,
    [caseId, userId]
  );
  if (!caseRow) return res.status(403).json({ error: "Forbidden" });

  try {
    // جلب بيانات الترويسة المختارة (اسم المحامي والمدينة)
    let finalPrefill = { ...prefillData };
    if (letterheadId) {
      const lh = await dbSelectOne<any>(
        `SELECT lawyer_name, city FROM letterheads WHERE id = $1 AND user_id = $2`,
        [letterheadId, userId]
      );
      if (lh) {
        if (lh.lawyer_name) finalPrefill.lawyerName = lh.lawyer_name;
        if (lh.city) finalPrefill.city = lh.city;
      }
    }

    const meta = REQUEST_META[requestType];
    const html = buildRequestHtml(meta, finalPrefill, extras);
    const rawBuffer = await HTMLtoDOCX(html, null, DOCX_OPTIONS, "<p></p>");
    // إعادة تجميع ZIP لضمان توافق الملف مع Word على جميع الأجهزة
    const buffer = await repackDocx(rawBuffer);

    const safeNum = (finalPrefill.caseNumber || "").replace(/[/\\:]/g, "-");
    const filename = `${meta.label} — ${safeNum}.docx`;

    res.set({
      "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "Content-Disposition": `attachment; filename="${encodeURIComponent(filename)}"`,
      "Content-Length": buffer.length.toString(),
    });
    res.send(buffer);
  } catch (err: any) {
    console.error("[requests/generate]", err.message);
    res.status(500).json({ error: "فشل إنشاء الملف", detail: err.message });
  }
});

export default router;
