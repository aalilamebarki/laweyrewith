/**
 * imageProcessing.ts — v2
 * Advanced image processing for mobile scanner — CamScanner-level quality
 * Uses Sharp for all image operations (already a project dependency)
 *
 * FIXES from v1:
 *  - .greyscale() → .grayscale() (Sharp spelling)
 *  - perspectiveCorrect: resize to max 2480px BEFORE raw buffer (prevents OOM)
 *  - Magic filter: smooth 3-level gradient instead of harsh binary
 *  - Edge detection: removed `outer:` labels, uses helper functions
 *  - Memory guard: 20MP max, auto-downscale
 */

export interface Point {
  x: number;
  y: number;
}

export type Point4 = [Point, Point, Point, Point];
export type ScanFilter = "magic" | "bw" | "color" | "original";

export interface EdgeResult {
  corners: Point4 | null;
  bounds: { left: number; top: number; width: number; height: number } | null;
  confidence: number;
}

const MAX_MEGAPIXELS = 20;
const WARP_MAX_WIDTH = 2480;  // downscale before raw pixel operations

// ─── Edge Detection ──────────────────────────────────────────────────────────

/**
 * Detects document boundary via Sobel edge detection + concentric scan.
 * All pixel work is done on a small (max 800px wide) analysis version.
 */
export async function detectDocumentEdges(filePath: string): Promise<EdgeResult> {
  try {
    const sharp = (await import("sharp")).default;

    const meta = await sharp(filePath).metadata();
    const W = meta.width ?? 0;
    const H = meta.height ?? 0;
    if (!W || !H) return { corners: null, bounds: null, confidence: 0 };

    // Work at scaled-down size for speed
    const scale = W > 800 ? 800 / W : 1;
    const sw = Math.round(W * scale);
    const sh = Math.round(H * scale);

    const { data } = await sharp(filePath)
      .resize(sw, sh)
      .rotate()               // auto-orient from EXIF
      .grayscale()             // FIX: was .greyscale()
      .normalize()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // Sobel edge magnitude
    const pixels = data;
    const edges = new Float32Array(sw * sh);

    for (let y = 1; y < sh - 1; y++) {
      for (let x = 1; x < sw - 1; x++) {
        const tl = pixels[(y - 1) * sw + (x - 1)];
        const tc = pixels[(y - 1) * sw + x];
        const tr = pixels[(y - 1) * sw + (x + 1)];
        const ml = pixels[y * sw + (x - 1)];
        const mr = pixels[y * sw + (x + 1)];
        const bl = pixels[(y + 1) * sw + (x - 1)];
        const bc = pixels[(y + 1) * sw + x];
        const br = pixels[(y + 1) * sw + (x + 1)];

        const gx = -tl - 2 * ml - bl + tr + 2 * mr + br;
        const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
        edges[y * sw + x] = Math.sqrt(gx * gx + gy * gy);
      }
    }

    // Threshold: top 10% edge magnitude
    const sorted = Array.from(edges).filter(v => v > 0).sort((a, b) => b - a);
    const edgeThreshold = sorted.length > 100
      ? sorted[Math.floor(sorted.length * 0.10)]
      : 80;

    const MARGIN = Math.round(Math.min(sw, sh) * 0.03);

    // FIX: replaced `outer:` label loops with helper function
    const top = findEdgeRow(edges, sw, sh, MARGIN, edgeThreshold, "top");
    const bottom = findEdgeRow(edges, sw, sh, MARGIN, edgeThreshold, "bottom");
    const left = findEdgeCol(edges, sw, sh, MARGIN, edgeThreshold, "left");
    const right = findEdgeCol(edges, sw, sh, MARGIN, edgeThreshold, "right");

    const detectedArea = (right - left) * (bottom - top);
    const imageArea = sw * sh;
    const areaRatio = detectedArea / imageArea;

    const invScale = 1 / scale;
    const upscale = (p: Point): Point => ({
      x: Math.round(p.x * invScale),
      y: Math.round(p.y * invScale),
    });

    const corners: Point4 = [
      upscale(refineCorner(edges, left, top, Math.round((left + right) / 2), Math.round((top + bottom) / 2), sw, "tl", edgeThreshold)),
      upscale(refineCorner(edges, Math.round((left + right) / 2), top, right, Math.round((top + bottom) / 2), sw, "tr", edgeThreshold)),
      upscale(refineCorner(edges, Math.round((left + right) / 2), Math.round((top + bottom) / 2), right, bottom, sw, "br", edgeThreshold)),
      upscale(refineCorner(edges, left, Math.round((top + bottom) / 2), Math.round((left + right) / 2), bottom, sw, "bl", edgeThreshold)),
    ];

    const bounds = {
      left: Math.max(0, Math.round(left * invScale) - 10),
      top: Math.max(0, Math.round(top * invScale) - 10),
      width: Math.min(W, Math.round((right - left) * invScale) + 20),
      height: Math.min(H, Math.round((bottom - top) * invScale) + 20),
    };

    const confidence = areaRatio > 0.25 && areaRatio < 0.99
      ? Math.min(0.95, 0.4 + areaRatio * 0.6)
      : 0.3;

    return { corners, bounds, confidence };
  } catch (err) {
    console.warn("[detectDocumentEdges] failed:", (err as Error).message);
    return { corners: null, bounds: null, confidence: 0 };
  }
}

