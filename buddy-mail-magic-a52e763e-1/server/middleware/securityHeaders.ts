/**
 * server/middleware/securityHeaders.ts
 *
 * Comprehensive security headers middleware applied to all API responses.
 * Prevents MIME sniffing, clickjacking, XSS, and information leakage.
 */
import { Request, Response, NextFunction } from "express";

const IS_PROD = process.env.NODE_ENV === "production";

export function securityHeaders(
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  res.set({
    "X-Content-Type-Options": "nosniff",
    ...(IS_PROD ? { "X-Frame-Options": "SAMEORIGIN" } : {}),
    "X-XSS-Protection": "1; mode=block",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    "Cross-Origin-Resource-Policy": IS_PROD ? "same-origin" : "cross-origin",
    ...(IS_PROD
      ? {
          "Strict-Transport-Security":
            "max-age=31536000; includeSubDomains; preload",
          "Content-Security-Policy":
            "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob: https:; connect-src 'self' https://www.mahakim.ma https://*.neon.tech; frame-ancestors 'self'",
        }
      : {}),
  });
  next();
}
