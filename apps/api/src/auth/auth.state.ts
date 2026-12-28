import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SessionStore } from './sessions';

export const AUTH_COOKIE = 'million_session';

/**
 * Login is on when APP_PASSWORD_HASH is set (create it with tools/make-password-hash.mjs).
 * The plain password never reaches the environment or the disk.
 */
@Injectable()
export class AuthState {
  readonly hash: string | null;
  readonly sessions = new SessionStore();

  constructor(config: ConfigService) {
    this.hash = config.get<string>('APP_PASSWORD_HASH') || null;
  }

  get enabled(): boolean {
    return this.hash !== null;
  }
}