/** Scan rows from top or bottom to find first strong edge line */
function findEdgeRow(
  edges: Float32Array, sw: number, sh: number,
  margin: number, threshold: number, direction: "top" | "bottom"
): number {
  const start = direction === "top" ? margin : sh - margin - 1;
  const end = direction === "top" ? Math.floor(sh / 2) : Math.floor(sh / 2);
  const step = direction === "top" ? 1 : -1;

  for (let y = start; direction === "top" ? y < end : y > end; y += step) {
    for (let x = margin; x < sw - margin; x++) {
      if (edges[y * sw + x] >= threshold) return y;
    }
  }
  return direction === "top" ? margin : sh - margin - 1;
}

/** Scan columns from left or right to find first strong edge line */
function findEdgeCol(
  edges: Float32Array, sw: number, sh: number,
  margin: number, threshold: number, direction: "left" | "right"
): number {
  const start = direction === "left" ? margin : sw - margin - 1;
  const end = direction === "left" ? Math.floor(sw / 2) : Math.floor(sw / 2);
  const step = direction === "left" ? 1 : -1;

  for (let x = start; direction === "left" ? x < end : x > end; x += step) {
    for (let y = margin; y < sh - margin; y++) {
      if (edges[y * sw + x] >= threshold) return x;
    }
  }
  return direction === "left" ? margin : sw - margin - 1;
}

/** Refine corner position within a quadrant by finding highest edge density */
function refineCorner(
  edges: Float32Array,
  x0: number, y0: number,
  x1: number, y1: number,
  sw: number,
  position: "tl" | "tr" | "br" | "bl",
  threshold: number
): Point {
  const pad = 8;
  let bestX = position.includes("l") ? x0 : x1;
  let bestY = position.includes("t") ? y0 : y1;
  let bestDensity = -1;

  const scanW = Math.abs(x1 - x0);
  const scanH = Math.abs(y1 - y0);
  if (scanW < 10 || scanH < 10) return { x: bestX, y: bestY };

  const qw = Math.round(scanW * 0.3);
  const qh = Math.round(scanH * 0.3);

  const startX = position.includes("l") ? x0 : x1 - qw;
  const endX = position.includes("l") ? x0 + qw : x1;
  const startY = position.includes("t") ? y0 : y1 - qh;
  const endY = position.includes("t") ? y0 + qh : y1;

  for (let cy = startY + pad; cy < endY - pad; cy += 2) {
    for (let cx = startX + pad; cx < endX - pad; cx += 2) {
      let density = 0;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (edges[(cy + dy) * sw + (cx + dx)] >= threshold) density++;
        }
      }
      if (density > bestDensity) {
        bestDensity = density;
        bestX = cx;
        bestY = cy;
      }
    }
  }

  return { x: bestX, y: bestY };
}

