// The PerpDuel game engine. Pure and deterministic: the same matches applied in the same order
// (settle time, then id) always produce the same state. No I/O, no clock, no randomness.

import {
  BELT_MIN_STAKE,
  CLAN_K,
  DAY,
  START_RATING,
  XP,
  applyRisk,
  expected,
  kFactor,
  levelOf,
  mondayOnOrBefore,
  roundDelta,
  seasonAt,
  softReset,
  stakeMult,
  tierIndex,
  utcDay,
} from './rules.js';

export interface PlayerState {
  address: string;
  rating: number;
  /** Lifetime rated matches. */
  rated: number;
  /** Matches left at K 40 after a season reset. */
  boost: number;
  xp: number;
  wins: number;
  losses: number;
  draws: number;
  streak: number;
  bestStreak: number;
  lossStreak: number;
  /** Distinct rated opponents beaten in the current streak. */
  streakOpps: string[];
  bounty: boolean;
  /** Straight matches with no liquidation and nothing under -2000 bps. */
  chinRun: number;
  /** Wins with a known peak leverage of 5x or less. */
  techWins: number;
  /** Best tier index ever reached, -1 while unranked. */
  peakTier: number;
  /** Badge id to the settle time it was earned. */
  badges: Record<string, number>;
  xpDay: number;
  xpDayCount: number;
  season: { number: number; wins: number; losses: number; draws: number; rated: number };
}

export interface ClanState {
  id: number;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
}

export interface DuelRef {
  matchId: number;
  ts: number;
  winner: string | null;
  aPnlBps: number;
  bPnlBps: number;
  stake: string;
}

/** Head-to-head between two addresses. `a` is the lower address. */
export interface PairState {
  a: string;
  b: string;
  aWins: number;
  bWins: number;
  draws: number;
  duels: number;
  /** Cumulative a minus b, in bps. */
  marginBps: number;
  /** Straight duel losses to the other side. */
  aLossRun: number;
  bLossRun: number;
  aLastWinTs: number;
  bLastWinTs: number;
  /** Settle times of recent rated duels, for the 24 h repeat rule. */
  times: number[];
  /** Newest first, at most 10. */
  last: DuelRef[];
}

export interface BeltState {
  chatId: number;
  holder: string;
  sinceTs: number;
  defences: number;
  history: { holder: string; sinceTs: number; untilTs: number; defences: number }[];
}

export interface GameMeta {
  season1Start: number | null;
  /** Season the state is currently in. 0 before the first rated match. */
  season: number;
}

export const pairKey = (x: string, y: string): string => (x < y ? `${x}:${y}` : `${y}:${x}`);

export function newPlayer(address: string, season = 0): PlayerState {
  return {
    address,
    rating: START_RATING,
    rated: 0,
    boost: 0,
    xp: 0,
    wins: 0,
    losses: 0,
    draws: 0,
    streak: 0,
    bestStreak: 0,
    lossStreak: 0,
    streakOpps: [],
    bounty: false,
    chinRun: 0,
    techWins: 0,
    peakTier: -1,
    badges: {},
    xpDay: -1,
    xpDayCount: 0,
    season: { number: season, wins: 0, losses: 0, draws: 0, rated: 0 },
  };
}

/** Everything the game knows. Mutated by applyMatch and rollSeason; `dirty` lists what changed. */
export class GameState {
  players = new Map<string, PlayerState>();
  clans = new Map<number, ClanState>();
  pairs = new Map<string, PairState>();
  belts = new Map<number, BeltState>();
  meta: GameMeta = { season1Start: null, season: 0 };
  dirty = { players: new Set<string>(), clans: new Set<number>(), pairs: new Set<string>(), belts: new Set<number>(), meta: false };

  player(address: string): PlayerState {
    let p = this.players.get(address);
    if (!p) {
      p = newPlayer(address, this.meta.season);
      this.players.set(address, p);
    }
    this.dirty.players.add(address);
    return p;
  }

  clan(id: number): ClanState {
    let c = this.clans.get(id);
    if (!c) {
      c = { id, rating: START_RATING, wins: 0, losses: 0, draws: 0 };
      this.clans.set(id, c);
    }
    this.dirty.clans.add(id);
    return c;
  }

