import type { HlSource, LedgerFlow, PnlWindow, Position, WindowPnl } from './types.js';

export interface MockPositionInput {
  coin: string;
  szi: number;
  entryPx?: number;
  unrealizedPnl?: number;
  leverage?: number;
  liquidationPx?: number | null;
}

export interface MockUpdate {
  accountValue?: number;
  positions?: MockPositionInput[];
  /** Signed cash flow to record now: positive is a deposit, negative a withdrawal. */
  netFlow?: number;
  /** Coins to report as liquidated from now on. */
  liquidated?: string[];
  /** Number of fills to record now. */
  fills?: number;
}

interface Account {
  accountValue: number;
  firstValue: number | null;
  positions: Position[];
  flows: LedgerFlow[];
  liquidations: { coin: string; timeMs: number }[];
  fills: number[];
}

/** In-memory Hyperliquid for anvil runs and tests. Mutated through POST /dev/hl/:address. */
export class MockHl implements HlSource {
  private accounts = new Map<string, Account>();

  constructor(private nowMs: () => number = () => Date.now()) {}

  private acct(address: string): Account {
    const k = address.toLowerCase();
    let a = this.accounts.get(k);
    if (!a) {
      a = { accountValue: 0, firstValue: null, positions: [], flows: [], liquidations: [], fills: [] };
      this.accounts.set(k, a);
    }
    return a;
  }

  set(address: string, u: MockUpdate): { accountValue: number; positions: Position[]; netFlow: number } {
    const a = this.acct(address);
    if (u.accountValue !== undefined) {
      if (!Number.isFinite(u.accountValue) || u.accountValue < 0) throw new Error('accountValue must be a number >= 0');
      a.accountValue = u.accountValue;
      if (a.firstValue === null) a.firstValue = u.accountValue;
    }
    if (u.positions !== undefined) {
      if (!Array.isArray(u.positions)) throw new Error('positions must be an array');
      a.positions = u.positions
        .filter((p) => p && typeof p.coin === 'string' && Number.isFinite(Number(p.szi)) && Number(p.szi) !== 0)
        .map((p) => {
          const szi = Number(p.szi);
          const entryPx = Number(p.entryPx ?? 0);
          return {
            coin: p.coin.toUpperCase(),
            szi,
            entryPx,
            positionValue: Math.abs(szi) * entryPx,
            unrealizedPnl: Number(p.unrealizedPnl ?? 0),
            leverage: p.leverage ?? null,
            liquidationPx: p.liquidationPx ?? null,
          };
        });
    }
    if (u.netFlow !== undefined && u.netFlow !== 0) {
      if (!Number.isFinite(u.netFlow)) throw new Error('netFlow must be a number');
      a.flows.push({ timeMs: this.nowMs(), delta: u.netFlow, kind: u.netFlow > 0 ? 'deposit' : 'withdraw' });
    }
    if (u.fills !== undefined) {
      if (!Number.isInteger(u.fills) || u.fills < 0 || u.fills > 10_000) throw new Error('fills must be a whole number from 0 to 10000');
      for (let i = 0; i < u.fills; i++) a.fills.push(this.nowMs());
    }
    for (const coin of u.liquidated ?? []) a.liquidations.push({ coin: String(coin).toUpperCase(), timeMs: this.nowMs() });
    return {
      accountValue: a.accountValue,
      positions: a.positions,
      netFlow: a.flows.reduce((s, f) => s + f.delta, 0),
    };
  }

  async accountValue(address: string): Promise<number> {
    return this.acct(address).accountValue;
  }

  async positions(address: string): Promise<Position[]> {
    return this.acct(address).positions.map((p) => ({ ...p }));
  }

  async ledger(address: string, startMs: number, endMs: number): Promise<LedgerFlow[]> {
    return this.acct(address).flows.filter((f) => f.timeMs >= startMs && f.timeMs <= endMs);
  }

  async pnlWindow(address: string, _window: PnlWindow): Promise<WindowPnl> {
    const a = this.acct(address);
    if (a.firstValue === null) return { pnlUsd: 0, pnlBps: null };
    const net = a.flows.reduce((s, f) => s + f.delta, 0);
    const inflow = a.flows.reduce((s, f) => (f.delta > 0 ? s + f.delta : s), 0);
    const pnlUsd = a.accountValue - a.firstValue - net;
    const base = a.firstValue + inflow;
    return { pnlUsd, pnlBps: base >= 1 ? Math.round((10_000 * pnlUsd) / base) : null };
  }

  async liquidations(address: string, sinceMs: number): Promise<string[]> {
    return [...new Set(this.acct(address).liquidations.filter((l) => l.timeMs >= sinceMs).map((l) => l.coin))];
  }

  async fillCount(address: string, startMs: number, endMs: number): Promise<number> {
    return this.acct(address).fills.filter((t) => t >= startMs && t <= endMs).length;
  }

  async builderRewards(_address: string): Promise<number | null> {
    return null;
  }
}
