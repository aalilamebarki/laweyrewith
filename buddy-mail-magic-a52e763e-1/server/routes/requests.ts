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

// ── حذف الفقرات الفارغة من نهاية جسم الـ DOCX ──────────────────────────────
// يحذف أي <w:p>...</w:p> لا تحتوي على <w:t> بين آخر فقرة بنص و <w:sectPr>
function stripTrailingEmptyParagraphs(xml: string): string {
  // نبحث عن <w:sectPr> و </w:body>
  const sectPrStart = xml.lastIndexOf("<w:sectPr");
  const bodyEnd = xml.lastIndexOf("</w:body>");
  if (bodyEnd === -1) return xml;

  // إذا كان هناك sectPr، نعمل على ما قبله
  const splitAt = sectPrStart > -1 && sectPrStart < bodyEnd
    ? sectPrStart
    : bodyEnd;

  let before = xml.slice(0, splitAt);
  const tail = xml.slice(splitAt); // <w:sectPr>...</w:sectPr></w:body>...

  // احذف الفقرات الفارغة من آخر "before" بشكل متكرر
  // الفقرة الفارغة: لا تحتوي على <w:t أو <w:drawing (نص أو صورة)
  const emptyParaRe = /\s*<w:p(?:\s[^>]*)?>(?:(?!<w:t|<w:drawing)[^])*?<\/w:p>\s*$/;
  let changed = true;
  let iterations = 0;
  while (changed && iterations < 50) {
    const trimmed = before.replace(emptyParaRe, "");
    changed = trimmed !== before;
    before = trimmed;
    iterations++;
  }

  return before + "\n" + tail;
}

