import { getAddress } from 'viem';
import { formatOf } from '../boards.js';
import type { GameResultRow, MatchRow, Store } from '../db.js';
import type { HlSource } from '../hl/types.js';
import {
  GameState,
  applyMatch,
  h2hOf,
  holdsBelt,
  isRivalry,
  nemesisOf,
  opponentsOf,
  pairKey,
  rollSeason,
  type BeltState,
  type ClanState,
  type GameMeta,
  type MatchInput,
  type MatchOutcome,
  type PairState,
  type PlayerInput,
  type PlayerState,
} from './engine.js';
import {
  BADGES,
  BADGE_BY_ID,
  SEASON_SEC,
  START_RATING,
  bountyPrice,
  levelOf,
  mondayOnOrBefore,
  seasonAt,
  tierName,
  tierOf,
  xpForLevel,
  type SeasonInfo,
} from './rules.js';

export interface PlayerRef {
  address: string;
  username: string | null;
  tier: string;
  rating: number | null;
}

export interface LadderRow extends PlayerRef {
  rank: number;
  level: number;
  wins: number;
  losses: number;
  streak: number;
  belt: boolean;
  bounty: string | null;
}

export interface Tape extends PlayerRef {
  level: number;
  wins: number;
  losses: number;
  streak: number;
  peakLev: number | null;
  liquidated: boolean;
  h2h: string | null;
}

export interface MatchRef {
  matchId: number;
  ts: number;
  winner: string | null;
  aPnlBps: number;
  bPnlBps: number;
  stake: string;
}

export interface GameOpts {
  minRatedEquityUsd: number;
  mockHl: boolean;
}

export interface ResultData {
  format: string;
  rank: number | null;
  pnlBps: number;
  badges: string[];
  result: string;
  revengeWin: boolean;
  beltDefence: boolean;
  bounty: 'placed' | 'cleared' | null;
}

/** How long after a match settles the engine keeps waiting for Hyperliquid to report fills. */
const FILLS_GIVE_UP_SEC = 600;

const cs = (a: string): string => {
  try {
    return getAddress(a);
  } catch {
    return a;
  }
};

export type Series = [ts: number, pnlBps: number][];

/** pnl at or just before ts, from a sampled series. Null when there is no sample that early. */
export function pnlAt(series: Series, ts: number): number | null {
  let hit: number | null = null;
  for (const [t, v] of series) {
    if (t > ts) break;
    hit = v;
  }
  return hit;
}

export function parseSeries(raw: string | null | undefined): Series {
  try {
    const v = JSON.parse(raw || '[]');
    return Array.isArray(v) ? (v as Series) : [];
  } catch {
    return [];
  }
}

/**
 * The game layer on top of settled matches: owns the engine state, keeps it in sqlite
 * incrementally and can rebuild all of it from the match table.
 */
export class Game {
  state = new GameState();
  /** Last vault balance seen. Bounty prices are quoted against it. */
  vaultBalance: bigint | null = null;
  private fillTries = new Map<string, number>();

  constructor(
    private store: Store,
    private opts: GameOpts,
    private hl: Pick<HlSource, 'fillCount' | 'liquidations'> | null = null,
    private log: (msg: string) => void = () => {},
  ) {
    this.load();
  }

  load(): void {
    const s = new GameState();
    for (const r of this.store.gameRows('player')) s.players.set(r.key, JSON.parse(r.data) as PlayerState);
    for (const r of this.store.gameRows('clan')) s.clans.set(Number(r.key), JSON.parse(r.data) as ClanState);
    for (const r of this.store.gameRows('pair')) s.pairs.set(r.key, JSON.parse(r.data) as PairState);
    for (const r of this.store.gameRows('belt')) s.belts.set(Number(r.key), JSON.parse(r.data) as BeltState);
    const meta = this.store.gameRows('meta')[0];
    if (meta) s.meta = JSON.parse(meta.data) as GameMeta;
    this.state = s;
  }

