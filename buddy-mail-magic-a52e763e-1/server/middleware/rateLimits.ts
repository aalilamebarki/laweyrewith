/**
 * server/middleware/rateLimits.ts
 *
 * Rate limiter configurations for sensitive API routes.
 */
import rateLimit from 'express-rate-limit';

// Generic financial/document-generation routes — 30 req per 10 min per IP
export const documentRateLimit = rateLimit({
  windowMs:         10 * 60 * 1000,
  max:              30,
  standardHeaders:  true,
  legacyHeaders:    false,
  message:          { error: 'طلبات كثيرة جداً — يرجى المحاولة لاحقاً' },
  skipSuccessfulRequests: false,
});

// Public PDF viewer routes (by UUID) — 60 req per 10 min per IP
export const publicPdfRateLimit = rateLimit({
  windowMs:         10 * 60 * 1000,
  max:              60,
  standardHeaders:  true,
  legacyHeaders:    false,
  message:          { error: 'طلبات كثيرة جداً — يرجى المحاولة لاحقاً' },
});

// Fee statement save — stricter: 20 per 10 min per IP
export const saveFeeStatementRateLimit = rateLimit({
  windowMs:         10 * 60 * 1000,
  max:              20,
  standardHeaders:  true,
  legacyHeaders:    false,
  message:          { error: 'طلبات كثيرة جداً — يرجى المحاولة لاحقاً' },
});
