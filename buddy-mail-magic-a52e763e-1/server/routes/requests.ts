/**
 * /api/requests
 *
 * GET  /prefill/:caseId  — إرجاع البيانات المُعبَّأة مسبقاً من الملف
 * POST /generate         — إنشاء ملف Word (docx) لطلب قانوني
 */
import express from "express";
import { createRequire } from "module";
import { dbSelectOne, dbSelect } from "../lib/neonDb.js";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_ROOT = path.resolve(__dirname, "../../uploads");

const require = createRequire(import.meta.url);
const HTMLtoDOCX = require("html-to-docx") as (
  html: string,
  header: null,
  options: Record<string, unknown>,
  footer: string
) => Promise<Buffer>;
const JSZip = require("jszip") as typeof import("jszip");

// footer فارغ صالح لـ OOXML — html-to-docx يُنشئ <ftr> بدلاً من <w:ftr> وهو خطأ جسيم
const VALID_EMPTY_FOOTER = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="center"/></w:pPr></w:p>
</w:ftr>`;

// إعادة تجميع وتصحيح DOCX لضمان صلاحيته في Word على جميع الأجهزة
async function repackDocx(rawBuf: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(rawBuf);

  // ── إصلاح 1: footer1.xml — استبدال <ftr> الخاطئ بـ <w:ftr> الصحيح ──────
  if (zip.file("word/footer1.xml")) {
    zip.file("word/footer1.xml", VALID_EMPTY_FOOTER);
  }

  // ── إصلاح 2: document.xml — إزالة قيم undefined من pgMar ────────────────
  const docFile = zip.file("word/document.xml");
  if (docFile) {
    let xml = await docFile.async("text");
    // أزل أي w:attr="undefined" (header, footer, gutter)
    xml = xml.replace(/\s+w:(?:header|footer|gutter)="undefined"/g, "");
    // أضف هوامش ثابتة وصحيحة
    xml = xml.replace(
      /<w:pgMar\b[^/]*\/>/g,
      '<w:pgMar w:top="1418" w:right="1814" w:bottom="1418" w:left="1814" w:header="709" w:footer="709" w:gutter="0"/>'
    );
    zip.file("word/document.xml", xml);
  }

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

// ── دمج رأسية المحامي (ملف Word) مع محتوى الطلب ─────────────────────────────
// يستخدم ملف الترويسة المُحمَّل كقاعدة ويُضيف محتوى الطلب تحته
async function mergeWithLetterhead(contentBuf: Buffer, templatePath: string): Promise<Buffer> {
  try {
    // template_path = اسم الملف داخل مجلد letterhead-templates فقط
    const fullPath = path.resolve(UPLOADS_ROOT, "letterhead-templates", path.basename(templatePath));
    if (!fullPath.startsWith(UPLOADS_ROOT) || !fs.existsSync(fullPath)) {
      return repackDocx(contentBuf); // لا يوجد ملف — عودة للسلوك الافتراضي
    }
    const letterheadBuf = fs.readFileSync(fullPath);

    // فتح الملفَين
    const lhZip = await JSZip.loadAsync(letterheadBuf);
    const contentZip = await JSZip.loadAsync(contentBuf);

    // ── استخراج فقرات محتوى الطلب من الملف المُولَّد ──────────────────────
    const contentDocXml = await contentZip.file("word/document.xml")!.async("text");
    // نأخذ كل ما بين <w:body> و </w:body>
    const bodyMatch = contentDocXml.match(/<w:body>([\s\S]*?)<\/w:body>/);
    if (!bodyMatch) return repackDocx(contentBuf);
    // نحذف sectPr — سيبقى sectPr الترويسة
    const contentParagraphs = bodyMatch[1]
      .replace(/<w:sectPr[\s\S]*?<\/w:sectPr>/g, "")
      .trim();

    // ── إدخال فقرات الطلب في نهاية جسم الترويسة (قبل sectPr) ──────────────
    let lhDocXml = await lhZip.file("word/document.xml")!.async("text");

    // فقرة فارغة فاصلة بين الرأسية والطلب
    const separator = '<w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>';

    // أدرج قبل </w:body>
    lhDocXml = lhDocXml.replace(
      /<\/w:body>/,
      `${separator}\n${contentParagraphs}\n</w:body>`
    );

    // أصلح pgMar — أزل undefined وأضف قيماً صحيحة
    lhDocXml = lhDocXml.replace(/\s+w:(?:header|footer|gutter)="undefined"/g, "");

    lhZip.file("word/document.xml", lhDocXml);

    // ── إصلاح footer1.xml إن وُجد ───────────────────────────────────────────
    if (lhZip.file("word/footer1.xml")) {
      lhZip.file("word/footer1.xml", VALID_EMPTY_FOOTER);
    }

    return lhZip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
      compressionOptions: { level: 6 },
    });
  } catch (err) {
    console.error("[mergeWithLetterhead] error:", (err as Error).message);
    return repackDocx(contentBuf); // عودة آمنة عند الخطأ
  }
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
  /** نص الموضوع الذي يظهر في السطر: "الموضوع: ..." */
  subject: string;
  /** المُرسَل إليه: "رئيس المحكمة" أو "رئيس كتابة الضبط" */
  recipientTitle: string;
  recipientType: "judicial" | "administrative";
  bodyTemplate: (d: PrefillData, extras: Record<string, string>) => string;
}

interface PrefillData {
  caseNumber: string;
  caseType: string;        // نوع الملف (مدني، تجاري، جنائي...)
  court: string;
  city: string;
  judge: string;
  nextSessionDate: string;
  nextSessionRoom: string;
  lastJudgmentDate: string;
  lastJudgmentText: string;
  lastJudgmentNumber: string; // رقم الحكم
  clientName: string;
  clientRole: string;
  clientAddress: string;
  opponents: { name: string; role: string; address: string }[];
  lawyerName: string;
  lawyerBarNameAr: string;
  lawyerAddress: string;
  lawyerEmail: string;
  lawyerPhone: string;
  lawyerFax: string;
  internalRef: string;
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

// ── تعريف كل طلب — الصيغة المغربية الحقيقية "في إطار الدفاع..." ────────────
const REQUEST_META: Record<RequestType, RequestMeta> = {

  // 1) طلب تسجيل النيابة
  register_prosecution: {
    label: "طلب تسجيل النيابة",
    subject: "تسجيل النيابة",
    recipientTitle: "رئيس المحكمة",
    recipientType: "judicial",
    bodyTemplate: (d) => {
      const oppLines = d.opponents.length > 0
        ? d.opponents.map(o => `<p style="margin-right:1.5em">- <strong>${o.name}</strong></p>`).join("")
        : "";
      return `
        <p>وفي إطار ذلك سيدي رئيس المحكمة الموقر، نلتمس جنابكم العمل على تسجيل نيابتنا بالملف المذكور أعلاه${d.opponents.length > 0 ? " في مواجهة:" : ""} مع مهلة قصد الاطلاع وإعداد الدفاع، وإعلامنا بكل ما يصح قانونا.</p>
        ${oppLines}
        ${d.opponents.length > 0 ? "<p>والآخرين.</p>" : ""}
      `;
    },
  },

  // 2) طلب تبليغ حكم
  notify_judgment: {
    label: "طلب تبليغ حكم",
    subject: "تبليغ الحكم الصادر",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate: (d, extras) => {
      const jDate = extras.judgmentDate
        ? formatDateAr(extras.judgmentDate)
        : d.lastJudgmentDate ? formatDateAr(d.lastJudgmentDate) : "......";
      const oppLines = d.opponents.length > 0
        ? d.opponents.map(o => `<p style="margin-right:1.5em">- <strong>${o.name}</strong>${o.address ? " — " + o.address : ""}</p>`).join("")
        : "";
      return `
        <p>وفي إطار ذلك سيدي رئيس كتابة الضبط الموقر، نلتمس جنابكم العمل على تبليغ الحكم الصادر بتاريخ <strong>${jDate}</strong> إلى${d.opponents.length > 0 ? ":" : " الطرف الخصم."}</p>
        ${oppLines}
      `;
    },
  },

  // 3) طلب استصدار صيغة التنفيذ
  execute_judgment: {
    label: "طلب صيغة التنفيذ",
    subject: "استصدار صيغة التنفيذ",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate: (d, extras) => {
      const jDate = extras.judgmentDate
        ? formatDateAr(extras.judgmentDate)
        : d.lastJudgmentDate ? formatDateAr(d.lastJudgmentDate) : "......";
      const oppLines = d.opponents.length > 0
        ? d.opponents.map(o => `<p style="margin-right:1.5em">- <strong>${o.name}</strong></p>`).join("")
        : "";
      return `
        <p>وفي إطار ذلك سيدي رئيس كتابة الضبط الموقر، وبعد صدور الحكم بتاريخ <strong>${jDate}</strong> وأصبح قابلاً للتنفيذ، نلتمس جنابكم استصدار الصيغة التنفيذية اللازمة لمباشرة إجراءات التنفيذ الجبري ضد${d.opponents.length > 0 ? ":" : " الطرف الخصم."}</p>
        ${oppLines}
      `;
    },
  },

  // 4) طلب تقييد احتياطي
  provisional_registration: {
    label: "طلب تقييد احتياطي",
    subject: "إجراء التقييد الاحتياطي",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate: (d, extras) => {
      const propRef = extras.propertyRef ? ` ذي المرجع <strong>${extras.propertyRef}</strong>` : "";
      return `
        <p>وفي إطار ذلك سيدي رئيس كتابة الضبط الموقر، وخشية من أي تصرف في العقار${propRef} قبل صدور الحكم النهائي، نلتمس جنابكم العمل على إجراء التقييد الاحتياطي اللازم صوناً لحقوق موكلنا.</p>
        ${extras.notes ? `<br/><p>${extras.notes}</p>` : ""}
      `;
    },
  },

  // 5) طلب مهلة إضافية
  additional_time: {
    label: "طلب مهلة إضافية",
    subject: "منح مهلة إضافية للإدلاء بمذكرة",
    recipientTitle: "رئيس المحكمة",
    recipientType: "judicial",
    bodyTemplate: (d, extras) => {
      const sessionInfo = d.nextSessionDate
        ? ` المبرمج للبت فيه بجلسة <strong>${formatDateAr(d.nextSessionDate)}${d.nextSessionRoom ? " — " + d.nextSessionRoom : ""}</strong>`
        : "";
      return `
        <p>وفي إطار ذلك سيدي رئيس المحكمة الموقر${sessionInfo}، نلتمس جنابكم التكرم بمنحنا مهلة إضافية للإدلاء بمذكراتنا وحججنا.</p>
        ${extras.reason ? `<br/><p>${extras.reason}</p>` : ""}
      `;
    },
  },

  // 6) طلب نسخة حكم
  copy_judgment: {
    label: "طلب نسخة حكم",
    subject: "الحصول على نسخة من الحكم",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate: (d, extras) => {
      const jDate = extras.judgmentDate
        ? formatDateAr(extras.judgmentDate)
        : d.lastJudgmentDate ? formatDateAr(d.lastJudgmentDate) : "......";
      const copyTypes: string[] = [];
      if (extras.copyNormal !== "false") copyTypes.push("نسخة عادية");
      if (extras.copyExecutable === "true") copyTypes.push("نسخة تنفيذية");
      if (extras.copyNotification === "true") copyTypes.push("نسخة تبليغية");
      if (copyTypes.length === 0) copyTypes.push("نسخة عادية");
      const judgmentNum = extras.judgmentNumber ? ` رقم <strong>${extras.judgmentNumber}</strong>` : "";
      return `
        <p>وفي إطار ذلك سيدي رئيس كتابة الضبط الموقر، نلتمس جنابكم التكرم بتمكيننا من <strong>${copyTypes.join(" و")}</strong> من الحكم${judgmentNum} الصادر بتاريخ <strong>${jDate}</strong>.</p>
      `;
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

// ── مولِّد HTML الطلب — الصيغة المغربية الحقيقية ─────────────────────────────
// hasTemplate: إذا كان true، الرأسية مُضمَّنة في ملف Word مُحمَّل — لا نُدرجها نصاً
function buildRequestHtml(
  meta: RequestMeta,
  d: PrefillData,
  extras: Record<string, string>,
  hasTemplate = false
): string {
  const now = new Date();
  const refLabel = d.internalRef || `${now.getMonth() + 1}/${now.getFullYear()}`;
  const courtName = extras.court || d.court || "";
  const lawyerName = d.lawyerName || "";
  const lawyerBarNameAr = d.lawyerBarNameAr || "";
  const lawyerAddress = d.lawyerAddress || "";
  const lawyerCity = d.city || "";
  const lawyerPhone = d.lawyerPhone || "";
  const lawyerFax = d.lawyerFax || "";
  const lawyerEmail = d.lawyerEmail || "";

  // ── بناء سطر الهيئة ────────────────────────────────────────────────────────
  const barLine = lawyerBarNameAr
    ? `المحامي بهيئة المحامين ب${lawyerBarNameAr}`
    : lawyerCity
    ? `المحامي بهيئة المحامين بـ${lawyerCity}`
    : "المحامي";

  // ── بناء سطر العنوان ───────────────────────────────────────────────────────
  const addressParts = [lawyerAddress, lawyerCity].filter(Boolean);
  const addressLine = addressParts.join(" — ");

  // ── بناء سطر الاتصال ──────────────────────────────────────────────────────
  const contactParts: string[] = [];
  if (lawyerPhone) contactParts.push(`الهاتف: ${lawyerPhone}`);
  if (lawyerFax) contactParts.push(`الفاكس: ${lawyerFax}`);
  if (lawyerEmail) contactParts.push(`البريد: ${lawyerEmail}`);
  const contactLine = contactParts.join("  |  ");

  // ── متغيرات مشتركة لهيكل الوثيقة ──────────────────────────────────────────
  const hasSession  = !!d.nextSessionDate;
  const hasJudgment = !!d.lastJudgmentDate;

  let infoSessionRow = "";
  if (hasSession) {
    infoSessionRow = `<tr><td><u><b class="lbl">جلسة</b></u>: ${formatDateAr(d.nextSessionDate)}${d.nextSessionRoom ? " — " + d.nextSessionRoom : ""}</td></tr>`;
  } else if (hasJudgment) {
    infoSessionRow = `<tr><td><u><b class="lbl">حكم بتاريخ</b></u>: ${formatDateAr(d.lastJudgmentDate)}</td></tr>`;
  }
  const infoJudgRow = (d.lastJudgmentNumber && !hasSession)
    ? `<tr><td><u><b class="lbl">رقم الحكم</b></u>: ${d.lastJudgmentNumber}</td></tr>`
    : "";

  const clientIntro = d.clientName
    ? `السيد(ة): <strong>${d.clientName}</strong>`
    : "موكله(ا)";
  const clientMandateSuffix = "من قبله بالنيابة عنه";
  const sessionSuffix = hasSession
    ? ` المدرج بجلسة <strong>${formatDateAr(d.nextSessionDate)}</strong>`
    : "";

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8"/>
<style>
  body {
    font-family: Arial, sans-serif;
    font-size: 12pt;
    direction: rtl;
    text-align: right;
    line-height: 2;
    margin: 0;
    padding: 0;
  }
  p { margin: 0.15em 0; }
  strong { font-weight: bold; }
  u { text-decoration: underline; }
  .center { text-align: center; }
  .left { text-align: left; direction: ltr; }
  .title { text-align: center; font-weight: bold; font-size: 13pt; }
  .ref { text-align: right; }
  .body-section { margin: 1em 0; text-align: justify; }
  .footer { margin-top: 2.5em; text-align: left; direction: ltr; }
  .tahfad { font-weight: bold; text-decoration: underline; }
  /* ── مربع المعلومات ──────────────────────────────────── */
  .info-box {
    border: 1.5pt solid #000;
    border-collapse: collapse;
    margin-bottom: 14pt;
    min-width: 220pt;
    direction: rtl;
  }
  .info-box td {
    padding: 5pt 12pt;
    white-space: nowrap;
    font-size: 12pt;
    border-bottom: 0.5pt solid #ccc;
  }
  .info-box tr:last-child td { border-bottom: none; }
  .lbl {
    font-size: 14pt;
    font-weight: bold;
    text-decoration: underline;
  }
  /* ── الرأسية ─────────────────────────────────────────── */
  .letterhead {
    text-align: center;
    border-bottom: 2px solid #000;
    padding-bottom: 10pt;
    margin-bottom: 14pt;
  }
  .letterhead .lh-name {
    font-size: 16pt;
    font-weight: bold;
    margin: 0;
  }
  .letterhead .lh-bar {
    font-size: 11pt;
    margin: 2pt 0;
  }
  .letterhead .lh-address {
    font-size: 10pt;
    margin: 2pt 0;
  }
  .letterhead .lh-contact {
    font-size: 10pt;
    margin: 2pt 0;
    direction: ltr;
  }
</style>
</head>
<body>

<!-- ═══ الرأسية — تظهر فقط عند غياب ملف الترويسة المُحمَّل ═══ -->
${!hasTemplate && lawyerName ? `
<div class="letterhead">
  <p class="lh-name">الأستاذ ${lawyerName}</p>
  <p class="lh-bar">${barLine}</p>
  ${addressLine ? `<p class="lh-address">${addressLine}</p>` : ""}
  ${contactLine ? `<p class="lh-contact">${contactLine}</p>` : ""}
