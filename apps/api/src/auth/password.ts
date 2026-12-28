import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'crypto';

const KEY_LEN = 64;

/**
 * Format: scrypt:<saltHex>:<keyHex>. Colons, not $, because Docker Compose and
 * Dokploy interpolate $ in env values, which silently corrupted the old format.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const key = scryptSync(password, salt, KEY_LEN);
  return `scrypt:${salt.toString('hex')}:${key.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, keyHex] = stored.split(':');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

/** Session tokens are random; the server only keeps their SHA-256, never the token itself. */
export function newSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}
