import type { Boards, Board } from './boards.js';
import { comebackText, finalMinuteText, halfwayText, leadText, liquidationText, nameOf } from './bot/copy.js';
import type { ChainLayer } from './chain.js';
import type { MatchRow, Store } from './db.js';
import { parseSeries, type Series } from './game/service.js';
import type { HlSource } from './hl/types.js';

/** Sampled pnl points kept per player. */
export const SERIES_CAP = 120;
export const MOMENT_GAP_SEC = 90;
export const MOMENT_MAX = 6;
export const LEAD_HOLD_SEC = 60;
export const LEAD_GAP_BPS = 50;
export const COMEBACK_BPS = 500;
/** Matches shorter than this only get start, liquidation, final minute and result. */
export const SHORT_MATCH_SEC = 600;
const LIQ_RECHECK_SEC = 60;

export interface LiveState {
  /** Who is in front right now and since when. An address, or "side1" / "side2" for a clan war. */
  cand: string | null;
  candSince: number;
  /** The leader the chat was last told about. */
  leader: string | null;
  /** Biggest gap each contender has been behind the front, in bps. */
  deficit: Record<string, number>;
  sent: number;
  lastSent: number;
  half: boolean;
  final: boolean;
  lastPoll: number;
  liqAt: number;
  coins: Record<string, string[]>;
}

export const freshLive = (): LiveState => ({ cand: null, candSince: 0, leader: null, deficit: {}, sent: 0, lastSent: 0, half: false, final: false, lastPoll: 0, liqAt: 0, coins: {} });

export function parseLive(raw: string | null): LiveState {
  try {
    return raw ? { ...freshLive(), ...(JSON.parse(raw) as LiveState) } : freshLive();
  } catch {
    return freshLive();
  }
}

/** Adds a point and keeps the series at or under the cap by dropping every other older point. */
export function addSample(series: Series, ts: number, pnlBps: number, cap = SERIES_CAP): Series {
  const out = [...series, [ts, pnlBps] as [number, number]];
  if (out.length <= cap) return out;
  const last = out[out.length - 1];
  const thinned = out.slice(0, -1).filter((_, i) => i % 2 === 0);
  return [...thinned, last];
}

/** Seconds between polls of one live match: about 120 looks over its length, never faster than the floor. */
export function pollEvery(durationSec: number, minSec: number): number {
  return Math.min(300, Math.max(minSec, Math.ceil(durationSec / SERIES_CAP)));
}

/** Total position notional over account value. An empty account with positions reads as maxed out. */
export function leverageOf(notional: number, accountValue: number): number {
  if (!(notional > 0)) return 0;
  if (!(accountValue > 0)) return 1000;
  return Math.min(1000, Math.round((notional / accountValue) * 100) / 100);
}

interface Contender {
  key: string;
  name: string;
  bps: number;
  address: string | null;
}

/**
 * The live poll. For every running match it records peak leverage, liquidations and a sampled
 * pnl series per player, and turns what it sees into match moments for the chat and the web ticker.
 * Everything it needs to resume is in sqlite.
 */
export class LiveTracker {
  constructor(
    private store: Store,
    private boards: Boards,
    private hl: HlSource,
    private chain: Pick<ChainLayer, 'now'>,
    private cfg: { minPollSec: number },
    private log: (msg: string) => void = () => {},
  ) {}

  async tick(): Promise<void> {
    const now = await this.chain.now();
    for (const m of this.store.openMatches()) {
      if (now < m.start_ts || now >= m.end_ts || !m.snap_done) continue;
      try {
        await this.poll(m, now);
      } catch (e) {
        this.log(`live: match ${m.id}: ${(e as Error).message}`);
      }
    }
  }

  private clanNames(m: MatchRow): [string, string] {
    if (m.mode !== 1) return ['', ''];
    return [this.store.clan(m.clan_a)?.name ?? `clan ${m.clan_a}`, this.store.clan(m.clan_b)?.name ?? `clan ${m.clan_b}`];
  }

