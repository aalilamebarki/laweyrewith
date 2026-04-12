/**
 * imageProcessing.ts
 * Advanced image processing for mobile scanner — CamScanner-level quality
 * Uses Sharp for all image operations (already a project dependency)
 */

export interface Point {
  x: number;
  y: number;
}

export type Point4 = [Point, Point, Point, Point];
export type ScanFilter = "magic" | "bw" | "color" | "original";

export interface EdgeResult {
  /** 4 corners: top-left, top-right, bottom-right, bottom-left (in original image coordinates) */
  corners: Point4 | null;
  /** Bounding box fallback when perspective warp not possible */
  bounds: {
    left: number;
    top: number;
    width: number;
    height: number;
  } | null;
  /** 0-1 confidence that corners are a real document boundary */
  confidence: number;
}

// ─── Edge Detection ──────────────────────────────────────────────────────────

/**
 * Detects the document boundary in an image using Sobel-based edge detection
 * and Hough-like quadrilateral finding on the server via Sharp.
 *
 * Strategy:
 * 1. Greyscale + normalize + Gaussian blur
 * 2. Binarize with adaptive–-style threshold
 * 3. Scan border concentrically from each edge until we hit the document
 * 4. Refine with a simple corner-pull algorithm
 */
export async function detectDocumentEdges(filePath: string): Promise<EdgeResult> {
  try {
    const sharp = (await import("sharp")).default;

    // Load original metadata
    const meta = await sharp(filePath).metadata();
    const W = meta.width ?? 0;
    const H = meta.height ?? 0;
    if (!W || !H) return { corners: null, bounds: null, confidence: 0 };

    // Work at a scaled-down version for speed (max 800px wide)
    const scale = W > 800 ? 800 / W : 1;
    const sw = Math.round(W * scale);
    const sh = Math.round(H * scale);

    // Get greyscale pixel data
    const { data } = await sharp(filePath)
      .resize(sw, sh)
      .rotate()
      .greyscale()
      .normalize()
      .raw()
      .toBuffer({ resolveWithObject: true });

    // ── Compute Sobel edge magnitude ───────────────────────────────────────
    const pixels = data; // Uint8Array, row-major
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

    // Find edge threshold (top 15% are "real" edges)
    const sorted = Array.from(edges).sort((a, b) => b - a);
    const edgeThreshold = sorted[Math.floor(sorted.length * 0.10)] ?? 80;

    // ── Find document bounding quadrilateral ──────────────────────────────
    // Scan from each of the 4 sides inward to find the first strong edge line
    const MARGIN = Math.round(Math.min(sw, sh) * 0.03); // ignore tiny border

    let top = MARGIN, bottom = sh - MARGIN - 1, left = MARGIN, right = sw - MARGIN - 1;

    // top row
    outer: for (let y = MARGIN; y < sh / 2; y++) {
      for (let x = MARGIN; x < sw - MARGIN; x++) {
        if (edges[y * sw + x] >= edgeThreshold) { top = y; break outer; }
      }
    }
    // bottom row
    outer: for (let y = sh - MARGIN - 1; y > sh / 2; y--) {
      for (let x = MARGIN; x < sw - MARGIN; x++) {
        if (edges[y * sw + x] >= edgeThreshold) { bottom = y; break outer; }
      }
    }
    // left col
    outer: for (let x = MARGIN; x < sw / 2; x++) {
      for (let y = MARGIN; y < sh - MARGIN; y++) {
        if (edges[y * sw + x] >= edgeThreshold) { left = x; break outer; }
      }
    }
    // right col
    outer: for (let x = sw - MARGIN - 1; x > sw / 2; x--) {
      for (let y = MARGIN; y < sh - MARGIN; y++) {
        if (edges[y * sw + x] >= edgeThreshold) { right = x; break outer; }
      }
    }

    // Check if the detected region is meaningful (>40% of image area)
    const detectedArea = (right - left) * (bottom - top);
    const imageArea = sw * sh;
    const areaRatio = detectedArea / imageArea;

    // Scale corners back to original image coordinates
    const invScale = 1 / scale;

    const upscale = (p: Point): Point => ({
      x: Math.round(p.x * invScale),
      y: Math.round(p.y * invScale),
    });

    // ── Refine corners using edge concentration ────────────────────────────
    // For each corner quadrant, find the point with highest edge density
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

    // Confidence: based on area ratio and how well the edge frame fits
    const confidence = areaRatio > 0.25 && areaRatio < 0.99
      ? Math.min(0.95, 0.4 + areaRatio * 0.6)
      : 0.3;

    return { corners, bounds, confidence };
  } catch (err) {
    console.warn("[detectDocumentEdges] failed:", (err as Error).message);
    return { corners: null, bounds: null, confidence: 0 };
  }
}

