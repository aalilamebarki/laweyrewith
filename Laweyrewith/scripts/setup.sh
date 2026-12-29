#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════
#  setup.sh — إعداد المشروع على خادم Ubuntu/Debian جديد
#
#  الاستخدام:
#    chmod +x scripts/setup.sh
#    sudo ./scripts/setup.sh
# ══════════════════════════════════════════════════════════════
set -e

BOLD="\033[1m"
GREEN="\033[0;32m"
YELLOW="\033[1;33m"
RED="\033[0;31m"
RESET="\033[0m"

log()  { echo -e "${GREEN}[✔]${RESET} $1"; }
warn() { echo -e "${YELLOW}[!]${RESET} $1"; }
err()  { echo -e "${RED}[✘]${RESET} $1"; exit 1; }

echo -e "\n${BOLD}═══════════════════════════════════════${RESET}"
echo -e "${BOLD}   إعداد مشروع محاماة ذكية           ${RESET}"
echo -e "${BOLD}═══════════════════════════════════════${RESET}\n"

# ── 1. تحديث النظام ───────────────────────────────
log "تحديث قائمة الحزم..."
apt-get update -qq

# ── 2. Node.js 20 ─────────────────────────────────
if ! command -v node &>/dev/null || [[ "$(node -v)" != v20* ]]; then
  log "تثبيت Node.js 20..."
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y -qq nodejs
else
  log "Node.js $(node -v) موجود مسبقاً"
fi

# ── 3. Python 3.12 ────────────────────────────────
if ! command -v python3 &>/dev/null; then
  log "تثبيت Python 3.12..."
  apt-get install -y -qq python3 python3-pip python3-venv
else
  log "Python $(python3 --version) موجود مسبقاً"
fi

# ── 4. Google Chrome ──────────────────────────────
if ! command -v google-chrome-stable &>/dev/null && ! command -v google-chrome &>/dev/null && ! command -v chromium-browser &>/dev/null; then
  log "تثبيت Google Chrome..."
  apt-get install -y -qq wget gnupg ca-certificates
  wget -q -O - https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /usr/share/keyrings/google-chrome.gpg
  echo "deb [arch=amd64 signed-by=/usr/share/keyrings/google-chrome.gpg] http://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/google-chrome.list
  apt-get update -qq
  apt-get install -y -qq google-chrome-stable
  log "Chrome: $(google-chrome-stable --version)"
else
  log "Chrome/Chromium موجود مسبقاً"
fi

# ── 5. تبعيات النظام لـ Playwright ──────────────
log "تثبيت تبعيات Playwright..."
apt-get install -y -qq \
  libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 \
  libcups2 libdrm2 libxkbcommon0 libxcomposite1 \
  libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 \
  libpango-1.0-0 libcairo2 libatspi2.0-0 2>/dev/null || true

# ── 6. PM2 ────────────────────────────────────────
if ! command -v pm2 &>/dev/null; then
  log "تثبيت PM2..."
  npm install -g pm2 tsx
else
  log "PM2 $(pm2 --version) موجود مسبقاً"
fi

# ── 7. حزم Node.js ────────────────────────────────
log "تثبيت حزم Node.js..."
npm install --production=false

# ── 8. حزم Python ────────────────────────────────
log "تثبيت حزم Python..."
pip3 install -r scraper/requirements.txt -q

# ── 9. ملف .env ───────────────────────────────────
if [ ! -f ".env" ]; then
  warn "ملف .env غير موجود — سيتم نسخ .env.example"
  cp .env.example .env
  warn "يرجى تعديل .env وإضافة بياناتك قبل تشغيل المشروع"
else
  log "ملف .env موجود"
fi

# ── 10. مجلد السجلات ─────────────────────────────
mkdir -p logs

# ── 11. بناء الواجهة ─────────────────────────────
log "بناء الواجهة الأمامية..."
npm run build

echo -e "\n${GREEN}${BOLD}══════════════════════════════════════${RESET}"
echo -e "${GREEN}${BOLD}   الإعداد اكتمل بنجاح ✅              ${RESET}"
echo -e "${GREEN}${BOLD}══════════════════════════════════════${RESET}\n"
echo -e "لتشغيل المشروع:"
echo -e "  ${BOLD}pm2 start ecosystem.config.cjs${RESET}"
echo -e "  ${BOLD}pm2 save && pm2 startup${RESET}"
echo -e "\nللتحقق من الحالة:"
echo -e "  ${BOLD}pm2 status${RESET}"
echo -e "  ${BOLD}pm2 logs${RESET}\n"
