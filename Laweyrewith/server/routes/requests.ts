/**
 * /api/requests
 *
 * GET  /prefill/:caseId  — إرجاع البيانات المعبأة مسبقا من الملف
 * POST /preview          — معاينة HTML
 * POST /generate         — إنشاء ملف Word (docx)
 */
import express from "express";
import crypto from "crypto";
import { createRequire } from "module";
import { dbSelectOne, dbSelect, dbInsert, dbQuery } from "../lib/neonDb.js";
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
const QRCode = require("qrcode") as { toBuffer: (text: string, opts?: any) => Promise<Buffer> };

// ─── Types ──────────────────────────────────────────────────────────────────

export type RequestType =
  | "register_prosecution"
  | "notify_judgment"
  | "execute_judgment"
  | "provisional_registration"
  | "additional_time"
  | "copy_judgment"
  | "cert_no_appeal_opposition"
  | "cert_no_appeal_cassation"
  | "cert_judgment_ruling"
  | "cert_case_status"
  | "cert_appeals_status";

interface RequestMeta {
  label: string;
  subject: string;
  recipientTitle: string;
  recipientType: "judicial" | "administrative";
  bodyTemplate: (d: PrefillData, extras: Record<string, string>) => string;
}

interface PrefillData {
  caseNumber: string;
  caseType: string;
  court: string;
  city: string;
  judge: string;
  nextSessionDate: string;
  nextSessionRoom: string;
  lastJudgmentDate: string;
  lastJudgmentText: string;
  lastJudgmentNumber: string;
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

// ─── Constants ───────────────────────────────────────────────────────────────

const VALID_EMPTY_FOOTER = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:p><w:pPr><w:jc w:val="center"/></w:pPr></w:p>
</w:ftr>`;


const DOCX_OPTIONS = {
  orientation: "portrait",
  margins: { top: 1418, right: 1814, bottom: 1418, left: 1814 },
  font: "Andalus",
  fontSize: 24,
  complexScriptsFont: "Andalus",
  table: { row: { cantSplit: true } },
  footer: false,
  pageNumber: false,
  decodeUnicode: true,
};

// ─── Security seal (SHA-256) ─────────────────────────────────────────────────

function computeSecuritySealServer(caseNumber: string, internalRef: string, date: string): string {
  const raw = [caseNumber, "0", internalRef || caseNumber, (date || "").slice(0, 10)].join("|");
  // keyed with a server secret: the public verify page reveals the client's name, so a seal must not be
  // computable from the case number and date alone. Seals issued before this change stay valid (stored rows).
  const key = process.env.INTERNAL_SECRET || process.env.JWT_SECRET || "";
  const hex = (key ? crypto.createHmac("sha256", key) : crypto.createHash("sha256"))
    .update(raw, "utf8").digest("hex").toUpperCase();
  return hex.slice(0, 24).match(/.{4}/g)!.join("-");
}

function buildSecurityFooterXml(caseNumber: string, seal: string, qrRelId: string, verifyQrRelId?: string): string {
  const BLK  = "000000";
  const GRAY = "666666";
  const LTGRAY = "999999";

  const noBdr = `<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/><w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>`;

  const qrSizeEmu = 540000;
  function qrDrawing(docPrId: number, relId: string): string {
    const imgName = relId === qrRelId ? "qr-seal.png" : "qr-verify.png";
    return `<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${qrSizeEmu}" cy="${qrSizeEmu}"/><wp:docPr id="${docPrId}" name="QR${docPrId}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="0" name="${imgName}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${relId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${qrSizeEmu}" cy="${qrSizeEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing>`;
  }

  function qrCell(label: string, docPrId: number, relId: string): string {
    return `<w:tc>
        <w:tcPr><w:tcW w:w="900" w:type="pct"/><w:vAlign w:val="center"/></w:tcPr>
        <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="40" w:after="0"/></w:pPr>
          <w:r>${qrDrawing(docPrId, relId)}</w:r>
        </w:p>
        <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="40"/></w:pPr>
          <w:r><w:rPr><w:rtl/><w:b/><w:bCs/><w:color w:val="${GRAY}"/><w:sz w:val="10"/><w:szCs w:val="10"/></w:rPr><w:t>${escXml(label)}</w:t></w:r>
        </w:p>
      </w:tc>`;
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:ftr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
       xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"
       xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
       xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
  <w:tbl>
    <w:tblPr>
      <w:tblW w:w="5000" w:type="pct"/>
      <w:jc w:val="center"/>
      <w:tblBorders>
        <w:top w:val="single" w:sz="8" w:space="0" w:color="${BLK}"/>
        <w:left w:val="single" w:sz="8" w:space="0" w:color="${BLK}"/>
        <w:bottom w:val="single" w:sz="8" w:space="0" w:color="${BLK}"/>
        <w:right w:val="single" w:sz="8" w:space="0" w:color="${BLK}"/>
        <w:insideH w:val="single" w:sz="4" w:space="0" w:color="${BLK}"/>
        <w:insideV w:val="single" w:sz="4" w:space="0" w:color="${BLK}"/>
      </w:tblBorders>
    </w:tblPr>
    <w:tblGrid><w:gridCol w:w="1800"/><w:gridCol w:w="6000"/><w:gridCol w:w="1800"/></w:tblGrid>
    <w:tr>
      <w:trPr><w:trHeight w:val="280"/></w:trPr>
      <w:tc>
        <w:tcPr><w:tcW w:w="5000" w:type="pct"/><w:gridSpan w:val="3"/><w:vAlign w:val="center"/><w:tcBorders>${noBdr}<w:bottom w:val="single" w:sz="6" w:space="0" w:color="${BLK}"/></w:tcBorders></w:tcPr>
        <w:p><w:pPr><w:bidi/><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr>
          <w:r><w:rPr><w:b/><w:bCs/><w:rtl/><w:color w:val="${BLK}"/><w:sz w:val="16"/><w:szCs w:val="16"/></w:rPr><w:t xml:space="preserve">شريط التحقق الأمني</w:t></w:r>
        </w:p>
      </w:tc>
    </w:tr>
    <w:tr>
      ${qrCell("رمز التوثيق", 91, qrRelId)}
      <w:tc>
        <w:tcPr><w:tcW w:w="3200" w:type="pct"/><w:vAlign w:val="center"/></w:tcPr>
        <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="40" w:after="10"/></w:pPr>
          <w:r><w:rPr><w:b/><w:bCs/><w:rtl/><w:color w:val="${GRAY}"/><w:sz w:val="13"/><w:szCs w:val="13"/></w:rPr><w:t>ختم التحقق الرقمي</w:t></w:r>
        </w:p>
        <w:p><w:pPr><w:bidi w:val="0"/><w:jc w:val="center"/><w:spacing w:before="0" w:after="10"/></w:pPr>
          <w:r><w:rPr><w:rFonts w:ascii="Consolas" w:hAnsi="Consolas" w:cs="Consolas"/><w:b/><w:bCs/><w:color w:val="${BLK}"/><w:sz w:val="18"/><w:szCs w:val="18"/></w:rPr><w:t xml:space="preserve">${escXml(seal)}</w:t></w:r>
        </w:p>
        <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="10"/></w:pPr>
          <w:r><w:rPr><w:rtl/><w:color w:val="${LTGRAY}"/><w:sz w:val="10"/><w:szCs w:val="10"/></w:rPr><w:t>وثيقة صادرة إلكترونيا</w:t></w:r>
        </w:p>
        <w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="40"/></w:pPr>
          <w:r><w:rPr><w:rtl/><w:color w:val="${LTGRAY}"/><w:sz w:val="10"/><w:szCs w:val="10"/></w:rPr><w:t>محاماة ذكية</w:t></w:r>
        </w:p>
      </w:tc>
      ${qrCell("رابط التحقق", 92, verifyQrRelId || qrRelId)}
    </w:tr>
  </w:tbl>
</w:ftr>`;
}

// ─── injectSecurityFooter ────────────────────────────────────────────────────

async function generateQrPng(text: string): Promise<Buffer> {
  return QRCode.toBuffer(text, { width: 120, margin: 1, color: { dark: "#000000", light: "#ffffff" } });
}

async function injectQrImageIntoZip(zip: any, qrBuf: Buffer, footerFilename: string): Promise<string> {
  const qrImagePath = "word/media/qr-seal.png";
  zip.file(qrImagePath, qrBuf);

  const qrRelId = "rIdQrSeal";
  const footerRelsPath = `word/_rels/${footerFilename}.rels`;
  const existingFRels = zip.file(footerRelsPath);
  if (existingFRels) {
    let fr = await existingFRels.async("text");
    if (!fr.includes(qrRelId)) {
      fr = fr.replace("</Relationships>",
        `<Relationship Id="${qrRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/qr-seal.png"/></Relationships>`);
      zip.file(footerRelsPath, fr);
    }
  } else {
    zip.file(footerRelsPath,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="${qrRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/qr-seal.png"/>
</Relationships>`);
  }

  const ctEntry = zip.file("[Content_Types].xml");
  if (ctEntry) {
    let ctXml = await ctEntry.async("text");
    if (!ctXml.includes('Extension="png"')) {
      ctXml = ctXml.replace("</Types>",
        `<Default Extension="png" ContentType="image/png"/></Types>`);
      zip.file("[Content_Types].xml", ctXml);
    }
  }

  return qrRelId;
}

