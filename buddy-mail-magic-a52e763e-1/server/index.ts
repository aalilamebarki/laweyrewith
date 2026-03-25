import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import mahakimRouter from "./routes/mahakim.js";
import adminRouter from "./routes/admin.js";
import scraperRouter from "./routes/scraperNode.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: false }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// مسارات مزامنة محاكم
app.use("/api/mahakim", mahakimRouter);
// مسارات الإدارة (تحديث النسخة)
app.use("/api/admin", adminRouter);

// ── سكريبر TypeScript (يستبدل Python FastAPI) ────────────────────
// للعودة للسكريبر Python: استبدل هذه الأسطر بالكود المعلّق في الأسفل
app.use("/scraper", scraperRouter);

/*
// ── بروكسي Python (احتياطي — ألغِ التعليق للعودة) ─────────────
const SCRAPER_URL = process.env.SCRAPER_URL || "http://localhost:8000";
app.all("/scraper/*path", async (req, res) => {
  const scraperPath = req.path.replace(/^\/scraper/, "");
  const url = `${SCRAPER_URL}${scraperPath}`;
  try {
    const fetchRes = await fetch(url, {
      method: req.method,
      headers: { "Content-Type": "application/json" },
      body: ["POST", "PUT", "PATCH"].includes(req.method)
        ? JSON.stringify(req.body)
        : undefined,
    });
    const data = await fetchRes.json();
    res.status(fetchRes.status).json(data);
  } catch (err: any) {
    res.status(502).json({ error: "Scraper service unavailable", detail: err.message });
  }
});
*/

const distPath = path.resolve(__dirname, "../dist");
app.use(express.static(distPath));
app.get("/{*path}", (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Scraper engine → Node.js/Playwright (TypeScript)`);
  // ── مُجدِّد دوري: تحقق كل ساعة من الجلسات المنتهية وأعد مزامنتها ──
  const SYNC_INTERVAL_MS = 60 * 60 * 1000; // كل ساعة
  const runAutoSync = async () => {
    try {
      const res = await fetch(`http://localhost:${PORT}/api/mahakim/sync-expired`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (data.synced > 0) {
        console.log(`[auto-sync] مزامنة تلقائية: ${data.synced} ملف — ${new Date().toLocaleString("ar-MA")}`);
      }
    } catch (err: any) {
      console.warn("[auto-sync] خطأ في المزامنة التلقائية:", err.message);
    }
  };
  // ننتظر 5 دقائق بعد الإقلاع ثم نبدأ الفحص الدوري
  setTimeout(() => {
    runAutoSync();
    setInterval(runAutoSync, SYNC_INTERVAL_MS);
  }, 5 * 60 * 1000);
});

export default app;
