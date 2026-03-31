import express from "express";
import compression from "compression";
import path from "path";
import { fileURLToPath } from "url";
import mahakimRouter from "./routes/mahakim.js";
import adminRouter from "./routes/admin.js";
import pushRouter from "./routes/push.js";
import courtsRouter from "./routes/courts.js";
import courtStatsRouter from "./routes/courtStats.js";
import sitemapRouter from "./routes/sitemap.js";
import cassationRouter from "./routes/cassation.js";
import ragRouter from "./routes/rag.js";
import usersRouter from "./routes/users.js";
import tasksRouter from "./routes/tasks.js";
import searchRouter from "./routes/search.js";
import docxToPdfRouter from "./routes/docxToPdf.js";
import htmlToPdfRouter from "./routes/htmlToPdf.js";
import htmlToDocxRouter from "./routes/htmlToDocx.js";
import translateNameRouter from "./routes/translateName.js";
import invoicePdfRouter from "./routes/invoicePdf.js";
import feeStatementPdfRouter from "./routes/feeStatementPdf.js";
import feeStatementSaveRouter from "./routes/feeStatementSave.js";
import crudCasesRouter from "./routes/crudCases.js";
import crudFinancialRouter from "./routes/crudFinancial.js";
import crudDocumentsRouter from "./routes/crudDocuments.js";
import crudMiscRouter from "./routes/crudMisc.js";
import { runSessionReminders } from "./lib/sessionReminders.js";
import { startNotificationListener } from "./lib/notificationListener.js";
import { runTaskReminders } from "./lib/taskReminders.js";
import { requireAuth } from "./middleware/auth.js";
import { securityHeaders } from "./middleware/securityHeaders.js";
import { shutdownPool, isDbAvailable } from "./lib/neonDb.js";
import {
  documentConversionLimiter,
  feeStatementSaveLimiter,
  publicPdfLimiter,
} from "./middleware/rateLimiter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.set("trust proxy", 1);
app.use(compression());
app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ extended: false }));

// ─── المنطقة الزمنية: المغرب UTC+1 دائماً (Africa/Casablanca) ───────────────
const MOROCCO_TZ = "Africa/Casablanca";

// ساعات عمل بوابة محاكم: 8:00 صباحاً ← 18:00 مساءً (بتوقيت المغرب)
const BUSINESS_HOUR_START = 8;   // 8 صباحاً
const BUSINESS_HOUR_END   = 18;  // 6 مساءً

/** تُعيد الوقت الحالي بتوقيت المغرب (Africa/Casablanca = UTC+1) */
function moroccoNow(): { hour: number; minute: number; dayOfWeek: number; dateStr: string; timeStr: string } {
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: MOROCCO_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const parts = fmt.formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const weekday = get("weekday");
  const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return {
    hour:      parseInt(get("hour"),   10),
    minute:    parseInt(get("minute"), 10),
    dayOfWeek: dayMap[weekday] ?? now.getDay(),
    dateStr:   `${get("year")}-${get("month")}-${get("day")}`,
    timeStr:   `${get("hour")}:${get("minute")}`,
  };
}

/** هل نحن الآن في ساعات عمل بوابة محاكم؟ (الاثنين–الجمعة، 8ص–6م بتوقيت المغرب) */
function isMoroccoBusinessHours(): boolean {
  const { hour, dayOfWeek } = moroccoNow();
  if (dayOfWeek === 0 || dayOfWeek === 6) return false;
  return hour >= BUSINESS_HOUR_START && hour < BUSINESS_HOUR_END;
}

app.get("/api/health", (_req, res) => {
  const t = moroccoNow();
  const dayNames = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  res.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    morocco_time: t.timeStr,
    morocco_date: t.dateStr,
    morocco_day: dayNames[t.dayOfWeek],
    is_weekend: t.dayOfWeek === 0 || t.dayOfWeek === 6,
    business_hours: isMoroccoBusinessHours(),
    timezone: MOROCCO_TZ,
    db: isDbAvailable() ? "connected" : "unavailable",
  });
});

// ── Global security headers ───────────────────────────────────────────────
app.use(securityHeaders);

