import type { Store } from './db.js';
import type { HlSource, Position } from './hl/types.js';
import { nameOf } from './bot/copy.js';
import { fmtUsd } from './util/format.js';

export interface PrevPosition {
  coin: string;
  szi: number;
  entryPx: number;
}

export type FeedEvent =
  | { type: 'open'; coin: string; side: 'long' | 'short'; size: number; entryPx: number; leverage: number | null }
  | { type: 'close'; coin: string; side: 'long' | 'short'; size: number; entryPx: number }
  | { type: 'liquidation'; coin: string; side: 'long' | 'short'; size: number; entryPx: number };

const sideOf = (szi: number): 'long' | 'short' => (szi > 0 ? 'long' : 'short');

/**
 * What changed between two position snapshots. Opens, closes and liquidations only:
 * resizing a position is not news. A flip is a close followed by an open.
 */
export function diffPositions(prev: PrevPosition[], next: Position[], liquidated: Set<string> = new Set()): FeedEvent[] {
  const events: FeedEvent[] = [];
  const nextBy = new Map(next.map((p) => [p.coin, p]));
  const prevBy = new Map(prev.map((p) => [p.coin, p]));
  for (const p of prev) {
    const n = nextBy.get(p.coin);
    const gone = !n || n.szi === 0 || Math.sign(n.szi) !== Math.sign(p.szi);
    if (!gone) continue;
    events.push({
      type: liquidated.has(p.coin) ? 'liquidation' : 'close',
      coin: p.coin,
      side: sideOf(p.szi),
      size: Math.abs(p.szi),
      entryPx: p.entryPx,
    });
  }
  for (const n of next) {
    if (n.szi === 0) continue;
    const p = prevBy.get(n.coin);
    if (p && Math.sign(p.szi) === Math.sign(n.szi)) continue;
    events.push({ type: 'open', coin: n.coin, side: sideOf(n.szi), size: Math.abs(n.szi), entryPx: n.entryPx, leverage: n.leverage });
  }
  return events;
}

export function feedText(who: string, e: FeedEvent): string {
  const notional = fmtUsd(e.size * e.entryPx);
  switch (e.type) {
    case 'open': {
      const lev = e.leverage ? ` ${e.leverage}x` : '';
      return `${who} opens a ${e.coin} ${e.side}${lev}, ${notional} at ${e.entryPx}.`;
    }
    case 'close':
      return `${who} closes the ${e.coin} ${e.side} (${notional} in at ${e.entryPx}).`;
    default:
      return `LIQUIDATED. ${who} just lost the ${e.coin} ${e.side} (${notional}). Pour one out.`;
  }
}

/** Polls positions of linked members of groups with the feed on and posts what changed. */
export class TradeFeed {
  constructor(
    private store: Store,
    private hl: HlSource,
    private log: (msg: string) => void = () => {},
  ) {}

  async tick(): Promise<void> {
    const targets = this.store.feedTargets();
    const byAddress = new Map<string, { chats: Set<number>; username: string | null }>();
    for (const t of targets) {
      const e = byAddress.get(t.address) ?? { chats: new Set<number>(), username: t.username };
      e.chats.add(t.chat_id);
      byAddress.set(t.address, e);
    }
    for (const [address, info] of byAddress) {
      try {
        const next = await this.hl.positions(address);
        const seenMs = this.store.feedSeenMs(address);
        const prev = this.store.feedPositions(address).map((p) => ({ coin: p.coin, szi: p.szi, entryPx: p.entry_px }));
        let events: FeedEvent[] = [];
        // The first look at an account is the baseline, not news.
        if (seenMs !== null) {
          const closed = diffPositions(prev, next).some((e) => e.type === 'close');
          const liq = closed ? new Set(await this.hl.liquidations(address, seenMs)) : new Set<string>();
          events = diffPositions(prev, next, liq);
        }
        this.store.tx(() => {
          const who = nameOf({ username: info.username, address });
          for (const e of events) for (const chat of info.chats) this.store.enqueue(chat, feedText(who, e));
          this.store.saveFeedPositions(address, next);
        });
      } catch (e) {
        this.log(`feed: ${address}: ${(e as Error).message}`);
      }
    }
  }
}