/**
 * Within a quadrant, find the corner point by scanning for the highest edge density.
 */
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

  // Scan in the corner region (25% of each dimension)
  const qw = Math.round(scanW * 0.3);
  const qh = Math.round(scanH * 0.3);

  const startX = position.includes("l") ? x0 : x1 - qw;
  const endX = position.includes("l") ? x0 + qw : x1;
  const startY = position.includes("t") ? y0 : y1 - qh;
  const endY = position.includes("t") ? y0 + qh : y1;

  for (let cy = startY + pad; cy < endY - pad; cy += 2) {
    for (let cx = startX + pad; cx < endX - pad; cx += 2) {
      // Count edges in small 5×5 neighborhood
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

// ─── Perspective Correction (4-point warp) ────────────────────────────────────

/**
 * Applies a 4-point perspective warp to straighten a skewed document.
 * Maps the 4 detected corners to a rectangle using bilinear interpolation.
 *
 * corners order: [top-left, top-right, bottom-right, bottom-left]
 */
export async function perspectiveCorrect(
  inputBuffer: Buffer,
  corners: Point4,
  targetWidth: number,
  targetHeight: number
): Promise<Buffer> {
  const sharp = (await import("sharp")).default;

  // Get source image dimensions and raw pixels
  const { data, info } = await sharp(inputBuffer)
    .raw()
    .toBuffer({ resolveWithObject: true });

  const srcW = info.width;
  const srcH = info.height;
  const channels = info.channels as number;

  const [tl, tr, br, bl] = corners;

  // Output buffer (RGBA or RGB)
  const outData = Buffer.alloc(targetWidth * targetHeight * channels, 255);

  // For each output pixel, compute the corresponding source pixel using
  // inverse bilinear mapping (backward mapping)
  for (let dstY = 0; dstY < targetHeight; dstY++) {
    const v = dstY / (targetHeight - 1); // 0→1
    for (let dstX = 0; dstX < targetWidth; dstX++) {
      const u = dstX / (targetWidth - 1); // 0→1

      // Bilinear interpolation of corners
      const srcX = (1 - u) * (1 - v) * tl.x + u * (1 - v) * tr.x +
                   u * v * br.x + (1 - u) * v * bl.x;
      const srcY = (1 - u) * (1 - v) * tl.y + u * (1 - v) * tr.y +
                   u * v * br.y + (1 - u) * v * bl.y;

      // Bilinear sample from source
      const sx = Math.max(0, Math.min(srcW - 1, srcX));
      const sy = Math.max(0, Math.min(srcH - 1, srcY));
      const x0 = Math.floor(sx), y0 = Math.floor(sy);
      const x1 = Math.min(srcW - 1, x0 + 1);
      const y1 = Math.min(srcH - 1, y0 + 1);
      const fx = sx - x0, fy = sy - y0;

      const dstIdx = (dstY * targetWidth + dstX) * channels;

      for (let c = 0; c < channels; c++) {
        const p00 = data[( y0 * srcW + x0) * channels + c];
        const p10 = data[( y0 * srcW + x1) * channels + c];
        const p01 = data[( y1 * srcW + x0) * channels + c];
        const p11 = data[( y1 * srcW + x1) * channels + c];
        outData[dstIdx + c] = Math.round(
          p00 * (1 - fx) * (1 - fy) +
          p10 * fx * (1 - fy) +
          p01 * (1 - fx) * fy +
          p11 * fx * fy
        );
      }
    }
  }

  // Convert raw buffer back to JPEG
  return sharp(outData, { raw: { width: targetWidth, height: targetHeight, channels } })
    .jpeg({ quality: 95 })
    .toBuffer();
}

// ─── Scan Filters ─────────────────────────────────────────────────────────────

/**
 * Applies a scan filter to produce professional document-scanner-quality output.
 */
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
 * Magic filter — the core CamScanner-like effect:
 * Adaptive local thresholding to produce white background, dark text.
 * Removes shadows, yellowing, uneven lighting.
 */
async function applyMagicFilter(buffer: Buffer, sharp: any): Promise<Buffer> {
  const BLOCK_SIZE = 31; // local neighbourhood size
  const C = 18;          // constant subtracted from mean (tune for Arabic text)

  // Get greyscale pixel data for adaptive threshold computation
  const { data: grey, info } = await sharp(buffer)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;

  // Compute integral image for fast box-filter means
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
      // Box filter region clamped to image bounds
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
      // Pixel is "dark" (foreground) if it's significantly below local mean
      out[y * W + x] = grey[y * W + x] < mean - C ? 0 : 255;
    }
  }

  // Convert binary output to clean JPEG
  return sharp(out, { raw: { width: W, height: H, channels: 1 } })
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();
}