</div>
` : ""}

<!-- ═══ جدول الرأس: مربع المعلومات (يمين) + عنوان الطلب (يسار) ═══ -->
<table width="100%" dir="rtl" cellpadding="0" cellspacing="0" style="margin-bottom:4pt;">
  <tr>
    <td style="vertical-align:top; width:215pt; padding-left:14pt;">
      <table class="info-box" cellpadding="0" cellspacing="0">
        <tr><td><u><b class="lbl">المرجع</b></u>: ${refLabel}</td></tr>
        ${d.caseType ? `<tr><td><u><b class="lbl">ملف</b></u>: ${d.caseType}</td></tr>` : ""}
        ${d.caseNumber ? `<tr><td><u><b class="lbl">عدد</b></u>: ${d.caseNumber}</td></tr>` : ""}
        ${infoSessionRow}
        ${infoJudgRow}
      </table>
    </td>
    <td style="vertical-align:middle; text-align:center; padding:0 10pt;">
      <p style="font-weight:bold; font-size:13pt; margin:0 0 6pt;">طلب رامٍ إلى ${meta.subject}</p>
      <p style="margin:4pt 0;">مرفوع إلى السيد:</p>
      <p style="font-weight:bold; font-size:13pt; margin:4pt 0;">${meta.recipientTitle}</p>
      <p style="margin:2pt 0;">بـ</p>
      <p style="font-weight:bold; margin:0;">${courtName}</p>
    </td>
  </tr>
</table>

<!-- ═══ سطر النجمات — خط نيوز رومان 16 ═══ -->
<p style="font-family:'Times New Roman',serif; font-size:16pt; text-align:center; letter-spacing:6pt; margin:10pt 0; white-space:nowrap;">* * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * *</p>

<!-- ═══ الجسم: مقدمة مشتركة + خاصية الطلب + ختام ═══ -->
<div class="body-section">
  <p>في إطار الدفاع عن حقوق ومصالح موكلي(تي) ${clientIntro}، ولي عظيم الشرف أن أحيطكم علما بأننا كُلِّفنا ${clientMandateSuffix} في الملف عدد <strong>${d.caseNumber || "......."}</strong>${sessionSuffix}.</p>
  <br/>
  ${meta.bodyTemplate(d, extras)}
  <br/>
  <p><strong>وفي انتظار ذلك تقبلوا سيدي ${meta.recipientTitle} فائق التقدير والاحترام.</strong></p>
</div>

<!-- ═══ تذييل: التوقيع (يمين) + تحت سائر التحفظات (يسار) ═══ -->
<table width="100%" dir="rtl" style="margin-top:30pt;" cellpadding="0" cellspacing="0">
  <tr>
    <td style="vertical-align:top; text-align:right; width:45%;">
      ${lawyerName ? `<p style="margin:0;"><strong>الأستاذ ${lawyerName}</strong></p>` : ""}
      ${lawyerPhone ? `<p style="margin:2pt 0;">الهاتف: ${lawyerPhone}</p>` : ""}
      ${lawyerFax ? `<p style="margin:2pt 0;">الفاكس: ${lawyerFax}</p>` : ""}
    </td>
    <td style="vertical-align:bottom; text-align:left; width:55%;">
      <p style="font-weight:bold; border-bottom:2pt solid #000; padding-bottom:4pt; display:inline-block; margin:0;">تحت سائر التحفظات</p>
    </td>
  </tr>
</table>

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
    // رقم الحكم: نستخرجه من نص القرار إذا كان يحتوي على رقم
    const decisionText: string = lastJudgment?.decision || "";
    const judgmentNumMatch = decisionText.match(/\d[\d\/\-]*/);
    const lastJudgmentNumber = judgmentNumMatch ? judgmentNumMatch[0] : decisionText;

    const data: PrefillData = {
      caseNumber: caseRow.case_number || "",
      caseType: caseRow.case_type || caseRow.specialty || caseRow.category || "",
      court,
      city: extractCity(court),
      judge: caseRow.mahakim_judge || "",
      nextSessionDate: nextSession?.session_date || "",
      nextSessionRoom: nextSession?.court_room || "",
      lastJudgmentDate: lastJudgment?.action_date || "",
      lastJudgmentText: decisionText,
      lastJudgmentNumber,
      clientName: caseRow.clients?.full_name || "",
      clientRole: caseRow.client_role || "موكل",
      clientAddress: caseRow.clients?.address || "",
      // الخصم الرئيسي فقط من حقل opposing_party (وليس كل الأطراف من case_opponents)
      opponents: caseRow.opposing_party
        ? [{ name: caseRow.opposing_party, role: "خصم", address: caseRow.opposing_party_address || "" }]
        : [],
      lawyerName: userRow?.full_name || "",
      // بيانات الترويسة: تُملأ من الترويسة المختارة عند التوليد
      lawyerBarNameAr: "",
      lawyerAddress: "",
      lawyerEmail: "",
      lawyerPhone: "",
      lawyerFax: "",
      // المرجع الداخلي: يُجلب من عمود internal_ref في جدول cases
      internalRef: caseRow.internal_ref || "",
      todayDate: todayAr(),
    };

    res.json({ data });
  } catch (err: any) {
    console.error("[requests/prefill]", err.message);
    res.status(500).json({ error: "Internal error" });
  }
});

// ── POST /api/requests/preview — إرجاع HTML الطلب للمعاينة ─────────────────
router.post("/preview", async (req, res) => {
  const userId = req.user!.userId;
  const { caseId, requestType, prefillData, extras = {}, letterheadId } = req.body as {
    caseId: string;
    requestType: RequestType;
    prefillData: PrefillData;
    extras: Record<string, string>;
    letterheadId?: string;
  };

  if (!caseId || !requestType || !REQUEST_META[requestType]) {
    return res.status(400).json({ error: "بيانات غير مكتملة" });
  }

  const caseRow = await dbSelectOne<any>(
    `SELECT id FROM cases WHERE id = $1 AND assigned_to = $2`,
    [caseId, userId]
  );
  if (!caseRow) return res.status(403).json({ error: "Forbidden" });

  try {
    let finalPrefill = { ...prefillData };
    let templatePath: string | null = null;
    if (letterheadId) {
      const lh = await dbSelectOne<any>(
        `SELECT lawyer_name, bar_name_ar, address, city, phone, fax, email, template_path FROM letterheads WHERE id = $1 AND user_id = $2`,
        [letterheadId, userId]
      );
      if (lh) {
        if (lh.lawyer_name) finalPrefill.lawyerName = lh.lawyer_name;
        if (lh.bar_name_ar) finalPrefill.lawyerBarNameAr = lh.bar_name_ar;
        if (lh.address) finalPrefill.lawyerAddress = lh.address;
        if (lh.city) finalPrefill.city = lh.city;
        if (lh.phone) finalPrefill.lawyerPhone = lh.phone;
        if (lh.fax) finalPrefill.lawyerFax = lh.fax;
        if (lh.email) finalPrefill.lawyerEmail = lh.email;
        if (lh.template_path) templatePath = lh.template_path;
      }
    }
    const meta = REQUEST_META[requestType];
    const html = buildRequestHtml(meta, finalPrefill, extras, !!templatePath);
    res.json({ html });
  } catch (err: any) {
    res.status(500).json({ error: "فشل توليد المعاينة", detail: err.message });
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
    // جلب بيانات الترويسة الكاملة
    let finalPrefill = { ...prefillData };
    let templatePath: string | null = null;
    if (letterheadId) {
      const lh = await dbSelectOne<any>(
        `SELECT lawyer_name, bar_name_ar, address, city, phone, fax, email, template_path FROM letterheads WHERE id = $1 AND user_id = $2`,
        [letterheadId, userId]
      );
      if (lh) {
        if (lh.lawyer_name) finalPrefill.lawyerName = lh.lawyer_name;
        if (lh.bar_name_ar) finalPrefill.lawyerBarNameAr = lh.bar_name_ar;
        if (lh.address) finalPrefill.lawyerAddress = lh.address;
        if (lh.city) finalPrefill.city = lh.city;
        if (lh.phone) finalPrefill.lawyerPhone = lh.phone;
        if (lh.fax) finalPrefill.lawyerFax = lh.fax;
        if (lh.email) finalPrefill.lawyerEmail = lh.email;
        if (lh.template_path) templatePath = lh.template_path;
      }
    }

    const meta = REQUEST_META[requestType];
    // إذا كان هناك ملف ترويسة مُحمَّل — لا نُدرج الرأسية النصية في الـ HTML
    const html = buildRequestHtml(meta, finalPrefill, extras, !!templatePath);
    const rawBuffer = await HTMLtoDOCX(html, null, DOCX_OPTIONS, "<p></p>");
    // دمج ملف الترويسة إن وُجد، وإلا إعادة تجميع عادية
    const buffer = templatePath
      ? await mergeWithLetterhead(rawBuffer, templatePath)
      : await repackDocx(rawBuffer);

    const safeNum = (finalPrefill.caseNumber || "").replace(/[/\\:]/g, "-");
    const filename = `${meta.label} — ${safeNum}.docx`;

    // إرسال base64 بدلاً من binary — يتجاوز أي ضغط gzip أو proxy يُفسد الـ bytes
    res.json({
      base64: buffer.toString("base64"),
      filename,
      size: buffer.length,
    });
  } catch (err: any) {
    console.error("[requests/generate]", err.message);
    res.status(500).json({ error: "فشل إنشاء الملف", detail: err.message });
  }
});

export default router;