  private async poll(m: MatchRow, now: number): Promise<void> {
    const dur = m.end_ts - m.start_ts;
    const st = parseLive(m.live_state);
    const short = dur < SHORT_MATCH_SEC;
    const halfDue = !short && !st.half && now >= m.start_ts + dur / 2;
    const finalDue = !st.final && now >= m.end_ts - 60;
    if (!halfDue && !finalDue && now - st.lastPoll < pollEvery(dur, this.cfg.minPollSec)) return;
    st.lastPoll = now;

    this.boards.invalidate();
    const b = await this.boards.get(m.id);
    if (!b || b.rows.length === 0) return;
    const events: { kind: string; text: string; address: string | null; exempt: boolean }[] = [];

    // Per player: leverage, liquidation, pnl sample.
    const sampleEvery = Math.max(1, Math.ceil(dur / SERIES_CAP));
    const liqSweep = now - st.liqAt >= LIQ_RECHECK_SEC;
    if (liqSweep) st.liqAt = now;
    for (const r of b.rows) {
      const row = this.store.player(m.id, r.address);
      const stat = this.store.stat(m.id, r.address);
      const patch: Parameters<Store['setStat']>[2] = {};
      try {
        const [positions, av] = await Promise.all([this.hl.positions(r.address), this.hl.accountValue(r.address)]);
        const notional = positions.reduce((s, p) => s + Math.abs(p.positionValue || p.szi * p.entryPx), 0);
        const lev = leverageOf(notional, av);
        if (stat?.peak_lev == null || lev > stat.peak_lev) patch.peak_lev = lev;
        const coins = positions.map((p) => p.coin).sort();
        const before = st.coins[r.address] ?? [];
        const vanished = before.some((c) => !coins.includes(c));
        st.coins[r.address] = coins;
        if (stat?.liquidated !== 1 && (vanished || liqSweep) && row?.e0_ms != null) {
          const liq = await this.hl.liquidations(r.address, row.e0_ms);
          if (liq.length > 0) {
            patch.liquidated = 1;
            events.push({ kind: 'liq', text: liquidationText(m, nameOf(r)), address: r.address, exempt: true });
          }
        }
      } catch (e) {
        this.log(`live: match ${m.id}: ${r.address}: ${(e as Error).message}`);
      }
      if (r.pnlBps !== null && now - (stat?.last_sample_ts ?? 0) >= sampleEvery) {
        patch.series = JSON.stringify(addSample(parseSeries(stat?.series), now, r.pnlBps));
        patch.last_sample_ts = now;
      }
      this.store.setStat(m.id, r.address, patch);
    }

    // Who is in front.
    const [clanA, clanB] = this.clanNames(m);
    let field: Contender[];
    if (m.mode === 1) {
      field = [
        { key: 'side1', name: clanA, bps: b.avgA ?? NaN, address: null },
        { key: 'side2', name: clanB, bps: b.avgB ?? NaN, address: null },
      ];
    } else {
      field = b.rows.map((r) => ({ key: r.address, name: nameOf(r), bps: r.pnlBps ?? NaN, address: r.address }));
    }
    field = field.filter((c) => Number.isFinite(c.bps)).sort((x, y) => y.bps - x.bps);
    const top = field[0];
    const clear = field.length >= 2 && top.bps - field[1].bps >= LEAD_GAP_BPS;
    if (top) for (const c of field) st.deficit[c.key] = Math.max(st.deficit[c.key] ?? 0, top.bps - c.bps);
    const cand = clear ? top.key : null;
    if (cand !== st.cand) {
      st.cand = cand;
      st.candSince = now;
    }
    if (cand && cand !== st.leader && now - st.candSince >= LEAD_HOLD_SEC) {
      if (st.leader !== null && !short) {
        const down = st.deficit[cand] ?? 0;
        if (down >= COMEBACK_BPS) events.push({ kind: 'comeback', text: comebackText(m, top.name, top.bps, down), address: top.address, exempt: false });
        else events.push({ kind: 'lead', text: leadText(m, top.name, top.bps, field[1].name, field[1].bps), address: top.address, exempt: false });
      }
      st.leader = cand;
      st.deficit[cand] = 0;
    }
    if (halfDue) {
      st.half = true;
      events.push({ kind: 'half', text: halfwayText(b, clanA, clanB), address: null, exempt: false });
    }
    let finalIdx = -1;
    if (finalDue) {
      finalIdx = events.length;
      events.push({ kind: 'final', text: finalMinuteText(m, clear ? top.name : null, clear ? top.bps : null), address: null, exempt: false });
    }

    this.store.tx(() => {
      events.forEach((e, i) => {
        if (!e.exempt) {
          const limited = st.sent >= MOMENT_MAX || (st.lastSent > 0 && now - st.lastSent < MOMENT_GAP_SEC);
          // A final-minute call that hit the rate limit is tried again on the next poll.
          if (limited) return;
          st.sent += 1;
          st.lastSent = now;
        }
        if (i === finalIdx) st.final = true;
        this.store.addMatchEvent(m.id, now, e.kind, e.text, e.address);
        if (m.chat_id !== null) this.store.enqueue(m.chat_id, e.text);
      });
      this.store.setMatch(m.id, { live_state: JSON.stringify(st) });
    });
  }
}