  private flush(): void {
    const { state: s, store } = this;
    for (const a of s.dirty.players) store.gamePut('player', a, s.players.get(a));
    for (const id of s.dirty.clans) store.gamePut('clan', String(id), s.clans.get(id));
    for (const k of s.dirty.pairs) store.gamePut('pair', k, s.pairs.get(k));
    for (const id of s.dirty.belts) store.gamePut('belt', String(id), s.belts.get(id));
    if (s.dirty.meta) store.gamePut('meta', 'meta', s.meta);
    s.clean();
  }

  /** On boot: rebuild everything when the game tables are empty but settled matches exist. */
  async boot(): Promise<void> {
    if (this.store.gameCount() === 0 && this.store.settledCount() > 0) {
      const n = await this.recompute();
      this.log(`game: rebuilt the ladder from ${n} finished matches`);
    }
  }

  /** Throws the game tables away and replays every finished match in settle order. */
  async recompute(): Promise<number> {
    this.store.resetGame();
    this.state = new GameState();
    return this.applyPending(Number.MAX_SAFE_INTEGER);
  }

  /** Season rollover on the clock, so the ladder resets even when nobody is fighting. */
  roll(now: number): number | null {
    const rolled = rollSeason(this.state, now);
    if (this.state.dirty.meta || rolled !== null) this.store.tx(() => this.flush());
    return rolled;
  }

  /** In MOCK_HL runs nobody has fills, so "no fills seen" means unknown rather than zero. */
  private fillsOf(raw: number | null): number | null {
    if (raw === null) return null;
    return this.opts.mockHl && raw === 0 ? null : raw;
  }

  /** Reads missing fill counts from Hyperliquid. False means: not ready, try again next tick. */
  private async ensureFills(m: MatchRow, now: number): Promise<boolean> {
    // Last look for a liquidation the live poll missed (one in the closing seconds, say).
    if (this.hl && m.state === 'settled') {
      for (const p of this.store.players(m.id)) {
        if (p.e0_ms === null || this.store.stat(m.id, p.address)?.liquidated === 1) continue;
        try {
          if ((await this.hl.liquidations(p.address, p.e0_ms)).length > 0) this.store.setStat(m.id, p.address, { liquidated: 1 });
        } catch {
          // Not fatal: the live poll's answer stands.
        }
      }
    }
    if (this.opts.mockHl || !this.hl || m.state !== 'settled') return true;
    for (const p of this.store.players(m.id)) {
      if (this.store.stat(m.id, p.address)?.fills != null) continue;
      if (p.e0_ms === null) continue;
      const key = `${m.id}:${p.address}`;
      try {
        const n = await this.hl.fillCount(p.address, p.e0_ms, p.e0_ms + (m.end_ts - m.start_ts) * 1000 + 60_000);
        this.store.setStat(m.id, p.address, { fills: n });
      } catch (e) {
        const tries = (this.fillTries.get(key) ?? 0) + 1;
        this.fillTries.set(key, tries);
        if (now - (m.settled_ts ?? m.end_ts) < FILLS_GIVE_UP_SEC) {
          if (tries === 1) this.log(`game: match ${m.id}: fills for ${p.address} not readable yet: ${(e as Error).message}`);
          return false;
        }
        this.log(`game: match ${m.id}: giving up on fills for ${p.address}, the result is exhibition`);
      }
    }
    return true;
  }

