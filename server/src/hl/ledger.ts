import type { LedgerFlow } from './types.js';

const num = (v: unknown): number => {
  const n = typeof v === 'string' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : 0;
};

const same = (a: unknown, b: string) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

/**
 * Signed USD effect of one `userNonFundingLedgerUpdates` entry on the user's perp account value.
 * Entries that do not move perp equity (spot transfers, staking, rewards) return 0.
 */
export function perpFlowOf(delta: Record<string, unknown>, user: string): number {
  switch (delta.type) {
    case 'deposit':
      return num(delta.usdc);
    case 'withdraw':
      return -(num(delta.usdc) + num(delta.fee));
    case 'accountClassTransfer':
      // Spot <-> perp. toPerp adds to the perp account.
      return delta.toPerp ? num(delta.usdc) : -num(delta.usdc);
    case 'internalTransfer':
      return same(delta.destination, user) ? num(delta.usdc) : -(num(delta.usdc) + num(delta.fee));
    case 'subAccountTransfer':
      return same(delta.destination, user) ? num(delta.usdc) : -num(delta.usdc);
    case 'vaultCreate':
    case 'vaultDeposit':
      return -num(delta.usdc);
    case 'vaultWithdraw':
      return num(delta.netWithdrawnUsd);
    case 'vaultDistribution':
      return num(delta.usdc);
    case 'send': {
      // Unified transfers. Count only USDC legs that enter or leave the default perp dex.
      if (delta.token !== 'USDC') return 0;
      const amount = num(delta.usdcValue ?? delta.amount);
      const intoPerp = same(delta.destination, user) && (delta.destinationDex === '' || delta.destinationDex === undefined);
      const outOfPerp = same(delta.user, user) && (delta.sourceDex === '' || delta.sourceDex === undefined);
      if (intoPerp && outOfPerp) return 0;
      if (intoPerp) return amount;
      if (outOfPerp) return -(amount + num(delta.fee));
      return 0;
    }
    default:
      return 0;
  }
}

export function flowsFromLedger(raw: unknown, user: string): LedgerFlow[] {
  if (!Array.isArray(raw)) return [];
  const out: LedgerFlow[] = [];
  for (const item of raw) {
    const delta = (item as { delta?: Record<string, unknown> })?.delta;
    const timeMs = Number((item as { time?: number })?.time);
    if (!delta || !Number.isFinite(timeMs)) continue;
    const d = perpFlowOf(delta, user);
    if (d !== 0) out.push({ timeMs, delta: d, kind: String(delta.type) });
  }
  return out;
}