// ─── Perspective Correction ───────────────────────────────────────────────────

/**
 * 4-point perspective warp using bilinear interpolation.
 * FIX: Resizes input to max WARP_MAX_WIDTH before converting to raw buffer
 *      to prevent OOM on large images (4000×5000×3 = 57MB raw).
 */
export async function perspectiveCorrect(
  inputBuffer: Buffer,
  corners: Point4,
  targetWidth: number,
  targetHeight: number
): Promise<Buffer> {
  const sharp = (await import("sharp")).default;

  // FIX: Resize input to manageable size BEFORE loading as raw
  const meta = await sharp(inputBuffer).metadata();
  const srcOrigW = meta.width ?? 2000;
  const srcOrigH = meta.height ?? 2800;

  let scaledBuffer = inputBuffer;
  let scaleRatio = 1;

  // Check megapixels
  const mp = (srcOrigW * srcOrigH) / 1_000_000;
  if (mp > MAX_MEGAPIXELS || srcOrigW > WARP_MAX_WIDTH * 1.5) {
    const newW = Math.min(WARP_MAX_WIDTH, srcOrigW);
    scaleRatio = newW / srcOrigW;
    scaledBuffer = await sharp(inputBuffer)
      .resize(newW, null, { kernel: "lanczos3" as any })
      .jpeg({ quality: 97 })
      .toBuffer();
  }

  // Scale corners to match resized image
  const scaledCorners: Point4 = corners.map(p => ({
    x: Math.round(p.x * scaleRatio),
    y: Math.round(p.y * scaleRatio),
  })) as Point4;

  const { data, info } = await sharp(scaledBuffer)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const srcW = info.width;
  const srcH = info.height;
  const channels = info.channels as number;

  const [tl, tr, br, bl] = scaledCorners;

  // Cap target size
  targetWidth = Math.min(targetWidth, WARP_MAX_WIDTH);
  targetHeight = Math.min(targetHeight, Math.round(WARP_MAX_WIDTH * 1.6));

  const outData = Buffer.alloc(targetWidth * targetHeight * channels, 255);

  for (let dstY = 0; dstY < targetHeight; dstY++) {
    const v = dstY / (targetHeight - 1);
    for (let dstX = 0; dstX < targetWidth; dstX++) {
      const u = dstX / (targetWidth - 1);

      const srcX = (1 - u) * (1 - v) * tl.x + u * (1 - v) * tr.x +
                   u * v * br.x + (1 - u) * v * bl.x;
      const srcY = (1 - u) * (1 - v) * tl.y + u * (1 - v) * tr.y +
                   u * v * br.y + (1 - u) * v * bl.y;

      const sx = Math.max(0, Math.min(srcW - 1, srcX));
      const sy = Math.max(0, Math.min(srcH - 1, srcY));
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const fx = sx - x0, fy = sy - y0;

      const dstIdx = (dstY * targetWidth + dstX) * channels;

      for (let c = 0; c < channels; c++) {
        const p00 = data[(y0 * srcW + x0) * channels + c];
        const p10 = data[(y0 * srcW + x1) * channels + c];
        const p01 = data[(y1 * srcW + x0) * channels + c];
        const p11 = data[(y1 * srcW + x1) * channels + c];
        outData[dstIdx + c] = Math.round(
          p00 * (1 - fx) * (1 - fy) +
          p10 * fx * (1 - fy) +
          p01 * (1 - fx) * fy +
          p11 * fx * fy
        );
      }
    }
  }

  return sharp(outData, { raw: { width: targetWidth, height: targetHeight, channels } })
    .jpeg({ quality: 95 })
    .toBuffer();
}

// ─── Scan Filters ─────────────────────────────────────────────────────────────