app.use("/api/mahakim", mahakimRouter);
app.use("/api/admin", adminRouter);
app.use("/api/push", pushRouter);
app.use("/api/courts", courtsRouter);
app.use("/api/court-stats", courtStatsRouter);
app.use("/api/cassation", cassationRouter);
app.use("/api/rag", ragRouter);
app.use("/api/users", usersRouter);
app.use("/api/tasks", tasksRouter);
app.use("/api/global-search", searchRouter);
app.use("/api/docx-to-pdf", docxToPdfRouter);

// ── Document generation routes — require auth + rate limit ────────────────
app.use("/api/html-to-pdf",  documentConversionLimiter, requireAuth, htmlToPdfRouter);
app.use("/api/html-to-docx", documentConversionLimiter, requireAuth, htmlToDocxRouter);

app.use("/api/translate-name", translateNameRouter);

// ── Public PDF viewer routes (UUID-based) — rate limited only ─────────────
app.use("/api/invoice-pdf",        publicPdfLimiter, invoicePdfRouter);
app.use("/api/fee-statement-pdf",  publicPdfLimiter, feeStatementPdfRouter);

// ── Fee statement save — require auth + stricter rate limit ───────────────
app.use("/api/fee-statement-save", feeStatementSaveLimiter, requireAuth, feeStatementSaveRouter);

// ── CRUD routes — frontend DB access via Neon ─────────────────────────────
// crudMisc must come first — it handles its own auth per-route (some are public)
app.use("/api/crud", crudMiscRouter);
app.use("/api/crud", requireAuth, crudCasesRouter);
app.use("/api/crud", requireAuth, crudFinancialRouter);
app.use("/api/crud", requireAuth, crudDocumentsRouter);

app.use("/", sitemapRouter);

app.all("/api/{*path}", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err?.code === "DB_UNAVAILABLE") {
    if (!res.headersSent) {
      res.status(503).json({ error: "قاعدة البيانات غير متاحة مؤقتاً — حاول لاحقاً" });
    }
    return;
  }
  const status = err.status || err.statusCode || 500;
  const message = status < 500 ? err.message : "Internal server error";
  if (status >= 500) {
    console.error("[global-error]", err.stack || err.message || err);
  }
  if (!res.headersSent) {
    res.status(status).json({ error: message });
  }
});

