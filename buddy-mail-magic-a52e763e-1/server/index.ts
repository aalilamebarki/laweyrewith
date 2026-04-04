import express from "express";
import compression from "compression";
import path from "path";
import { fileURLToPath } from "url";
import mahakimRouter from "./routes/mahakim.js";
import authRouter from "./routes/auth.js";
import gcalRouter from "./routes/gcal.js";
import adminRouter from "./routes/admin.js";
import pushRouter from "./routes/push.js";
import courtsRouter from "./routes/courts.js";
import courtStatsRouter from "./routes/courtStats.js";
import sitemapRouter from "./routes/sitemap.js";
import cassationRouter from "./routes/cassation.js";
import adalaRouter from "./routes/adala.js";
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
import requestsRouter from "./routes/requests.js";
import crudFinancialRouter from "./routes/crudFinancial.js";
import crudDocumentsRouter from "./routes/crudDocuments.js";
import crudMiscRouter from "./routes/crudMisc.js";
import uploadsRouter from "./routes/uploads.js";
import licenseRouter from "./routes/license.js";
import setupRouter from "./routes/setup.js";
import licenseAdminRouter from "./routes/licenseAdmin.js";
import { runSessionReminders } from "./lib/sessionReminders.js";
import { startNotificationListener } from "./lib/notificationListener.js";
import { runTaskReminders } from "./lib/taskReminders.js";
import {
  processQueue,
  queueNeverSyncedCases,
  requeueCasesWithMissingSessions,
  isMahakimSyncHours,
} from "./lib/mahakimScheduler.js";
import { callMahakimAPI, saveScraperResult, buildSearchPayload } from "./routes/mahakim.js";
import { requireAuth } from "./middleware/auth.js";
import { securityHeaders } from "./middleware/securityHeaders.js";
import { shutdownPool, isDbAvailable, dbSelect, dbUpdate, dbQuery } from "./lib/neonDb.js";
import {
  authLimiter,
  registerLimiter,
  documentConversionLimiter,
  feeStatementSaveLimiter,
  publicPdfLimiter,
} from "./middleware/rateLimiter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.set("trust proxy", 1);
// تعطيل الضغط لملفات DOCX والثنائية — الضغط يُفسد Content-Length ويتلف الملف
app.use(compression({
  filter: (req, res) => {
    const ct = (res.getHeader("Content-Type") as string) || "";
    if (
      ct.includes("wordprocessingml") ||
      ct.includes("octet-stream") ||
      ct.includes("pdf") ||
      ct.includes("zip")
    ) return false;
    return compression.filter(req, res);
  },
}));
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

app.use("/api/auth/login", authLimiter);
app.use("/api/auth/register", registerLimiter);
app.use("/api/auth", authRouter);
app.use("/api/gcal", gcalRouter);
app.use("/api/mahakim", mahakimRouter);
app.use("/api/admin", adminRouter);
app.use("/api/push", pushRouter);
app.use("/api/courts", courtsRouter);
app.use("/api/court-stats", courtStatsRouter);
app.use("/api/cassation", cassationRouter);
app.use("/api/adala", adalaRouter);
app.use("/api/rag", ragRouter);
app.use("/api/users", usersRouter);
app.use("/api/tasks", tasksRouter);
app.use("/api/global-search", searchRouter);
app.use("/api/requests", requireAuth, requestsRouter);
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

app.use("/api/uploads", uploadsRouter);
app.use("/api/license", licenseRouter);
app.use("/api/setup", setupRouter);
app.use("/api/admin/licenses", licenseAdminRouter);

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
app.use(
  express.static(distPath, {
    setHeaders(res, filePath) {
      if (filePath.endsWith("index.html")) {
        res.set("Cache-Control", "no-store, must-revalidate");
      }
    },
  })
);

app.all("/assets/{*path}", (_req, res) => {
  res.status(404).send("Not found");
});

app.get("/{*path}", (_req, res) => {
  res.set("Cache-Control", "no-store, must-revalidate");
  res.sendFile(path.join(distPath, "index.html"));
});

