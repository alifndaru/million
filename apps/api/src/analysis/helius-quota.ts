/**
 * Tracks whether Helius credits are exhausted, so the crawler and bulk jobs stop
 * cleanly instead of hammering the API and storing empty analyses.
 *
 * A quota response is different from a passing rate limit: a 429 for a burst
 * clears in seconds, a 429 for an exhausted plan does not clear until the plan
 * resets or is upgraded. Only the second one latches the state.
 */

export interface QuotaState {
  exhausted: boolean;
  since: string | null;
  reason: string | null;
}

const QUOTA_PATTERN = /credit|quota|limit exceeded|usage limit|plan/i;

/** True when a 429/403 body says the account is out of credits, not just briefly throttled. */
export function isQuotaExhausted(status: number, body: string): boolean {
  if (status !== 429 && status !== 403) return false;
  return QUOTA_PATTERN.test(body);
}

export class HeliusQuota {
  private state: QuotaState = { exhausted: false, since: null, reason: null };

  get current(): QuotaState {
    return { ...this.state };
  }

  assertNotExhausted(): void {
    if (this.state.exhausted) throw new HeliusQuotaExhausted(`Kredit Helius habis sejak ${this.state.since}: ${this.state.reason}`);
  }

  /** Call when a response is quota-exhausted. Latches until reset() (restart or key change). */
  markExhausted(reason: string): void {
    if (this.state.exhausted) return;
    this.state = { exhausted: true, since: new Date().toISOString(), reason };
  }

  /** Clear the latch, e.g. after the operator sets a new key or the plan resets. */
  reset(): void {
    this.state = { exhausted: false, since: null, reason: null };
  }
}

/**
 * One shared state for the whole process. HeliusService is registered in nine
 * modules, so a per-instance flag would let eight of them keep calling an
 * exhausted account. A module-level singleton is the simplest thing that is correct here.
 */
export const heliusQuota = new HeliusQuota();

/** Thrown instead of calling Helius while credits are known to be out. */
export class HeliusQuotaExhausted extends Error {
  constructor(message = 'Kredit Helius habis. Ganti HELIUS_API_KEY atau tunggu reset kuota, lalu restart atau reset status.') {
    super(message);
    this.name = 'HeliusQuotaExhausted';
  }
}