async function injectSecurityFooter(
  zip: any,
  caseNumber: string,
  internalRef: string,
  date: string
): Promise<void> {
  const seal = computeSecuritySealServer(caseNumber, internalRef || caseNumber, date);

  const qrBuf = await generateQrPng(seal);
  const qrRelId = await injectQrImageIntoZip(zip, qrBuf, "footer2.xml");

  const verifyUrl = `${process.env.PUBLIC_URL || "https://avocat.ma"}/verify-request/${encodeURIComponent(seal)}`;
  const verifyQrBuf = await generateQrPng(verifyUrl);
  zip.file("word/media/qr-verify.png", verifyQrBuf);
  const verifyQrRelId = "rIdQrVerify";
  const footerRelsPath = "word/_rels/footer2.xml.rels";
  const existingFRels = zip.file(footerRelsPath);
  if (existingFRels) {
    let fr = await existingFRels.async("text");
    if (!fr.includes(verifyQrRelId)) {
      fr = fr.replace("</Relationships>",
        `<Relationship Id="${verifyQrRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/qr-verify.png"/></Relationships>`);
      zip.file(footerRelsPath, fr);
    }
  } else {
    zip.file(footerRelsPath,
      `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="${qrRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/qr-seal.png"/>
  <Relationship Id="${verifyQrRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/qr-verify.png"/>
</Relationships>`);
  }

  const footerXml = buildSecurityFooterXml(caseNumber, seal, qrRelId, verifyQrRelId);
  zip.file("word/footer2.xml", footerXml);

  const relsEntry = zip.file("word/_rels/document.xml.rels");
  if (relsEntry) {
    let relsXml = await relsEntry.async("text");
    if (!relsXml.includes("footer2.xml")) {
      relsXml = relsXml.replace(
        "</Relationships>",
        `<Relationship Id="rIdSecFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/></Relationships>`
      );
      zip.file("word/_rels/document.xml.rels", relsXml);
    }
  }

  const docEntry = zip.file("word/document.xml");
  if (docEntry) {
    let docXml = await docEntry.async("text");
    if (!docXml.includes("rIdSecFooter")) {
      docXml = docXml.replace(/<w:footerReference[^/]*\/>/g, "");
      docXml = docXml.replace(
        "</w:sectPr>",
        `<w:footerReference w:type="default" r:id="rIdSecFooter"/><w:footerReference w:type="first" r:id="rIdSecFooter"/></w:sectPr>`
      );
      zip.file("word/document.xml", docXml);
    }
  }

  const ctEntry = zip.file("[Content_Types].xml");
  if (ctEntry) {
    let ctXml = await ctEntry.async("text");
    if (!ctXml.includes("footer2.xml")) {
      ctXml = ctXml.replace(
        "</Types>",
        `<Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`
      );
      zip.file("[Content_Types].xml", ctXml);
    }
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function extractCity(court: string): string {
  if (!court) return "";
  const m = court.match(/ب([^\s]+(?:\s[^\s]+)*)$/);
  if (m) return m[1].trim();
  const parts = court.trim().split(/\s+/);
  return parts[parts.length - 1] || "";
}

function formatDateAr(dateStr: string | null | undefined): string {
  if (!dateStr) return "";
  try {
    const iso = dateStr.includes("T") || dateStr.includes(" ")
      ? dateStr
      : `${dateStr}T00:00:00`;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString("ar-MA", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return dateStr;
  }
}

function todayAr(): string {
  return new Date().toLocaleDateString("ar-MA", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

function escXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// ─── repackDocx ──────────────────────────────────────────────────────────────

async function repackDocx(rawBuf: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(rawBuf);

  if (zip.file("word/footer1.xml")) {
    zip.file("word/footer1.xml", VALID_EMPTY_FOOTER);
  }

  const docEntry = zip.file("word/document.xml");
  if (docEntry) {
    let xml = await docEntry.async("text");
    xml = xml
      .replace(/\s+w:header="undefined"/g, "")
      .replace(/\s+w:footer="undefined"/g, "")
      .replace(/\s+w:gutter="undefined"/g, "");
    xml = xml.replace(
      /<w:pgMar[^/]*\/>/g,
      '<w:pgMar w:top="1418" w:right="1814" w:bottom="1418" w:left="1814" w:header="709" w:footer="709" w:gutter="0"/>'
    );
    if (/<w:sectPr\b/.test(xml) && !/<w:sectPr[\s\S]*?<w:bidi\s*\/?>/.test(xml)) {
      xml = xml.replace(/(<w:sectPr\b[^>]*>)/, "$1<w:bidi/>");
    }
    zip.file("word/document.xml", xml);
  }

  const stylesEntry = zip.file("word/styles.xml");
  if (stylesEntry) {
    let stylesXml = await stylesEntry.async("text");
    if (!/<w:pPrDefault>[\s\S]*?<w:bidi/.test(stylesXml)) {
      const defaultPPr = `<w:pPrDefault><w:pPr><w:bidi/><w:jc w:val="right"/><w:spacing w:line="${LINE_SPACING}" w:lineRule="auto"/></w:pPr></w:pPrDefault>`;
      const defaultRPr = `<w:rPrDefault><w:rPr><w:rFonts w:ascii="${FONT_BODY}" w:hAnsi="${FONT_BODY}" w:cs="${FONT_CS}"/><w:sz w:val="${SZ_BODY}"/><w:szCs w:val="${SZ_BODY}"/><w:rtl/><w:lang w:bidi="ar-MA"/></w:rPr></w:rPrDefault>`;
      if (/<w:docDefaults>/.test(stylesXml)) {
        if (!/<w:pPrDefault>/.test(stylesXml)) {
          stylesXml = stylesXml.replace(/<\/w:docDefaults>/, `${defaultPPr}</w:docDefaults>`);
        }
      } else {
        stylesXml = stylesXml.replace(
          /(<w:styles\b[^>]*>)/,
          `$1<w:docDefaults>${defaultRPr}${defaultPPr}</w:docDefaults>`
        );
      }
      zip.file("word/styles.xml", stylesXml);
    }
  }

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

// ─── DOCX Native Paragraph Builders ──────────────────────────────────────────

/** تنسيق التاريخ كـ YYYY/MM/DD */
function formatDateYMD(dateStr?: string | null): string {
  if (!dateStr) {
    const n = new Date();
    return `${n.getFullYear()}/${String(n.getMonth()+1).padStart(2,"0")}/${String(n.getDate()).padStart(2,"0")}`;
  }
  try {
    const iso = dateStr.includes("T") || dateStr.includes(" ") ? dateStr : `${dateStr}T00:00:00`;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return dateStr;
    return `${d.getFullYear()}/${String(d.getMonth()+1).padStart(2,"0")}/${String(d.getDate()).padStart(2,"0")}`;
  } catch { return dateStr; }
}

const FONT_BODY = "Andalus";
const FONT_CS = "Andalus";
const SZ_BODY = "32";
const SZ_TITLE = "32";
const SZ_DATE = "24";
const SZ_INFO = "22";
const LINE_SPACING = "360";

function rFonts(): string {
  return "";
}

function pPrBase(jc: string = "right", spacingAfter: string = "200"): string {
  return `<w:bidi/><w:jc w:val="${jc}"/><w:spacing w:line="${LINE_SPACING}" w:lineRule="auto" w:before="0" w:after="${spacingAfter}"/>`;
}

function rPrBase(sz: string, opts: { bold?: boolean; underline?: boolean } = {}): string {
  return [
    rFonts(),
    opts.bold ? "<w:b/><w:bCs/>" : "",
    opts.underline ? '<w:u w:val="single"/>' : "",
    `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`,
    "<w:rtl/>",
    '<w:lang w:bidi="ar-MA"/>',
  ].filter(Boolean).join("");
}

function docxP(
  text: string,
  opts: { bold?: boolean; underline?: boolean; jc?: "right"|"center"|"left"; sz?: string; indRight?: number; spacingAfter?: string } = {}
): string {
  const sz = opts.sz ?? SZ_BODY;
  const jc = opts.jc ?? "right";
  const indXml = opts.indRight ? `<w:ind w:right="${opts.indRight}"/>` : "";
  return `<w:p><w:pPr>${pPrBase(jc, opts.spacingAfter ?? "200")}${indXml}</w:pPr><w:r><w:rPr>${rPrBase(sz, opts)}</w:rPr><w:t xml:space="preserve">${escXml(text)}</w:t></w:r></w:p>`;
}

function docxEmpty(sz: string = "200"): string {
  return `<w:p><w:pPr>${pPrBase("right", sz)}</w:pPr></w:p>`;
}

function docxPLabel(label: string, value: string): string {
  return `<w:p><w:pPr>${pPrBase("right", "200")}</w:pPr><w:r><w:rPr>${rPrBase(SZ_BODY, { bold: true, underline: true })}</w:rPr><w:t xml:space="preserve">${escXml(label)}</w:t></w:r><w:r><w:rPr>${rPrBase(SZ_BODY)}</w:rPr><w:t xml:space="preserve">${escXml(value)}</w:t></w:r></w:p>`;
}

function buildInfoTextBox(
  d: PrefillData,
  extras: Record<string, string>,
  requestType: string
): string {
  const szBox = "22";
  const ip = (label: string, val: string) =>
    `<w:p><w:pPr><w:bidi/><w:jc w:val="left"/><w:spacing w:line="320" w:lineRule="auto" w:before="0" w:after="60"/><w:rPr><w:rtl/></w:rPr></w:pPr><w:r><w:rPr>${rFonts()}<w:b/><w:bCs/><w:sz w:val="${szBox}"/><w:szCs w:val="${szBox}"/><w:rtl/><w:lang w:bidi="ar-MA"/></w:rPr><w:t xml:space="preserve">${escXml(label)} </w:t></w:r><w:r><w:rPr>${rFonts()}<w:sz w:val="${szBox}"/><w:szCs w:val="${szBox}"/><w:rtl/><w:lang w:bidi="ar-MA"/></w:rPr><w:t xml:space="preserve">${escXml(val)}</w:t></w:r></w:p>`;

  const isAppealCourt = /استئناف|النقض/i.test(d.court || "");
  const rapporteurAr = isAppealCourt ? "المستشار المقرر" : "القاضي المقرر";

  const jDateRaw = extras.judgmentDate || d.lastJudgmentDate || "";
  const jDateFmt = jDateRaw ? formatDateAr(jDateRaw) : "";
  const judgmentNumber = extras.judgmentNumber || d.lastJudgmentNumber || "";

  const nextSessionDate = d.nextSessionDate || "";
  const sessionFmt = nextSessionDate
    ? formatDateAr(nextSessionDate) + (d.nextSessionRoom ? ` — ${d.nextSessionRoom}` : "")
    : "";

  function dayOfWeekArLocal(ds: string): string {
    if (!ds) return "";
    try {
      const dt = new Date(ds);
      if (isNaN(dt.getTime())) return "";
      return ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"][dt.getDay()] || "";
    } catch { return ""; }
  }
  const chamberName = jDateRaw ? `غرفة ${dayOfWeekArLocal(jDateRaw)}` : "";
  const ref = d.internalRef
    || `${String(new Date().getMonth() + 1).padStart(2, "0")}/${new Date().getFullYear()}`;

  const GROUP_A = ["register_prosecution", "provisional_registration", "additional_time"];
  const GROUP_B = ["notify_judgment", "execute_judgment"];
  const GROUP_C = ["copy_judgment", "cert_judgment_ruling", "cert_no_appeal_opposition",
                   "cert_no_appeal_cassation", "cert_appeals_status"];

  const rows: [string, string][] = [
    ["مرجعنا:", ref],
    ["ملف:", d.caseType || "—"],
    ["عدد:", d.caseNumber || "—"],
  ];

  if (GROUP_A.includes(requestType)) {
    rows.push(["الجلسة:", sessionFmt || "—"]);
    if (d.judge) rows.push([`${rapporteurAr}:`, d.judge]);
  } else if (GROUP_B.includes(requestType)) {
    rows.push(["حكم عدد:", judgmentNumber || "—"]);
    rows.push(["تاريخ الحكم:", jDateFmt || "—"]);
  } else if (GROUP_C.includes(requestType)) {
    rows.push(["حكم عدد:", judgmentNumber || "—"]);
    rows.push(["تاريخ الحكم:", jDateFmt || "—"]);
    const rapLabel = d.judge ? `${rapporteurAr}:` : "الغرفة:";
    rows.push([rapLabel, d.judge || chamberName || "—"]);
  } else if (requestType === "cert_case_status") {
    if (judgmentNumber) {
      rows.push(["حكم عدد:", judgmentNumber]);
    } else {
      rows.push(["آخر إجراء:", sessionFmt || "—"]);
    }
    const rapLabel = d.judge ? `${rapporteurAr}:` : (chamberName ? "الغرفة:" : `${rapporteurAr}:`);
    rows.push([rapLabel, d.judge || chamberName || "—"]);
  }

  const infoParagraphs = rows.map(([label, val]) => ip(label, val)).join("");
  const boxWidthEmu = 2500000;
  const boxHeightEmu = Math.max(rows.length * 300000, 1200000);

  return `<w:p><w:pPr>${pPrBase("right", "0")}</w:pPr><w:r><w:rPr><w:noProof/></w:rPr><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wp:anchor distT="0" distB="0" distL="114300" distR="114300" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1" xmlns:wp14="http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing" wp14:anchorId="1A2B3C4D"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="margin"><wp:align>right</wp:align></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV><wp:extent cx="${boxWidthEmu}" cy="${boxHeightEmu}"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapSquare wrapText="left"/><wp:docPr id="100" name="InfoBox"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:wsp xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape"><wps:cNvSpPr txBox="1"><a:spLocks noChangeArrowheads="1"/></wps:cNvSpPr><wps:spPr bwMode="auto"><a:xfrm><a:off x="0" y="0"/><a:ext cx="${boxWidthEmu}" cy="${boxHeightEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="0"><a:noFill/></a:ln></wps:spPr><wps:txbx><w:txbxContent>${infoParagraphs}</w:txbxContent></wps:txbx><wps:bodyPr rot="0" vert="horz" wrap="square" lIns="91440" tIns="45720" rIns="91440" bIns="45720" anchor="t" anchorCtr="0"><a:spAutoFit/></wps:bodyPr></wps:wsp></a:graphicData></a:graphic></wp:anchor></w:drawing></mc:Choice><mc:Fallback><w:pict><v:shape id="InfoBox" style="position:absolute;margin-left:0;margin-top:0;width:${Math.round(boxWidthEmu/12700)}pt;height:${Math.round(boxHeightEmu/12700)}pt;z-index:251659264;mso-position-horizontal:right;mso-position-horizontal-relative:margin;mso-wrap-style:square" type="#_x0000_t202" filled="f" stroked="f"><w10:wrap type="square"/><v:textbox style="mso-fit-shape-to-text:t"><w:txbxContent>${infoParagraphs}</w:txbxContent></v:textbox></v:shape></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p>`;
}

function buildDocxDateLine(d: PrefillData): string {
  const city = d.city || extractCity(d.court) || "";
  const dateYMD = formatDateYMD(d.todayDate);
  const dateText = city ? `${city} في: ${dateYMD}` : `في: ${dateYMD}`;
  return `<w:p><w:pPr>${pPrBase("right", "200")}</w:pPr><w:r><w:rPr>${rPrBase(SZ_DATE, { underline: true })}</w:rPr><w:t xml:space="preserve">${escXml(dateText)}</w:t></w:r></w:p>`;
}

function docxPClientIntro(role: string, clientName: string): string {
  const rolePart = role ? `(${role}) ` : "";
  const prefix = `في إطار الدفاع عن حقوق ومصالح موكلي ${rolePart}السيد(ة) `;
  return `<w:p><w:pPr>${pPrBase("right", "200")}</w:pPr><w:r><w:rPr>${rPrBase(SZ_BODY)}</w:rPr><w:t xml:space="preserve">${escXml(prefix)}</w:t></w:r><w:r><w:rPr>${rPrBase(SZ_BODY, { bold: true, underline: true })}</w:rPr><w:t xml:space="preserve">${escXml(clientName)}</w:t></w:r><w:r><w:rPr>${rPrBase(SZ_BODY)}</w:rPr><w:t>.</w:t></w:r></w:p>`;
}

function htmlBodyToDocxXml(html: string): string[] {
  const result: string[] = [];
  const pRe = /<p([^>]*)>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  while ((m = pRe.exec(html)) !== null) {
    const attrs = m[1];
    const inner = m[2];
    if (!inner.trim()) { result.push(docxEmpty()); continue; }
    const indM = attrs.match(/margin-right\s*:\s*([\d.]+)\s*em/i);
    const indRight = indM ? Math.round(parseFloat(indM[1]) * 720) : 0;
    const indXml = indRight ? `<w:ind w:right="${indRight}"/>` : "";
    const runParts = inner.split(/(<strong>[\s\S]*?<\/strong>)/gi);
    const runsXml = runParts.map(part => {
      const sm = part.match(/^<strong>([\s\S]*?)<\/strong>$/i);
      const txt = sm
        ? sm[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
        : part.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");
      if (!txt) return "";
      return `<w:r><w:rPr>${rPrBase(SZ_BODY, { bold: !!sm })}</w:rPr><w:t xml:space="preserve">${escXml(txt)}</w:t></w:r>`;
    }).filter(Boolean).join("");
    if (!runsXml) { result.push(docxEmpty()); continue; }
    result.push(`<w:p><w:pPr>${pPrBase("right", "200")}${indXml}</w:pPr>${runsXml}</w:p>`);
  }
  return result;
}

function buildRequestDocxXml(
  meta: RequestMeta,
  d: PrefillData,
  extras: Record<string, string>
): string {
  const clientName = d.clientName || "";
  const clientRole = d.clientRole || "";
  const courtName = d.court || "";

  const firstNameOfClient = clientName.split(" ")[0];
  const subjectValue = firstNameOfClient
    ? `طلب ${firstNameOfClient} الى ${meta.subject}`
    : `طلب الى ${meta.subject}`;

  const titleP = `<w:p><w:pPr>${pPrBase("center", "120")}</w:pPr><w:r><w:rPr>${rPrBase(SZ_TITLE, { bold: true })}</w:rPr><w:t xml:space="preserve">${escXml(`طلب إلى السيد ${meta.recipientTitle}`)}</w:t></w:r></w:p>`;
  const courtP = courtName
    ? `<w:p><w:pPr>${pPrBase("center", "240")}</w:pPr><w:r><w:rPr>${rPrBase(SZ_TITLE, { bold: true })}</w:rPr><w:t xml:space="preserve">${escXml(courtName)}</w:t></w:r></w:p>`
    : docxEmpty("240");

  const infoLines: string[] = [];
  if (d.internalRef) infoLines.push(docxPLabel("مرجعنا: ", d.internalRef));
  if (d.caseType) infoLines.push(docxPLabel("ملف: ", d.caseType));
  if (d.caseNumber) infoLines.push(docxPLabel("عدد: ", d.caseNumber));
  if (d.nextSessionDate) infoLines.push(docxPLabel("جلسة: ", formatDateYMD(d.nextSessionDate)));
  if (d.judge) infoLines.push(docxPLabel("ق.م/غرفة: ", d.judge));

  return infoLines.filter(Boolean).join("\n");
}

async function detectLetterheadFont(zip: any): Promise<{ ascii: string; cs: string; sz: string }> {
  const fallback = { ascii: "Andalus", cs: "Andalus", sz: SZ_BODY };
  try {
    const stylesEntry = zip.file("word/styles.xml");
    if (stylesEntry) {
      const xml = await stylesEntry.async("text");
      const csMatch = xml.match(/<w:rFonts[^>]*w:cs="([^"]+)"/);
      const asciiMatch = xml.match(/<w:rFonts[^>]*w:ascii="([^"]+)"/);
      const szMatch = xml.match(/<w:szCs\s+w:val="(\d+)"/);
      if (csMatch) fallback.cs = csMatch[1];
      if (asciiMatch) fallback.ascii = asciiMatch[1];
      if (szMatch) fallback.sz = szMatch[1];
    }
    const docEntry = zip.file("word/document.xml");
    if (docEntry) {
      const xml = await docEntry.async("text");
      const allCs = xml.match(/w:cs="([^"]+)"/g);
      if (allCs && allCs.length > 0) {
        const fontCounts: Record<string, number> = {};
        for (const m of allCs) {
          const name = m.match(/w:cs="([^"]+)"/)?.[1];
          if (name) fontCounts[name] = (fontCounts[name] || 0) + 1;
        }
        const sorted = Object.entries(fontCounts).sort((a, b) => b[1] - a[1]);
        if (sorted[0]) fallback.cs = sorted[0][0];
      }
      const allAscii = xml.match(/w:ascii="([^"]+)"/g);
      if (allAscii && allAscii.length > 0) {
        const fontCounts: Record<string, number> = {};
        for (const m of allAscii) {
          const name = m.match(/w:ascii="([^"]+)"/)?.[1];
          if (name) fontCounts[name] = (fontCounts[name] || 0) + 1;
        }
        const sorted = Object.entries(fontCounts).sort((a, b) => b[1] - a[1]);
        if (sorted[0]) fallback.ascii = sorted[0][0];
      }
    }
  } catch (e) {
    console.error("[detectLetterheadFont]", (e as Error).message);
  }
  console.log(`[detectFont] ascii=${fallback.ascii} cs=${fallback.cs} sz=${fallback.sz}`);
  return fallback;
}

async function insertIntoLetterhead(
  templateBuf: Buffer,
  requestXml: string
): Promise<Buffer> {
  const zip = await JSZip.loadAsync(templateBuf);
  const entry = zip.file("word/document.xml");
  if (!entry) throw new Error("ملف الرأسية غير صالح: لا يحتوي على word/document.xml");

  const detectedFont = await detectLetterheadFont(zip);

  let finalXml = requestXml
    .replace(/w:ascii="[^"]+"/g, `w:ascii="${detectedFont.ascii}"`)
    .replace(/w:hAnsi="[^"]+"/g, `w:hAnsi="${detectedFont.ascii}"`)
    .replace(/w:cs="[^"]+"/g, `w:cs="${detectedFont.cs}"`);

  let docXml = await entry.async("text");

  docXml = docXml.replace(
    /(<w:body>)([\s\S]*?)(<w:sectPr[\s\S]*?<\/w:sectPr>\s*<\/w:body>|<\/w:body>)/,
    (_full, bodyOpen, bodyContent, tail) => {
      let cleaned = bodyContent.trim();

      // Keep only up to end of last table (header), strip all paragraphs after it
      const lastTblIdx = cleaned.lastIndexOf("</w:tbl>");
      if (lastTblIdx !== -1) {
        cleaned = cleaned.slice(0, lastTblIdx + "</w:tbl>".length);
      }

      return `${bodyOpen}${cleaned}\n${finalXml}\n${tail}`;
    }
  );

  if (/<w:sectPr\b/.test(docXml) && !/<w:sectPr[\s\S]*?<w:bidi\s*\/?>/.test(docXml)) {
    docXml = docXml.replace(/(<w:sectPr\b[^>]*>)/, "$1<w:bidi/>");
  }

  const nsMap: Record<string, string> = {
    'xmlns:mc': 'http://schemas.openxmlformats.org/markup-compatibility/2006',
    'xmlns:wp': 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
    'xmlns:a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
    'xmlns:wps': 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape',
    'xmlns:v': 'urn:schemas-microsoft-com:vml',
    'xmlns:o': 'urn:schemas-microsoft-com:office:office',
    'xmlns:w10': 'urn:schemas-microsoft-com:office:word',
  };
  for (const [attr, uri] of Object.entries(nsMap)) {
    if (!docXml.includes(attr + '=')) {
      docXml = docXml.replace(/(<w:document\b)/, `$1 ${attr}="${uri}"`);
    }
  }
  if (docXml.includes('mc:AlternateContent') && !docXml.includes('mc:Ignorable')) {
    docXml = docXml.replace(/(<w:document\b[^>]*)>/, '$1 mc:Ignorable="w14 wp14">');
  }

  const defaultPPr = `<w:pPrDefault><w:pPr><w:bidi/><w:jc w:val="right"/><w:spacing w:line="${LINE_SPACING}" w:lineRule="auto"/></w:pPr></w:pPrDefault>`;
  const defaultRPr = `<w:rPrDefault><w:rPr><w:rFonts w:ascii="${detectedFont.ascii}" w:hAnsi="${detectedFont.ascii}" w:cs="${detectedFont.cs}"/><w:sz w:val="${detectedFont.sz}"/><w:szCs w:val="${detectedFont.sz}"/><w:rtl/><w:lang w:bidi="ar-MA"/></w:rPr></w:rPrDefault>`;

  const stylesEntry = zip.file("word/styles.xml");
  if (stylesEntry) {
    let stylesXml = await stylesEntry.async("text");
    if (/<w:docDefaults>/.test(stylesXml)) {
      if (!/<w:pPrDefault>/.test(stylesXml)) {
        stylesXml = stylesXml.replace(/<\/w:docDefaults>/, `${defaultPPr}</w:docDefaults>`);
      } else if (!/<w:pPrDefault>[\s\S]*?<w:bidi/.test(stylesXml)) {
        stylesXml = stylesXml.replace(/<w:pPrDefault>[\s\S]*?<\/w:pPrDefault>/, defaultPPr);
      }
      if (!/<w:rPrDefault>/.test(stylesXml)) {
        stylesXml = stylesXml.replace(/<w:docDefaults>/, `<w:docDefaults>${defaultRPr}`);
      }
    } else {
      stylesXml = stylesXml.replace(
        /(<w:styles\b[^>]*>)/,
        `$1<w:docDefaults>${defaultRPr}${defaultPPr}</w:docDefaults>`
      );
    }
    zip.file("word/styles.xml", stylesXml);
  }

  zip.file("word/document.xml", docXml);

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}

function buildRequestTitleXml(recipientTitle: string, courtName: string): string {
  const SZ_TITLE = "36";
  const isAppeal = /استئناف|النقض/i.test(courtName);
  const cityMatch = courtName ? courtName.match(/ب[\u0600-\u06FF]+$/) : null;
  const city = cityMatch ? cityMatch[0] : "";

  let line1 = "";
  let line2 = "";

  if (isAppeal && recipientTitle === "رئيس المحكمة") {
    line1 = "طلب مرفوع إلى السيد الرئيس";
    line2 = `الأول لمحكمة الاستئناف ${city}`.trim();
  } else if (isAppeal && recipientTitle === "رئيس كتابة الضبط") {
    line1 = "طلب مرفوع إلى السيد رئيس";
    line2 = `كتابة الضبط بمحكمة الاستئناف ${city}`.trim();
  } else {
    line1 = `طلب مرفوع إلى السيد ${recipientTitle}`;
    line2 = courtName || "";
  }

  const rpr = `<w:rPr>${rFonts()}<w:b/><w:bCs/><w:rtl/><w:sz w:val="${SZ_TITLE}"/><w:szCs w:val="${SZ_TITLE}"/></w:rPr>`;
  const rprU = `<w:rPr>${rFonts()}<w:b/><w:bCs/><w:rtl/><w:sz w:val="${SZ_TITLE}"/><w:szCs w:val="${SZ_TITLE}"/><w:u w:val="single"/></w:rPr>`;

  let xml = `<w:p><w:pPr><w:bidi/><w:jc w:val="left"/><w:spacing w:before="0" w:after="0"/><w:rPr><w:rtl/></w:rPr></w:pPr>` +
    `<w:r>${rpr}<w:t xml:space="preserve">${escXml(line1)}</w:t></w:r></w:p>`;

  if (line2) {
    xml += `<w:p><w:pPr><w:bidi/><w:jc w:val="left"/><w:spacing w:before="0" w:after="60"/><w:rPr><w:rtl/></w:rPr></w:pPr>` +
      `<w:r>${rprU}<w:t xml:space="preserve">${escXml(line2)}</w:t></w:r></w:p>`;
  }

  return xml;
}

function bodyHtmlToDocxXml(html: string): string {
  const SZ = SZ_BODY;

  function convertRuns(content: string): string {
    const combined = content.replace(/<strong>\s*<u>([\s\S]*?)<\/u>\s*<\/strong>/g, '{{BU}}$1{{/BU}}')
                            .replace(/<u>\s*<strong>([\s\S]*?)<\/strong>\s*<\/u>/g, '{{BU}}$1{{/BU}}');
    const parts = combined.split(/({{BU}}[\s\S]*?{{\/BU}}|<strong>[\s\S]*?<\/strong>|<u>[\s\S]*?<\/u>)/g);
    return parts.map(part => {
      if (!part || !part.replace(/<[^>]+>/g, '').replace(/\{\{\/?\w+\}\}/g, '').trim()) return '';
      const isBoldUnderline = part.startsWith('{{BU}}');
      const isBold = part.startsWith('<strong>');
      const isUnderline = part.startsWith('<u>');
      const text = part.replace(/<\/?(?:strong|u|br\s*\/?)>/g, '').replace(/<[^>]+>/g, '').replace(/\{\{\/?\w+\}\}/g, '');
      if (!text) return '';
      const bold = (isBold || isBoldUnderline) ? '<w:b/><w:bCs/>' : '';
      const underline = (isUnderline || isBoldUnderline) ? '<w:u w:val="single"/>' : '';
      return `<w:r><w:rPr>${bold}${underline}<w:rtl/><w:sz w:val="${SZ}"/><w:szCs w:val="${SZ}"/></w:rPr>` +
        `<w:t xml:space="preserve">${escXml(text)}</w:t></w:r>`;
    }).join('');
  }

  const pRegex = /<p[^>]*>([\s\S]*?)<\/p>/g;
  let xml = '';
  let m;
  while ((m = pRegex.exec(html)) !== null) {
    const inner = m[1].trim();
    if (!inner || inner === '<br/>' || inner === '<br>') {
      xml += `<w:p><w:pPr><w:bidi/><w:spacing w:before="40" w:after="40"/></w:pPr></w:p>`;
      continue;
    }
    const isIndented = m[0].includes('margin-right');
    const isList = inner.trimStart().startsWith('-');
    const indent = isIndented ? '<w:ind w:right="720"/>' : (isList ? '<w:ind w:right="400"/>' : '');
    const align = isList ? 'right' : 'both';
    const runs = convertRuns(inner);
    if (runs) {
      xml += `<w:p><w:pPr><w:bidi/><w:jc w:val="${align}"/>${indent}<w:spacing w:before="80" w:after="80" w:line="360" w:lineRule="auto"/></w:pPr>${runs}</w:p>`;
    }
  }

  if (html.includes('<br/>') && !html.includes('<p>')) {
    xml += `<w:p><w:pPr><w:bidi/><w:spacing w:before="40" w:after="40"/></w:pPr></w:p>`;
  }

  xml += `<w:p><w:pPr><w:bidi/><w:jc w:val="right"/><w:spacing w:before="360" w:after="0"/></w:pPr>` +
    `<w:r><w:rPr><w:b/><w:bCs/><w:rtl/><w:sz w:val="${SZ}"/><w:szCs w:val="${SZ}"/><w:u w:val="single"/></w:rPr>` +
    `<w:t xml:space="preserve">تحت سائر التحفظات</w:t></w:r></w:p>`;

  return xml;
}

function buildStarSeparatorXml(): string {
  const stars = "*".repeat(100);
  return `<w:p><w:pPr><w:bidi w:val="0"/><w:jc w:val="center"/><w:spacing w:before="120" w:after="120"/></w:pPr>` +
    `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>` +
    `<w:t xml:space="preserve">${stars}</w:t></w:r></w:p>`;
}

// ─── mergeWithLetterhead ─────────────────────────────────────────────────────

async function mergeWithLetterhead(
  contentBuf: Buffer,
  templateSource: string | Buffer,
  infoBoxXml = ""
): Promise<Buffer> {
  try {
    let letterheadBuf: Buffer;
    if (Buffer.isBuffer(templateSource)) {
      letterheadBuf = templateSource;
    } else {
      const fullPath = path.resolve(
        UPLOADS_ROOT,
        "letterhead-templates",
        path.basename(templateSource)
      );
      if (!fullPath.startsWith(UPLOADS_ROOT) || !fs.existsSync(fullPath)) {
        return repackDocx(contentBuf);
      }
      letterheadBuf = fs.readFileSync(fullPath);
    }

    const lhZip = await JSZip.loadAsync(letterheadBuf);
    const contentZip = await JSZip.loadAsync(contentBuf);

    const contentDocXml = await contentZip.file("word/document.xml")!.async("text");
    const bodyMatch = contentDocXml.match(/<w:body>([\s\S]*?)<\/w:body>/);
    if (!bodyMatch) return repackDocx(contentBuf);

    let contentParagraphs = bodyMatch[1]
      .replace(/<w:sectPr[\s\S]*?<\/w:sectPr>/g, "")
      .trim();

    // Remove all table borders (so they don't appear in the letterhead)
    const noBorder =
      "<w:tblBorders>" +
      '<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:insideH w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:insideV w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      "</w:tblBorders>";
    const noCellBorder =
      "<w:tcBorders>" +
      '<w:top w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:left w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:bottom w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      '<w:right w:val="none" w:sz="0" w:space="0" w:color="auto"/>' +
      "</w:tcBorders>";

    contentParagraphs = contentParagraphs
      .replace(/<w:tblBorders>[\s\S]*?<\/w:tblBorders>/g, noBorder)
      .replace(/<w:tcBorders>[\s\S]*?<\/w:tcBorders>/g, noCellBorder);

    // Add noBorder to tblPr that don't already have tblBorders
    contentParagraphs = contentParagraphs.replace(
      /(<w:tblPr>(?![\s\S]*?<w:tblBorders)[\s\S]*?)(<\/w:tblPr>)/g,
      `$1${noBorder}$2`
    );

    contentParagraphs = contentParagraphs
      .replace(/<w:trHeight[^/]*\/>/g, "")
      .replace(/<w:trHeight[\s\S]*?<\/w:trHeight>/g, "")
      .replace(/w:type="fixed"/g, 'w:type="autofit"')
      .replace(/<w:tblInd[^/]*\/>/g, '<w:tblInd w:w="0" w:type="dxa"/>')
      .replace(/<w:tblCellSpacing[^/]*\/>/g, "");

    // Remove leading empty paragraphs
    const leadingEmptyRe =
      /^(\s*<w:p(?:\s[^>]*)?>(?:(?!<w:t|<w:drawing)[^])*?<\/w:p>\s*)+/;
    contentParagraphs = contentParagraphs.replace(leadingEmptyRe, "");

    let lhDocXml = await lhZip.file("word/document.xml")!.async("text");

    const fullContent = infoBoxXml
      ? `${infoBoxXml}\n${contentParagraphs}`
      : contentParagraphs;

    lhDocXml = lhDocXml.replace(
      /(<w:body>)([\s\S]*?)(<w:sectPr[\s\S]*?<\/w:sectPr>\s*<\/w:body>|<\/w:body>)/,
      (_full, bodyOpen, existingBody, tail) => {
        // نبقي محتوى الرأسية الأصلي ونلحق محتوى الطلب بعده
        const existing = existingBody.replace(/<w:sectPr[\s\S]*?<\/w:sectPr>/g, "").trim();
        const separator = '<w:p><w:pPr><w:bidi/></w:pPr></w:p>';
        const combined = existing
          ? `${existing}\n${separator}\n${fullContent}`
          : fullContent;
        return `${bodyOpen}\n${combined}\n${tail}`;
      }
    );

    if (!lhDocXml.includes("xmlns:a=")) {
      lhDocXml = lhDocXml.replace(
        /(<w:document\b)/,
        `$1 xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"`
      );
    }

    lhDocXml = lhDocXml.replace(/\s+w:(?:header|footer|gutter)="undefined"/g, "");
    lhZip.file("word/document.xml", lhDocXml);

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
    return repackDocx(contentBuf);
  }
}

// ─── buildRequestHtml ────────────────────────────────────────────────────────

function buildRequestHtml(
  meta: RequestMeta,
  d: PrefillData,
  extras: Record<string, string>,
  hasTemplate: boolean
): string {
  const lawyerName = d.lawyerName || "";
  const city = d.city || extractCity(d.court) || "";
  const dateStr = d.todayDate || todayAr();

  // شريط الرأسية النصية
  const barLine = d.lawyerBarNameAr
    ? `المحامي بهيئة المحامين ب${d.lawyerBarNameAr}`
    : city
    ? `المحامي بـ${city}`
    : "المحامي";

  const addressParts = [d.lawyerAddress, city].filter(Boolean);
  const addressLine = addressParts.join(" — ");

  const contactParts: string[] = [];
  if (d.lawyerPhone) contactParts.push(`الهاتف: ${d.lawyerPhone}`);
  if (d.lawyerFax)   contactParts.push(`الفاكس: ${d.lawyerFax}`);
  if (d.lawyerEmail) contactParts.push(`البريد: ${d.lawyerEmail}`);
  const contactLine = contactParts.join("  |  ");

  // محكمة الاستقبال
  const courtName = d.court || "";

  // اسم الموكل والخصوم
  const clientDesc = d.clientName
    ? `<strong>${d.clientName}</strong>${d.clientAddress ? ` — ${d.clientAddress}` : ""}`
    : "";
  const opponentNames = (d.opponents ?? []).map((o) => o.name).filter(Boolean).join(" و");

  // المرجع
  const ref = d.internalRef || `${String(new Date().getMonth() + 1).padStart(2, "0")}/${new Date().getFullYear()}`;

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <style>
    * { box-sizing: border-box; }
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
    p { margin: 0.15em 0; }
    strong { font-weight: bold; }
    u { text-decoration: underline; }
    .page {
      background: #fff;
      width: 210mm;
      min-height: 297mm;
      margin: 0 auto;
      padding: 2cm 2cm 2.5cm 2cm;
      box-shadow: 0 4px 18px rgba(0,0,0,.20);
    }
    .letterhead {
      text-align: center;
      border-bottom: 2px solid #000;
      padding-bottom: 10pt;
      margin-bottom: 18pt;
    }
    .lh-name    { font-size: 16pt; font-weight: bold; margin: 0; }
    .lh-bar     { font-size: 11pt; margin: 3pt 0; }
    .lh-address { font-size: 10pt; margin: 2pt 0; }
    .lh-contact { font-size: 10pt; margin: 2pt 0; direction: ltr; }
    .layout-row { width: 100%; border: none; border-collapse: collapse; margin-bottom: 10pt; }
    .layout-row td { border: none; vertical-align: middle; padding: 0; }
    .info-tbl { border-collapse: collapse; font-size: 10.5pt; }
    .info-tbl td { border: 1px solid #555; padding: 3pt 7pt; vertical-align: middle; }
    .info-tbl .ar  { text-align: right; font-weight: bold; background: #f2f2f2; white-space: nowrap; }
    .info-tbl .val { text-align: center; white-space: nowrap; min-width: 80pt; }
    .info-tbl .fr  { text-align: left; direction: ltr; color: #555; white-space: nowrap; }
    .title-cell { text-align: right; padding-right: 18pt; }
    .title-cell p { margin: 0; padding: 2pt 0; }
    @media print {
      @page { size: A4 portrait; margin: 2cm; }
      body { background: #fff; padding: 0; }
      .page { box-shadow: none; width: 100%; padding: 0; }
    }
  </style>
</head>
<body>
<div class="page">
</div>
</body>
</html>`;
}

// ─── مساعدات عرض الأطراف ──────────────────────────────────────────────────────

function clientDisplay(d: PrefillData): string {
  const name = (d.clientName || "").trim();
  if (!name) return "—";
  const parts = name.split(/[،,]/).map(p => p.trim()).filter(Boolean);
  if (parts.length <= 1) return escXml(parts[0] || name);
  return `${escXml(parts[0])} ومن معه`;
}

function opponentLine(opponents: { name: string; role: string; address: string }[]): string {
  if (!opponents.length) return "";
  const adversaries = opponents.filter(op => !/مصلحة|من له/.test(op.role || ""));
  if (!adversaries.length) return "";
  const first = adversaries[0];
  const suffix = adversaries.length > 1 ? " ومن معه(ها)" : "";
  return `<p>ضد <strong>${escXml(first.name)}${suffix}</strong></p>`;
}

function opponentInline(opponents: { name: string; role: string; address: string }[]): string {
  if (!opponents.length) return "";
  const adversaries = opponents.filter(op => !/مصلحة|من له/.test(op.role || ""));
  if (!adversaries.length) return "";
  const first = adversaries[0];
  const suffix = adversaries.length > 1 ? " ومن معه(ها)" : "";
  return ` ضد <strong>${escXml(first.name)}${suffix}</strong>`;
}

// ─── REQUEST_META ─────────────────────────────────────────────────────────────

const REQUEST_META: Record<RequestType, RequestMeta> = {
  register_prosecution: {
    label: "طلب تسجيل النيابة",
    subject: "تسجيل نيابة مع مهلة قصد الاطلاع وإعداد الدفاع",
    recipientTitle: "رئيس المحكمة",
    recipientType: "judicial",
    bodyTemplate(d, extras) {
      const opponents = d.opponents ?? [];
      const lines: string[] = [];
      const oppInl = opponentInline(opponents);
      lines.push(`<p>في إطار الدفاع عن حقوق ومصالح موكلي(تي) السيد(ة) <strong>${clientDisplay(d)}</strong> في الملف المشار إلى مراجعه أعلاه${oppInl}.</p>`);
      lines.push(`<p>لأجله نلتمس منكم بكل احترام وتقدير العمل على <strong>تسجيل نيابتنا في الملف مع مهلة قصد الاطلاع وإعداد الدفاع.</strong></p>`);
      lines.push(`<p>وإعلامنا بكل ما يصح قانونا.</p>`);
      if (extras.notes) lines.push(`<p><strong>ملاحظة:</strong> ${escXml(extras.notes)}</p>`);
      lines.push(`<p>في انتظار ذلك تقبلوا سيدي المحترم فائق التقدير والاحترام.</p>`);
      return lines.join("\n");
    },
  },

  notify_judgment: {
    label: "طلب تبليغ حكم",
    subject: "تبليغ الحكم الصادر إلى الطرف الخصم",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate(d, extras) {
      const opponents = d.opponents ?? [];
      const jDate = formatDateAr(extras.judgmentDate || d.lastJudgmentDate);
      const jNum = d.lastJudgmentNumber || '';
      const oppInl = opponentInline(opponents);
      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي الرئيس أن أحيطكم علما أننا كلفنا بالدفاع عن حقوق ومصالح موكلي(تي) السيد(ة) <strong>${clientDisplay(d)}</strong> في الملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>${oppInl}، والذي صدر فيه حكم رقم <strong>${escXml(jNum || '—')}</strong> بتاريخ <strong>${escXml(jDate || '—')}</strong>.</p>`
      );
      lines.push(`<p>لذلك نلتمس منكم سيدي الرئيس بكل احترام وتقدير العمل على تبليغ الحكم المذكور إلى المحكوم عليه وفق المسطرة القانونية المعمول بها.</p>`);
      if (extras.includeExecution === 'true') {
        lines.push(`<p>مع العمل على تذييل الحكم المذكور بالصيغة التنفيذية قصد تنفيذه.</p>`);
      }
      lines.push(`<br/>`);
      lines.push(`<p><strong><u>لفائدة:</u></strong> ${clientDisplay(d)}</p>`);
      lines.push(`<p><strong><u>الكائن(ة) بعنوان:</u></strong> ${escXml(d.clientAddress || '—')}</p>`);
      const adversaries = opponents.filter(op => !/مصلحة|من له/.test(op.role || ""));
      if (adversaries.length > 0) {
        const first = adversaries[0];
        lines.push(`<p><strong><u>ضد:</u></strong> ${escXml(first.name)}${adversaries.length > 1 ? ' ومن معه(ها)' : ''}</p>`);
        lines.push(`<p><strong><u>الكائن(ة) بعنوان:</u></strong> ${escXml(first.address || '—')}</p>`);
      }
      lines.push(`<br/>`);
      lines.push(`<p><strong><u>المرفقات:</u></strong></p>`);
      lines.push(`<p>- نسخة تبليغية وصورة منها</p>`);
      if (extras.includeExecution === 'true') {
        lines.push(`<p>- نسخة تنفيذية وصورة منها</p>`);
      }
      if (extras.otherAttachments) {
        for (const line of extras.otherAttachments.split('\n').filter((l: string) => l.trim())) {
          lines.push(`<p>- ${escXml(line.trim())}</p>`);
        }
      }
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!</p>`);
      return lines.join("\n");
    },
  },

  execute_judgment: {
    label: "طلب صيغة التنفيذ",
    subject: "استصدار صيغة التنفيذ",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate(d, extras) {
      const opponents = d.opponents ?? [];
      const jDate = formatDateAr(extras.judgmentDate || d.lastJudgmentDate);
      const jNum = d.lastJudgmentNumber || '';
      const oppInl = opponentInline(opponents);
      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي الرئيس أن أحيطكم علما أننا كلفنا بالدفاع عن حقوق ومصالح موكلي(تي) السيد(ة) <strong>${clientDisplay(d)}</strong> في الملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>${oppInl}، والذي صدر فيه حكم رقم <strong>${escXml(jNum || '—')}</strong> بتاريخ <strong>${escXml(jDate || '—')}</strong>.</p>`
      );
      lines.push(`<p>لذلك نلتمس منكم سيدي الرئيس بكل احترام وتقدير العمل على تنفيذ الحكم أعلاه :</p>`);
      lines.push(`<br/>`);
      lines.push(`<p><strong><u>لفائدة:</u></strong> ${clientDisplay(d)}</p>`);
      lines.push(`<p><strong><u>الكائن(ة) بعنوان:</u></strong> ${escXml(d.clientAddress || '—')}</p>`);
      const adversaries = opponents.filter(op => !/مصلحة|من له/.test(op.role || ""));
      if (adversaries.length > 0) {
        const first = adversaries[0];
        lines.push(`<p><strong><u>ضد:</u></strong> ${escXml(first.name)}${adversaries.length > 1 ? ' ومن معه(ها)' : ''}</p>`);
        lines.push(`<p><strong><u>الكائن(ة) بعنوان:</u></strong> ${escXml(first.address || '—')}</p>`);
      }
      lines.push(`<br/>`);
      lines.push(`<p><strong><u>المرفقات:</u></strong></p>`);
      lines.push(`<p>- نسخة تنفيذية وصورة منها</p>`);
      if (extras.otherAttachments) {
        for (const line of extras.otherAttachments.split('\n').filter((l: string) => l.trim())) {
          lines.push(`<p>- ${escXml(line.trim())}</p>`);
        }
      }
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!</p>`);
      return lines.join("\n");
    },
  },

  provisional_registration: {
    label: "طلب تقييد احتياطي",
    subject: "إجراء التقييد الاحتياطي",
    recipientTitle: "المحافظ على الأملاك العقارية",
    recipientType: "administrative",
    bodyTemplate(d, extras) {
      const { propertyRef, notes } = extras;
      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي المحافظ أن أحيطكم علما أننا كلفنا من قبل السيد(ة) <strong>${clientDisplay(d)}</strong> للدفاع عنه(ها) بالملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>.</p>`
      );
      lines.push(
        `<p>لذلك نلتمس منكم سيدي المحافظ بكل احترام وتقدير العمل على <strong>إجراء تقييد احتياطي على الملف المذكور${propertyRef ? ` ذي المرجع <strong>${propertyRef}</strong>` : ""} حفاظا على حقوق موكلي(تي).</strong></p>`
      );
      if (notes) lines.push(`<p>${escXml(notes)}</p>`);
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي المحافظ فائق التقدير والاحترام!</p>`);
      return lines.join("\n");
    },
  },

  additional_time: {
    label: "طلب مهلة إضافية",
    subject: "منح مهلة إضافية للإدلاء بمذكرة",
    recipientTitle: "رئيس المحكمة",
    recipientType: "judicial",
    bodyTemplate(d, extras) {
      const { reason } = extras;
      const sessionPart = d.nextSessionDate
        ? ` المبرمج للبت فيه بجلسة <strong>${formatDateAr(d.nextSessionDate)}${d.nextSessionRoom ? " — " + d.nextSessionRoom : ""}</strong>`
        : "";
      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي الرئيس أن أحيطكم علما أننا كلفنا من قبل السيد(ة) <strong>${clientDisplay(d)}</strong> للدفاع عنه(ها) بالملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>.</p>`
      );
      lines.push(
        `<p>لذلك نلتمس منكم سيدي الرئيس بكل احترام وتقدير <strong>منحنا مهلة إضافية قصد الاطلاع على وثائق الملف وإعداد الدفاع</strong>${sessionPart}.</p>`
      );
      if (reason) lines.push(`<p>${escXml(reason)}</p>`);
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!</p>`);
      return lines.join("\n");
    },
  },

  copy_judgment: {
    label: "طلب نسخة حكم",
    subject: "الحصول على نسخة من الحكم",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate(d, extras) {
      const jDate = formatDateAr(extras.judgmentDate || d.lastJudgmentDate);
      const jNum = extras.judgmentNumber || d.lastJudgmentNumber;

      const copyTypes: string[] = [];
      if (extras.copyNormal !== "false") copyTypes.push("نسخة عادية");
      if (extras.copyExecutable === "true") copyTypes.push("نسخة تنفيذية");
      if (extras.copyNotification === "true") copyTypes.push("نسخة تبليغية");
      if (copyTypes.length === 0) copyTypes.push("نسخة عادية");

      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي الرئيس أن أحيطكم علما أننا كلفنا بالدفاع عن حقوق ومصالح موكلي(تي) السيد(ة) <strong>${clientDisplay(d)}</strong> في الملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>، والذي صدر فيه حكم رقم <strong>${escXml(jNum || '—')}</strong> بتاريخ <strong>${escXml(jDate || '—')}</strong>.</p>`
      );
      lines.push(`<p>لذلك نلتمس منكم سيدي الرئيس بكل احترام وتقدير العمل على <strong>تمكيننا من ${escXml(copyTypes.join(" و"))} من الحكم المذكور.</strong></p>`);
      if (extras.notes) lines.push(`<p><strong>ملاحظة:</strong> ${escXml(extras.notes)}</p>`);
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!</p>`);
      return lines.join("\n");
    },
  },

  cert_no_appeal_opposition: {
    label: "طلب شهادة بعدم الطعن بالتعرض أو الاستئناف",
    subject: "الحصول على شهادة بعدم الطعن بالتعرض أو الاستئناف",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate(d, extras) {
      const jDate = formatDateAr(extras.judgmentDate || d.lastJudgmentDate);
      const jNum = d.lastJudgmentNumber || '';
      const isCriminal = /جنح|جنائ|زجر/i.test(d.caseType || '');
      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي الرئيس أن أحيطكم علما أننا كلفنا بالدفاع عن حقوق ومصالح موكلي(تي) السيد(ة) <strong>${clientDisplay(d)}</strong> في الملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>، والذي صدر فيه حكم رقم <strong>${escXml(jNum || '—')}</strong> بتاريخ <strong>${escXml(jDate || '—')}</strong>.</p>`
      );
      lines.push(`<p>لذلك نلتمس منكم سيدي الرئيس بكل احترام وتقدير العمل على تسليمنا شهادة بعدم الطعن بالتعرض أو الاستئناف في الحكم المذكور.</p>`);
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!</p>`);
      lines.push(`<p><strong><u>المرفقات:</u></strong></p>`);
      lines.push(`<p>- نسخة من الحكم</p>`);
      if (!isCriminal) lines.push(`<p>- شواهد التسليم</p>`);
      if (extras.otherAttachments) {
        for (const line of extras.otherAttachments.split('\n').filter((l: string) => l.trim())) {
          lines.push(`<p>- ${escXml(line.trim())}</p>`);
        }
      }
      if (extras.notes) lines.push(`<p><strong>ملاحظة:</strong> ${escXml(extras.notes)}</p>`);
      return lines.join("\n");
    },
  },

  cert_no_appeal_cassation: {
    label: "طلب شهادة بعدم التعرض أو النقض",
    subject: "الحصول على شهادة بعدم التعرض أو النقض",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate(d, extras) {
      const jDate = formatDateAr(extras.judgmentDate || d.lastJudgmentDate);
      const jNum = d.lastJudgmentNumber || '';
      const isCriminal = /جنح|جنائ|زجر/i.test(d.caseType || '');
      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي الرئيس أن أحيطكم علما أننا كلفنا بالدفاع عن حقوق ومصالح موكلي(تي) السيد(ة) <strong>${clientDisplay(d)}</strong> في الملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>، والذي صدر فيه حكم رقم <strong>${escXml(jNum || '—')}</strong> بتاريخ <strong>${escXml(jDate || '—')}</strong>.</p>`
      );
      lines.push(`<p>لذلك نلتمس منكم سيدي الرئيس بكل احترام وتقدير العمل على تسليمنا شهادة بعدم التعرض أو النقض في الحكم المذكور.</p>`);
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!</p>`);
      lines.push(`<p><strong><u>المرفقات:</u></strong></p>`);
      lines.push(`<p>- نسخة من الحكم</p>`);
      if (!isCriminal) lines.push(`<p>- شواهد التسليم</p>`);
      lines.push(`<p>- شهادة بعدم التعرض أو الاستئناف</p>`);
      if (extras.otherAttachments) {
        for (const line of extras.otherAttachments.split('\n').filter((l: string) => l.trim())) {
          lines.push(`<p>- ${escXml(line.trim())}</p>`);
        }
      }
      if (extras.notes) lines.push(`<p><strong>ملاحظة:</strong> ${escXml(extras.notes)}</p>`);
      return lines.join("\n");
    },
  },

  cert_judgment_ruling: {
    label: "طلب شهادة ضبطية بمنطوق حكم",
    subject: "الحصول على شهادة ضبطية بمنطوق حكم",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate(d, extras) {
      const jDate = formatDateAr(extras.judgmentDate || d.lastJudgmentDate);
      const jNum = d.lastJudgmentNumber || '';
      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي الرئيس أن أحيطكم علما أننا كلفنا بالدفاع عن حقوق ومصالح موكلي(تي) السيد(ة) <strong>${clientDisplay(d)}</strong> في الملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>، والذي صدر فيه حكم رقم <strong>${escXml(jNum || '—')}</strong> بتاريخ <strong>${escXml(jDate || '—')}</strong>.</p>`
      );
      lines.push(`<p>لذلك نلتمس منكم سيدي الرئيس بكل احترام وتقدير العمل على تسليمنا شهادة ضبطية بمنطوق الحكم الصادر في الملف المذكور.</p>`);
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!</p>`);
      if (extras.notes) lines.push(`<p><strong>ملاحظة:</strong> ${escXml(extras.notes)}</p>`);
      return lines.join("\n");
    },
  },

  cert_case_status: {
    label: "طلب شهادة ضبطية بوضعية الملف",
    subject: "الحصول على شهادة ضبطية بوضعية الملف",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate(d, extras) {
      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي الرئيس أن أحيطكم علما أننا كلفنا بالدفاع عن حقوق ومصالح موكلي(تي) السيد(ة) <strong>${clientDisplay(d)}</strong> في الملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>.</p>`
      );
      lines.push(`<p>لذلك نلتمس منكم سيدي الرئيس بكل احترام وتقدير العمل على تسليمنا شهادة ضبطية بوضعية الملف المذكور.</p>`);
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!</p>`);
      if (extras.notes) lines.push(`<p><strong>ملاحظة:</strong> ${escXml(extras.notes)}</p>`);
      return lines.join("\n");
    },
  },

  cert_appeals_status: {
    label: "طلب شهادة ضبطية بوضعية استئنافات الملف",
    subject: "الحصول على شهادة ضبطية بوضعية استئنافات الملف",
    recipientTitle: "رئيس كتابة الضبط",
    recipientType: "administrative",
    bodyTemplate(d, extras) {
      const jDate = formatDateAr(extras.judgmentDate || d.lastJudgmentDate);
      const jNum = d.lastJudgmentNumber || '';
      const lines: string[] = [];
      lines.push(
        `<p>يشرفني سيدي الرئيس أن أحيطكم علما أننا كلفنا بالدفاع عن حقوق ومصالح موكلي(تي) السيد(ة) <strong>${clientDisplay(d)}</strong> في الملف <strong>${escXml(d.caseType || '—')}</strong> عدد <strong>${escXml(d.caseNumber || '—')}</strong>، والذي صدر فيه حكم رقم <strong>${escXml(jNum || '—')}</strong> بتاريخ <strong>${escXml(jDate || '—')}</strong>.</p>`
      );
      lines.push(`<p>لذلك نلتمس منكم سيدي الرئيس بكل احترام وتقدير العمل على تسليمنا شهادة ضبطية بوضعية استئنافات الملف المذكور.</p>`);
      lines.push(`<p>وفي انتظار ذلك تقبلوا سيدي الرئيس فائق التقدير والاحترام!</p>`);
      lines.push(`<p><strong><u>المرفقات:</u></strong></p>`);
      lines.push(`<p>- نسخة مطابقة للأصل من شواهد التسليم</p>`);
      if (extras.otherAttachments) {
        for (const line of extras.otherAttachments.split('\n').filter((l: string) => l.trim())) {
          lines.push(`<p>- ${escXml(line.trim())}</p>`);
        }
      }
      if (extras.notes) lines.push(`<p><strong>ملاحظة:</strong> ${escXml(extras.notes)}</p>`);
      return lines.join("\n");
    },
  },
};

// ─── Router ──────────────────────────────────────────────────────────────────

const router = express.Router();

// ── GET /api/requests/prefill/:caseId ────────────────────────────────────────
router.get("/prefill/:caseId", async (req, res) => {
  const userId = (req as any).user!.userId;
  const { caseId } = req.params;
  console.log(`[prefill] userId=${userId} caseId=${caseId}`);

  try {
    // 1) بيانات الملف + الموكل
    const caseRow = await dbSelectOne<any>(
      `SELECT c.id, c.case_number, c.case_type, c.court,
              c.client_id, c.assigned_to, c.opposing_party, c.opposing_party_address,
              c.mahakim_judge, c.internal_ref, c.status,
              cl.full_name  AS client_full_name,
              cl.address    AS client_address,
              cl.phone      AS client_phone
       FROM cases c
       LEFT JOIN clients cl ON cl.id = c.client_id
       WHERE c.id = $1 AND c.assigned_to = $2`,
      [caseId, userId]
    );
    if (!caseRow) {
      console.warn(`[prefill] case not found: id=${caseId} user=${userId}`);
      return res.status(404).json({ error: "الملف غير موجود" });
    }
    console.log(`[prefill] case found: ${caseRow.case_number} court=${caseRow.court}`);

    // 2) بيانات المحامي
    let lawyerName = "";
    try {
      const lr = await dbSelectOne<{ full_name: string }>(
        `SELECT full_name FROM auth_users WHERE id = $1`, [userId]
      );
      lawyerName = lr?.full_name || "";
    } catch (e: any) { console.warn("[prefill] lawyer query skip:", e.message); }

    // 3) الجلسة القادمة
    let nextSessionDate = "", nextSessionRoom = "";
    try {
      const ns = await dbSelectOne<{ session_date: string; court_room: string }>(
        `SELECT session_date, court_room FROM court_sessions
         WHERE case_id = $1 AND session_date >= CURRENT_DATE
         ORDER BY session_date ASC LIMIT 1`, [caseId]
      );
      nextSessionDate = ns?.session_date || "";
      nextSessionRoom = ns?.court_room || "";
    } catch (e: any) { console.warn("[prefill] session query skip:", e.message); }

    // 4) آخر حكم
    let lastJudgmentDate = "", lastJudgmentText = "", lastJudgmentNumber = "";
    try {
      const lp = await dbSelectOne<{ action_date: string; decision: string }>(
        `SELECT action_date, decision FROM case_procedures
         WHERE case_id = $1 AND decision IS NOT NULL AND decision != ''
         ORDER BY action_date DESC LIMIT 1`, [caseId]
      );
      lastJudgmentDate = lp?.action_date || "";
      lastJudgmentText = lp?.decision || "";
      if (lp?.decision) {
        const numMatch = lp.decision.match(/(?<!\d)(\d{1,5})(?:\/(\d{4}|\d{2}))?(?!\d)/);
        if (numMatch) {
          const n = numMatch[1];
          if (!(n.startsWith("19") || n.startsWith("20")) || n.length !== 4) {
            lastJudgmentNumber = numMatch[0];
          }
        }
      }
    } catch (e: any) { console.warn("[prefill] procedure query skip:", e.message); }

    const data: PrefillData = {
      caseNumber:       caseRow.case_number || "",
      caseType:         caseRow.case_type || "",
      court:            caseRow.court || "",
      city:             extractCity(caseRow.court || ""),
      judge:            caseRow.mahakim_judge || "",
      nextSessionDate,
      nextSessionRoom,
      lastJudgmentDate,
      lastJudgmentText,
      lastJudgmentNumber,
      clientName:       caseRow.client_full_name || "",
      clientRole:       "",
      clientAddress:    caseRow.client_address || "",
      opponents: caseRow.opposing_party
        ? [{ name: caseRow.opposing_party, role: "خصم", address: caseRow.opposing_party_address || "" }]
        : [],
      lawyerName,
      lawyerBarNameAr:  "",
      lawyerAddress:    "",
      lawyerEmail:      "",
      lawyerPhone:      "",
      lawyerFax:        "",
      internalRef:      caseRow.internal_ref || "",
      todayDate:        new Date().toISOString().slice(0, 10),
    };

    console.log(`[prefill] ✅ OK: client=${data.clientName} court=${data.court} judge=${data.judge}`);
    return res.json({ data });
  } catch (err: any) {
    console.error("[prefill] ❌ FAIL:", err.message, err.stack?.slice(0, 200));
    return res.status(500).json({ error: "خطأ داخلي: " + err.message });
  }
});

// ── POST /api/requests/preview ────────────────────────────────────────────────
router.post("/preview", async (req, res) => {
  const userId = (req as any).user!.userId;
  const { caseId, requestType, prefillData, extras = {}, letterheadId } = req.body as {
    caseId: string;
    requestType: RequestType;
    prefillData: PrefillData;
    extras: Record<string, string>;
    letterheadId?: string;
  };

  if (!requestType || !REQUEST_META[requestType]) {
    return res.status(400).json({ error: "نوع الطلب غير صحيح" });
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
        `SELECT lawyer_name, bar_name_ar, address, city, phone, fax, email, template_path
         FROM letterheads WHERE id = $1 AND user_id = $2`,
        [letterheadId, userId]
      );
      if (lh) {
        if (lh.lawyer_name) finalPrefill.lawyerName     = lh.lawyer_name;
        if (lh.bar_name_ar) finalPrefill.lawyerBarNameAr = lh.bar_name_ar;
        if (lh.address)     finalPrefill.lawyerAddress   = lh.address;
        if (lh.city)        finalPrefill.city            = lh.city;
        if (lh.phone)       finalPrefill.lawyerPhone     = lh.phone;
        if (lh.fax)         finalPrefill.lawyerFax       = lh.fax;
        if (lh.email)       finalPrefill.lawyerEmail     = lh.email;
        if (lh.template_path) templatePath = lh.template_path;
      }
    }

    if (extras.clientAddress) finalPrefill.clientAddress = extras.clientAddress;
    if (extras.opponentAddress && finalPrefill.opponents?.length > 0) {
      finalPrefill.opponents[0].address = extras.opponentAddress;
    }
    const meta = REQUEST_META[requestType];
    const html = buildRequestHtml(meta, finalPrefill, extras, !!templatePath);
    return res.json({ html });
  } catch (err: any) {
    return res.status(500).json({ error: "فشل توليد المعاينة", detail: err.message });
  }
});

// ── POST /api/requests/generate ──────────────────────────────────────────────
router.post("/generate", async (req, res) => {
  const userId = (req as any).user!.userId;
  const { caseId, requestType, prefillData, extras = {}, letterheadId, templateBase64, bodyHtml, htmlData } = req.body as {
    caseId: string;
    requestType: RequestType;
    prefillData: PrefillData;
    extras: Record<string, string>;
    letterheadId?: string;
    templateBase64?: string;
    bodyHtml?: string;
    htmlData?: unknown;
  };

  if (!caseId || !requestType || !REQUEST_META[requestType]) {
    return res.status(400).json({ error: "بيانات غير مكتملة" });
  }

  const caseRow = await dbSelectOne<any>(
    `SELECT id, case_number FROM cases WHERE id = $1 AND assigned_to = $2`,
    [caseId, userId]
  );
  if (!caseRow) return res.status(403).json({ error: "Forbidden" });

  const forceRegenerate = req.body.forceRegenerate === true;
  const clientNameForDedup = (prefillData.clientName || "").trim();
  const opNamesForDedup = (prefillData.opponents ?? []).map((o: any) => o.name).filter(Boolean).join(", ");
  const existingSeal = forceRegenerate ? null : await dbSelectOne<any>(
    `SELECT seal_code, created_at FROM request_seals
     WHERE user_id = $1 AND case_id = $2 AND request_type = $3
       AND client_name = $4 AND opponents = $5 AND format = 'docx'`,
    [userId, caseId, requestType, clientNameForDedup, opNamesForDedup]
  );
  if (existingSeal) {
    return res.status(409).json({
      duplicate: true,
      seal_code: existingSeal.seal_code,
      created_at: existingSeal.created_at,
      message: `هذا الطلب موجود مسبقا (تم إنشاؤه بتاريخ ${new Date(existingSeal.created_at).toLocaleDateString("ar-MA", { timeZone: "Africa/Casablanca" })}). هل تريد إعادة التوليد؟`
    });
  }

  try {
    let finalPrefill = { ...prefillData };

    // جلب بيانات المحامي من سجل الرأسية
    if (letterheadId) {
      const lh = await dbSelectOne<any>(
        `SELECT lawyer_name, bar_name_ar, address, city, phone, fax, email
         FROM letterheads WHERE id = $1 AND user_id = $2`,
        [letterheadId, userId]
      );
      if (lh) {
        if (lh.lawyer_name) finalPrefill.lawyerName     = lh.lawyer_name;
        if (lh.bar_name_ar) finalPrefill.lawyerBarNameAr = lh.bar_name_ar;
        if (lh.address)     finalPrefill.lawyerAddress   = lh.address;
        if (lh.city)        finalPrefill.city            = lh.city;
        if (lh.phone)       finalPrefill.lawyerPhone     = lh.phone;
        if (lh.fax)         finalPrefill.lawyerFax       = lh.fax;
        if (lh.email)       finalPrefill.lawyerEmail     = lh.email;
      }
    }

    // القالب المرسل من الواجهة (من Supabase Storage) كـ base64
    const templateBuf: Buffer | null = templateBase64
      ? Buffer.from(templateBase64, "base64")
      : null;

    if (extras.clientAddress) finalPrefill.clientAddress = extras.clientAddress;
    if (extras.opponentAddress && finalPrefill.opponents?.length > 0) {
      finalPrefill.opponents[0].address = extras.opponentAddress;
    }

    const meta = REQUEST_META[requestType];

    let buffer: Buffer;

    if (templateBuf) {
      // ── ترويسة موجودة: تفريغ الجسم + حقن جدول المعلومات (3 أعمدة) ──────────
      try {
        const lhZip = await JSZip.loadAsync(templateBuf);
        const docEntry = lhZip.file("word/document.xml");
        if (docEntry) {
          let docXml = await docEntry.async("text");

          // ── استخراج آخر w:sectPr (إعدادات الصفحة الرئيسية) ──────────────────
          const allSectPr = [...docXml.matchAll(/<w:sectPr[\s\S]*?<\/w:sectPr>/g)];
          const sectPr = allSectPr.length ? allSectPr[allSectPr.length - 1][0] : "";

          // ── بناء مربع نص المعلومات المخصص لنوع الطلب ──────────────────────────
          const infoTable = buildInfoTextBox(finalPrefill, extras, requestType);
          const titleXml = buildRequestTitleXml(meta.recipientTitle, finalPrefill.court || "");

          // ── فقرة نهاية صغيرة (بدون مسافات) + sectPr فقط ─────────────────────
          const emptyPara = `<w:p><w:pPr><w:bidi/><w:spacing w:before="0" w:after="0"/></w:pPr></w:p>`;

          // ── سطر الموضوع — وسط الصفحة، مسطر، في سطر لوحده أسفل كتلة الجدول ──
          const subjectText = `الموضوع : ${meta.subject}`;
          const clearBreak = `<w:p><w:pPr><w:bidi/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/></w:pPr><w:r><w:br w:type="textWrapping" w:clear="all"/></w:r></w:p>`;
          const subjectXml = clearBreak +
            `<w:p><w:pPr><w:bidi/><w:jc w:val="center"/><w:spacing w:before="120" w:after="60"/></w:pPr>` +
            `<w:r><w:rPr>${rFonts()}<w:b/><w:bCs/><w:rtl/><w:sz w:val="36"/><w:szCs w:val="36"/><w:u w:val="single"/></w:rPr>` +
            `<w:t xml:space="preserve">${escXml(subjectText)}</w:t></w:r></w:p>`;

          // ── فقرات الطلب من bodyTemplate ────────────────────────────────────────
          const bodyHtmlContent = meta.bodyTemplate
            ? meta.bodyTemplate(finalPrefill, extras)
            : "";
          const bodyXml = bodyHtmlContent
            ? bodyHtmlToDocxXml(bodyHtmlContent)
            : "";

          const starLine = buildStarSeparatorXml();

          // ── إدراج شريط التحقق الأمني في الفوتر ────────────────────────────────
          const seal = computeSecuritySealServer(
            finalPrefill.caseNumber || "",
            finalPrefill.internalRef || finalPrefill.caseNumber || "",
            finalPrefill.date || ""
          );

          const qrBuf = await generateQrPng(seal);
          const verifyUrl = `${process.env.PUBLIC_URL || "https://avocat.ma"}/verify-request/${encodeURIComponent(seal)}`;
          const verifyQrBuf = await generateQrPng(verifyUrl);
          lhZip.file("word/media/qr-verify.png", verifyQrBuf);
          console.log("[footer-seal] QR generated, size:", qrBuf.length);

          const footerFiles = ["footer1.xml", "footer2.xml"];
          for (const ff of footerFiles) {
            const qrRelId = await injectQrImageIntoZip(lhZip, qrBuf, ff);
            const verifyQrRelId = "rIdQrVerify";
            const fRelsPath = `word/_rels/${ff}.rels`;
            const fRelsEntry = lhZip.file(fRelsPath);
            if (fRelsEntry) {
              let fr = await fRelsEntry.async("text");
              if (!fr.includes(verifyQrRelId)) {
                fr = fr.replace("</Relationships>",
                  `<Relationship Id="${verifyQrRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/qr-verify.png"/></Relationships>`);
                lhZip.file(fRelsPath, fr);
              }
            }
            const securityFooterXml = buildSecurityFooterXml(finalPrefill.caseNumber || "", seal, qrRelId, verifyQrRelId);
            lhZip.file(`word/${ff}`, securityFooterXml);
            console.log("[footer-seal] wrote:", ff, "with QR relId:", qrRelId);
          }

          const existingFooters = Object.keys(lhZip.files).filter(f => f.startsWith("word/footer") && f.endsWith(".xml") && !footerFiles.includes(f.replace("word/", "")));
          for (const f of existingFooters) {
            const fname = f.replace("word/", "");
            const qrRelId = await injectQrImageIntoZip(lhZip, qrBuf, fname);
            lhZip.file(f, buildSecurityFooterXml(finalPrefill.caseNumber || "", seal, qrRelId));
            console.log("[footer-seal] replaced extra footer:", f);
          }

          const relsEntry = lhZip.file("word/_rels/document.xml.rels");
          if (relsEntry) {
            let relsXml = await relsEntry.async("text");
            console.log("[footer-seal] rels before:", relsXml.substring(0, 500));
            if (!relsXml.includes("footer2.xml")) {
              relsXml = relsXml.replace(
                "</Relationships>",
                `<Relationship Id="rIdSecFooter" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer2.xml"/></Relationships>`
              );
              lhZip.file("word/_rels/document.xml.rels", relsXml);
            }
            const existingFooterRels = [...relsXml.matchAll(/Target="(footer\d+\.xml)"/g)].map(m => m[1]);
            console.log("[footer-seal] footer rels targets:", existingFooterRels);

            for (const ft of existingFooterRels) {
              if (ft !== "footer2.xml") {
                const idMatch = relsXml.match(new RegExp(`Id="([^"]+)"[^>]*Target="${ft}"`));
                if (idMatch) {
                  console.log("[footer-seal] existing footer rel:", ft, "id:", idMatch[1]);
                }
              }
            }
          } else {
            console.log("[footer-seal] NO rels entry found!");
          }

          let finalSectPr = sectPr;
          finalSectPr = finalSectPr.replace(/<w:footerReference[^/]*\/>/g, "");
          finalSectPr = finalSectPr.replace(
            "</w:sectPr>",
            `<w:footerReference w:type="default" r:id="rIdSecFooter"/><w:footerReference w:type="first" r:id="rIdSecFooter"/></w:sectPr>`
          );

          const requiredNs: Record<string, string> = {
            'xmlns:r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
            'xmlns:mc': 'http://schemas.openxmlformats.org/markup-compatibility/2006',
            'xmlns:wp': 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing',
            'xmlns:a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
            'xmlns:wps': 'http://schemas.microsoft.com/office/word/2010/wordprocessingShape',
            'xmlns:v': 'urn:schemas-microsoft-com:vml',
            'xmlns:o': 'urn:schemas-microsoft-com:office:office',
            'xmlns:w10': 'urn:schemas-microsoft-com:office:word',
          };
          for (const [attr, uri] of Object.entries(requiredNs)) {
            if (!docXml.includes(attr + '=')) {
              docXml = docXml.replace('<w:document', `<w:document ${attr}="${uri}"`);
            }
          }

          const ctEntry = lhZip.file("[Content_Types].xml");
          if (ctEntry) {
            let ctXml = await ctEntry.async("text");
            if (!ctXml.includes("footer2.xml")) {
              ctXml = ctXml.replace(
                "</Types>",
                `<Override PartName="/word/footer2.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"/></Types>`
              );
              lhZip.file("[Content_Types].xml", ctXml);
            }
          }

          // ── إعدادات التوافق لحماية التنسيق عبر الأنظمة ──────────────────────
          const compatXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"
            xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
  <w:compat>
    <w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/>
    <w:compatSetting w:name="doNotExpandShiftReturn" w:uri="http://schemas.microsoft.com/office/word" w:val="1"/>
  </w:compat>
  <w:embedTrueTypeFonts/>
  <w:saveSubsetFonts/>