/**
 * B&W filter — crisp binary black/white using Otsu's global threshold.
 * Best for printing.
 */
async function applyBwFilter(buffer: Buffer, sharp: any): Promise<Buffer> {
  const { data: grey, info } = await sharp(buffer)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;

  // Compute Otsu threshold
  const hist = new Array(256).fill(0);
  for (const px of grey) hist[px]++;
  const total = W * H;

  let sumB = 0, wB = 0;
  let maxVar = 0;
  let threshold = 128;
  let sum = grey.reduce((acc: number, v: number) => acc + v, 0);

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
 * Color filter — document with colors preserved but shadows/lighting corrected.
 * Best for color documents, diagrams, stamps.
 */
async function applyColorFilter(buffer: Buffer, sharp: any): Promise<Buffer> {
  // CLAHE-like: normalize + shadow removal + saturation boost
  return sharp(buffer)
    .rotate()
    .normalize()
    // Remove uneven illumination by boosting mid-tones and clipping dark shadows
    .linear(1.2, -(128 * 0.2))
    // Slight saturation boost to make colors pop
    .modulate({ brightness: 1.02, saturation: 1.3 })
    // Mild sharpening for text clarity
    .sharpen({ sigma: 0.8, m1: 0.8, m2: 0.3 })
    .jpeg({ quality: 94, mozjpeg: true })
    .toBuffer();
}

// ─── OCR Pre-processing ───────────────────────────────────────────────────────

/**
 * Preprocesses an image to maximize OCR accuracy:
 * - De-rotate (auto-orient)
 * - Convert to greyscale
 * - Normalize contrast
 * - Remove noise with mild Gaussian
 * - Binarize for maximum text contrast
 */
export async function preprocessForOcr(buffer: Buffer): Promise<Buffer> {
  const sharp = (await import("sharp")).default;

  // Step 1: Greyscale + normalize + mild denoise
  const { data: grey, info } = await sharp(buffer)
    .rotate()
    .greyscale()
    .normalize()
    .blur(0.5) // very mild Gaussian for noise reduction
    .raw()
    .toBuffer({ resolveWithObject: true });

  const W = info.width;
  const H = info.height;

  // Step 2: Adaptive binarization (Sauvola-inspired — gentler than Otsu for Arabic)
  const BLOCK = 25;
  const K = 0.15;
  const R = 128;

  // Integral images for mean and mean-of-squares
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

      // Sauvola formula
      const t = mean * (1 + K * (stddev / R - 1));
      out[y * W + x] = grey[y * W + x] < t ? 0 : 255;
    }
  }

  // Upscale slightly if small (Tesseract works best at >=300dpi equivalent)
  let result = sharp(out, { raw: { width: W, height: H, channels: 1 } });
  if (W < 1500) {
    result = result.resize(Math.min(2000, W * 2), null, { kernel: "lanczos3" as any });
  }

  return result.png().toBuffer(); // PNG for lossless OCR input
}

// ─── Utility: compute document output dimensions ──────────────────────────────

/**
 * Computes the ideal output width/height for a perspective-corrected document
 * given 4 corner points (preserves aspect ratio of detected document).
 */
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
    return { width: maxWidth, height: Math.round(maxWidth * 1.414) }; // A4 ratio
  }

  if (avgWidth > maxWidth) {
    const scale = maxWidth / avgWidth;
    return { width: maxWidth, height: Math.round(avgHeight * scale) };
  }

  return { width: avgWidth, height: avgHeight };
}
