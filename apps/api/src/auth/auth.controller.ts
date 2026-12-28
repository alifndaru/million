import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import { SessionStore } from './sessions';
import { verifyPassword } from './password';
import { AUTH_COOKIE, AuthState } from './auth.state';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly config: ConfigService,
    private readonly state: AuthState,
  ) {}

  /** Tells the web app whether to show the login page. */
  @Get('check')
  check() {
    return { authEnabled: this.state.enabled };
  }

  @Post('login')
  login(@Body() body: { password?: string }, @Req() req: Request, @Res() res: Response) {
    const ip = req.ip ?? 'unknown';
    if (!this.state.enabled) return res.json({ ok: true });
    if (this.state.sessions.locked(ip)) {
      return res.status(429).json({ ok: false, message: 'Terlalu banyak percobaan. Coba lagi 15 menit.' });
    }
    if (!body?.password || !verifyPassword(body.password, this.state.hash!)) {
      this.state.sessions.recordFail(ip);
      return res.status(401).json({ ok: false, message: 'Password salah' });
    }
    this.state.sessions.clearFails(ip);
    const token = this.state.sessions.create();
    res.cookie(AUTH_COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: this.config.get('COOKIE_SECURE') === '1',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    return res.json({ ok: true });
  }

  @Post('logout')
  logout(@Req() req: Request, @Res() res: Response) {
    const token = req.cookies?.[AUTH_COOKIE];
    if (token) this.state.sessions.revoke(token);
    res.clearCookie(AUTH_COOKIE);
    return res.json({ ok: true });
  }
}
