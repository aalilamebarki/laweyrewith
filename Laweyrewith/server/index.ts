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
import { cassationApiRouter, cassationPageRouter } from "./routes/cassationPublic.js";
import cassationRouter from "./routes/cassation.js";
import adalaRouter from "./routes/adala.js";
import ragRouter from "./routes/rag.js";
import aiSettingsRouter from "./routes/aiSettings.js";
import usersRouter from "./routes/users.js";
import tasksRouter from "./routes/tasks.js";
import searchRouter from "./routes/search.js";
import docxToPdfRouter from "./routes/docxToPdf.js";
import htmlToPdfRouter from "./routes/htmlToPdf.js";
import htmlToDocxRouter from "./routes/htmlToDocx.js";
import requestsRouter from "./routes/requests.js";
import translateNameRouter from "./routes/translateName.js";
import invoicePdfRouter from "./routes/invoicePdf.js";
import feeStatementPdfRouter from "./routes/feeStatementPdf.js";
import feeStatementSaveRouter from "./routes/feeStatementSave.js";
import liquidationPdfRouter from "./routes/liquidationPdf.js";
import liquidationDocxRouter from "./routes/liquidationDocx.js";
import invoiceDocxRouter from "./routes/invoiceDocx.js";
import feeStatementDocxRouter from "./routes/feeStatementDocx.js";
import requestsDocxRouter from "./routes/requestsDocx.js";
import liquidationSaveRouter from "./routes/liquidationSave.js";
import crudCasesRouter from "./routes/crudCases.js";
import crudFinancialRouter from "./routes/crudFinancial.js";
import crudDocumentsRouter from "./routes/crudDocuments.js";
import crudMiscRouter from "./routes/crudMisc.js";
import uploadsRouter from "./routes/uploads.js";
import licenseRouter from "./routes/license.js";
import setupRouter from "./routes/setup.js";
import licenseAdminRouter from "./routes/licenseAdmin.js";
import mobileRouter from "./routes/mobile.js";
import customTemplatesRouter from "./routes/customTemplates.js";
import caseTypeCodesRouter from "./routes/caseTypeCodes.js";
import { seedCaseTypeCodes } from "./lib/seedCaseTypeCodes.js";
import vaultRouter from "./routes/vault.js";
import ocrRouter from "./routes/ocr.js";
import archiveRouter, { ensureArchiveSchema } from "./routes/archive.js";
import { backfillOfficeIds } from "./lib/backfillOfficeIds.js";
import updatesRouter from "./routes/updates.js";
import { runSessionReminders, runFridaySessionAudit } from "./lib/sessionReminders.js";
import { startNotificationListener } from "./lib/notificationListener.js";
import { runTaskReminders } from "./lib/taskReminders.js";
import {
  processQueue,
  queueNeverSyncedCases,
  queueStaleForResync,
  isMahakimSyncHours,
} from "./lib/mahakimScheduler.js";
import { completeCertificateChain } from "./lib/tlsChainFix.js";
import { requireAuth, requireManager } from "./middleware/auth.js";
import { stripOwnershipFields } from "./middleware/stripOwnershipFields.js";
import { requireFeature } from "./middleware/requireFeature.js";
import { securityHeaders } from "./middleware/securityHeaders.js";
import { shutdownPool, isDbAvailable } from "./lib/neonDb.js";
import {
  documentConversionLimiter,
  feeStatementSaveLimiter,
  publicPdfLimiter,
  publicSearchLimiter, authLimiter,
} from "./middleware/rateLimiter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.set("trust proxy", 1);
app.use(compression());
app.use(express.json({ limit: "20mb" }));
app.use(express.urlencoded({ extended: false }));

// ─── Fuseau horaire : Maroc UTC+1 permanent (Africa/Casablanca) ───────────────
const MOROCCO_TZ = "Africa/Casablanca";

// Heures de travail portail Mahakim : 8h00 → 18h00 (heure du Maroc)
const BUSINESS_HOUR_START = 8;   // 8h matin
const BUSINESS_HOUR_END   = 18;  // 18h soir

/** Retourne l'heure actuelle au fuseau Maroc (Africa/Casablanca = UTC+1) */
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

/** Sommes-nous dans les heures de travail Mahakim ? (Lun-Ven, 8h-18h heure du Maroc) */
function isMoroccoBusinessHours(): boolean {
  const { hour, dayOfWeek } = moroccoNow();
  if (dayOfWeek === 0 || dayOfWeek === 6) return false;
  return hour >= BUSINESS_HOUR_START && hour < BUSINESS_HOUR_END;
}

