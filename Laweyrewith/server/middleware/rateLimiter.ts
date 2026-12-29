/**
 * Rate limiting middleware for sensitive financial routes.
 * Uses express-rate-limit with in-memory store.
 */
import rateLimit from 'express-rate-limit';

const windowMs = 15 * 60 * 1000;

export const documentConversionLimiter = rateLimit({
  windowMs,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
  skip: () => false,
});

export const feeStatementSaveLimiter = rateLimit({
  windowMs,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

export const publicPdfLimiter = rateLimit({
  windowMs,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: 'Too many requests. Please try again later.',
});

/** Public Court of Cassation search/decision API: generous for people, limits scraping. */
export const publicSearchLimiter = rateLimit({
  windowMs,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests. Please try again later.' },
});

/** Login, registration and password reset: per IP, against password guessing. */
export const authLimiter = rateLimit({
  windowMs,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "محاولات كثيرة. حاول بعد 15 دقيقة / Trop de tentatives, réessayez dans 15 minutes" },
});
