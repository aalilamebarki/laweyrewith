import fs from "fs";
import path from "path";
import os from "os";

let pdfParse: any = null;
let Tesseract: any = null;

async function loadPdfParse() {
  if (!pdfParse) {
    pdfParse = (await import("pdf-parse")).default;
  }
  return pdfParse;
}

async function loadTesseract() {
  if (!Tesseract) {
    Tesseract = await import("tesseract.js");
  }
  return Tesseract;
}

export interface ExtractedRuling {
  fullText: string;
  isOcr: boolean;
  rulingNumber: string | null;
  fileNumber: string | null;
  rulingDate: string | null;
  chamber: string | null;
  legalBranch: string | null;
  subject: string | null;
  chunks: string[];
}

const CHAMBER_MAP: Record<string, string> = {
  "المدنية": "civil",
  "مدنية": "civil",
  "الجنائية": "criminal",
  "جنائية": "criminal",
  "الجنحية": "criminal",
  "التجارية": "commercial",
  "تجارية": "commercial",
  "الاجتماعية": "social",
  "اجتماعية": "social",
  "الإدارية": "administrative",
  "إدارية": "administrative",
  "الأحوال الشخصية": "family",
  "أحوال شخصية": "family",
  "الشرعية": "family",
};

function detectChamber(text: string): string | null {
  for (const [ar, en] of Object.entries(CHAMBER_MAP)) {
    if (text.includes(ar)) return en;
  }
  return null;
}

function extractRulingNumber(text: string): string | null {
  const patterns = [
    /قرار\s*(?:عدد|رقم)\s*[:：]?\s*(\d+[\d/]*)/,
    /رقم\s*القرار\s*[:：]?\s*(\d+[\d/]*)/,
    /القرار\s*رقم\s*[:：]?\s*(\d+[\d/]*)/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1].trim();
  }
  return null;
}

function extractFileNumber(text: string): string | null {
  const patterns = [
    /(?:ملف|ملف عدد)\s*(?:عدد|رقم)?\s*[:：]?\s*(\d+[\d/]*)/,
    /رقم\s*الملف\s*[:：]?\s*(\d+[\d/]*)/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1].trim();
  }
  return null;
}

function extractDate(text: string): string | null {
  const patterns = [
    /بتاريخ\s*[:：]?\s*(\d{1,2}[/\-\.]\d{1,2}[/\-\.]\d{2,4})/,
    /الصادر\s*بتاريخ\s*[:：]?\s*(\d{1,2}[/\-\.]\d{1,2}[/\-\.]\d{2,4})/,
    /(\d{1,2}[/\-\.]\d{1,2}[/\-\.]\d{4})/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1].trim();
  }
  return null;
}

function extractSubject(text: string): string | null {
  const patterns = [
    /(?:الموضوع|في شأن|موضوع)\s*[:：]?\s*([^\n]{5,100})/,
    /(?:يتعلق|المتعلق)\s*(?:بـ|ب)\s*[:：]?\s*([^\n]{5,100})/,
  ];
  for (const p of patterns) {
    const m = text.match(p);
    if (m) return m[1].trim();
  }
  return null;
}

function extractLegalBranch(text: string): string | null {
  const branches = [
    "القانون المدني", "قانون الالتزامات والعقود", "القانون الجنائي",
    "القانون التجاري", "قانون الشغل", "المسطرة المدنية", "المسطرة الجنائية",
    "قانون الأسرة", "القانون العقاري", "القانون الإداري",
  ];
  for (const b of branches) {
    if (text.includes(b)) return b;
  }
  return null;
}

function chunkText(text: string, maxChunkSize = 1500, overlap = 200): string[] {
  if (!text || text.length <= maxChunkSize) return [text];

  const chunks: string[] = [];
  const paragraphs = text.split(/\n\s*\n/);
  let current = "";

  for (const para of paragraphs) {
    if (current.length + para.length > maxChunkSize && current.length > 0) {
      chunks.push(current.trim());
      const overlapText = current.slice(-overlap);
      current = overlapText + "\n\n" + para;
    } else {
      current += (current ? "\n\n" : "") + para;
    }
  }
  if (current.trim()) chunks.push(current.trim());

  return chunks;
}