  buildInput(m: MatchRow): MatchInput {
    const rows = this.store.players(m.id);
    const dur = m.end_ts - m.start_ts;
    const t75 = m.start_ts + Math.floor(dur * 0.75);
    const series = new Map<string, Series>();
    const players: PlayerInput[] = rows.map((p) => {
      let st = this.store.stat(m.id, p.address);
      if (!st || st.linked === null) {
        // Frozen at the first look so a later link or unlink cannot rewrite history.
        this.store.setStat(m.id, p.address, { linked: this.store.userByAddress(p.address) ? 1 : 0 });
        st = this.store.stat(m.id, p.address)!;
      }
      series.set(p.address, parseSeries(st.series));
      return {
        address: p.address,
        side: p.side,
        rank: m.mode === 0 ? p.rank : null,
        pnlBps: p.pnl_bps ?? 0,
        e0: p.e0,
        linked: st.linked === 1,
        fills: this.fillsOf(st.fills),
        peakLev: st.peak_lev,
        liquidated: st.liquidated === 1,
        trailingAt75: null,
      };
    });
    if (m.mode === 0 && players.length === 2) {
      const [x, y] = players;
      const px = pnlAt(series.get(x.address)!, t75);
      const py = pnlAt(series.get(y.address)!, t75);
      if (px !== null && py !== null) {
        x.trailingAt75 = px < py;
        y.trailingAt75 = py < px;
      }
    }
    let revengeBy: string | null = null;
    if (m.rematch_of !== null) {
      const loser = this.store.players(m.rematch_of).find((p) => p.rank === 2);
      revengeBy = loser?.address ?? null;
    }
    return {
      id: m.id,
      ts: m.settled_ts ?? m.end_ts,
      format: formatOf(m),
      mode: m.mode === 1 ? 1 : 0,
      stake: BigInt(m.stake),
      chatId: m.chat_id,
      eventKind: m.event_kind,
      draw: m.draw === 1,
      winningSide: m.winning_side === 1 || m.winning_side === 2 ? m.winning_side : null,
      clanA: m.clan_a,
      clanB: m.clan_b,
      revengeBy,
      bountyPaidOn: m.bounty_on && BigInt(m.bounty_amount ?? '0') > 0n ? m.bounty_on : null,
      players,
    };
  }

  /** Applies every finished match the engine has not seen, in settle order. Returns how many. */
  async applyPending(now: number): Promise<number> {
    let n = 0;
    for (const m of this.store.unappliedFinished()) {
      if (m.state !== 'settled') {
        this.store.setMatch(m.id, { game_applied: 1 }); // voided: changes nothing
        n++;
        continue;
      }
      if (!(await this.ensureFills(m, now))) break; // order matters, so wait rather than skip
      try {
        this.store.tx(() => {
          const out = applyMatch(this.state, this.buildInput(m), { minRatedEquityUsd: this.opts.minRatedEquityUsd, requireFills: !this.opts.mockHl });
          this.persist(m, out);
          this.store.setMatch(m.id, { game_applied: 1 });
        });
        n++;
      } catch (e) {
        this.load(); // memory may be half applied, sqlite was rolled back
        throw e;
      }
    }
    return n;
  }

  private persist(m: MatchRow, out: MatchOutcome): void {
    const ts = m.settled_ts ?? m.end_ts;
    const format = formatOf(m);
    for (const p of out.players) {
      const data: ResultData = { format, rank: p.rank, pnlBps: p.pnlBps, badges: p.badges, result: p.result, revengeWin: p.revengeWin, beltDefence: p.beltDefence, bounty: p.bounty };
      this.store.putGameResult({ match_id: m.id, address: p.address, rated: p.rated ? 1 : 0, delta: p.delta, before: p.before, after: p.after, xp: p.xp, ts, data: JSON.stringify(data) });
    }
    if (out.belt) this.store.addMatchEvent(m.id, ts, 'belt', this.beltLine(out), out.belt.holder);
    this.flush();
  }

  name(address: string): string {
    const u = this.store.userByAddress(address)?.username;
    return u ? `@${u}` : `${address.slice(0, 6)}..${address.slice(-4)}`;
  }

  beltLine(out: MatchOutcome): string {
    const b = out.belt;
    if (!b) return '';
    if (b.kind === 'new') return `${this.name(b.holder)} is the first Sheriff of this group and wears the Star.`;
    if (b.kind === 'change') return `NEW SHERIFF. ${this.name(b.holder)} takes the Star off ${this.name(b.prev!)}.`;
    return `STILL SHERIFF. ${this.name(b.holder)} kept the Star. That is ${b.defences} in a row.`;
  }