const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Mahakim API → https://www.mahakim.ma/middleware/api (AES-256-CBC)`);

  startNotificationListener();
  console.log(`المنطقة الزمنية: ${MOROCCO_TZ} (UTC+1)`);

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

  // ─── تحديث حالة الجلسات المنتهية → "held" (كل 30 دقيقة، 24/7) ─────────────
  // هذا المسح خفيف جداً: استعلام قاعدة بيانات فقط، لا يتصل بـ mahakim.ma
  const AUTO_CLOSE_SESSIONS_INTERVAL_MS = 30 * 60 * 1000;

  const autoCloseExpiredSessions = async () => {
    try {
      const today = new Date().toISOString().split("T")[0];
      const result = await dbQuery(
        `UPDATE court_sessions
         SET status = 'held'
         WHERE session_date < $1
           AND status = 'scheduled'`,
        [today]
      );
      const count = result?.rowCount ?? 0;
      if (count > 0) {
        console.log(`[sessions] ✅ ${count} جلسة منتهية أُغلقت تلقائياً (${today})`);
      }
    } catch (err: any) {
      console.warn("[sessions/auto-close] خطأ:", err.message);
    }
  };

  // تشغيل فوري عند الإقلاع، ثم كل 30 دقيقة
  autoCloseExpiredSessions();
  setInterval(autoCloseExpiredSessions, AUTO_CLOSE_SESSIONS_INTERVAL_MS);

  // ─── إعادة جدولة الملفات التي فقدت جلساتها بسبب أخطاء سابقة (مرة يومياً) ──
  // يكتشف أي ملف مُزامَن لكن لا تملك جلسة مجدوَلة رغم وجود تاريخ في آخر نتيجة محاكم
  const REQUEUE_MISSING_INTERVAL_MS = 24 * 60 * 60 * 1000;

  const runRequeueMissingSessions = async () => {
    try {
      const count = await requeueCasesWithMissingSessions();
      if (count > 0) {
        console.log(`[scheduler/requeue] ✅ ${count} ملف أُعيد إدراجه في طابور المزامنة (جلسات مفقودة)`);
      }
    } catch (err: any) {
      console.warn("[scheduler/requeue] خطأ:", err.message);
    }
  };

  // تشغيل فوري عند الإقلاع لإصلاح أي ملفات متأثرة، ثم كل 24 ساعة
  setTimeout(runRequeueMissingSessions, 10 * 1000); // 10 ثوانٍ بعد الإقلاع
  setInterval(runRequeueMissingSessions, REQUEUE_MISSING_INTERVAL_MS);

  // ─── معالج قائمة انتظار المزامنة (كل 5 دقائق خلال ساعات العمل) ───────────────
  const QUEUE_INTERVAL_MS = 5 * 60 * 1000;
  const runQueueProcessor = async () => {
    try { await processQueue(); }
    catch (e: any) { console.warn("[scheduler/queue]", e.message); }
  };
  // تأخير 90 ثانية لإتاحة الوقت لبدء الخادم كاملاً
  setTimeout(() => {
    runQueueProcessor();
    setInterval(runQueueProcessor, QUEUE_INTERVAL_MS);
  }, 90 * 1000);

  // ─── إضافة الملفات الجديدة (لم تُزامَن قط) إلى الطابور (كل 10 دقائق) ────────
  const QUEUE_NEW_INTERVAL_MS = 10 * 60 * 1000;
  const runQueueNew = async () => {
    try { await queueNeverSyncedCases(); }
    catch (e: any) { console.warn("[scheduler/queue-new]", e.message); }
  };
  setTimeout(() => {
    runQueueNew();
    setInterval(runQueueNew, QUEUE_NEW_INTERVAL_MS);
  }, 30 * 1000); // بعد 30 ثانية من الإقلاع

  // ─── فحص شهري: الملفات المرتبطة للملفات ذات الحكم القطعي ──────────────────
  // يعمل مرة كل 24 ساعة، يفحص الملفات التي مضى على آخر فحصها 30 يوماً أو لم تُفحص قط
  const MONTHLY_RELATED_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 ساعة

  const runMonthlyRelatedCasesScan = async () => {
    if (!isMahakimSyncHours()) return; // فقط أثناء ساعات عمل محاكم
    try {
      const finalJudgmentKeywords = [
        "حكم نهائي", "قرار نهائي", "قضى نهائيا", "البت نهائيا",
        "حكم بات", "حكم قطعي", "حائز لقوة الشيء المقضي",
        "حكم حضوري قابل للتنفيذ",
      ];
      const kwCondition = finalJudgmentKeywords
        .map((_, i) => `mahakim_status ILIKE $${i + 1}`)
        .join(" OR ");
      const kwParams = finalJudgmentKeywords.map((k) => `%${k}%`);

      const casesToCheck = await dbSelect<{
        id: string; case_number: string; court: string;
        court_level: string; mahakim_appellate_court: string;
        assigned_to: string; last_related_check: string | null;
      }>(
        `SELECT id, case_number, court, court_level, mahakim_appellate_court,
                assigned_to, last_related_check
         FROM cases
         WHERE (${kwCondition})
           AND (last_related_check IS NULL
                OR last_related_check < NOW() - INTERVAL '30 days')
         LIMIT 10`,
        kwParams
      );

      if (casesToCheck.length === 0) return;
      console.log(`[monthly-related] 🔍 ${casesToCheck.length} ملف للفحص الشهري`);

      for (const c of casesToCheck) {
        try {
          const payload = buildSearchPayload(c);
          if (!payload) continue;
          const result = await callMahakimAPI(payload);
          if (result.status !== "success") continue;
          await saveScraperResult(c.id, result, c.assigned_to);
          // تحديث last_related_check
          await dbUpdate("cases", { id: c.id }, {
            last_related_check: new Date().toISOString(),
          });
          console.log(`[monthly-related] ✅ ${c.case_number} — تم الفحص`);
        } catch (e: any) {
          console.warn(`[monthly-related] ⚠️ ${c.case_number}:`, e.message);
        }
      }
    } catch (e: any) {
      console.warn("[monthly-related] خطأ:", e.message);
    }
  };

  // أول تشغيل بعد 10 دقائق من الإقلاع، ثم كل 24 ساعة
  setTimeout(() => {
    runMonthlyRelatedCasesScan();
    setInterval(runMonthlyRelatedCasesScan, MONTHLY_RELATED_CHECK_INTERVAL_MS);
  }, 10 * 60 * 1000);

  // ─── طباعة الحالة عند الإقلاع ────────────────────────────────────────────
  const t = moroccoNow();
  const active = isMahakimSyncHours();
  console.log(`الوقت بالمغرب: ${t.dateStr} ${t.timeStr} (UTC+1)`);
  console.log(`ساعات عمل محاكم: 06:00 – 19:00 الاثنين–الجمعة (بتوقيت المغرب)`);
  console.log(`الجدولة: طابور مزامنة كل 5د | كشف ملفات جديدة كل 10د | تذكيرات كل 30د | فحص شهري ملفات مرتبطة كل 24س`);
  console.log(`الحالة: ${active ? "✅ ضمن ساعات العمل — المزامنة مفعّلة" : "⏸ خارج ساعات العمل"}`);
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
