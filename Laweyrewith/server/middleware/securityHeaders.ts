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
    "X-Frame-Options": "SAMEORIGIN",
    "X-XSS-Protection": "1; mode=block",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), interest-cohort=()",
    "Cross-Origin-Resource-Policy": "same-origin",
    ...(IS_PROD
      ? {
          "Strict-Transport-Security":
            "max-age=31536000; includeSubDomains; preload",
        }
      : {}),
  });
  next();
}
