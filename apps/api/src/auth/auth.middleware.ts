import { Injectable, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response, NextFunction } from 'express';
import { createHash, timingSafeEqual } from 'crypto';

/**
 * Simple password auth middleware.
 * Set APP_PASSWORD in .env to enable. Without it, auth is disabled.
 *
 * Client sends password via:
 * - Header: X-Auth-Token
 * - Cookie: million_auth
 *
 * Login endpoint: POST /api/auth/login { password }
 * Returns: { ok: true } + sets cookie
 */
@Injectable()
export class AuthMiddleware implements NestMiddleware {
  private readonly passwordHash: string | null;

  constructor(private config: ConfigService) {
    const password = this.config.get<string>('APP_PASSWORD');
    this.passwordHash = password ? this.hash(password) : null;
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private verify(input: string): boolean {
    if (!this.passwordHash) return true; // no password = no auth required
    const inputHash = this.hash(input);
    try {
      return timingSafeEqual(Buffer.from(inputHash), Buffer.from(this.passwordHash));
    } catch {
      return false;
    }
  }

  use(req: Request, res: Response, next: NextFunction) {
    // No password configured = auth disabled
    if (!this.passwordHash) return next();

    // Allow auth endpoints
    if (req.path === '/api/auth/login' || req.path === '/api/auth/check') return next();

    // Allow health check without auth
    if (req.path === '/api/health') return next();

    // Allow webhook (has its own secret)
    if (req.path === '/api/live/webhook') return next();

    // Check auth
    const token = req.headers['x-auth-token'] as string || req.cookies?.million_auth;
    if (!token || !this.verify(token)) {
      return res.status(401).json({ message: 'Unauthorized' });
    }

    next();
  }
}
