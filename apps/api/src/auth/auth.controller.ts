import { Body, Controller, Get, Post, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { createHash, timingSafeEqual } from 'crypto';

@Controller('auth')
export class AuthController {
  private readonly passwordHash: string | null;

  constructor(private config: ConfigService) {
    const password = this.config.get<string>('APP_PASSWORD');
    this.passwordHash = password ? this.hash(password) : null;
  }

  private hash(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  private verify(input: string): boolean {
    if (!this.passwordHash) return true;
    const inputHash = this.hash(input);
    try {
      return timingSafeEqual(Buffer.from(inputHash), Buffer.from(this.passwordHash));
    } catch {
      return false;
    }
  }

  /** Check if auth is enabled */
  @Get('check')
  check() {
    return { authEnabled: this.passwordHash !== null };
  }

  /** Login with password */
  @Post('login')
  login(@Body() body: { password?: string }, @Res() res: Response) {
    const { password } = body;
    if (!password) {
      return res.status(400).json({ ok: false, message: 'Password required' });
    }

    if (!this.verify(password)) {
      return res.status(401).json({ ok: false, message: 'Invalid password' });
    }

    // Set cookie (7 days)
    res.cookie('million_auth', password, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    return res.json({ ok: true });
  }

  /** Logout */
  @Post('logout')
  logout(@Res() res: Response) {
    res.clearCookie('million_auth');
    return res.json({ ok: true });
  }
}