const SERVER_START_TIME = Date.now();

app.get("/api/health", (_req, res) => {
  const t = moroccoNow();
  const dayNames = ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];
  const uptimeSeconds = Math.floor((Date.now() - SERVER_START_TIME) / 1000);
  const dbStatus = isDbAvailable() ? "connected" : "unavailable";
  const overallStatus = dbStatus === "connected" ? "ok" : "degraded";

  res.json({
    status: overallStatus,
    version: process.env.npm_package_version || "1.0.0",
    uptime_seconds: uptimeSeconds,
    uptime_human: `${Math.floor(uptimeSeconds / 3600)}h ${Math.floor((uptimeSeconds % 3600) / 60)}m ${uptimeSeconds % 60}s`,
    timestamp: new Date().toISOString(),
    morocco_time: t.timeStr,
    morocco_date: t.dateStr,
    morocco_day: dayNames[t.dayOfWeek],
    is_weekend: t.dayOfWeek === 0 || t.dayOfWeek === 6,
    business_hours: isMoroccoBusinessHours(),
    timezone: MOROCCO_TZ,
    db: dbStatus,
    memory_mb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    node_version: process.version,
  });
});

// ── Global security headers ───────────────────────────────────────────────
app.use(securityHeaders);

// Ownership columns (office_id, user_id) are never taken from request bodies; routes that legitimately
// handle accounts and offices (auth, setup, admin, users, license) are excluded.
const OWNERSHIP_EXEMPT = /^\/(auth|setup|admin|users|license)(\/|$)/;
app.use("/api", (req, res, next) => (OWNERSHIP_EXEMPT.test(req.path) ? next() : stripOwnershipFields(req, res, next)));

app.use(["/api/auth/login", "/api/auth/register", "/api/auth/forgot-password", "/api/auth/reset-password"], authLimiter);
app.use("/api/auth", authRouter);
app.use("/api/gcal", gcalRouter);
app.use("/api/mahakim", mahakimRouter);
app.use("/api/admin", requireAuth, requireManager, adminRouter);
app.use("/api/push", pushRouter);
app.use("/api/courts", courtsRouter);
app.use("/api/court-stats", courtStatsRouter);
app.use("/api/cassation", requireFeature("cassation"), cassationRouter);
// Public Court of Cassation pages (no login): search + full decisions, rate-limited per IP
app.use("/api/public/cassation", publicSearchLimiter, cassationApiRouter);
app.get("/api/verify-seal/:sealCode", publicPdfLimiter, async (req, res) => {
  try {
    const { dbSelectOne } = await import("./lib/neonDb.js");
    const row = await dbSelectOne<any>(
      `SELECT id, case_number, request_type, request_label,
              client_name, opponents, seal_code, format, created_at
       FROM request_seals WHERE seal_code = $1`,
      [req.params.sealCode]
    );
    if (row) return res.json({ verified: true, seal: row });
    return res.json({ verified: false });
  } catch (err: any) {
    console.error("[verify-seal]", err.message);
    return res.status(500).json({ error: "Internal error" });
  }
});
app.use("/api/requests", requireAuth, requestsRouter);
app.use("/api/adala", publicSearchLimiter, adalaRouter);
app.use("/api/rag", requireFeature("ai"), ragRouter);
app.use("/api/ai-settings", aiSettingsRouter);
app.use("/api/users", usersRouter);
app.use("/api/tasks", tasksRouter);
app.use("/api/global-search", searchRouter);
app.use("/api/docx-to-pdf", documentConversionLimiter, requireAuth, docxToPdfRouter);

// ── Document generation routes — require auth + rate limit ────────────────
app.use("/api/html-to-pdf",  documentConversionLimiter, requireAuth, htmlToPdfRouter);
app.use("/api/html-to-docx", documentConversionLimiter, requireAuth, htmlToDocxRouter);

app.use("/api/translate-name", documentConversionLimiter, requireAuth, translateNameRouter);

