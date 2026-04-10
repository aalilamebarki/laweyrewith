import * as Crypto from "expo-crypto";

export function generateDocumentId(): string {
  return Crypto.randomUUID().replace(/-/g, "").toUpperCase().slice(0, 24);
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

export async function buildSecurePdfHtml(
  pages: string[],
  title: string,
  documentId: string,
  officeName: string,
): Promise<string> {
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

  const imgTags = pages
    .map(
      (uri, i) => `
    <div class="page">
      <div class="page-header">
        <span class="page-num-label">الصفحة ${i + 1} / ${pages.length}</span>
        <span class="doc-title-label">${title}</span>
      </div>
      <img src="${uri}" />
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
    img { width: 100%; display: block; flex: 1; object-fit: contain; }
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
