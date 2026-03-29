/**
 * Security headers middleware for sensitive financial routes.
 * Adds X-Content-Type-Options and X-Frame-Options to prevent
 * MIME sniffing and clickjacking attacks.
 */
import { Request, Response, NextFunction } from 'express';

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options':        'SAMEORIGIN',
  });
  next();
}