  pair(x: string, y: string): PairState {
    const key = pairKey(x, y);
    let p = this.pairs.get(key);
    if (!p) {
      const [a, b] = x < y ? [x, y] : [y, x];
      p = { a, b, aWins: 0, bWins: 0, draws: 0, duels: 0, marginBps: 0, aLossRun: 0, bLossRun: 0, aLastWinTs: 0, bLastWinTs: 0, times: [], last: [] };
      this.pairs.set(key, p);
    }
    this.dirty.pairs.add(key);
    return p;
  }

  clean(): void {
    this.dirty = { players: new Set(), clans: new Set(), pairs: new Set(), belts: new Set(), meta: false };
  }
}

export interface PlayerInput {
  address: string;
  side: number;
  rank: number | null;
  pnlBps: number;
  /** Start equity in USD, null when no snapshot was taken. */
  e0: number | null;
  /** Wallet was linked to a Telegram user when the match settled. */
  linked: boolean;
  /** Fills in the match window, null when unknown. */
  fills: number | null;
  peakLev: number | null;
  liquidated: boolean;
  /** Was behind at 75% of the clock. Null when there is no sample to tell. */
  trailingAt75: boolean | null;
}

export interface MatchInput {
  id: number;
  /** Settle time. Matches are applied in (ts, id) order. */
  ts: number;
  format: 'duel' | 'room' | 'tournament' | 'clanwar';
  mode: 0 | 1;
  stake: bigint;
  chatId: number | null;
  eventKind: string | null;
  draw: boolean;
  winningSide: 1 | 2 | null;
  clanA: number;
  clanB: number;
  /** The loser of the previous duel who called this rematch. */
  revengeBy: string | null;
  /** Player a vault bounty was sponsored on for this match. */
  bountyPaidOn: string | null;
  players: PlayerInput[];
}

export interface EngineOpts {
  minRatedEquityUsd: number;
  /** False under MOCK_HL: the "at least 1 fill" rule is skipped. */
  requireFills: boolean;
}

export type Result = 'win' | 'loss' | 'draw' | 'none';

export interface PlayerOutcome {
  address: string;
  rated: boolean;
  delta: number;
  before: number;
  after: number;
  xp: number;
  badges: string[];
  result: Result;
  rank: number | null;
  pnlBps: number;
  levelUp: boolean;
  revengeWin: boolean;
  beltDefence: boolean;
  bounty: 'placed' | 'cleared' | null;
}

export interface MatchOutcome {
  matchId: number;
  players: PlayerOutcome[];
  belt: { chatId: number; kind: 'new' | 'change' | 'defence'; holder: string; prev: string | null; defences: number } | null;
  bountyPlaced: string[];
  bountyCleared: string[];
  clans: { id: number; delta: number; before: number; after: number }[];
  /** Season number the state rolled into while applying this match. */
  seasonRolled: number | null;
}

/**
 * Moves the state to the season that contains `ts`. Each boundary crossed pulls every rating
 * halfway back to 1000, grants 5 matches at K 40 and clears streaks and bounties.
 */
export function rollSeason(state: GameState, ts: number): number | null {
  if (state.meta.season1Start === null) return null;
  const target = seasonAt(state.meta.season1Start, ts).number;
  let rolled: number | null = null;
  while (state.meta.season < target) {
    state.meta.season += 1;
    state.dirty.meta = true;
    if (state.meta.season === 1) continue;
    rolled = state.meta.season;
    for (const p of state.players.values()) {
      p.rating = softReset(p.rating);
      p.boost = 5;
      p.streak = 0;
      p.lossStreak = 0;
      p.streakOpps = [];
      p.bounty = false;
      p.season = { number: state.meta.season, wins: 0, losses: 0, draws: 0, rated: 0 };
      state.dirty.players.add(p.address);
    }
  }
  return rolled;
}

export function isEligible(p: PlayerInput, opts: EngineOpts): boolean {
  return p.linked && p.e0 !== null && p.e0 >= opts.minRatedEquityUsd && (!opts.requireFills || (p.fills ?? 0) >= 1);
}

