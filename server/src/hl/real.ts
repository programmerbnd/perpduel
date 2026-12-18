import { TtlCache } from '../util/queue.js';
import { flowsFromLedger } from './ledger.js';
import type { HlSource, LedgerFlow, PnlWindow, Position, WindowPnl } from './types.js';

type Fetch = typeof fetch;

const PORTFOLIO_KEY: Record<PnlWindow, string> = { '1d': 'perpDay', '7d': 'perpWeek', '30d': 'perpMonth' };

interface ClearinghouseState {
  marginSummary?: { accountValue?: string };
  assetPositions?: {
    position: {
      coin: string;
      szi: string;
      entryPx?: string | null;
      positionValue?: string;
      unrealizedPnl?: string;
      liquidationPx?: string | null;
      leverage?: { value?: number };
    };
  }[];
}

/** Hyperliquid's public info API. Read only. */
export class RealHl implements HlSource {
  private url: string;
  private stateCache = new TtlCache<ClearinghouseState>(2500);
  private portfolioCache = new TtlCache<unknown>(60_000);
  private rewardsCache = new TtlCache<number | null>(60_000);

  constructor(opts: { testnet?: boolean; fetchImpl?: Fetch; url?: string } = {}) {
    this.url = opts.url ?? (opts.testnet ? 'https://api.hyperliquid-testnet.xyz/info' : 'https://api.hyperliquid.xyz/info');
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private fetchImpl: Fetch;

  private async post<T>(body: Record<string, unknown>): Promise<T> {
    let lastErr: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await this.fetchImpl(this.url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(10_000),
        });
        if (res.status === 429 || res.status >= 500) throw new Error(`Hyperliquid info ${res.status}`);
        if (!res.ok) throw new Error(`Hyperliquid info ${res.status}: ${(await res.text()).slice(0, 200)}`);
        return (await res.json()) as T;
      } catch (e) {
        lastErr = e;
        await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
    throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
  }

  private state(address: string): Promise<ClearinghouseState> {
    const user = address.toLowerCase();
    return this.stateCache.get(user, () => this.post<ClearinghouseState>({ type: 'clearinghouseState', user }));
  }

  async accountValue(address: string): Promise<number> {
    const s = await this.state(address);
    const v = Number(s.marginSummary?.accountValue);
    if (!Number.isFinite(v)) throw new Error('Hyperliquid returned no account value');
    return v;
  }

  async positions(address: string): Promise<Position[]> {
    const s = await this.state(address);
    return (s.assetPositions ?? [])
      .map(({ position: p }) => ({
        coin: p.coin,
        szi: Number(p.szi),
        entryPx: Number(p.entryPx ?? 0),
        positionValue: Number(p.positionValue ?? 0),
        unrealizedPnl: Number(p.unrealizedPnl ?? 0),
        leverage: p.leverage?.value ?? null,
        liquidationPx: p.liquidationPx ? Number(p.liquidationPx) : null,
      }))
      .filter((p) => Number.isFinite(p.szi) && p.szi !== 0);
  }

  async ledger(address: string, startMs: number, endMs: number): Promise<LedgerFlow[]> {
    const user = address.toLowerCase();
    const out: LedgerFlow[] = [];
    let from = Math.floor(startMs);
    // The endpoint pages by time. Walk forward until a page comes back short.
    for (let page = 0; page < 20; page++) {
      const raw = await this.post<unknown[]>({
        type: 'userNonFundingLedgerUpdates',
        user,
        startTime: from,
        endTime: Math.floor(endMs),
      });
      if (!Array.isArray(raw) || raw.length === 0) break;
      out.push(...flowsFromLedger(raw, user));
      if (raw.length < 500) break;
      const last = Math.max(...raw.map((r) => Number((r as { time?: number }).time) || 0));
      if (last + 1 <= from) break;
      from = last + 1;
    }
    return out.filter((f) => f.timeMs >= startMs && f.timeMs <= endMs);
  }

  async pnlWindow(address: string, window: PnlWindow): Promise<WindowPnl> {
    const user = address.toLowerCase();
    const raw = await this.portfolioCache.get(user, () => this.post<unknown>({ type: 'portfolio', user }));
    return windowFromPortfolio(raw, PORTFOLIO_KEY[window]);
  }

  async liquidations(address: string, sinceMs: number): Promise<string[]> {
    const user = address.toLowerCase();
    const fills = await this.post<{ coin: string; liquidation?: { liquidatedUser?: string } }[]>({
      type: 'userFillsByTime',
      user,
      startTime: Math.floor(sinceMs),
    });
    if (!Array.isArray(fills)) return [];
    const coins = new Set<string>();
    for (const f of fills) {
      if (f.liquidation && (f.liquidation.liquidatedUser ?? '').toLowerCase() === user) coins.add(f.coin);
    }
    return [...coins];
  }

  async fillCount(address: string, startMs: number, endMs: number): Promise<number> {
    const user = address.toLowerCase();
    let from = Math.floor(startMs);
    let count = 0;
    // Pages of up to 2000 fills, oldest first.
    for (let page = 0; page < 5; page++) {
      const fills = await this.post<{ time?: number }[]>({ type: 'userFillsByTime', user, startTime: from, endTime: Math.floor(endMs) });
      if (!Array.isArray(fills) || fills.length === 0) break;
      count += fills.length;
      if (fills.length < 2000) break;
      const last = Math.max(...fills.map((f) => Number(f.time) || 0));
      if (last + 1 <= from) break;
      from = last + 1;
    }
    return count;
  }

  builderRewards(address: string): Promise<number | null> {
    const user = address.toLowerCase();
    return this.rewardsCache.get(user, async () => builderRewardsFrom(await this.post<unknown>({ type: 'referral', user })));
  }
}

/**
 * Reads `builderRewards` out of the `referral` response. Null when the field is missing or not a
 * number: the meter shows a dash rather than a guess.
 */
export function builderRewardsFrom(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object') return null;
  const v = (raw as Record<string, unknown>).builderRewards;
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  if (typeof v === 'string' && v.trim() === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/** Reads one window out of the `portfolio` response: [["perpDay", { accountValueHistory, pnlHistory }], ...]. */
export function windowFromPortfolio(raw: unknown, key: string): WindowPnl {
  if (!Array.isArray(raw)) return { pnlUsd: 0, pnlBps: null };
  const entry = raw.find((e) => Array.isArray(e) && e[0] === key) as
    | [string, { accountValueHistory?: [number, string][]; pnlHistory?: [number, string][] }]
    | undefined;
  const pnlHist = entry?.[1]?.pnlHistory ?? [];
  const avHist = entry?.[1]?.accountValueHistory ?? [];
  if (pnlHist.length === 0) return { pnlUsd: 0, pnlBps: null };
  const pnlUsd = Number(pnlHist[pnlHist.length - 1][1]) - Number(pnlHist[0][1]);
  const start = avHist.length ? Number(avHist[0][1]) : 0;
  const peak = avHist.reduce((m, p) => Math.max(m, Number(p[1]) || 0), 0);
  // If the account was empty at the window start, measure against the most it held instead.
  const base = start >= 1 ? start : peak;
  if (!Number.isFinite(pnlUsd)) return { pnlUsd: 0, pnlBps: null };
  if (!(base >= 1)) return { pnlUsd, pnlBps: null };
  return { pnlUsd, pnlBps: Math.round((10_000 * pnlUsd) / base) };
}