  // ------------------------------------------------------------- views

  player(address: string): PlayerState | undefined {
    return this.state.players.get(address.toLowerCase());
  }

  ref(address: string): PlayerRef {
    const a = address.toLowerCase();
    const p = this.state.players.get(a);
    const ranked = p !== undefined && p.rated > 0;
    return {
      address: cs(a),
      username: this.store.userByAddress(a)?.username ?? null,
      tier: p ? tierOf(p.rating, p.rated) : tierName(-1),
      rating: ranked ? p.rating : null,
    };
  }

  bountyOn(address: string): string | null {
    const p = this.state.players.get(address.toLowerCase());
    if (!p?.bounty) return null;
    return bountyPrice(this.vaultBalance ?? 0n, p.streak).toString();
  }

  bountyHolders(): PlayerState[] {
    return [...this.state.players.values()].filter((p) => p.bounty).sort((x, y) => y.streak - x.streak || (x.address < y.address ? -1 : 1));
  }

  season(now: number): SeasonInfo {
    const start = this.state.meta.season1Start;
    if (start === null) {
      const s = mondayOnOrBefore(now);
      return { number: 1, startTs: s, endTs: s + SEASON_SEC };
    }
    return seasonAt(start, now);
  }

  ladder(scope: 'global' | 'season', limit: number): LadderRow[] {
    const cur = this.state.meta.season;
    const rows = [...this.state.players.values()]
      .filter((p) => (scope === 'season' ? p.season.number === cur && p.season.rated > 0 : p.rated > 0))
      .sort((x, y) => y.rating - x.rating || y.rated - x.rated || (x.address < y.address ? -1 : 1))
      .slice(0, limit);
    return rows.map((p, i) => ({
      ...this.ref(p.address),
      rank: i + 1,
      level: levelOf(p.xp),
      wins: scope === 'season' ? p.season.wins : p.wins,
      losses: scope === 'season' ? p.season.losses : p.losses,
      streak: p.streak,
      belt: holdsBelt(this.state, p.address),
      bounty: this.bountyOn(p.address),
    }));
  }

  /** 1-based global ladder position, or null when unrated. */
  rankOf(address: string): number | null {
    const a = address.toLowerCase();
    const i = this.ladder('global', 100_000).findIndex((r) => r.address.toLowerCase() === a);
    return i === -1 ? null : i + 1;
  }

  profile(address: string) {
    const a = address.toLowerCase();
    const p = this.state.players.get(a);
    const level = levelOf(p?.xp ?? 0);
    const nem = nemesisOf(this.state, a);
    const clan = this.store.clanOfAddress(a);
    const rivals = opponentsOf(this.state, a)
      .map((opp) => ({ opp, h: h2hOf(this.state, a, opp) }))
      .filter((r) => isRivalry(r.h.duels))
      .sort((x, y) => y.h.duels - x.h.duels || (x.opp < y.opp ? -1 : 1))
      .map((r) => ({ opp: this.ref(r.opp), wins: r.h.wins, losses: r.h.losses }));
    return {
      ...this.ref(a),
      level,
      xp: p?.xp ?? 0,
      xpNext: xpForLevel(level + 1),
      peakTier: tierName(p?.peakTier ?? -1),
      record: { wins: p?.wins ?? 0, losses: p?.losses ?? 0, draws: p?.draws ?? 0 },
      streak: p?.streak ?? 0,
      bestStreak: p?.bestStreak ?? 0,
      ratedMatches: p?.rated ?? 0,
      belt: holdsBelt(this.state, a),
      bounty: this.bountyOn(a),
      badges: Object.entries(p?.badges ?? {})
        .sort((x, y) => x[1] - y[1] || (x[0] < y[0] ? -1 : 1))
        .map(([id, earnedTs]) => ({ id, name: BADGE_BY_ID.get(id)?.name ?? id, desc: BADGE_BY_ID.get(id)?.desc ?? '', earnedTs })),
      allBadges: BADGES.map((b) => ({ id: b.id, name: b.name, desc: b.desc })),
      nemesis: nem ? this.ref(nem) : null,
      rivals,
      clan: clan ? { id: clan.id, name: clan.name } : null,
      recent: this.store.gameResultsFor(a, 10).map((r) => {
        const d = JSON.parse(r.data) as ResultData;
        return { matchId: r.match_id, format: d.format, rank: d.rank, pnlBps: d.pnlBps, delta: r.delta, ts: r.ts };
      }),
      totalWon: this.store.totalWon(a).toString(),
    };
  }