interface Work {
  input: PlayerInput;
  raw: number;
  result: Result;
  /** Place among rated entrants, 1 is best. */
  pos: number;
  beaten: string[];
  opponents: string[];
  preRating: number;
}

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;

export function applyMatch(state: GameState, m: MatchInput, opts: EngineOpts): MatchOutcome {
  const out: MatchOutcome = { matchId: m.id, players: [], belt: null, bountyPlaced: [], bountyCleared: [], clans: [], seasonRolled: null };
  const team = m.mode === 1;
  let ratedIn = m.players.filter((p) => isEligible(p, opts));
  const sideA = m.players.filter((p) => p.side === 1);
  const sideB = m.players.filter((p) => p.side === 2);
  const evenSides = team && sideA.length === sideB.length && sideA.length > 0;
  if (team) {
    const ok = evenSides && ratedIn.some((p) => p.side === 1) && ratedIn.some((p) => p.side === 2) && (m.draw || m.winningSide !== null);
    if (!ok) ratedIn = [];
  } else if (ratedIn.length < 2) {
    ratedIn = [];
  }

  if (ratedIn.length > 0) {
    if (state.meta.season1Start === null) {
      state.meta.season1Start = mondayOnOrBefore(m.ts);
      state.dirty.meta = true;
    }
    out.seasonRolled = rollSeason(state, m.ts);
  }

  const M = stakeMult(m.stake);
  const pre = new Map<string, { rating: number; k: number; bounty: boolean }>();
  for (const p of ratedIn) {
    const s = state.player(p.address);
    pre.set(p.address, { rating: s.rating, k: kFactor(s.rated, s.boost), bounty: s.bounty });
  }
  const work = new Map<string, Work>();
  const isDuel = !team && m.format === 'duel' && ratedIn.length === 2 && m.players.length === 2;

  if (!team && ratedIn.length > 0) {
    const order = [...ratedIn].sort((x, y) => {
      if (x.rank !== null && y.rank !== null && x.rank !== y.rank) return x.rank - y.rank;
      return y.pnlBps - x.pnlBps;
    });
    const n = order.length;
    const pos = new Map(order.map((p, i) => [p.address, i + 1]));
    const dead = n === 2 && order[0].pnlBps === order[1].pnlBps;
    let factor = 1;
    if (isDuel) {
      const recent = state.pair(order[0].address, order[1].address).times.filter((t) => t > m.ts - DAY).length;
      if (recent >= 3) factor = 0.25;
    }
    for (const p of order) {
      const me = pre.get(p.address)!;
      const myPos = pos.get(p.address)!;
      let sum = 0;
      const beaten: string[] = [];
      for (const o of order) {
        if (o.address === p.address) continue;
        const s = p.pnlBps === o.pnlBps ? 0.5 : myPos < pos.get(o.address)! ? 1 : 0;
        if (s === 1) beaten.push(o.address);
        sum += s - expected(me.rating, pre.get(o.address)!.rating);
      }
      const raw = applyRisk(((me.k * M) / (n - 1)) * sum, p.peakLev, p.liquidated) * factor;
      const result: Result = dead ? 'draw' : myPos === 1 ? 'win' : myPos > Math.ceil(n / 2) ? 'loss' : 'none';
      work.set(p.address, {
        input: p,
        raw,
        result,
        pos: myPos,
        beaten,
        opponents: order.filter((o) => o.address !== p.address).map((o) => o.address),
        preRating: me.rating,
      });
    }
  }

  if (team && ratedIn.length > 0) {
    const ratingOf = (side: number) => mean(ratedIn.filter((p) => p.side === side).map((p) => pre.get(p.address)!.rating));
    const ra = ratingOf(1);
    const rb = ratingOf(2);
    const sA = m.draw ? 0.5 : m.winningSide === 1 ? 1 : 0;
    for (const p of ratedIn) {
      const me = pre.get(p.address)!;
      const s = p.side === 1 ? sA : 1 - sA;
      const e = p.side === 1 ? expected(ra, rb) : expected(rb, ra);
      let raw = me.k * M * (s - e);
      if (raw > 0 && p.liquidated) raw = 0;
      work.set(p.address, { input: p, raw, result: s === 1 ? 'win' : s === 0 ? 'loss' : 'draw', pos: 0, beaten: [], opponents: [], preRating: me.rating });
    }
    const ca = state.clan(m.clanA);
    const cb = state.clan(m.clanB);
    const dA = roundDelta(CLAN_K * (sA - expected(ca.rating, cb.rating)));
    out.clans.push({ id: ca.id, delta: dA, before: ca.rating, after: ca.rating + dA });
    out.clans.push({ id: cb.id, delta: -dA, before: cb.rating, after: cb.rating - dA });
    ca.rating += dA;
    cb.rating -= dA;
    if (m.draw) {
      ca.draws += 1;
      cb.draws += 1;
    } else {
      (sA === 1 ? ca : cb).wins += 1;
      (sA === 1 ? cb : ca).losses += 1;
    }
  }

  // Head-to-head and the group belt are per match, so settle them before the per-player pass.
  const ownedNow = new Set<string>();
  if (isDuel) {
    const [x, y] = ratedIn;
    const pair = state.pair(x.address, y.address);
    const a = pair.a === x.address ? x : y;
    const b = pair.a === x.address ? y : x;
    const winner = work.get(a.address)!.result === 'win' ? a.address : work.get(b.address)!.result === 'win' ? b.address : null;
    pair.duels += 1;
    pair.marginBps += a.pnlBps - b.pnlBps;
    pair.times = [...pair.times, m.ts].slice(-8);
    if (winner === a.address) {
      pair.aWins += 1;
      pair.aLastWinTs = m.ts;
      pair.bLossRun += 1;
      pair.aLossRun = 0;
      if (pair.bLossRun >= 3) ownedNow.add(b.address);
    } else if (winner === b.address) {
      pair.bWins += 1;
      pair.bLastWinTs = m.ts;
      pair.aLossRun += 1;
      pair.bLossRun = 0;
      if (pair.aLossRun >= 3) ownedNow.add(a.address);
    } else {
      pair.draws += 1;
      pair.aLossRun = 0;
      pair.bLossRun = 0;
    }
    pair.last = [{ matchId: m.id, ts: m.ts, winner, aPnlBps: a.pnlBps, bPnlBps: b.pnlBps, stake: m.stake.toString() }, ...pair.last].slice(0, 10);
  }

  let beltDefender: string | null = null;
  if (!team && m.chatId !== null && ratedIn.length >= 2) {
    const belt = state.belts.get(m.chatId);
    const winner = [...work.values()].find((w) => w.result === 'win')?.input.address ?? null;
    const crown = (holder: string) => {
      state.belts.set(m.chatId!, { chatId: m.chatId!, holder, sinceTs: m.ts, defences: 0, history: belt ? belt.history : [] });
      state.dirty.belts.add(m.chatId!);
    };
    if (isDuel && m.stake >= BELT_MIN_STAKE && winner) {
      if (!belt) {
        crown(winner);
        out.belt = { chatId: m.chatId, kind: 'new', holder: winner, prev: null, defences: 0 };
      } else if (work.has(belt.holder)) {
        if (winner === belt.holder) {
          belt.defences += 1;
          beltDefender = winner;
          state.dirty.belts.add(m.chatId);
          out.belt = { chatId: m.chatId, kind: 'defence', holder: winner, prev: null, defences: belt.defences };
        } else {
          belt.history.push({ holder: belt.holder, sinceTs: belt.sinceTs, untilTs: m.ts, defences: belt.defences });
          const prev = belt.holder;
          crown(winner);
          out.belt = { chatId: m.chatId, kind: 'change', holder: winner, prev, defences: 0 };
        }
      }
    } else if (m.eventKind === 'fnf' && !belt && winner) {
      crown(winner);
      out.belt = { chatId: m.chatId, kind: 'new', holder: winner, prev: null, defences: 0 };
    }
  }

  const day = utcDay(m.ts);
  for (const p of m.players) {
    const w = work.get(p.address);
    if (!w) {
      // Exhibition: money settled on chain, nothing here moves. The one exception is the badge
      // for never trading, which by definition can only happen to an unrated result.
      const existing = state.players.get(p.address);
      const badges: string[] = [];
      if (p.linked && p.fills === 0) {
        const s = state.player(p.address);
        if (s.badges.shadowboxer === undefined) {
          s.badges.shadowboxer = m.ts;
          badges.push('shadowboxer');
        }
      }
      const rating = existing?.rating ?? START_RATING;
      out.players.push({ address: p.address, rated: false, delta: 0, before: rating, after: rating, xp: 0, badges, result: 'none', rank: p.rank, pnlBps: p.pnlBps, levelUp: false, revengeWin: false, beltDefence: false, bounty: null });
      continue;
    }

    const s = state.player(p.address);
    const delta = roundDelta(w.raw);
    const before = s.rating;
    s.rating = before + delta;
    s.rated += 1;
    s.season.rated += 1;
    if (s.boost > 0) s.boost -= 1;
    const win = w.result === 'win';
    const loss = w.result === 'loss';
    if (win) {
      s.wins += 1;
      s.season.wins += 1;
      s.lossStreak = 0;
    } else if (loss) {
      s.losses += 1;
      s.season.losses += 1;
      s.lossStreak += 1;
    } else if (w.result === 'draw') {
      s.draws += 1;
      s.season.draws += 1;
    }
    // Streaks are a duel and FFA thing. Clan wars leave them alone.
    if (!team) {
      if (win) {
        s.streak += 1;
        s.bestStreak = Math.max(s.bestStreak, s.streak);
        for (const o of w.beaten) if (!s.streakOpps.includes(o)) s.streakOpps.push(o);
        if (!s.bounty && s.streak >= 3 && s.streakOpps.length >= 3) {
          s.bounty = true;
          out.bountyPlaced.push(s.address);
        }
      } else if (loss) {
        s.streak = 0;
        s.streakOpps = [];
        if (s.bounty) {
          s.bounty = false;
          out.bountyCleared.push(s.address);
        }
      }
    }
    s.chinRun = !p.liquidated && p.pnlBps >= -2000 ? s.chinRun + 1 : 0;
    if (win && p.peakLev !== null && p.peakLev <= 5) s.techWins += 1;

    const duelWin = isDuel && win;
    const margin = isDuel ? Math.abs(p.pnlBps - m.players.find((o) => o.address !== p.address)!.pnlBps) : 0;
    const revengeWin = duelWin && m.revengeBy === p.address;
    const beltDefence = beltDefender === p.address;

    const earned: string[] = [];
    const award = (id: string, when: boolean) => {
      if (when && s.badges[id] === undefined) {
        s.badges[id] = m.ts;
        earned.push(id);
      }
    };
    award('first_blood', win);
    award('glass_jaw', p.liquidated);
    award('towel_thrown', p.pnlBps <= -5000);
    award('shadowboxer', p.fills === 0);
    award('least_worst', win && p.pnlBps < 0);
    award('knockout', duelWin && margin >= 2000);
    award('photo_finish', duelWin && margin < 25);
    award('rope_a_dope', duelWin && p.trailingAt75 === true);
    award('giant_killer', win && w.beaten.some((o) => pre.get(o)!.rating >= w.preRating + 200));
    award('hat_trick', s.streak >= 3);
    award('on_fire', s.streak >= 5);
    award('punching_bag', s.lossStreak >= 5);
    award('owned', ownedNow.has(p.address));
    award('paid_in_full', revengeWin);
    award('bounty_hunter', win && w.beaten.some((o) => pre.get(o)!.bounty));
    award('iron_chin', s.chinRun >= 10);
    award('technician', s.techWins >= 5);
    award('long_reign', beltDefence && (state.belts.get(m.chatId!)?.defences ?? 0) >= 5);
    if (team && (win || loss)) {
      const mates = m.players.filter((o) => o.side === p.side);
      const others = mates.filter((o) => o.address !== p.address);
      if (others.length > 0) {
        award('clan_carry', win && mates.every((o) => o.pnlBps <= p.pnlBps) && mean(others.map((o) => o.pnlBps)) < 0);
        award('dead_weight', loss && mates.every((o) => o.pnlBps >= p.pnlBps) && p.pnlBps < -1000);
      }
    }

    if (s.xpDay !== day) {
      s.xpDay = day;
      s.xpDayCount = 0;
    }
    let xp = 0;
    if (s.xpDayCount < XP.matchesPerDay) {
      xp += XP.played;
      if (s.xpDayCount === 0) xp += XP.firstOfDay;
      if (duelWin) xp += XP.duelWin;
      if (!team && !isDuel) xp += Math.min(XP.ffaCap, XP.ffaPerPlace * (ratedIn.length - w.pos));
      if (team && win) xp += XP.clanWin;
      if (win && w.beaten.some((o) => pre.get(o)!.rating > w.preRating)) xp += XP.upset;
      if (win && p.peakLev !== null && p.peakLev <= 10 && !p.liquidated) xp += XP.cleanWin;
      if (revengeWin) xp += XP.revenge;
      if (beltDefence) xp += XP.beltDefence;
      if (win && m.bountyPaidOn !== null) xp += XP.bountyWin;
      xp += XP.badge * earned.length;
      s.xpDayCount += 1;
    }
    const levelBefore = levelOf(s.xp);
    s.xp += xp;
    s.peakTier = Math.max(s.peakTier, tierIndex(s.rating, s.rated));

    out.players.push({
      address: p.address,
      rated: true,
      delta,
      before,
      after: s.rating,
      xp,
      badges: earned,
      result: w.result,
      rank: p.rank,
      pnlBps: p.pnlBps,
      levelUp: levelOf(s.xp) > levelBefore,
      revengeWin,
      beltDefence,
      bounty: out.bountyPlaced.includes(p.address) ? 'placed' : out.bountyCleared.includes(p.address) ? 'cleared' : null,
    });
  }
  return out;
}

