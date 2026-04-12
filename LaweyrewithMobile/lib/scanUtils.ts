import * as Crypto from "expo-crypto";
import * as FileSystem from "expo-file-system";

export interface Point {
  x: number;
  y: number;
}

export type Point4 = [Point, Point, Point, Point];

export function generateDocumentId(): string {
  return Crypto.randomUUID().replace(/-/g, "").toUpperCase().slice(0, 24);
}

/**
 * Scales server-detected corner points (in original image coordinate space)
 * to screen display coordinates for use in the crop UI.
 *
 * @param serverCorners  corners returned by /api/mobile/process-scan (in original image px)
 * @param origW          original image width in px
 * @param origH          original image height in px
 * @param displayW       display area width in screen points
 * @param displayH       display area height in screen points
 */
export function scaleServerCorners(
  serverCorners: Point4,
  origW: number,
  origH: number,
  displayW: number,
  displayH: number
): Point4 {
  const scaleX = displayW / origW;
  const scaleY = displayH / origH;
  return serverCorners.map(({ x, y }) => ({
    x: Math.round(x * scaleX),
    y: Math.round(y * scaleY),
  })) as Point4;
}

export async function generateQrSvg(data: string, size: number = 80): Promise<string> {
  try {
    const QRCode = (await import("qrcode")).default;
    const svg: string = await QRCode.toString(data, {
      type: "svg",
      width: size,
      margin: 1,
      color: { dark: "#000000", light: "#ffffff" },
    });
    return svg;
  } catch {
    return "";
  }
}

export async function uriToBase64DataUri(uri: string): Promise<string> {
  if (!uri || uri.startsWith("data:")) return uri;
  try {
    if (uri.startsWith("http://") || uri.startsWith("https://")) {
      const fileName = "nibras_img_" + Date.now() + ".jpg";
      const localUri = (FileSystem.cacheDirectory || "") + fileName;
      const downloadResult = await FileSystem.downloadAsync(uri, localUri);
      const base64 = await FileSystem.readAsStringAsync(downloadResult.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return `data:image/jpeg;base64,${base64}`;
    } else {
      const base64 = await FileSystem.readAsStringAsync(uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
      return `data:image/jpeg;base64,${base64}`;
    }
  } catch {
    return uri;
  }
}

export async function buildSecurePdfHtml(
  pages: string[],
  title: string,
  documentId: string,
  officeName: string,
): Promise<string> {
  const base64Pages = await Promise.all(pages.map(uriToBase64DataUri));
  const qrSvg = await generateQrSvg(documentId, 76);

  const date = new Date().toLocaleDateString("ar-MA", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  const shortId = documentId.slice(0, 8) + "..." + documentId.slice(-4);

  const footer = `
    <div class="security-bar">
      <div class="qr-wrap">${qrSvg}</div>
      <div class="security-info">
        <div class="office-name">${officeName}</div>
        <div class="scan-title">${title}</div>
        <div class="scan-date">📅 ${date}</div>
        <div class="doc-code">${shortId}</div>
      </div>
      <div class="security-seal">
        <div class="seal-text">وثيقة<br/>رسمية</div>
      </div>
    </div>
  `;

  const imgTags = base64Pages
    .map(
      (dataUri, i) => `
    <div class="page">
      <div class="page-header">
        <span class="page-num-label">الصفحة ${i + 1} / ${pages.length}</span>
        <span class="doc-title-label">${title}</span>
      </div>
      <div class="img-wrap">
        <img src="${dataUri}" />
      </div>
      ${footer}
    </div>
  `
    )
    .join("\n");

  return `<!DOCTYPE html>
<html dir="rtl" lang="ar">
<head>
  <meta charset="utf-8"/>
  <title>${title}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #fff; font-family: 'Arial', 'Tahoma', sans-serif; }
    .page {
      page-break-after: always;
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }
    .page-header {
      display: flex;
      flex-direction: row-reverse;
      justify-content: space-between;
      align-items: center;
      padding: 6px 12px;
      background: #f0f0f0;
      border-bottom: 1px solid #ddd;
    }
    .page-num-label { font-size: 10px; color: #777; }
    .doc-title-label { font-size: 10px; color: #333; font-weight: bold; }
    .img-wrap {
      flex: 1;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #fff;
      overflow: hidden;
    }
    img {
      width: 100%;
      display: block;
      object-fit: contain;
      max-height: 100%;
    }
    .security-bar {
      display: flex;
      flex-direction: row-reverse;
      align-items: center;
      gap: 10px;
      background: #f9f9f9;
      border-top: 2px solid #222;
      padding: 8px 10px;
    }
    .qr-wrap { width: 76px; height: 76px; flex-shrink: 0; }
    .qr-wrap svg { width: 76px; height: 76px; display: block; }
    .security-info { flex: 1; text-align: right; direction: rtl; }
    .office-name { font-size: 13px; font-weight: 900; color: #111; }
    .scan-title { font-size: 10px; color: #444; margin-top: 2px; }
    .scan-date { font-size: 10px; color: #555; margin-top: 2px; }
    .doc-code {
      font-size: 9px; color: #888; margin-top: 3px;
      font-family: 'Courier New', monospace;
      letter-spacing: 0.5px;
      direction: ltr; text-align: left;
    }
    .security-seal {
      width: 50px; height: 50px;
      border-radius: 50%;
      border: 2px solid #222;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }
    .seal-text {
      font-size: 9px; font-weight: 900;
      text-align: center; color: #222;
      line-height: 1.2;
    }
  </style>
</head>
<body>
${imgTags}
</body>
</html>`;
}
