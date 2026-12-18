import type { HlSource, PnlWindow } from './hl/types.js';
import { TtlCache, mapLimit } from './util/queue.js';

/** Cached rolling PnL lookups for leaderboards and clan pages. */
export class Stats {
  private cache = new TtlCache<number | null>(120_000);

  constructor(private hl: HlSource) {}

  /** PnL over the window in bps, or null when Hyperliquid has nothing to measure. Never throws. */
  windowBps(address: string, window: PnlWindow): Promise<number | null> {
    return this.cache.get(`${address.toLowerCase()}:${window}`, async () => {
      try {
        return (await this.hl.pnlWindow(address, window)).pnlBps;
      } catch {
        return null;
      }
    });
  }

  async many(addresses: string[], window: PnlWindow): Promise<Map<string, number | null>> {
    const vals = await mapLimit(addresses, 5, (a) => this.windowBps(a, window));
    return new Map(addresses.map((a, i) => [a.toLowerCase(), vals[i]]));
  }

  /** Average 7 day PnL across the given addresses that have a number. */
  async averageWeekly(addresses: string[]): Promise<number | null> {
    const vals = [...(await this.many(addresses, '7d')).values()].filter((v): v is number => v !== null);
    return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  }

  clear(): void {
    this.cache.clear();
  }
}
