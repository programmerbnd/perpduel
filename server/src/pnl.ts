// The PerpDuel score. Pure math, no I/O.
//
//   pnl    = E1 - E0 - F          F = net deposits minus withdrawals in the window
//   pnlBps = round(10000 * pnl / (E0 + D))   D = inflows only
//
// Clamped to what AttestedScoreSource accepts.

export const MIN_BPS = -10_000;
export const MAX_BPS = 10_000_000;

export interface PnlInput {
  /** Account value at the start snapshot, USD. */
  e0: number;
  /** Account value at the end (or "now" for a live board), USD. */
  e1: number;
  /** Signed cash flows in the window, USD. Positive is money in, negative is money out. */
  flows: number[];
  /** Below this starting base the score is 0 and the player is flagged. */
  minEquity: number;
}

export interface PnlResult {
  pnlBps: number;
  /** Trading PnL in USD with flows netted out. */
  pnl: number;
  /** E0 + inflows: what the percentage is measured against. */
  base: number;
  noEquity: boolean;
}

export function computePnl(input: PnlInput): PnlResult {
  const flows = input.flows.filter((f) => Number.isFinite(f));
  const e0 = Number.isFinite(input.e0) ? Math.max(0, input.e0) : 0;
  const e1 = Number.isFinite(input.e1) ? input.e1 : 0;
  const net = flows.reduce((a, b) => a + b, 0);
  const inflow = flows.reduce((a, b) => (b > 0 ? a + b : a), 0);
  const base = e0 + inflow;
  const pnl = e1 - e0 - net;
  if (!(base >= input.minEquity) || base <= 0) {
    return { pnlBps: 0, pnl, base, noEquity: true };
  }
  const raw = Math.round((10_000 * pnl) / base);
  const pnlBps = Math.min(MAX_BPS, Math.max(MIN_BPS, raw));
  // Avoid -0 leaking into JSON and BigInt conversion.
  return { pnlBps: pnlBps === 0 ? 0 : pnlBps, pnl, base, noEquity: false };
}
