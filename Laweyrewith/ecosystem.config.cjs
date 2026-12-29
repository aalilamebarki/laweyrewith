/**
 * PM2 ecosystem config — تشغيل المشروع في الإنتاج
 *
 * الاستخدام:
 *   pm2 start ecosystem.config.cjs
 *   pm2 save && pm2 startup
 */
module.exports = {
  apps: [
    // ── 1. خادم Express (API + Frontend) ──────────────
    {
      name: "mahamah-server",
      script: "server/index.ts",
      interpreter: "node",
      interpreter_args: "--env-file=.env --import tsx/esm",
      cwd: __dirname,
      env: {
        NODE_ENV: "production",
        PORT: process.env.PORT || 3001,
      },
      watch: false,
      max_memory_restart: "512M",
      error_file: "./logs/server-error.log",
      out_file: "./logs/server-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      restart_delay: 3000,
      max_restarts: 10,
    },

    // ── 2. سكريبر Python (FastAPI + Playwright) ────────
    {
      name: "mahamah-scraper",
      script: "scraper/main.py",
      interpreter: "python3",
      cwd: __dirname,
      env: {
        PYTHONUNBUFFERED: "1",
      },
      args: [],
      watch: false,
      max_memory_restart: "1G",
      error_file: "./logs/scraper-error.log",
      out_file: "./logs/scraper-out.log",
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      restart_delay: 5000,
      max_restarts: 5,
    },
  ],
};