// ------------------------------------------------------------------- views

export function holdsBelt(state: GameState, address: string): boolean {
  for (const b of state.belts.values()) if (b.holder === address) return true;
  return false;
}

export interface H2H {
  wins: number;
  losses: number;
  draws: number;
  duels: number;
  /** Cumulative margin from this player's side, in bps. */
  marginBps: number;
  lastLossTs: number;
}

/** Head-to-head of `me` against `opp`, from `me`'s side. */
export function h2hOf(state: GameState, me: string, opp: string): H2H {
  const p = state.pairs.get(pairKey(me, opp));
  if (!p) return { wins: 0, losses: 0, draws: 0, duels: 0, marginBps: 0, lastLossTs: 0 };
  const iAmA = p.a === me;
  return {
    wins: iAmA ? p.aWins : p.bWins,
    losses: iAmA ? p.bWins : p.aWins,
    draws: p.draws,
    duels: p.duels,
    marginBps: iAmA ? p.marginBps : -p.marginBps,
    lastLossTs: iAmA ? p.bLastWinTs : p.aLastWinTs,
  };
}

export function opponentsOf(state: GameState, me: string): string[] {
  const out: string[] = [];
  for (const p of state.pairs.values()) {
    if (p.a === me) out.push(p.b);
    else if (p.b === me) out.push(p.a);
  }
  return out;
}

/** The opponent with the most duel wins over `me`: at least 3, more than `me` has back, latest win breaks ties. */
export function nemesisOf(state: GameState, me: string): string | null {
  let best: { opp: string; losses: number; ts: number } | null = null;
  for (const opp of opponentsOf(state, me)) {
    const h = h2hOf(state, me, opp);
    if (h.losses < 3 || h.losses - h.wins <= 0) continue;
    if (!best || h.losses > best.losses || (h.losses === best.losses && h.lastLossTs > best.ts)) {
      best = { opp, losses: h.losses, ts: h.lastLossTs };
    }
  }
  return best?.opp ?? null;
}

export const isRivalry = (duels: number): boolean => duels >= 5;
