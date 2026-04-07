#!/usr/bin/env bash
# ══════════════════════════════════════════════════════════════
#  docker-install.sh — تثبيت Docker على Ubuntu/Debian
#  ثم تشغيل المشروع بأمر واحد
#
#  الاستخدام:
#    chmod +x scripts/docker-install.sh
#    sudo ./scripts/docker-install.sh
# ══════════════════════════════════════════════════════════════
set -e

GREEN="\033[0;32m"; BOLD="\033[1m"; RESET="\033[0m"
log() { echo -e "${GREEN}[✔]${RESET} $1"; }

# ── 1. تثبيت Docker إن لم يكن موجوداً ───────────────────────
if ! command -v docker &>/dev/null; then
  log "تثبيت Docker..."
  curl -fsSL https://get.docker.com | bash
  systemctl enable docker
  systemctl start docker
  # أضف المستخدم الحالي لمجموعة docker
  usermod -aG docker "$SUDO_USER" 2>/dev/null || true
else
  log "Docker $(docker --version) موجود مسبقاً"
fi

# ── 2. تثبيت Docker Compose v2 إن لم يكن موجوداً ───────────
if ! docker compose version &>/dev/null; then
  log "تثبيت Docker Compose..."
  COMPOSE_VERSION=$(curl -s https://api.github.com/repos/docker/compose/releases/latest | grep '"tag_name"' | cut -d'"' -f4)
  curl -SL "https://github.com/docker/compose/releases/download/${COMPOSE_VERSION}/docker-compose-linux-x86_64" \
    -o /usr/local/lib/docker/cli-plugins/docker-compose
  chmod +x /usr/local/lib/docker/cli-plugins/docker-compose
else
  log "Docker Compose $(docker compose version) موجود مسبقاً"
fi

# ── 3. التحقق من وجود ملف .env ───────────────────────────────
if [ ! -f ".env" ]; then
  cp .env.example .env
  echo ""
  echo -e "${BOLD}⚠️  يرجى تعديل ملف .env قبل المتابعة:${RESET}"
  echo -e "   nano .env"
  echo ""
  echo "المتغيرات المطلوبة:"
  echo "  DATABASE_URL=..."
  echo "  VITE_SUPABASE_URL=..."
  echo "  VITE_SUPABASE_PUBLISHABLE_KEY=..."
  echo ""
  echo -e "بعد تعديل .env شغّل: ${BOLD}docker compose up -d --build${RESET}"
  exit 0
fi

# ── 4. بناء وتشغيل المشروع ───────────────────────────────────
log "بناء وتشغيل الحاويات..."
docker compose up -d --build

echo ""
echo -e "${GREEN}${BOLD}══════════════════════════════════════${RESET}"
echo -e "${GREEN}${BOLD}   المشروع يعمل الآن! ✅              ${RESET}"
echo -e "${GREEN}${BOLD}══════════════════════════════════════${RESET}"
echo ""
echo -e "الخادم: ${BOLD}http://$(hostname -I | awk '{print $1}'):3001${RESET}"
echo ""
echo "أوامر مفيدة:"
echo "  docker compose logs -f          # عرض السجلات"
echo "  docker compose ps               # حالة الحاويات"
echo "  docker compose restart          # إعادة تشغيل"
echo "  docker compose down             # إيقاف"
echo "  docker compose up -d --build    # إعادة البناء بعد التعديل"
