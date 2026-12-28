import { Injectable, NestMiddleware } from '@nestjs/common';
import type { Request, Response, NextFunction } from 'express';
import { AUTH_COOKIE, AuthState } from './auth.state';

const PUBLIC_PATHS = new Set(['/api/auth/login', '/api/auth/check', '/api/auth/logout', '/api/health', '/api/live/webhook']);

/** Every /api route needs a valid session cookie, except the few public ones. */
@Injectable()
export class AuthMiddleware implements NestMiddleware {
  constructor(private readonly state: AuthState) {}

  use(req: Request, res: Response, next: NextFunction) {
    if (!this.state.enabled) return next();
    // only the API is protected: the web app shell and its assets must load so the login form can render
    if (!req.path.startsWith('/api')) return next();
    if (PUBLIC_PATHS.has(req.path)) return next();

    const token = req.cookies?.[AUTH_COOKIE];
    if (!token || !this.state.sessions.isValid(token)) {
      return res.status(401).json({ message: 'Unauthorized' });
    }
    next();
  }
}