// ── Public PDF viewer routes (UUID-based) — rate limited only ─────────────
app.use("/api/invoice-pdf",        publicPdfLimiter, invoicePdfRouter);
app.use("/api/fee-statement-pdf",  publicPdfLimiter, feeStatementPdfRouter);
app.use("/api/liquidation-pdf",    publicPdfLimiter, liquidationPdfRouter);
// Public liquidation data + Word download (used by /verify-liquidation/:uuid)
// Router exposes /data/:uuid and /docx/:uuid under this mount point.
app.use("/api/liquidation-public", publicPdfLimiter, liquidationDocxRouter);
// Public invoice & fee-statement data + Word download (used by /verify/:uuid and /verify-fee/:uuid).
// Each router exposes /data/:uuid and /docx/:uuid under its mount point.
app.use("/api/invoice-public",       publicPdfLimiter, invoiceDocxRouter);
app.use("/api/fee-statement-public", publicPdfLimiter, feeStatementDocxRouter);
// Public legal-request data + Word download (used by /verify-request/:sealCode).
// Router exposes /data/:sealCode and /docx/:sealCode under this mount point.
app.use("/api/requests-public",      publicPdfLimiter, requestsDocxRouter);
// Spec-aligned alias: /api/liquidation/:signature_uuid
app.use("/api/liquidation",        publicPdfLimiter, liquidationPdfRouter);

// ── Fee statement save — require auth + stricter rate limit ───────────────
app.use("/api/fee-statement-save", feeStatementSaveLimiter, requireAuth, feeStatementSaveRouter);
app.use("/api/liquidation-save",   feeStatementSaveLimiter, requireAuth, liquidationSaveRouter);
// Spec-aligned alias
app.use("/api/liquidation-statement-save", feeStatementSaveLimiter, requireAuth, liquidationSaveRouter);

// ── CRUD routes — frontend DB access via Neon ─────────────────────────────
// crudMisc must come first — it handles its own auth per-route (some are public)
app.use("/api/crud", crudMiscRouter);
app.use("/api/crud", requireAuth, caseTypeCodesRouter);
app.use("/api/crud", requireAuth, crudCasesRouter);
app.use("/api/crud", requireAuth, crudFinancialRouter);
app.use("/api/crud", requireAuth, crudDocumentsRouter);

app.use("/api/uploads", uploadsRouter);
app.use("/api/license", licenseRouter);
app.use("/api/setup", setupRouter);
app.use("/api/admin/licenses", requireAuth, requireManager, licenseAdminRouter);
app.use("/api/mobile", mobileRouter);
app.use("/api/custom-templates", requireAuth, customTemplatesRouter);
app.use("/api/archive", requireAuth, archiveRouter);
app.use("/api", vaultRouter);
app.use("/api/ocr", ocrRouter);
app.use("/api/updates", updatesRouter);

app.use("/", sitemapRouter);
app.use("/", cassationPageRouter);

