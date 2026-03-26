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

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Mahakim API → https://www.mahakim.ma/middleware/api (AES-256-CBC)`);

  const SYNC_INTERVAL_MS = 60 * 60 * 1000;
  const runAutoSync = async () => {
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

  setTimeout(() => {
    runAutoSync();
    setInterval(runAutoSync, SYNC_INTERVAL_MS);
  }, 5 * 60 * 1000);
});

export default app;