  h2h(a: string, b: string) {
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    const h = h2hOf(this.state, x, y);
    const pair = this.state.pairs.get(pairKey(x, y));
    const flip = pair !== undefined && pair.a !== x;
    const last: MatchRef[] = (pair?.last ?? []).map((d) => ({
      matchId: d.matchId,
      ts: d.ts,
      winner: d.winner ? cs(d.winner) : null,
      aPnlBps: flip ? d.bPnlBps : d.aPnlBps,
      bPnlBps: flip ? d.aPnlBps : d.bPnlBps,
      stake: d.stake,
    }));
    return { a: this.ref(x), b: this.ref(y), aWins: h.wins, bWins: h.losses, marginBps: h.marginBps, rivalry: isRivalry(h.duels), last };
  }

  belts() {
    return [...this.state.belts.values()]
      .sort((x, y) => y.defences - x.defences || x.sinceTs - y.sinceTs)
      .map((b) => ({ chatTitle: this.store.chatTitle(b.chatId), holder: this.ref(b.holder), defences: b.defences, sinceTs: b.sinceTs }));
  }

  beltOf(chatId: number | null): BeltState | null {
    return chatId === null ? null : (this.state.belts.get(chatId) ?? null);
  }

  clanRating(id: number): number {
    return this.state.clans.get(id)?.rating ?? START_RATING;
  }

  clanLadder() {
    return this.store
      .clans()
      .map((c) => ({ id: c.id, name: c.name, rating: this.clanRating(c.id), wins: c.wins, losses: c.losses, draws: c.draws, members: c.members }))
      .sort((x, y) => y.rating - x.rating || y.wins - x.wins || x.id - y.id);
  }

  tape(m: MatchRow): Tape[] {
    const players = this.store.players(m.id);
    const duel = m.mode === 0 && m.max_players === 2 && players.length === 2;
    return players.map((row) => {
      const p = this.state.players.get(row.address);
      const st = this.store.stat(m.id, row.address);
      let h2h: string | null = null;
      if (duel) {
        const h = h2hOf(this.state, row.address, players.find((o) => o.address !== row.address)!.address);
        h2h = `${h.wins}-${h.losses}`;
      }
      return {
        ...this.ref(row.address),
        level: levelOf(p?.xp ?? 0),
        wins: p?.wins ?? 0,
        losses: p?.losses ?? 0,
        streak: p?.streak ?? 0,
        peakLev: st?.peak_lev ?? null,
        liquidated: st?.liquidated === 1,
        h2h,
      };
    });
  }

  series(matchId: number): { address: string; points: Series }[] {
    return this.store.players(matchId).map((p) => ({ address: cs(p.address), points: parseSeries(this.store.stat(matchId, p.address)?.series) }));
  }

  results(matchId: number): (GameResultRow & ResultData)[] {
    return this.store.gameResults(matchId).map((r) => ({ ...r, ...(JSON.parse(r.data) as ResultData) }));
  }

  ratingDeltas(matchId: number) {
    return this.store.gameResults(matchId).map((r) => ({ address: cs(r.address), delta: r.delta, before: r.before, after: r.after, rated: r.rated === 1 }));
  }
}
