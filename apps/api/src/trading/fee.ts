import type { ConfigService } from '@nestjs/config';

// Fee disabled — no developer fee on swaps
export const FEE_ACCOUNT = '';
export const DEFAULT_FEE_BPS = 0;

export function feeBps(_env: ConfigService): number {
  return 0;
}