export async function applyScanFilter(
  buffer: Buffer,
  filter: ScanFilter
): Promise<Buffer> {
  const sharp = (await import("sharp")).default;

  switch (filter) {
    case "magic":
      return applyMagicFilter(buffer, sharp);
    case "bw":
      return applyBwFilter(buffer, sharp);
    case "color":
      return applyColorFilter(buffer, sharp);
    case "original":
    default:
      return buffer;
  }
}

/**
 * Magic filter v2 — CamScanner-like:
 * FIX: Instead of harsh binary 0/255, produces a smooth 3-level gradient:
 *   - Strong ink (well below local mean) → black (0-40)
 *   - Faint marks (slightly below mean) → dark grey (40-160)
 *   - Background (at or above mean) → white (240-255)
 * This preserves thin strokes and Arabic diacritics.
 */
async function applyMagicFilter(buffer: Buffer, sharp: any): Promise<Buffer> {
  const BLOCK_SIZE = 31;
  const C = 15;  // tuned for Arabic text — slightly lower than v1

  const { data: grey, info } = await sharp(buffer)
    .grayscale()              // FIX: was .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;

  // Integral image for fast box-filter means
  const integral = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      integral[(y + 1) * (W + 1) + (x + 1)] =
        grey[y * W + x] +
        integral[y * (W + 1) + (x + 1)] +
        integral[(y + 1) * (W + 1) + x] -
        integral[y * (W + 1) + x];
    }
  }

  const half = Math.floor(BLOCK_SIZE / 2);
  const out = Buffer.alloc(W * H, 255);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - half);
      const y0 = Math.max(0, y - half);
      const x1 = Math.min(W - 1, x + half);
      const y1 = Math.min(H - 1, y + half);
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);

      const sum =
        integral[(y1 + 1) * (W + 1) + (x1 + 1)] -
        integral[y0 * (W + 1) + (x1 + 1)] -
        integral[(y1 + 1) * (W + 1) + x0] +
        integral[y0 * (W + 1) + x0];

      const mean = sum / count;
      const pixel = grey[y * W + x];
      const diff = pixel - mean;

      // FIX: Smooth gradient instead of binary threshold
      if (diff < -C * 1.5) {
        // Strong foreground (ink) → near black
        out[y * W + x] = Math.max(0, Math.round(pixel * 0.3));
      } else if (diff < -C * 0.5) {
        // Weak foreground (faint marks, light strokes) → dark grey
        const t = (diff + C * 1.5) / C; // 0→1
        out[y * W + x] = Math.round(30 + t * 120);
      } else if (diff < C * 0.3) {
        // Transition zone → light grey
        const t = (diff + C * 0.5) / (C * 0.8); // 0→1
        out[y * W + x] = Math.round(150 + t * 90);
      } else {
        // Clear background → white
        out[y * W + x] = 255;
      }
    }
  }

  return sharp(out, { raw: { width: W, height: H, channels: 1 } })
    .sharpen({ sigma: 0.6, m1: 1.0, m2: 0.5 })
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}

/**
 * B&W filter — Otsu global threshold. Clean binary for printing.
 */
async function applyBwFilter(buffer: Buffer, sharp: any): Promise<Buffer> {
  const { data: grey, info } = await sharp(buffer)
    .grayscale()              // FIX
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;

  // Otsu threshold
  const hist = new Array(256).fill(0);
  for (const px of grey) hist[px]++;
  const total = W * H;

  let sumB = 0, wB = 0;
  let maxVar = 0;
  let threshold = 128;
  const sum = grey.reduce((acc: number, v: number) => acc + v, 0);

  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += t * hist[t];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const varBetween = wB * wF * (mB - mF) * (mB - mF);
    if (varBetween > maxVar) {
      maxVar = varBetween;
      threshold = t;
    }
  }

  const out = Buffer.alloc(W * H);
  for (let i = 0; i < W * H; i++) {
    out[i] = grey[i] < threshold ? 0 : 255;
  }

  return sharp(out, { raw: { width: W, height: H, channels: 1 } })
    .jpeg({ quality: 92, mozjpeg: true })
    .toBuffer();
}

/**
 * Color filter — preserve colors, remove shadows, boost clarity.
 */