</w:settings>`;
          const existingSettings = lhZip.file("word/settings.xml");
          if (existingSettings) {
            let settXml = await existingSettings.async("text");
            if (!settXml.includes("<w:embedTrueTypeFonts")) {
              settXml = settXml.replace("</w:settings>", "<w:embedTrueTypeFonts/><w:saveSubsetFonts/></w:settings>");
              lhZip.file("word/settings.xml", settXml);
            }
          } else {
            lhZip.file("word/settings.xml", compatXml);
            const ctE2 = lhZip.file("[Content_Types].xml");
            if (ctE2) {
              let ct2 = await ctE2.async("text");
              if (!ct2.includes("settings.xml")) {
                ct2 = ct2.replace("</Types>", `<Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>`);
                lhZip.file("[Content_Types].xml", ct2);
              }
            }
          }

          // ── الجدول عائم يمينا + العنوان يسارا + الموضوع + نجوم + فقرات ────
          docXml = docXml.replace(
            /(<w:body\b[^>]*>)[\s\S]*?(<\/w:body>)/,
            `$1${infoTable}${titleXml}${subjectXml}${starLine}${bodyXml}${emptyPara}${finalSectPr}$2`
          );
          lhZip.file("word/document.xml", docXml);
        }
        buffer = await lhZip.generateAsync({
          type: "nodebuffer",
          compression: "DEFLATE",
          compressionOptions: { level: 6 },
        });
      } catch (lhErr: any) {
        console.error("[requests/generate] letterhead injection FAILED:", lhErr.message, lhErr.stack);
        buffer = templateBuf;
      }
    } else {
      // ── بدون ترويسة: توليد محتوى الطلب من HTML ──────────────────────────────
      const rawHtml = bodyHtml || buildRequestHtml(meta, finalPrefill, extras, false);
      const htmlForDocx = rawHtml
        .replace(/<style[\s\S]*?<\/style>/gi, "")
        .replace(/(<t[dh][^>]*?style="[^"]*?)width\s*:\s*\d+(\.\d+)?%\s*;?\s*/gi, "$1");

      let rawBuffer: Buffer;
      try {
        rawBuffer = await HTMLtoDOCX(htmlForDocx, null, DOCX_OPTIONS, "<p></p>");
      } catch (htmlErr: any) {
        console.error("[requests/generate] HTMLtoDOCX FAILED:", htmlErr.message);
        throw htmlErr;
      }
      buffer = await repackDocx(rawBuffer);

      try {
        const noLhZip = await JSZip.loadAsync(buffer);
        await injectSecurityFooter(
          noLhZip,
          finalPrefill.caseNumber || "",
          finalPrefill.internalRef || finalPrefill.caseNumber || "",
          finalPrefill.date || ""
        );
        buffer = await noLhZip.generateAsync({
          type: "nodebuffer",
          compression: "DEFLATE",
          compressionOptions: { level: 6 },
        });
      } catch (sealErr: any) {
        console.warn("[requests/generate] footer seal skipped:", sealErr.message);
      }
    }

    const safeNum    = (finalPrefill.caseNumber || "").replace(/[/\\:*?"<>|]/g, "-");
    const safeClient = (finalPrefill.clientName  || "").replace(/[/\\:*?"<>|]/g, "-");
    // اسم الملف وفق اصطلاح المكتب: «<عنوان الطلب> — <اسم الموكل> — ملف عدد <رقم الملف>.docx»
    const filename   = safeNum
      ? `${meta.label} — ${safeClient || "موكل"} — ملف عدد ${safeNum}.docx`
      : `${meta.label} — ${safeClient || "موكل"}.docx`;
    // العنوان المحفوظ في سجل الوثائق (بدون لاحقة .docx)
    const documentTitle = safeNum
      ? `${meta.label} — ${(finalPrefill.clientName || "موكل").trim()} — ملف عدد ${finalPrefill.caseNumber}`
      : `${meta.label} — ${(finalPrefill.clientName || "موكل").trim()}`;

    const seal = computeSecuritySealServer(
      finalPrefill.caseNumber || "",
      finalPrefill.internalRef || finalPrefill.caseNumber || "",
      finalPrefill.date || ""
    );
    const opNames = (finalPrefill.opponents ?? []).map((o: any) => o.name).filter(Boolean).join(", ");
    try {
      if (forceRegenerate) {
        await dbQuery(
          `DELETE FROM request_seals WHERE user_id = $1 AND case_id = $2 AND request_type = $3 AND client_name = $4 AND opponents = $5 AND format = 'docx'`,
          [userId, caseId, requestType, finalPrefill.clientName || "", opNames]
        );
      }
      // Only persist htmlData if it's a plain object — defensive guard so
      // malformed payloads can't be stored and later break the verify-page
      // Word regeneration at runtime.
      const safeHtmlData = (htmlData && typeof htmlData === 'object' && !Array.isArray(htmlData))
        ? htmlData
        : null;
      await upsertRequestSeal(
        userId, caseId, finalPrefill.caseNumber || "",
        requestType, meta.label,
        finalPrefill.clientName || "", opNames, seal, "docx",
        safeHtmlData,
      );
    } catch (sealDbErr: any) {
      console.warn("[request_seals] save skipped:", sealDbErr.message);
    }

    // ── إدراج الطلب في سجل الوثائق (generated_documents) ──
    // يظهر تلقائيا في تبويب «الوثائق» للملف بعد التوليد.
    try {
      // نحدث إذا وجد سجل سابق بنفس الختم لتفادي التكرار، وإلا ندرج جديدا.
      const existingDoc = await dbSelectOne<any>(
        `SELECT id FROM generated_documents
         WHERE user_id = $1 AND case_id = $2 AND doc_type = 'legal_request'
           AND metadata->>'seal_code' = $3
         LIMIT 1`,
        [userId, caseId, seal]
      );
      const clientRow = finalPrefill.clientName
        ? await dbSelectOne<any>(
            `SELECT id FROM clients WHERE assigned_to = $1 AND TRIM(full_name) = TRIM($2) LIMIT 1`,
            [userId, finalPrefill.clientName]
          )
        : null;
      const docMetadata = JSON.stringify({
        request_type: requestType,
        request_label: meta.label,
        seal_code: seal,
        filename,
        opponents: opNames || null,
        size: buffer.length,
      });
      if (existingDoc) {
        await dbUpdate(
          "generated_documents",
          { id: existingDoc.id },
          {
            title: documentTitle,
            case_number: finalPrefill.caseNumber || null,
            client_name: finalPrefill.clientName || null,
            court: finalPrefill.court || null,
            opposing_party: opNames || null,
            client_id: clientRow?.id || null,
            metadata: docMetadata,
            status: "final",
          }
        );
      } else {
        await dbInsert("generated_documents", {
          user_id: userId,
          case_id: caseId,
          client_id: clientRow?.id || null,
          doc_type: "legal_request",
          title: documentTitle,
          content: null,
          status: "final",
          case_number: finalPrefill.caseNumber || null,
          client_name: finalPrefill.clientName || null,
          court: finalPrefill.court || null,
          opposing_party: opNames || null,
          metadata: docMetadata,
        });
      }
    } catch (docErr: any) {
      console.warn("[generated_documents] save skipped:", docErr.message);
    }

    return res.json({
      base64: buffer.toString("base64"),
      filename,
      size: buffer.length,
    });
  } catch (err: any) {
    console.error("[requests/generate]", err.message);
    return res.status(500).json({ error: "فشل توليد الملف", detail: err.message });
  }
});

// ── إنشاء جدول الأختام الأمنية ─────────────────────────────────────────────

async function ensureRequestSealsTable(): Promise<void> {
  try {
    await dbQuery(`
      CREATE TABLE IF NOT EXISTS request_seals (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL,
        case_id UUID NOT NULL,
        case_number TEXT NOT NULL,
        request_type TEXT NOT NULL,
        request_label TEXT NOT NULL,
        client_name TEXT,
        opponents TEXT,
        seal_code TEXT NOT NULL,
        format TEXT NOT NULL DEFAULT 'docx',
        request_data JSONB,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        UNIQUE(user_id, case_id, request_type, client_name, opponents, format)
      )
    `);
    // Idempotent guard for environments where the table predates migration 0016
    // and the migration has not yet been applied.
    await dbQuery(`ALTER TABLE request_seals ADD COLUMN IF NOT EXISTS request_data JSONB`);
  } catch (e: any) {
    if (!e.message?.includes("already exists")) {
      console.error("[request_seals] table creation error:", e.message);
    }
  }
}
ensureRequestSealsTable();

async function upsertRequestSeal(
  userId: string,
  caseId: string,
  caseNumber: string,
  requestType: string,
  requestLabel: string,
  clientName: string,
  opponents: string,
  sealCode: string,
  format: string,
  requestData: unknown = null,
): Promise<{ seal: string; isNew: boolean }> {
  const dataJson = requestData == null ? null : JSON.stringify(requestData);
  const existing = await dbSelectOne<any>(
    `SELECT seal_code FROM request_seals
     WHERE user_id = $1 AND case_id = $2 AND request_type = $3
       AND client_name = $4 AND opponents = $5 AND format = $6`,
    [userId, caseId, requestType, clientName, opponents, format]
  );
  if (existing) {
    if (dataJson) {
      await dbQuery(
        `UPDATE request_seals SET request_data = $1::jsonb WHERE seal_code = $2`,
        [dataJson, existing.seal_code]
      );
    }
    return { seal: existing.seal_code, isNew: false };
  }
  await dbQuery(
    `INSERT INTO request_seals (user_id, case_id, case_number, request_type, request_label, client_name, opponents, seal_code, format, request_data)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)
     ON CONFLICT (user_id, case_id, request_type, client_name, opponents, format) DO NOTHING`,
    [userId, caseId, caseNumber, requestType, requestLabel, clientName, opponents, sealCode, format, dataJson]
  );
  return { seal: sealCode, isNew: true };
}

// ── GET /api/requests/seals — قائمة الأختام الأمنية ──────────────────────────

router.get("/seals", async (req, res) => {
  const userId = (req as any).user!.userId;
  try {
    const rows = await dbSelect<any>(
      `SELECT rs.id, rs.case_number, rs.request_type, rs.request_label,
              rs.client_name, rs.opponents, rs.seal_code, rs.format, rs.created_at
       FROM request_seals rs
       WHERE rs.user_id = $1
       ORDER BY rs.created_at DESC`,
      [userId]
    );
    return res.json({ seals: rows });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ── GET /api/requests/seals/verify/:sealCode — التحقق من ختم ────────────────

router.get("/seals/verify/:sealCode", async (req, res) => {
  const sealCode = req.params.sealCode;
  try {
    const row = await dbSelectOne<any>(
      `SELECT rs.id, rs.case_number, rs.request_type, rs.request_label,
              rs.client_name, rs.opponents, rs.seal_code, rs.format, rs.created_at
       FROM request_seals rs
       WHERE rs.seal_code = $1`,
      [sealCode]
    );
    if (row) {
      return res.json({ verified: true, seal: row });
    } else {
      return res.json({ verified: false });
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// ── GET /api/requests/seals/export — تصدير Excel (.xlsx) ────────────────────

router.get("/seals/export", async (req, res) => {
  const userId = (req as any).user!.userId;
  try {
    const rows = await dbSelect<any>(
      `SELECT rs.case_number, rs.request_type, rs.request_label,
              rs.client_name, rs.opponents, rs.seal_code, rs.format, rs.created_at
       FROM request_seals rs
       WHERE rs.user_id = $1
       ORDER BY rs.created_at DESC`,
      [userId]
    );

    const XLSX = await import("xlsx");
    const headers = ["رقم الملف", "نوع الطلب", "اسم الطلب", "الموكل", "الخصوم", "ختم الأمان", "الصيغة", "تاريخ الإنشاء"];
    const data = rows.map((r: any) => [
      r.case_number,
      r.request_type,
      r.request_label,
      r.client_name || "",
      r.opponents || "",
      r.seal_code,
      r.format,
      new Date(r.created_at).toLocaleString("ar-MA", { timeZone: "Africa/Casablanca" }),
    ]);
    const ws = XLSX.utils.aoa_to_sheet([headers, ...data]);
    ws["!cols"] = headers.map(() => ({ wch: 22 }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "سجل الطلبات");
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });

    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", 'attachment; filename="request-seals.xlsx"');
    return res.send(Buffer.from(buf));
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

export default router;