app.all("/api/{*path}", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  if (err?.code === "DB_UNAVAILABLE") {
    if (!res.headersSent) {
      res.status(503).json({ error: "Base de données temporairement indisponible — réessayez plus tard" });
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

// The raw /uploads folder is no longer served: it holds case-vault documents and scans.
// Files are served by their own routes (/api/uploads, /api/cases/:id/vault, the public PDF routes).

const distPath = path.resolve(__dirname, "../dist");
app.use(express.static(distPath));
app.get("/{*path}", (_req, res) => {
  res.sendFile(path.join(distPath, "index.html"));
});

// ─── Court portal (mahakim.ma) sends an incomplete certificate chain: complete it like a browser does ───
// Without this, every sync fails with UNABLE_TO_VERIFY_LEAF_SIGNATURE (see server/lib/tlsChainFix.ts).
const fixMahakimCertificate = () =>
  completeCertificateChain("www.mahakim.ma")
    .then((r) => console.log(`[tls] mahakim.ma: ${r.status}${r.added.length ? " +" + r.added.join(" | ") : ""}${r.reason ? " — " + r.reason : ""}`))
    .catch((e) => console.warn("[tls] mahakim.ma:", e.message));
fixMahakimCertificate();
setInterval(fixMahakimCertificate, 12 * 60 * 60 * 1000);

const server = app.listen(PORT, async () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Mahakim API → https://www.mahakim.ma/middleware/api (AES-256-CBC)`);

  await ensureArchiveSchema();
  backfillOfficeIds().catch(() => {});
  startNotificationListener();
  console.log(`Fuseau horaire : ${MOROCCO_TZ} (UTC+1)`);

  // ─── Rappels d'audiences intelligents (toutes les 30 minutes) ────────────────────────────────
  const REMINDER_INTERVAL_MS = 30 * 60 * 1000;

  const runReminders = async () => {
    try {
      const result = await runSessionReminders();
      if (result.sent > 0) {
        const rt = moroccoNow();
        console.log(`[reminders] Rappels : ${result.sent} notification(s) — ${rt.timeStr} (Maroc)`);
      }
    } catch (err: unknown) {
      console.warn("[reminders] Erreur :", (err as Error).message);
    }
  };

  setTimeout(() => {
    runReminders();
    setInterval(runReminders, REMINDER_INTERVAL_MS);
  }, 3 * 60 * 1000);

  // ─── Rappels de tâches et délais juridiques (toutes les 60 minutes) ─────────────────────
  const TASK_REMINDER_INTERVAL_MS = 60 * 60 * 1000;

  const runTaskRemindersCycle = async () => {
    try {
      const result = await runTaskReminders();
      if (result.overdue > 0 || result.reminders > 0) {
        const rt = moroccoNow();
        console.log(`[task-reminders] En retard : ${result.overdue} | Rappels : ${result.reminders} — ${rt.timeStr} (Maroc)`);
      }
    } catch (err: unknown) {
      console.warn("[task-reminders] Erreur :", (err as Error).message);
    }
  };

  setTimeout(() => {
    runTaskRemindersCycle();
    setInterval(runTaskRemindersCycle, TASK_REMINDER_INTERVAL_MS);
  }, 4 * 60 * 1000);

  // ─── Processeur de file de synchronisation (toutes les 5 min pendant heures de travail) ───────────────
  const QUEUE_INTERVAL_MS = 5 * 60 * 1000;
  const runQueueProcessor = async () => {
    try { await processQueue(); }
    catch (e: any) { console.warn("[scheduler/queue]", e.message); }
  };
  // Délai de 90 secondes pour laisser le serveur démarrer complètement
  setTimeout(() => {
    runQueueProcessor();
    setInterval(runQueueProcessor, QUEUE_INTERVAL_MS);
  }, 90 * 1000);

  // ─── Ajout des nouveaux dossiers (jamais synchronisés) à la file (toutes les 10 min) ────────
  const QUEUE_NEW_INTERVAL_MS = 10 * 60 * 1000;
  const runQueueNew = async () => {
    try { await queueNeverSyncedCases(); }
    catch (e: any) { console.warn("[scheduler/queue-new]", e.message); }
  };
  setTimeout(() => {
    runQueueNew();
    setInterval(runQueueNew, QUEUE_NEW_INTERVAL_MS);
  }, 30 * 1000); // après 30 secondes du démarrage

  // ─── Seed canonical case-type codes (idempotent — runs once on startup) ─
  seedCaseTypeCodes().catch((e: any) =>
    console.warn("[seedCaseTypeCodes] failed:", e?.message)
  );

  // ─── Resynchronisation des dossiers anciens (non mis à jour depuis 24h) — toutes les 15 min ──
  const RESYNC_STALE_INTERVAL_MS = 15 * 60 * 1000;
  const runStaleResync = async () => {
    try { await queueStaleForResync(); }
    catch (e: any) { console.warn("[scheduler/resync]", e.message); }
  };
  setTimeout(() => {
    runStaleResync();
    setInterval(runStaleResync, RESYNC_STALE_INTERVAL_MS);
  }, 60 * 1000); // après 60 secondes du démarrage

  // ─── Audit du vendredi : vérification des dossiers sans audience (toutes les 5 min, actif seulement ven 14h-14h55) ──
  const FRIDAY_AUDIT_INTERVAL_MS = 5 * 60 * 1000;
  const runFridayAudit = async () => {
    try {
      const result = await runFridaySessionAudit();
      if (result.checked > 0) {
        console.log(
          `[friday-audit] Vérifié ${result.checked} dossier(s) | ` +
          `${result.notified} notification(s) "audience manquante" | ` +
          `${result.requeued} resynchronisation(s) | ` +
          `${result.skipped} normal`
        );
      }
    } catch (e: any) {
      console.warn("[friday-audit] Erreur :", e.message);
    }
  };
  setTimeout(() => {
    runFridayAudit();
    setInterval(runFridayAudit, FRIDAY_AUDIT_INTERVAL_MS);
  }, 5 * 60 * 1000); // après 5 minutes du démarrage

  // ─── Affichage de l'état au démarrage ────────────────────────────────────────────
  const t = moroccoNow();
  const active = isMahakimSyncHours();
  console.log(`Heure Maroc : ${t.dateStr} ${t.timeStr} (UTC+1)`);
  console.log(`Heures Mahakim : 06h00 – 19h00 Lun-Ven (heure du Maroc)`);
  console.log(`Planification : file sync 5min | détection nouveaux dossiers 10min | resync anciens 15min | rappels 30min | audit vendredi 14h00`);
  console.log(`État : ${active ? "✅ Heures de travail — synchronisation active" : "⏸ Hors heures de travail"}`);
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