const MIN_TEXT_LENGTH = 100;

async function pdfToPageImages(buffer: Buffer): Promise<Buffer[]> {
  const { exec } = await import("child_process");
  const { promisify } = await import("util");
  const execAsync = promisify(exec);

  const tmpDir = os.tmpdir();
  const uid = Date.now() + "_" + Math.random().toString(36).slice(2, 8);
  const pdfPath = path.join(tmpDir, `ocr_input_${uid}.pdf`);
  const outPrefix = path.join(tmpDir, `ocr_page_${uid}`);

  fs.writeFileSync(pdfPath, buffer);
  const images: Buffer[] = [];

  try {
    await execAsync(
      `pdftoppm -png -r 300 "${pdfPath}" "${outPrefix}"`,
      { timeout: 120000 }
    );

    const files = fs.readdirSync(tmpDir)
      .filter((f) => f.startsWith(`ocr_page_${uid}`) && f.endsWith(".png"))
      .sort();

    for (const file of files) {
      const fullPath = path.join(tmpDir, file);
      images.push(fs.readFileSync(fullPath));
      try { fs.unlinkSync(fullPath); } catch {}
    }
  } catch {
    try {
      await execAsync(
        `convert -density 300 "${pdfPath}" -quality 95 "${outPrefix}-%d.png"`,
        { timeout: 120000 }
      );

      const files = fs.readdirSync(tmpDir)
        .filter((f) => f.startsWith(`ocr_page_${uid}`) && f.endsWith(".png"))
        .sort();

      for (const file of files) {
        const fullPath = path.join(tmpDir, file);
        images.push(fs.readFileSync(fullPath));
        try { fs.unlinkSync(fullPath); } catch {}
      }
    } catch {}
  } finally {
    try { fs.unlinkSync(pdfPath); } catch {}
  }

  return images;
}

async function ocrFromPdfBuffer(buffer: Buffer): Promise<string> {
  try {
    const pageImages = await pdfToPageImages(buffer);

    if (pageImages.length === 0) {
      console.warn("[pdfExtractor] No page images generated from PDF");
      return "";
    }

    const tesseract = await loadTesseract();
    const worker = await tesseract.createWorker("ara");

    try {
      const pageTexts: string[] = [];
      for (const imgBuffer of pageImages) {
        const { data } = await worker.recognize(imgBuffer);
        const pageText = (data?.text || "").trim();
        if (pageText) pageTexts.push(pageText);
      }
      await worker.terminate();
      return pageTexts.join("\n\n--- صفحة ---\n\n");
    } catch (err) {
      await worker.terminate();
      throw err;
    }
  } catch (err) {
    console.warn("[pdfExtractor] Tesseract OCR failed:", (err as Error).message);
    return "";
  }
}

export async function extractFromPdfBuffer(buffer: Buffer): Promise<ExtractedRuling> {
  const parse = await loadPdfParse();

  let data: any;
  try {
    data = await parse(buffer);
  } catch (err) {
    return {
      fullText: "",
      isOcr: false,
      rulingNumber: null,
      fileNumber: null,
      rulingDate: null,
      chamber: null,
      legalBranch: null,
      subject: null,
      chunks: [],
    };
  }

  let text = (data.text || "").trim();
  let isOcr = false;

  if (text.length < MIN_TEXT_LENGTH) {
    console.log("[pdfExtractor] Low text content, attempting Tesseract OCR...");
    const ocrText = await ocrFromPdfBuffer(buffer);
    if (ocrText.length > text.length) {
      text = ocrText;
      isOcr = true;
    }
  }

  const fullText = text;
  const chunks = chunkText(fullText);

  return {
    fullText,
    isOcr,
    rulingNumber: extractRulingNumber(fullText),
    fileNumber: extractFileNumber(fullText),
    rulingDate: extractDate(fullText),
    chamber: detectChamber(fullText),
    legalBranch: extractLegalBranch(fullText),
    subject: extractSubject(fullText),
    chunks,
  };
}

export async function extractFromPdfFile(filePath: string): Promise<ExtractedRuling> {
  const buffer = fs.readFileSync(filePath);
  return extractFromPdfBuffer(buffer);
}
