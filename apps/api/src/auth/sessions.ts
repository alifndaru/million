import { newSessionToken, sha256 } from './password';

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILS = 5;

/**
 * In-memory sessions: a restart logs everyone out, which is acceptable for a
 * single-user localhost deck. Only SHA-256 of each token is stored.
 */
export class SessionStore {
  private readonly sessions = new Map<string, number>(); // sha256(token) -> expiresAt
  private readonly fails = new Map<string, { count: number; firstAt: number }>();

  create(): string {
    const token = newSessionToken();
    this.sessions.set(sha256(token), Date.now() + SESSION_TTL_MS);
    return token;
  }

  isValid(token: string): boolean {
    const key = sha256(token);
    const expiresAt = this.sessions.get(key);
    if (!expiresAt) return false;
    if (expiresAt < Date.now()) {
      this.sessions.delete(key);
      return false;
    }
    return true;
  }

  revoke(token: string): void {
    this.sessions.delete(sha256(token));
  }

  /** True when this client has too many recent failures. */
  locked(ip: string): boolean {
    const f = this.fails.get(ip);
    if (!f) return false;
    if (Date.now() - f.firstAt > LOGIN_WINDOW_MS) {
      this.fails.delete(ip);
      return false;
    }
    return f.count >= LOGIN_MAX_FAILS;
  }

  recordFail(ip: string): void {
    const f = this.fails.get(ip);
    if (!f || Date.now() - f.firstAt > LOGIN_WINDOW_MS) {
      this.fails.set(ip, { count: 1, firstAt: Date.now() });
    } else {
      f.count++;
    }
  }

  clearFails(ip: string): void {
    this.fails.delete(ip);
  }
}
