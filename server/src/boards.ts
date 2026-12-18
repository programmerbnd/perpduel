import type { ChainLayer } from './chain.js';
import type { MatchFormat, MatchRow, PlayerRow, Store } from './db.js';
import type { HlSource } from './hl/types.js';
import { scoreAccount } from './scoring.js';
import { TtlCache, mapLimit } from './util/queue.js';

export type Phase = 'open' | 'live' | 'ended' | 'settled' | 'voided';

export interface BoardRow {
  address: string;
  username: string | null;
  side: number;
  e0: number | null;
  pnlBps: number | null;
  noEquity: boolean;
  lateSnapshot: boolean;
  rank: number | null;
  payout: bigint | null;
}

export interface Board {
  match: MatchRow;
  phase: Phase;
  now: number;
  /** Best first. */
  rows: BoardRow[];
  avgA: number | null;
  avgB: number | null;
}

export function formatOf(m: Pick<MatchRow, 'format' | 'mode' | 'max_players' | 'payout_bps'>): MatchFormat {
  if (m.format) return m.format;
  if (m.mode === 1) return 'clanwar';
  if (m.max_players === 2) return 'duel';
  try {
    if ((JSON.parse(m.payout_bps) as number[]).length > 1) return 'tournament';
  } catch {
    // fall through
  }
  return 'room';
}

export function phaseOf(m: Pick<MatchRow, 'state' | 'start_ts' | 'end_ts'>, now: number): Phase {
  if (m.state === 'settled') return 'settled';
  if (m.state === 'voided') return 'voided';
  if (now < m.start_ts) return 'open';
  if (now < m.end_ts) return 'live';
  return 'ended';
}

const avg = (xs: number[]): number | null => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

/** Scoreboards for the bot, the announcer and the API. Live numbers are cached for a few seconds. */
export class Boards {
  private cache = new TtlCache<Board | null>(4000);

  constructor(
    private store: Store,
    private hl: HlSource,
    private chain: Pick<ChainLayer, 'now'>,
    private minEquityUsd: number,
  ) {}

  get(matchId: number): Promise<Board | null> {
    return this.cache.get(String(matchId), () => this.build(matchId));
  }

  invalidate(): void {
    this.cache.clear();
  }

  private async livePnl(p: PlayerRow): Promise<{ pnlBps: number | null; noEquity: boolean }> {
    if (p.e0 === null || p.e0_ms === null) return { pnlBps: null, noEquity: false };
    try {
      const r = await scoreAccount(this.hl, p.address, p.e0, p.e0_ms, this.minEquityUsd);
      return { pnlBps: r.pnlBps, noEquity: r.noEquity };
    } catch {
      return { pnlBps: null, noEquity: false };
    }
  }

  private async build(matchId: number): Promise<Board | null> {
    const match = this.store.match(matchId);
    if (!match) return null;
    const now = await this.chain.now();
    const phase = phaseOf(match, now);
    const players = this.store.players(matchId);
    const done = phase === 'settled' || phase === 'voided';
    const credits = done ? this.store.credits(matchId) : null;
    const useStored = done || (phase === 'ended' && match.posted === 1);
    const computeLive = !useStored && phase !== 'open';

    const rows = await mapLimit(players, 5, async (p): Promise<BoardRow & { seq: number }> => {
      let pnlBps = useStored ? p.pnl_bps : null;
      let noEquity = p.no_equity === 1;
      if (computeLive) ({ pnlBps, noEquity } = await this.livePnl(p));
      return {
        address: p.address,
        username: this.store.userByAddress(p.address)?.username ?? null,
        side: p.side,
        e0: p.e0,
        pnlBps,
        noEquity,
        lateSnapshot: p.late_snapshot === 1,
        rank: phase === 'settled' ? p.rank : null,
        payout: credits ? (credits.get(p.address) ?? 0n) : null,
        seq: p.seq,
      };
    });

    rows.sort((a, b) => {
      if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
      const pa = a.pnlBps ?? -Infinity;
      const pb = b.pnlBps ?? -Infinity;
      return pb - pa || a.seq - b.seq;
    });

    const side = (s: number) => rows.filter((r) => r.side === s && r.pnlBps !== null).map((r) => r.pnlBps as number);
    const team = match.mode === 1;
    return {
      match,
      phase,
      now,
      rows: rows.map(({ seq: _seq, ...r }) => r),
      avgA: team ? (phase === 'settled' && match.avg_a !== null ? match.avg_a : avg(side(1))) : null,
      avgB: team ? (phase === 'settled' && match.avg_b !== null ? match.avg_b : avg(side(2))) : null,
    };
  }
}
