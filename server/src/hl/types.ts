export interface Position {
  coin: string;
  /** Signed size: positive long, negative short. */
  szi: number;
  entryPx: number;
  positionValue: number;
  unrealizedPnl: number;
  leverage: number | null;
  liquidationPx: number | null;
}

export interface LedgerFlow {
  timeMs: number;
  /** Signed USD moved into (+) or out of (-) the perp account. */
  delta: number;
  kind: string;
}

export type PnlWindow = '1d' | '7d' | '30d';

export interface WindowPnl {
  pnlUsd: number;
  /** PnL over the window as bps of starting equity. Null when there is nothing to measure against. */
  pnlBps: number | null;
}

/** Every Hyperliquid read in the server goes through this. RealHl fetches, MockHl is in memory. */
export interface HlSource {
  /** Perp account value in USD (clearinghouseState.marginSummary.accountValue). */
  accountValue(address: string): Promise<number>;
  positions(address: string): Promise<Position[]>;
  /** Deposits, withdrawals and transfers that touched the perp account in [startMs, endMs]. */
  ledger(address: string, startMs: number, endMs: number): Promise<LedgerFlow[]>;
  /** Trading PnL over a rolling window, for /pnl and leaderboards. */
  pnlWindow(address: string, window: PnlWindow): Promise<WindowPnl>;
  /** Coins this account was liquidated on since sinceMs. */
  liquidations(address: string, sinceMs: number): Promise<string[]>;
  /** Number of fills the account had in [startMs, endMs]. */
  fillCount(address: string, startMs: number, endMs: number): Promise<number>;
  /** Builder rewards accrued by a builder address in USD, or null when Hyperliquid does not report the field. */
  builderRewards(address: string): Promise<number | null>;
}

export const WINDOW_SEC: Record<PnlWindow, number> = { '1d': 86_400, '7d': 7 * 86_400, '30d': 30 * 86_400 };

export function parseWindow(s: string | undefined | null, def: PnlWindow = '7d'): PnlWindow | null {
  if (!s) return def;
  const v = s.toLowerCase();
  return v === '1d' || v === '7d' || v === '30d' ? v : null;
}