async function applyColorFilter(buffer: Buffer, sharp: any): Promise<Buffer> {
  return sharp(buffer)
    .rotate()
    .normalize()
    .linear(1.2, -(128 * 0.2))
    .modulate({ brightness: 1.02, saturation: 1.3 })
    .sharpen({ sigma: 0.8, m1: 0.8, m2: 0.3 })
    .jpeg({ quality: 94, mozjpeg: true })
    .toBuffer();
}

// ─── OCR Pre-processing ───────────────────────────────────────────────────────

/**
 * Preprocesses image for maximum OCR accuracy using Sauvola binarization.
 */
export async function preprocessForOcr(buffer: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;

  const { data: grey, info } = await sharp(buffer)
    .rotate()
    .grayscale()              // FIX
    .normalize()
    .blur(0.5)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;

  const BLOCK = 25;
  const K = 0.15;
  const R = 128;

  const integral = new Float64Array((W + 1) * (H + 1));
  const integral2 = new Float64Array((W + 1) * (H + 1));

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const v = grey[y * W + x];
      integral[(y + 1) * (W + 1) + (x + 1)] =
        v + integral[y * (W + 1) + (x + 1)] + integral[(y + 1) * (W + 1) + x] - integral[y * (W + 1) + x];
      integral2[(y + 1) * (W + 1) + (x + 1)] =
        v * v + integral2[y * (W + 1) + (x + 1)] + integral2[(y + 1) * (W + 1) + x] - integral2[y * (W + 1) + x];
    }
  }

  const half = Math.floor(BLOCK / 2);
  const out = Buffer.alloc(W * H, 255);

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - half);
      const y0 = Math.max(0, y - half);
      const x1 = Math.min(W - 1, x + half);
      const y1 = Math.min(H - 1, y + half);
      const count = (x1 - x0 + 1) * (y1 - y0 + 1);

      const getSum = (arr: Float64Array) =>
        arr[(y1 + 1) * (W + 1) + (x1 + 1)] -
        arr[y0 * (W + 1) + (x1 + 1)] -
        arr[(y1 + 1) * (W + 1) + x0] +
        arr[y0 * (W + 1) + x0];

      const mean = getSum(integral) / count;
      const mean2 = getSum(integral2) / count;
      const variance = mean2 - mean * mean;
      const stddev = Math.sqrt(Math.max(0, variance));

      const t = mean * (1 + K * (stddev / R - 1));
      out[y * W + x] = grey[y * W + x] < t ? 0 : 255;
    }
  }

  let result = sharp(out, { raw: { width: W, height: H, channels: 1 } });
  if (W < 1500) {
    result = result.resize(Math.min(2000, W * 2), null, { kernel: "lanczos3" as any });
  }

  return result.png().toBuffer();
}

// ─── Utility ──────────────────────────────────────────────────────────────────

export function computeOutputDimensions(
  corners: Point4,
  maxWidth = 2480
): { width: number; height: number } {
  const [tl, tr, br, bl] = corners;

  const widthTop = Math.sqrt((tr.x - tl.x) ** 2 + (tr.y - tl.y) ** 2);
  const widthBot = Math.sqrt((br.x - bl.x) ** 2 + (br.y - bl.y) ** 2);
  const heightLeft = Math.sqrt((bl.x - tl.x) ** 2 + (bl.y - tl.y) ** 2);
  const heightRight = Math.sqrt((br.x - tr.x) ** 2 + (br.y - tr.y) ** 2);

  const avgWidth = Math.round((widthTop + widthBot) / 2);
  const avgHeight = Math.round((heightLeft + heightRight) / 2);

  if (avgWidth <= 0 || avgHeight <= 0) {
    return { width: maxWidth, height: Math.round(maxWidth * 1.414) };
  }

  if (avgWidth > maxWidth) {
    const scale = maxWidth / avgWidth;
    return { width: maxWidth, height: Math.round(avgHeight * scale) };
  }

  return { width: avgWidth, height: avgHeight };
}