// ── بناء مربع نص عائم RTL في أعلى يمين الصفحة ───────────────────────────────
function buildInfoBoxDocxXml(
  d: PrefillData,
  _extras: Record<string, string>
): string {
  const now = new Date();
  const refLabel = d.internalRef || `${now.getMonth() + 1}/${now.getFullYear()}`;
  const hasSession  = !!d.nextSessionDate;
  const hasJudgment = !!d.lastJudgmentDate;

  // فقرة RTL: المحاذاة يمين بدون w:bidi حتى لا يعكس Word الاتجاه بشكل خاطئ
  // w:rtl على كل run يكفي لجعل النص عربي RTL، w:jc="right" يحاذيه يمين
  const line = (label: string, value: string) =>
    `<w:p>` +
      `<w:pPr>` +
        `<w:bidi/>` +
        `<w:jc w:val="right"/>` +
        `<w:spacing w:before="0" w:after="60"/>` +
      `</w:pPr>` +
      `<w:r><w:rPr><w:rtl/><w:b/><w:u w:val="single"/>` +
        `<w:sz w:val="20"/><w:szCs w:val="20"/>` +
      `</w:rPr><w:t xml:space="preserve">${label}: </w:t></w:r>` +
      `<w:r><w:rPr><w:rtl/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr>` +
        `<w:t>${value}</w:t>` +
      `</w:r>` +
    `</w:p>`;

  const paragraphs: string[] = [];
  paragraphs.push(line("المرجع", refLabel));
  if (d.caseType)   paragraphs.push(line("ملف", d.caseType));
  if (d.caseNumber) paragraphs.push(line("عدد", d.caseNumber));
  if (hasSession) {
    const sess = formatDateAr(d.nextSessionDate) +
      (d.nextSessionRoom ? ` — ${d.nextSessionRoom}` : "");
    paragraphs.push(line("جلسة", sess));
  } else if (hasJudgment) {
    paragraphs.push(line("حكم بتاريخ", formatDateAr(d.lastJudgmentDate)));
    if (d.lastJudgmentNumber) paragraphs.push(line("رقم الحكم", d.lastJudgmentNumber));
  }

  const cx  = 2160000; // ~6cm
  const cy  = Math.max(900000, paragraphs.length * 400000);
  const A   = "http://schemas.openxmlformats.org/drawingml/2006/main";
  const WP  = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
  const WPS = "http://schemas.microsoft.com/office/word/2010/wordprocessingShape";

  return (
    `<w:p>` +
    `<w:pPr><w:spacing w:before="0" w:after="0"/></w:pPr>` +
    `<w:r><w:drawing>` +
    `<wp:anchor xmlns:wp="${WP}"` +
      ` distT="0" distB="0" distL="114300" distR="0"` +
      ` simplePos="0" relativeHeight="251658240"` +
      ` behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1">` +
      `<wp:simplePos x="0" y="0"/>` +
      `<wp:positionH relativeFrom="margin"><wp:align>right</wp:align></wp:positionH>` +
      `<wp:positionV relativeFrom="margin"><wp:posOffset>0</wp:posOffset></wp:positionV>` +
      `<wp:extent cx="${cx}" cy="${cy}"/>` +
      `<wp:effectExtent l="0" t="0" r="0" b="0"/>` +
      `<wp:wrapNone/>` +
      `<wp:docPr id="101" name="InfoBox"/>` +
      `<a:graphic xmlns:a="${A}">` +
        `<a:graphicData uri="${WPS}">` +
          `<wps:wsp xmlns:wps="${WPS}">` +
            `<wps:cNvSpPr txBox="1"/>` +
            `<wps:spPr>` +
              `<a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
              `<a:prstGeom prst="rect"><a:avLst/></a:prstGeom>` +
              `<a:noFill/><a:ln><a:noFill/></a:ln>` +
            `</wps:spPr>` +
            `<wps:txbx><w:txbxContent>` +
              paragraphs.join("") +
            `</w:txbxContent></wps:txbx>` +
            `<wps:bodyPr anchor="t" rtlCol="1"/>` +
          `</wps:wsp>` +
        `</a:graphicData>` +
      `</a:graphic>` +
    `</wp:anchor>` +
    `</w:drawing></w:r>` +
    `</w:p>`
  );
}

// ── دمج رأسية المحامي (ملف Word) مع محتوى الطلب ─────────────────────────────
// يستخدم ملف الترويسة المُحمَّل كقاعدة ويُضيف محتوى الطلب تحته
async function mergeWithLetterhead(
  contentBuf: Buffer,
  templatePath: string,
  infoBoxXml = ""
): Promise<Buffer> {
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
    let contentParagraphs = bodyMatch[1]
      .replace(/<w:sectPr[\s\S]*?<\/w:sectPr>/g, "")
      .trim();

    // ── إزالة كل حدود الجداول من الـ XML مباشرة ──────────────────────────
    // نستبدل أي <w:tblBorders>...</w:tblBorders> بحدود صريحة "none"
    const noBorder = '<w:tblBorders>' +
      '<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '</w:tblBorders>';
    const noCellBorder = '<w:tcBorders>' +
      '<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '</w:tcBorders>';
    // استبدل أي tblBorders موجودة بالنسخة "none"
    contentParagraphs = contentParagraphs
      .replace(/<w:tblBorders>[\s\S]*?<\/w:tblBorders>/g, noBorder)
      .replace(/<w:tcBorders>[\s\S]*?<\/w:tcBorders>/g, noCellBorder);
    // إذا كان هناك <w:tblPr> بدون tblBorders، نُضيف tblBorders صريح
    contentParagraphs = contentParagraphs.replace(
      /(<w:tblPr>(?![\s\S]*?<w:tblBorders)[\s\S]*?)(<\/w:tblPr>)/g,
      `$1${noBorder}$2`
    );

    // ── حذف ارتفاع الصف الثابت — يمنع امتداد الجدول على الصفحة كلها ──────
    // html-to-docx يولّد <w:trHeight w:hRule="exact"> فيمتد الجدول على طول الصفحة
    contentParagraphs = contentParagraphs
      .replace(/<w:trHeight[^/]*\/>/g, "")
      .replace(/<w:trHeight[\s\S]*?<\/w:trHeight>/g, "")
      // تغيير tblLayout من "fixed" إلى "autofit"
      .replace(/w:type="fixed"/g, 'w:type="autofit"')
      // حذف مسافة الجدول من الجانبين (tblInd) وتفريغ tblCellSpacing
      .replace(/<w:tblInd[^/]*\/>/g, '<w:tblInd w:w="0" w:type="dxa"/>')
      .replace(/<w:tblCellSpacing[^/]*\/>/g, "");

    // ── حذف الفقرات الفارغة من بداية contentParagraphs ───────────────────
    // html-to-docx يُضيف فقرات فارغة في البداية بسبب <body>/<div class="page">
    const leadingEmptyRe = /^(\s*<w:p(?:\s[^>]*)?>(?:(?!<w:t|<w:drawing)[^])*?<\/w:p>\s*)+/;
    contentParagraphs = contentParagraphs.replace(leadingEmptyRe, "");

    // ── إدخال فقرات الطلب في نهاية جسم الترويسة (قبل sectPr) ──────────────
    let lhDocXml = await lhZip.file("word/document.xml")!.async("text");

    // ── فرِّغ جسم الترويسة (قبل sectPr) وأدرج محتوانا مباشرة ──────────────
    // مربع النص (infoBoxXml) يُوضَع أولاً، ثم بقية المحتوى
    const fullContent = infoBoxXml
      ? `${infoBoxXml}\n${contentParagraphs}`
      : contentParagraphs;

    lhDocXml = lhDocXml.replace(
      /(<w:body>)([\s\S]*?)(<w:sectPr[\s\S]*?<\/w:sectPr>\s*<\/w:body>|<\/w:body>)/,
      (_full, bodyOpen, _bodyContent, tail) => {
        return `${bodyOpen}\n${fullContent}\n${tail}`;
      }
    );

    // ── أضف xmlns:a للـ root إذا لم يكن موجوداً — مطلوب لـ DrawingML ──────────
    if (!lhDocXml.includes('xmlns:a=')) {
      lhDocXml = lhDocXml.replace(
        /(<w:document\b)/,
        `$1 xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"`
      );
    }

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
function formatDateAr(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  try {
    // إذا كان timestamp كامل (من PostgreSQL) لا نضيف T00:00:00 مرة أخرى
    const iso = String(dateStr).trim();
    const date = iso.includes("T") || iso.includes(" ")
      ? new Date(iso)
      : new Date(iso + "T00:00:00");
    if (isNaN(date.getTime())) return iso;
    return date.toLocaleDateString("ar-MA", {
      year: "numeric", month: "long", day: "numeric",
    });
  } catch { return String(dateStr); }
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

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<style>
  /* ── إعادة التعيين الأساسية ─────────────────────────── */
  *, *::before, *::after { box-sizing: border-box; }
  body {
    font-family: Arial, sans-serif;
    font-size: 12pt;
    direction: rtl;
    text-align: right;
    line-height: 1.8;
    margin: 0;
    padding: 16px;
    background: #e8e8e8;
    color: #000;
  }
  p      { margin: 0.15em 0; }
  strong { font-weight: bold; }
  u      { text-decoration: underline; }
  /* ── ورقة A4 — صفحة بيضاء بظل ─────────────────────── */
  .page {
    background: #fff;
    width: 210mm;
    min-height: 297mm;
    margin: 0 auto;
    padding: 2cm 2cm 2.5cm 2cm;
    box-shadow: 0 4px 18px rgba(0,0,0,.20);
  }
  /* ── الرأسية النصية ─────────────────────────────────── */
  .letterhead {
    text-align: center;
    border-bottom: 2px solid #000;
    padding-bottom: 10pt;
    margin-bottom: 16pt;
  }
  .lh-name    { font-size:16pt; font-weight:bold; margin:0; }
  .lh-bar     { font-size:11pt; margin:2pt 0; }
  .lh-address { font-size:10pt; margin:2pt 0; }
  .lh-contact { font-size:10pt; margin:2pt 0; direction:ltr; }
  /* ── طباعة / PDF ────────────────────────────────────── */
  @media print {
    @page { size: A4 portrait; margin: 8mm 0 13mm; }
    body  { background: none; padding: 0; }
    .page { box-shadow: none; width: auto; min-height: auto; padding: 1.5cm 2cm 1cm; }
  }
</style>
</head>
<body>
<div class="page">

<!-- ═══ الرأسية النصية — تظهر فقط في المعاينة (بدون ملف ترويسة) ═══ -->
${!hasTemplate && lawyerName ? `
<div class="letterhead">
  <p class="lh-name">الأستاذ ${lawyerName}</p>
  <p class="lh-bar">${barLine}</p>
  ${addressLine ? `<p class="lh-address">${addressLine}</p>` : ""}
  ${contactLine ? `<p class="lh-contact">${contactLine}</p>` : ""}
</div>
` : ""}

${!hasTemplate ? `
<!-- ═══ معلومات الملف (جدول للمعاينة HTML فقط) ═══ -->
<table border="0" cellpadding="3" cellspacing="0"
  style="border:none; border-collapse:collapse; margin-top:8pt; margin-bottom:20pt;">
  <tr>
    <td style="width:231pt; vertical-align:top; border:none;">&nbsp;</td>
    <td style="width:200pt; vertical-align:top; text-align:right; border:none;">
      <p dir="rtl" style="text-align:right; font-size:14pt; margin:2pt 0;"><u><b>المرجع</b></u>: ${refLabel}</p>
      ${d.caseType   ? `<p dir="rtl" style="text-align:right; font-size:14pt; margin:2pt 0;"><u><b>ملف</b></u>: ${d.caseType}</p>` : ""}
      ${d.caseNumber ? `<p dir="rtl" style="text-align:right; font-size:14pt; margin:2pt 0;"><u><b>عدد</b></u>: ${d.caseNumber}</p>` : ""}
      ${hasSession
        ? `<p dir="rtl" style="text-align:right; font-size:14pt; margin:2pt 0;"><u><b>جلسة</b></u>: ${formatDateAr(d.nextSessionDate)}${d.nextSessionRoom ? " — " + d.nextSessionRoom : ""}</p>`
        : hasJudgment
        ? `<p dir="rtl" style="text-align:right; font-size:14pt; margin:2pt 0;"><u><b>حكم بتاريخ</b></u>: ${formatDateAr(d.lastJudgmentDate)}</p>`
        : ""}
      ${d.lastJudgmentNumber && !hasSession ? `<p dir="rtl" style="text-align:right; font-size:14pt; margin:2pt 0;"><u><b>رقم الحكم</b></u>: ${d.lastJudgmentNumber}</p>` : ""}
    </td>
  </tr>
</table>` : ""}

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
    // رقم الحكم: نستخرجه من نص القرار — نبحث عن رقم/سنة (ليس تاريخاً)
    const decisionText: string = lastJudgment?.decision || "";
    // مثال صحيح: "1234" أو "1234/2024" أو "1234/24"
    // نتجنب التاريخ (YYYY/MM/DD أو DD/MM/YYYY)
    const judgmentNumMatch = decisionText.match(/(?<!\d)(\d{1,5})(?:\/(\d{4}|\d{2}))?(?!\d)/);
    let lastJudgmentNumber = "";
    if (judgmentNumMatch) {
      const candidate = judgmentNumMatch[0];
      // إذا كان الرقم يشبه تاريخ ميلادي (4 أرقام بداية 19 أو 20) تجاهله
      const looksLikeYear = /^(19|20)\d{2}$/.test(candidate.split("/")[0]);
      if (!looksLikeYear) lastJudgmentNumber = candidate;
    }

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
    const html = buildRequestHtml(meta, finalPrefill, extras, !!templatePath);
    const rawBuffer = await HTMLtoDOCX(html, null, DOCX_OPTIONS, "<p></p>");

    // بناء مربع النص DOCX وتمريره للدمج عند وجود ترويسة
    const infoBoxXml = templatePath
      ? buildInfoBoxDocxXml(finalPrefill, extras)
      : "";

    const buffer = templatePath
      ? await mergeWithLetterhead(rawBuffer, templatePath, infoBoxXml)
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
