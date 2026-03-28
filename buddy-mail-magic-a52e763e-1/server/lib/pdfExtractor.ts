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

async function pdfPageToImage(buffer: Buffer): Promise<Buffer | null> {
  try {
    const { exec } = await import("child_process");
    const { promisify } = await import("util");
    const execAsync = promisify(exec);

    const tmpDir = os.tmpdir();
    const pdfPath = path.join(tmpDir, `ocr_input_${Date.now()}.pdf`);
    const pngPath = path.join(tmpDir, `ocr_output_${Date.now()}.png`);

    fs.writeFileSync(pdfPath, buffer);

    try {
      await execAsync(
        `convert -density 300 "${pdfPath}[0]" -quality 95 "${pngPath}"`,
        { timeout: 30000 }
      );
      if (fs.existsSync(pngPath)) {
        return fs.readFileSync(pngPath);
      }
    } catch {
      try {
        await execAsync(
          `pdftoppm -png -r 300 -f 1 -l 1 "${pdfPath}" "${pngPath.replace('.png', '')}"`,
          { timeout: 30000 }
        );
        const generatedPng = pngPath.replace('.png', '-1.png');
        if (fs.existsSync(generatedPng)) {
          const data = fs.readFileSync(generatedPng);
          try { fs.unlinkSync(generatedPng); } catch {}
          return data;
        }
      } catch {}
    } finally {
      try { fs.unlinkSync(pdfPath); } catch {}
      try { fs.unlinkSync(pngPath); } catch {}
    }
  } catch {}
  return null;
}

async function ocrFromPdfBuffer(buffer: Buffer): Promise<string> {
  try {
    const imageBuffer = await pdfPageToImage(buffer);

    const tesseract = await loadTesseract();
    const worker = await tesseract.createWorker("ara");

    try {
      let input: Buffer | string;
      if (imageBuffer) {
        input = imageBuffer;
      } else {
        const tmpDir = os.tmpdir();
        const tmpFile = path.join(tmpDir, `ocr_${Date.now()}.pdf`);
        fs.writeFileSync(tmpFile, buffer);
        input = tmpFile;
      }

      const { data } = await worker.recognize(input);
      await worker.terminate();

      if (typeof input === "string") {
        try { fs.unlinkSync(input); } catch {}
      }

      return (data?.text || "").trim();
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
