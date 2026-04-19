import { spawn } from "child_process";
import fs from "fs";
import path from "path";
import os from "os";
import crypto from "crypto";

/**
 * Render every page of a PDF file to PNG buffers using poppler's `pdftoppm`.
 * Returns an in-memory array of buffers (one per page).
 *
 * Uses 200 DPI which is a good OCR-quality / size trade-off for Arabic +
 * French scanned documents.
 */
export async function rasterizePdfToPngBuffers(
  pdfPath: string,
  opts: { dpi?: number; maxPages?: number } = {}
): Promise<Buffer[]> {
  const dpi = opts.dpi ?? 200;
  const maxPages = opts.maxPages ?? 50;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "vault-reocr-"));
  const prefix = path.join(tmpDir, "page");

  try {
    await new Promise<void>((resolve, reject) => {
      const args = [
        "-png",
        "-r", String(dpi),
        "-l", String(maxPages),
        pdfPath,
        prefix,
      ];
      const p = spawn("pdftoppm", args);
      let stderr = "";
      p.stderr.on("data", (b) => { stderr += b.toString(); });
      p.on("error", reject);
      p.on("close", (code) => {
        if (code === 0) resolve();
        else reject(new Error(`pdftoppm exited ${code}: ${stderr}`));
      });
    });

    const files = fs
      .readdirSync(tmpDir)
      .filter((f) => f.startsWith("page-") && f.endsWith(".png"))
      .sort((a, b) => {
        const na = parseInt(a.match(/page-(\d+)\.png/)?.[1] || "0", 10);
        const nb = parseInt(b.match(/page-(\d+)\.png/)?.[1] || "0", 10);
        return na - nb;
      });

    const buffers: Buffer[] = [];
    for (const f of files) {
      buffers.push(fs.readFileSync(path.join(tmpDir, f)));
    }
    return buffers;
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}

/** Suppress unused crypto import warning if any */
void crypto;
