import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import mahakimRouter from "./routes/mahakim.js";
import adminRouter from "./routes/admin.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: false }));

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

app.use("/api/mahakim", mahakimRouter);
app.use("/api/admin", adminRouter);

const distPath = path.resolve(__dirname, "../dist");
app.use(express.static(distPath));
app.get("/{*path}", (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

// ─── مساعد: هل نحن الآن في ساعات العمل بتوقيت المغرب؟ (9ص – 6م) ───────────
function isMoroccoBusinessHours(): boolean {
  // المغرب: UTC+1 دائماً (منذ 2018، ما عدا رمضان)
  const now = new Date();
  const moroccoHour = new Date(
    now.toLocaleString("en-US", { timeZone: "Africa/Casablanca" })
  ).getHours();
  return moroccoHour >= 9 && moroccoHour < 18;
}

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Mahakim API → https://www.mahakim.ma/middleware/api (AES-256-CBC)`);

  // ─── المزامنة التلقائية للجلسات المنتهية (كل ساعة) ─────────────────────
  const SYNC_INTERVAL_MS = 60 * 60 * 1000;

  const runAutoSync = async () => {
    if (!isMoroccoBusinessHours()) return;
    try {
      const res = await fetch(`http://localhost:${PORT}/api/mahakim/sync-expired`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (data.synced > 0) {
        console.log(
          `[auto-sync] مزامنة تلقائية: ${data.synced} ملف — ${new Date().toLocaleString("ar-MA")}`
        );
      }
    } catch (err: any) {
      console.warn("[auto-sync] خطأ في المزامنة التلقائية:", err.message);
    }
  };

  // ─── إعادة المحاولة عند فشل الشبكة (كل 30 دقيقة، 9ص–6م فقط) ────────────
  const RETRY_INTERVAL_MS = 30 * 60 * 1000;

  const runRetryFailed = async () => {
    if (!isMoroccoBusinessHours()) return;
    try {
      const res = await fetch(`http://localhost:${PORT}/api/mahakim/sync-retry-failed`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (data.retried > 0) {
        console.log(
          `[retry] إعادة محاولة: ${data.retried} ملف — نجح ${data.succeeded ?? 0} — ${new Date().toLocaleString("ar-MA")}`
        );
      }
    } catch (err: any) {
      console.warn("[retry] خطأ في إعادة المحاولة:", err.message);
    }
  };

  // تأخير أولي 5 دقائق حتى يستقر الخادم
  setTimeout(() => {
    // المزامنة الأولى
    runAutoSync();
    setInterval(runAutoSync, SYNC_INTERVAL_MS);

    // إعادة المحاولة الأولى (بعد 5 دقائق إضافية لتوزيع الحِمل)
    setTimeout(() => {
      runRetryFailed();
      setInterval(runRetryFailed, RETRY_INTERVAL_MS);
    }, 5 * 60 * 1000);
  }, 5 * 60 * 1000);

  // ─── طباعة ساعات التشغيل عند البداية ────────────────────────────────────
  const moroccoNow = new Date().toLocaleString("ar-MA", {
    timeZone: "Africa/Casablanca",
    hour: "2-digit",
    minute: "2-digit",
  });
  console.log(`الجدولة التلقائية: مزامنة كل ساعة + إعادة محاولة كل 30 دقيقة (9ص–6م بتوقيت المغرب)`);
  console.log(`الوقت الحالي بالمغرب: ${moroccoNow} | المزامنة ${isMoroccoBusinessHours() ? "✅ مفعّلة" : "⏸ خارج ساعات العمل"}`);
});

export default app;