const distPath = path.resolve(__dirname, "../dist");
app.use(express.static(distPath));
app.get("/{*path}", (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Mahakim API → https://www.mahakim.ma/middleware/api (AES-256-CBC)`);

  startNotificationListener();
  console.log(`المنطقة الزمنية: ${MOROCCO_TZ} (UTC+1)`);

  // ─── إعدادات Supabase Edge Functions ────────────────────────────────────
  const SUPABASE_URL = process.env.VITE_SUPABASE_URL || "";
  const SUPABASE_ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  const EDGE_FN_URL = `${SUPABASE_URL}/functions/v1/scrape-mahakim`;

  async function callEdgeFunction(action: string, extra: Record<string, any> = {}): Promise<any> {
    const res = await fetch(EDGE_FN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${SUPABASE_ANON_KEY}`,
        "apikey": SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({ action, ...extra }),
      signal: AbortSignal.timeout(120000),
    });
    return res.json();
  }

  // ─── المزامنة التلقائية الكاملة (كل ساعة) ───────────────────────────────
  // تستدعي Edge Function التي تملك صلاحيات كاملة لقراءة وتحديث قاعدة البيانات
  const SYNC_INTERVAL_MS = 60 * 60 * 1000;

  const runAutoSync = async () => {
    if (!isMoroccoBusinessHours()) return;
    try {
      // bulkSync: يُدرج جميع الملفات النشطة في طابور المزامنة
      const bulkData = await callEdgeFunction("bulkSync");
      if (bulkData?.triggered > 0 || bulkData?.refreshed > 0) {
        const t = moroccoNow();
        const count = bulkData.triggered ?? bulkData.refreshed ?? 0;
        console.log(`[auto-sync] أُدرج ${count} ملف في الطابور — ${t.timeStr} (المغرب)`);
      }

      // processQueue: يعالج الطابور ويجلب البيانات من محاكم
      const queueData = await callEdgeFunction("processQueue");
      if (queueData?.processed > 0) {
        const t = moroccoNow();
        console.log(`[auto-sync] مزامنة تلقائية: ${queueData.processed} ملف — ${t.dateStr} ${t.timeStr} (المغرب)`);
      }
    } catch (err: any) {
      console.warn("[auto-sync] خطأ:", err.message);
    }
  };

  // ─── إعادة المحاولة عند فشل الشبكة (كل 30 دقيقة، 8ص–6م فقط) ────────────
  const RETRY_INTERVAL_MS = 30 * 60 * 1000;

  const runRetryFailed = async () => {
    if (!isMoroccoBusinessHours()) return;
    try {
      const data = await callEdgeFunction("retryFailed");
      if (data?.retried > 0) {
        const t = moroccoNow();
        console.log(`[retry] إعادة محاولة: ${data.retried} ملف — نجح ${data.succeeded ?? 0} — ${t.timeStr} (المغرب)`);
      }
    } catch (err: any) {
      console.warn("[retry] خطأ:", err.message);
    }
  };

  // تأخير أولي دقيقتان حتى يستقر الخادم، ثم تشغيل فوري
  setTimeout(() => {
    runAutoSync();
    setInterval(runAutoSync, SYNC_INTERVAL_MS);

    // إعادة المحاولة بعد دقيقتين من أول مزامنة
    setTimeout(() => {
      runRetryFailed();
      setInterval(runRetryFailed, RETRY_INTERVAL_MS);
    }, 2 * 60 * 1000);
  }, 2 * 60 * 1000);

  // ─── تذكيرات الجلسات الذكية (كل 30 دقيقة) ────────────────────────────────
  const REMINDER_INTERVAL_MS = 30 * 60 * 1000;

  const runReminders = async () => {
    try {
      const result = await runSessionReminders();
      if (result.sent > 0) {
        const rt = moroccoNow();
        console.log(`[reminders] تذكيرات: ${result.sent} إشعار — ${rt.timeStr} (المغرب)`);
      }
    } catch (err: unknown) {
      console.warn("[reminders] خطأ:", (err as Error).message);
    }
  };

  setTimeout(() => {
    runReminders();
    setInterval(runReminders, REMINDER_INTERVAL_MS);
  }, 3 * 60 * 1000);

  // ─── تذكيرات المهام والآجال القانونية (كل 60 دقيقة) ─────────────────────
  const TASK_REMINDER_INTERVAL_MS = 60 * 60 * 1000;

  const runTaskRemindersCycle = async () => {
    try {
      const result = await runTaskReminders();
      if (result.overdue > 0 || result.reminders > 0) {
        const rt = moroccoNow();
        console.log(`[task-reminders] متأخرة: ${result.overdue} | تذكيرات: ${result.reminders} — ${rt.timeStr} (المغرب)`);
      }
    } catch (err: unknown) {
      console.warn("[task-reminders] خطأ:", (err as Error).message);
    }
  };

  setTimeout(() => {
    runTaskRemindersCycle();
    setInterval(runTaskRemindersCycle, TASK_REMINDER_INTERVAL_MS);
  }, 4 * 60 * 1000);

  // ─── طباعة الحالة عند الإقلاع ────────────────────────────────────────────
  const t = moroccoNow();
  const active = isMoroccoBusinessHours();
  console.log(`الوقت بالمغرب: ${t.dateStr} ${t.timeStr} (UTC+1)`);
  console.log(`ساعات عمل محاكم: ${BUSINESS_HOUR_START}:00 – ${BUSINESS_HOUR_END}:00`);
  console.log(`الجدولة: مزامنة كل ساعة + إعادة محاولة كل 30 دقيقة + تذكيرات كل 30 دقيقة`);
  console.log(`الحالة: ${active ? "✅ ضمن ساعات العمل — المزامنة مفعّلة" : "⏸ خارج ساعات العمل — في انتظار الساعة " + BUSINESS_HOUR_START + ":00"}`);
});

async function gracefulShutdown(signal: string) {
  console.log(`[shutdown] ${signal} received — closing server…`);
  server.close(async () => {
    await shutdownPool();
    console.log("[shutdown] done");
    process.exit(0);
  });
  setTimeout(() => {
    console.error("[shutdown] forced exit after timeout");
    process.exit(1);
  }, 10000);
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT",  () => gracefulShutdown("SIGINT"));

process.on("uncaughtException", (err) => {
  console.error("[uncaughtException]", err.stack || err.message);
});

process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason);
});

export default app;
