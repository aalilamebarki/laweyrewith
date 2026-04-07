# ════════════════════════════════════════════════
# خادم Node.js — Express API + Vite Frontend
# ════════════════════════════════════════════════

# المرحلة 1: بناء الواجهة الأمامية
FROM node:20-slim AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci --frozen-lockfile

COPY . .

# بناء الواجهة (يتطلب متغيرات Supabase وقت البناء)
ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ENV VITE_SUPABASE_URL=$VITE_SUPABASE_URL
ENV VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY

RUN npm run build

# المرحلة 2: صورة الإنتاج
FROM node:20-slim AS production

WORKDIR /app

# تثبيت جميع الحزم (بما فيها dev لتشغيل tsx)
COPY package*.json ./
RUN npm ci --frozen-lockfile

# نسخ الكود والواجهة المبنية
COPY --from=builder /app/dist ./dist
COPY server ./server
COPY shared ./shared

# المنفذ الافتراضي
ENV PORT=3001
ENV NODE_ENV=production

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3001/api/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["npm", "run", "start"]
