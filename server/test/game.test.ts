// The game engine, rule by rule. Expected numbers are worked out by hand in the comments.
import { describe, expect, it } from 'vitest';
import { GameState, applyMatch, h2hOf, holdsBelt, nemesisOf, rollSeason, type EngineOpts, type MatchInput, type PlayerInput } from '../src/game/engine.js';
import {
  BADGES,
  SEASON_SEC,
  USDC,
  bountyPrice,
  eventBonus,
  expected,
  kFactor,
  levelOf,
  mondayOnOrBefore,
  nextEventStart,
  riskFactor,
  roundDelta,
  seasonAt,
  softReset,
  stakeMult,
  tierOf,
  xpForLevel,
} from '../src/game/rules.js';

const OPTS: EngineOpts = { minRatedEquityUsd: 100, requireFills: false };
const T0 = 1_000_000; // Monday 1970-01-12 13:46:40 UTC
const DAY = 86_400;
let nextId = 1;

const pl = (address: string, o: Partial<PlayerInput> = {}): PlayerInput => ({
  address,
  side: 1,
  rank: null,
  pnlBps: 0,
  e0: 1000,
  linked: true,
  fills: null,
  peakLev: null,
  liquidated: false,
  trailingAt75: null,
  ...o,
});

const base = (o: Partial<MatchInput>): MatchInput => ({
  id: nextId++,
  ts: T0,
  format: 'duel',
  mode: 0,
  stake: 25n * USDC,
  chatId: null,
  eventKind: null,
  draw: false,
  winningSide: null,
  clanA: 0,
  clanB: 0,
  revengeBy: null,
  bountyPaidOn: null,
  players: [],
  ...o,
});

interface DuelOpts extends Partial<MatchInput> {
  wPnl?: number;
  lPnl?: number;
  w?: Partial<PlayerInput>;
  l?: Partial<PlayerInput>;
  opts?: EngineOpts;
}

/** `winner` beats `loser` in a duel. Returns [winner outcome, loser outcome, whole outcome]. */
function duel(s: GameState, winner: string, loser: string, o: DuelOpts = {}) {
  const { wPnl = 500, lPnl = -500, w, l, opts, ...rest } = o;
  const out = applyMatch(
    s,
    base({ ...rest, players: [pl(winner, { rank: 1, pnlBps: wPnl, ...w }), pl(loser, { rank: 2, pnlBps: lPnl, ...l })] }),
    opts ?? OPTS,
  );
  return [out.players[0], out.players[1], out] as const;
}

const deltas = (r: ReturnType<typeof duel>) => [r[0].delta, r[1].delta];

function ffa(s: GameState, ranked: string[], o: Partial<MatchInput> = {}, per: Record<string, Partial<PlayerInput>> = {}) {
  return applyMatch(
    s,
    base({ format: 'room', stake: 10n * USDC, ...o, players: ranked.map((a, i) => pl(a, { rank: i + 1, pnlBps: 1000 - i * 300, ...per[a] })) }),
    OPTS,
  );
}

function war(s: GameState, a: [string, number][], b: [string, number][], o: Partial<MatchInput> = {}, per: Record<string, Partial<PlayerInput>> = {}) {
  return applyMatch(
    s,
    base({
      format: 'clanwar',
      mode: 1,
      clanA: 1,
      clanB: 2,
      winningSide: 1,
      ...o,
      players: [...a.map(([x, pnl]) => pl(x, { side: 1, pnlBps: pnl, ...per[x] })), ...b.map(([x, pnl]) => pl(x, { side: 2, pnlBps: pnl, ...per[x] }))],
    }),
    OPTS,
  );
}

const rate = (s: GameState, a: string, rating: number, rated = 0) => {
  const p = s.player(a);
  p.rating = rating;
  p.rated = rated;
};

describe('rules', () => {
  it('expectation, K, stake multiplier, risk factor', () => {
    expect(expected(1000, 1000)).toBe(0.5);
    expect(expected(1200, 1000)).toBeCloseTo(0.759747, 6); // 1 / (1 + 10^-0.5)
    expect(expected(1000, 1200)).toBeCloseTo(0.240253, 6);
    expect([kFactor(0, 0), kFactor(9, 0), kFactor(10, 0), kFactor(50, 3), kFactor(50, 0)]).toEqual([40, 40, 24, 40, 24]);
    expect([stakeMult(4_990_000n), stakeMult(5n * USDC), stakeMult(49_990_000n), stakeMult(50n * USDC)]).toEqual([0.5, 1, 1, 1.25]);
    expect([riskFactor(null), riskFactor(10), riskFactor(10.01), riskFactor(20), riskFactor(20.5)]).toEqual([1, 1, 0.75, 0.75, 0.5]);
    expect([roundDelta(7.5), roundDelta(-7.5), roundDelta(9.61), roundDelta(-9.61)]).toEqual([8, -8, 10, -10]);
    expect([softReset(1200), softReset(900), softReset(1001), softReset(1000)]).toEqual([1100, 950, 1001, 1000]);
  });

  it('tiers start after 5 rated matches', () => {
    expect(tierOf(1700, 4)).toBe('Unranked');
    const at = (r: number) => tierOf(r, 5);
    expect([at(899), at(900), at(1000), at(1099), at(1100), at(1200), at(1300), at(1400), at(1549), at(1550)]).toEqual([
      'Greenhorn', 'Drifter', 'Ranch Hand', 'Ranch Hand', 'Deputy', 'Gunslinger', 'Sharpshooter', 'Marshal', 'Marshal', 'Legend',
    ]);
  });

  it('level = floor((1 + sqrt(1 + 0.08 xp)) / 2)', () => {
    expect([0, 99, 100, 299, 300, 599, 600, 4500].map(levelOf)).toEqual([1, 1, 2, 2, 3, 3, 4, 10]);
    expect([1, 2, 3, 4].map(xpForLevel)).toEqual([0, 100, 300, 600]);
  });

  it('seasons are 4 weeks from a Monday 00:00 UTC', () => {
    expect(mondayOnOrBefore(T0)).toBe(950_400); // 11 days after the epoch
    expect(mondayOnOrBefore(950_400)).toBe(950_400);
    expect(mondayOnOrBefore(950_399)).toBe(950_400 - 7 * DAY);
    expect(seasonAt(950_400, T0)).toEqual({ number: 1, startTs: 950_400, endTs: 950_400 + SEASON_SEC });
    expect(seasonAt(950_400, 950_400 + SEASON_SEC).number).toBe(2);
    expect(seasonAt(950_400, 950_400 + 3 * SEASON_SEC - 1).number).toBe(3);
  });

  it('bounty price: min(0.5% + 0.25% per extra win, 2%, 50 USDC)', () => {
    const v = 1000n * USDC;
    expect(bountyPrice(v, 2)).toBe(0n);
    expect(bountyPrice(v, 3)).toBe(5n * USDC); // 0.5%
    expect(bountyPrice(v, 5)).toBe(10n * USDC); // 0.5% + 2 * 0.25%
    expect(bountyPrice(v, 9)).toBe(20n * USDC); // 2% cap
    expect(bountyPrice(v, 30)).toBe(20n * USDC);
    expect(bountyPrice(100_000n * USDC, 3)).toBe(50n * USDC); // 50 USDC cap
    expect(bountyPrice(0n, 5)).toBe(0n);
  });

  it('event bonuses and the schedule', () => {
    const v = 20_000n * USDC;
    expect(eventBonus('sparring', v)).toBe(25n * USDC); // 0.25% = 50, capped at 25
    expect(eventBonus('sparring', 1000n * USDC)).toBe(2_500_000n);
    expect(eventBonus('fnf', v)).toBe(300n * USDC); // 3% = 600, capped at 300
    expect(eventBonus('clansunday', 1000n * USDC)).toBe(20n * USDC);
    expect(eventBonus('finale', 1000n * USDC)).toBe(100n * USDC);
    expect(eventBonus('finale', 100_000n * USDC)).toBe(2000n * USDC);
    const mon = 950_400;
    expect(nextEventStart('sparring', T0)).toBe(mon + 18 * 3600);
    expect(nextEventStart('sparring', mon + 18 * 3600)).toBe(mon + DAY + 18 * 3600);
    expect(nextEventStart('fnf', T0)).toBe(mon + 4 * DAY + 20 * 3600);
    expect(nextEventStart('clansunday', T0)).toBe(mon + 6 * DAY + 16 * 3600);
    expect(nextEventStart('clansunday', mon + 6 * DAY + 16 * 3600)).toBe(mon + 13 * DAY + 16 * 3600);
  });

  it('there are 20 badges, each with a name and a one line description', () => {
    expect(BADGES.length).toBe(20);
    expect(new Set(BADGES.map((b) => b.id)).size).toBe(20);
    for (const b of BADGES) {
      expect(b.name.length).toBeGreaterThan(2);
      expect(b.desc.length).toBeGreaterThan(10);
      expect(b.desc).not.toMatch(/—|–|\n/);
    }
  });
});

describe('duel Elo', () => {
  it('two fresh players, stake 25: K 40, M 1, E 0.5 gives +20 and -20', () => {
    const s = new GameState();
    const [w, l] = duel(s, 'a', 'b');
    expect(w).toMatchObject({ rated: true, delta: 20, before: 1000, after: 1020, result: 'win' });
    expect(l).toMatchObject({ rated: true, delta: -20, before: 1000, after: 980, result: 'loss' });
    expect(s.players.get('a')).toMatchObject({ rating: 1020, rated: 1, wins: 1, losses: 0, streak: 1 });
    expect(s.players.get('b')).toMatchObject({ rating: 980, rated: 1, wins: 0, losses: 1, streak: 0, lossStreak: 1 });
  });

  it('stake multiplier: 2 USDC halves it, 50 USDC adds a quarter', () => {
    expect(deltas(duel(new GameState(), 'a', 'b', { stake: 2n * USDC }))).toEqual([10, -10]); // 40 * 0.5 * 0.5
    expect(deltas(duel(new GameState(), 'a', 'b', { stake: 50n * USDC }))).toEqual([25, -25]); // 40 * 1.25 * 0.5
  });

  it('favourite and underdog: 1200 vs 1000', () => {
    // E(1200 over 1000) = 0.759747. Favourite wins: 40 * 0.240253 = 9.61 -> 10.
    let s = new GameState();
    rate(s, 'a', 1200);
    expect(deltas(duel(s, 'a', 'b'))).toEqual([10, -10]);
    // Underdog wins: 40 * 0.759747 = 30.39 -> 30.
    s = new GameState();
    rate(s, 'a', 1200);
    expect(deltas(duel(s, 'b', 'a'))).toEqual([30, -30]);
  });

  it('K drops to 24 after 10 rated matches, per player', () => {
    const s = new GameState();
    rate(s, 'a', 1000, 10);
    expect(deltas(duel(s, 'a', 'b'))).toEqual([12, -20]); // 24 * 0.5 and 40 * 0.5
  });

  it('equal pnlBps is a draw: S = 0.5', () => {
    const s = new GameState();
    rate(s, 'a', 1200);
    const [x, y] = duel(s, 'a', 'b', { wPnl: 100, lPnl: 100 });
    // a: 40 * (0.5 - 0.759747) = -10.39 -> -10. b: +10.39 -> +10.
    expect([x.delta, y.delta, x.result, y.result]).toEqual([-10, 10, 'draw', 'draw']);
    expect(s.players.get('a')).toMatchObject({ draws: 1, wins: 0, losses: 0 });
  });

  it('risk factor scales gains only', () => {
    expect(deltas(duel(new GameState(), 'a', 'b', { w: { peakLev: 15 } }))).toEqual([15, -20]); // 20 * 0.75
    expect(duel(new GameState(), 'a', 'b', { w: { peakLev: 25 } })[0].delta).toBe(10); // 20 * 0.5
    expect(duel(new GameState(), 'a', 'b', { w: { peakLev: 10 } })[0].delta).toBe(20);
    expect(duel(new GameState(), 'a', 'b', { l: { peakLev: 50 } })[1].delta).toBe(-20); // losses are never reduced
  });

  it('a liquidation zeroes the gain and leaves the loss alone', () => {
    expect(deltas(duel(new GameState(), 'a', 'b', { w: { liquidated: true } }))).toEqual([0, -20]);
    expect(duel(new GameState(), 'a', 'b', { l: { liquidated: true } })[1].delta).toBe(-20);
  });

  it('the same pair: rated duels after the 3rd in 24 h count x0.25', () => {
    const s = new GameState();
    for (let i = 0; i < 3; i++) duel(s, 'a', 'b', { ts: T0 + i * 600 });
    rate(s, 'a', 1000, 3);
    rate(s, 'b', 1000, 3);
    expect(deltas(duel(s, 'a', 'b', { ts: T0 + 3000 }))).toEqual([5, -5]); // 20 * 0.25
    rate(s, 'a', 1000, 4);
    rate(s, 'b', 1000, 4);
    // A day after the first three, only one duel is left in the window.
    expect(duel(s, 'a', 'b', { ts: T0 + DAY + 1300 })[0].delta).toBe(20);
  });
});

describe('rated vs exhibition', () => {
  it('unlinked, under the equity floor or no snapshot makes the match exhibition', () => {
    for (const bad of [{ linked: false }, { e0: 99.99 }, { e0: null }]) {
      const s = new GameState();
      const [w, l] = duel(s, 'a', 'b', { l: bad });
      // A duel needs two rated players, so nothing moves for either.
      expect([w.rated, l.rated, w.delta, l.delta, w.xp, l.xp]).toEqual([false, false, 0, 0, 0, 0]);
      expect(s.players.size).toBe(0);
      expect(s.pairs.size).toBe(0);
      expect(s.meta.season1Start).toBeNull();
    }
    expect(duel(new GameState(), 'a', 'b', { l: { e0: 100 } })[0].rated).toBe(true);
  });

  it('needs at least one fill unless MOCK_HL skips the rule', () => {
    const real: EngineOpts = { minRatedEquityUsd: 100, requireFills: true };
    expect(duel(new GameState(), 'a', 'b', { opts: real, w: { fills: 3 }, l: { fills: 0 } })[0].rated).toBe(false);
    expect(duel(new GameState(), 'a', 'b', { opts: real, w: { fills: 3 }, l: { fills: null } })[0].rated).toBe(false);
    expect(duel(new GameState(), 'a', 'b', { opts: real, w: { fills: 3 }, l: { fills: 1 } })[0].rated).toBe(true);
    expect(duel(new GameState(), 'a', 'b')[0].rated).toBe(true);
  });

  it('an exhibition entrant in a room is left out of N', () => {
    const s = new GameState();
    const out = ffa(s, ['a', 'b', 'c'], {}, { b: { linked: false } });
    // Rated: a and c only, so it is a 1v1 for rating: +20 and -20.
    expect(out.players.map((p) => [p.address, p.rated, p.delta])).toEqual([['a', true, 20], ['b', false, 0], ['c', true, -20]]);
  });
});

describe('FFA Elo', () => {
  it('4 fresh players: K M / (N-1) * sum(S - E)', () => {
    const s = new GameState();
    const out = ffa(s, ['a', 'b', 'c', 'd']);
    // 40/3 * (3 - 1.5) = 20, 40/3 * (2 - 1.5) = 6.67 -> 7, then -7 and -20.
    expect(out.players.map((p) => p.delta)).toEqual([20, 7, -7, -20]);
    expect(out.players.map((p) => p.result)).toEqual(['win', 'none', 'loss', 'loss']);
    expect(s.players.get('a')).toMatchObject({ streak: 1, wins: 1 });
    expect(s.players.get('b')).toMatchObject({ streak: 0, wins: 0, losses: 0 });
    expect(s.players.get('d')).toMatchObject({ losses: 1, lossStreak: 1 });
  });

  it('risk factor and mixed ratings', () => {
    const s = new GameState();
    rate(s, 'a', 1200);
    // a beats b and c (both 1000): 40/2 * 2 * (1 - 0.759747) = 9.61, at 25x leverage x0.5 = 4.8 -> 5.
    const out = ffa(s, ['a', 'b', 'c'], {}, { a: { peakLev: 25 } });
    expect(out.players[0].delta).toBe(5);
    // b: 40/2 * ((0 - 0.240253) + (1 - 0.5)) = 5.19 -> 5. c: 40/2 * (-0.240253 - 0.5) = -14.8 -> -15.
    expect(out.players.slice(1).map((p) => p.delta)).toEqual([5, -15]);
  });

  it('a top-half finish keeps a streak, a bottom-half finish ends it', () => {
    const s = new GameState();
    duel(s, 'a', 'x');
    ffa(s, ['p', 'a', 'q', 'r']);
    expect(s.players.get('a')!.streak).toBe(1);
    ffa(s, ['p', 'q', 'a', 'r']);
    expect(s.players.get('a')!.streak).toBe(0);
  });
});

describe('clan war', () => {
  it('2v2, all fresh: each member moves by K M (S - E_team), clans by 32 (S - E)', () => {
    const s = new GameState();
    const out = war(s, [['a', 300], ['b', 100]], [['c', -100], ['d', -200]]);
    expect(out.players.map((p) => p.delta)).toEqual([20, 20, -20, -20]);
    expect(out.clans).toEqual([
      { id: 1, delta: 16, before: 1000, after: 1016 },
      { id: 2, delta: -16, before: 1000, after: 984 },
    ]);
    expect(s.clans.get(1)).toMatchObject({ rating: 1016, wins: 1, losses: 0 });
    expect(s.clans.get(2)).toMatchObject({ rating: 984, wins: 0, losses: 1 });
    // Clan wars never touch a streak.
    expect(s.players.get('a')).toMatchObject({ wins: 1, streak: 0 });
  });

  it('team rating is the mean of the side', () => {
    const s = new GameState();
    rate(s, 'a', 1200);
    // Side A mean 1100 vs 1000: E = 1 / (1 + 10^-0.25) = 0.640065. Winners +40 * 0.359935 = 14.4 -> 14.
    const out = war(s, [['a', 300], ['b', 100]], [['c', -100], ['d', -200]]);
    expect(out.players.map((p) => p.delta)).toEqual([14, 14, -14, -14]);
    // Upset the other way: winners on side B get 40 * 0.640065 = 25.6 -> 26.
    const s2 = new GameState();
    rate(s2, 'a', 1200);
    expect(war(s2, [['a', 0], ['b', 0]], [['c', 100], ['d', 200]], { winningSide: 2 }).players.map((p) => p.delta)).toEqual([-26, -26, 26, 26]);
  });

  it('a draw is S = 0.5 and unequal sides are unrated', () => {
    const s = new GameState();
    const d = war(s, [['a', 10]], [['c', 10]], { draw: true, winningSide: null });
    expect(d.players.map((p) => [p.delta, p.result])).toEqual([[0, 'draw'], [0, 'draw']]);
    expect(s.clans.get(1)).toMatchObject({ rating: 1000, draws: 1 });
    const u = war(new GameState(), [['a', 300], ['b', 100]], [['c', -100]]);
    expect(u.players.every((p) => !p.rated && p.delta === 0)).toBe(true);
    expect(u.clans).toEqual([]);
  });

  it('a liquidated winner gains nothing', () => {
    const out = war(new GameState(), [['a', 300], ['b', 100]], [['c', -100], ['d', -200]], {}, { a: { liquidated: true } });
    expect(out.players.map((p) => p.delta)).toEqual([0, 20, -20, -20]);
  });
});

describe('seasons', () => {
  it('season 1 starts the Monday on or before the first rated match', () => {
    const s = new GameState();
    duel(s, 'a', 'b', { ts: T0 });
    expect(s.meta).toEqual({ season1Start: 950_400, season: 1 });
    expect(s.players.get('a')!.season).toEqual({ number: 1, wins: 1, losses: 0, draws: 0, rated: 1 });
  });

  it('rollover pulls ratings halfway to 1000, clears streaks and bounties, keeps the rest', () => {
    const s = new GameState();
    duel(s, 'a', 'b', { ts: T0 });
    const a = s.player('a');
    Object.assign(a, { rating: 1200, rated: 30, streak: 4, bounty: true, streakOpps: ['b', 'c', 'd'], xp: 900 });
    s.player('b').rating = 900;
    const end = 950_400 + SEASON_SEC;
    expect(rollSeason(s, end - 1)).toBeNull();
    expect(rollSeason(s, end)).toBe(2);
    expect(s.players.get('a')).toMatchObject({ rating: 1100, boost: 5, streak: 0, bounty: false, streakOpps: [], xp: 900, wins: 1, rated: 30 });
    expect(s.players.get('a')!.badges.first_blood).toBe(T0);
    expect(s.players.get('a')!.season).toEqual({ number: 2, wins: 0, losses: 0, draws: 0, rated: 0 });
    expect(s.players.get('b')!.rating).toBe(950);
    expect(h2hOf(s, 'a', 'b')).toMatchObject({ wins: 1, losses: 0 });
    // K is 40 again for the next 5 matches: 40 * (1 - E(1100 over 1000)) = 40 * 0.359935 = 14.4 -> 14.
    for (let i = 0; i < 5; i++) {
      s.player('a').rating = 1100;
      expect(duel(s, 'a', 'c' + i, { ts: end + 10 + i })[0].delta).toBe(14);
    }
    // Then 24 * 0.359935 = 8.6 -> 9.
    s.player('a').rating = 1100;
    expect(duel(s, 'a', 'z', { ts: end + 100 })[0].delta).toBe(9);
  });

  it('applying a match in a later season rolls first, and two boundaries reset twice', () => {
    const s = new GameState();
    duel(s, 'a', 'b', { ts: T0 });
    s.player('a').rating = 1400;
    const out = duel(s, 'c', 'd', { ts: 950_400 + 2 * SEASON_SEC + 5 })[2];
    expect(out.seasonRolled).toBe(3);
    expect(s.players.get('a')!.rating).toBe(1100); // 1400 -> 1200 -> 1100
    expect(s.meta.season).toBe(3);
  });
});

describe('xp and level', () => {
  it('duel win: played 20 + first of the day 15 + win 30 + first_blood 25', () => {
    const s = new GameState();
    const [w, l] = duel(s, 'a', 'b');
    expect(w.xp).toBe(90);
    expect(l.xp).toBe(35); // played + first of the day
    const [w2, l2] = duel(s, 'a', 'b', { ts: T0 + 60 });
    expect([w2.xp, l2.xp]).toEqual([50, 20]);
  });

  it('clean win, upset, revenge and bounty match bonuses', () => {
    const s = new GameState();
    duel(s, 'a', 'b', { ts: T0 + 1 });
    duel(s, 'b', 'a', { ts: T0 + 2 });
    // a: 1000 -> 1020 -> 998 (40 * 0.557 = 22.3). b: 980 -> 1002. b is the higher rated one now.
    expect([s.players.get('a')!.rating, s.players.get('b')!.rating]).toEqual([998, 1002]);
    const [w] = duel(s, 'a', 'b', { ts: T0 + 3, w: { peakLev: 3 }, revengeBy: 'a', bountyPaidOn: 'b' });
    // 20 played + 30 win + 20 upset + 15 clean + 25 revenge + 50 bounty + 25 for paid_in_full = 185
    expect(w.badges).toEqual(['paid_in_full']);
    expect(w.xp).toBe(185);
    expect(w.revengeWin).toBe(true);
  });

  it('FFA pays 10 per place beaten, capped at 60', () => {
    const s = new GameState();
    const out = ffa(s, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']);
    // Winner of 9: 20 + 15 + min(60, 80) + first_blood 25 = 120. Second: 20 + 15 + min(60, 70) = 95.
    // Fourth: 20 + 15 + 50 = 85. Last: 35.
    expect([out.players[0].xp, out.players[1].xp, out.players[3].xp, out.players[8].xp]).toEqual([120, 95, 85, 35]);
  });

  it('clan war win is worth 25', () => {
    const out = war(new GameState(), [['a', 300], ['b', 100]], [['c', -100], ['d', -200]]);
    expect(out.players.map((p) => p.xp)).toEqual([85, 85, 35, 35]); // 20 + 15 + 25 + first_blood 25
  });

  it('caps at 10 XP-earning matches per UTC day', () => {
    const s = new GameState();
    const day0 = 950_400;
    let last = 0;
    for (let i = 0; i < 10; i++) last = duel(s, 'a', 'b' + i, { ts: day0 + i })[0].xp;
    expect(last).toBeGreaterThan(0);
    const before = s.players.get('a')!.xp;
    const [w] = duel(s, 'a', 'zz', { ts: day0 + 50 });
    expect(w.xp).toBe(0);
    expect(w.delta).toBeGreaterThan(0); // rating still moves
    expect(s.players.get('a')!.xp).toBe(before);
    // Midnight UTC opens a new day.
    expect(duel(s, 'a', 'yy', { ts: day0 + DAY })[0].xp).toBeGreaterThan(0);
  });

  it('flags a level up', () => {
    const s = new GameState();
    expect(duel(s, 'a', 'b')[0].levelUp).toBe(false); // 90 xp
    expect(duel(s, 'a', 'b', { ts: T0 + 5 })[0].levelUp).toBe(true); // 140 xp, level 2 at 100
    expect(levelOf(s.players.get('a')!.xp)).toBe(2);
  });
});

describe('streaks, head-to-head, nemesis, rivalry', () => {
  it('counts duel wins, resets on a loss, remembers the best', () => {
    const s = new GameState();
    duel(s, 'a', 'b');
    duel(s, 'a', 'c');
    duel(s, 'a', 'd');
    expect(s.players.get('a')).toMatchObject({ streak: 3, bestStreak: 3 });
    duel(s, 'b', 'a');
    expect(s.players.get('a')).toMatchObject({ streak: 0, bestStreak: 3, lossStreak: 1 });
  });

  it('head-to-head keeps W-L and the cumulative margin from each side', () => {
    const s = new GameState();
    duel(s, 'b', 'a', { wPnl: 300, lPnl: -200 });
    duel(s, 'a', 'b', { wPnl: 100, lPnl: 50, ts: T0 + 1 });
    expect(h2hOf(s, 'a', 'b')).toMatchObject({ wins: 1, losses: 1, duels: 2, marginBps: -450 }); // -500 then +50
    expect(h2hOf(s, 'b', 'a')).toMatchObject({ wins: 1, losses: 1, marginBps: 450 });
    expect(h2hOf(s, 'a', 'nobody')).toMatchObject({ wins: 0, losses: 0, duels: 0 });
    expect(s.pairs.get('a:b')!.last.map((d) => d.winner)).toEqual(['a', 'b']);
  });

  it('nemesis: most wins over you, at least 3, ahead of you, latest win breaks ties', () => {
    const s = new GameState();
    duel(s, 'b', 'a', { ts: T0 });
    duel(s, 'b', 'a', { ts: T0 + DAY * 2 });
    expect(nemesisOf(s, 'a')).toBeNull(); // only 2
    duel(s, 'b', 'a', { ts: T0 + DAY * 4 });
    expect(nemesisOf(s, 'a')).toBe('b');
    expect(nemesisOf(s, 'b')).toBeNull();
    for (let i = 0; i < 3; i++) duel(s, 'c', 'a', { ts: T0 + DAY * (6 + i) });
    expect(nemesisOf(s, 'a')).toBe('c'); // 3 each, c won most recently
    for (let i = 0; i < 3; i++) duel(s, 'a', 'c', { ts: T0 + DAY * (10 + i) });
    expect(nemesisOf(s, 'a')).toBe('b'); // 3-3 with c is not a positive differential
  });

  it('a pair is a rivalry at 5 duels', () => {
    const s = new GameState();
    for (let i = 0; i < 4; i++) duel(s, i % 2 ? 'a' : 'b', i % 2 ? 'b' : 'a', { ts: T0 + DAY * i });
    expect(h2hOf(s, 'a', 'b').duels).toBe(4);
    duel(s, 'a', 'b', { ts: T0 + DAY * 5 });
    expect(h2hOf(s, 'a', 'b').duels).toBe(5);
  });
});

describe('bounty state', () => {
  it('goes on a player at streak 3 over 3 distinct opponents, and comes off with a loss', () => {
    const s = new GameState();
    duel(s, 'a', 'b');
    duel(s, 'a', 'c');
    const out = duel(s, 'a', 'd')[2];
    expect(out.bountyPlaced).toEqual(['a']);
    expect(s.players.get('a')!.bounty).toBe(true);
    const lost = duel(s, 'e', 'a')[2];
    expect(lost.bountyCleared).toEqual(['a']);
    expect(lost.players[0].badges).toContain('bounty_hunter');
    expect(s.players.get('a')!.bounty).toBe(false);
  });

  it('three wins over the same opponent do not make a bounty', () => {
    const s = new GameState();
    for (let i = 0; i < 4; i++) duel(s, 'a', 'b', { ts: T0 + DAY * i });
    expect(s.players.get('a')).toMatchObject({ streak: 4, bounty: false });
    duel(s, 'a', 'c', { ts: T0 + DAY * 5 });
    expect(s.players.get('a')!.bounty).toBe(false);
    expect(duel(s, 'a', 'd', { ts: T0 + DAY * 6 })[2].bountyPlaced).toEqual(['a']);
  });
});

describe('belts', () => {
  const chat = { chatId: -500, stake: 10n * USDC };

  it('first rated duel at 10 USDC or more crowns the first holder', () => {
    const s = new GameState();
    expect(duel(s, 'a', 'b', { chatId: -500, stake: 9_990_000n })[2].belt).toBeNull();
    expect(duel(s, 'a', 'b', { stake: 10n * USDC })[2].belt).toBeNull(); // no group
    const out = duel(s, 'a', 'b', chat)[2];
    expect(out.belt).toEqual({ chatId: -500, kind: 'new', holder: 'a', prev: null, defences: 0 });
    expect(holdsBelt(s, 'a')).toBe(true);
    expect(holdsBelt(s, 'b')).toBe(false);
  });

  it('defences count, a loss moves the belt, other groups and other fights do not matter', () => {
    const s = new GameState();
    duel(s, 'a', 'b', { ...chat, ts: T0 });
    const d = duel(s, 'a', 'c', { ...chat, ts: T0 + DAY });
    expect(d[2].belt).toMatchObject({ kind: 'defence', holder: 'a', defences: 1 });
    expect(d[0].beltDefence).toBe(true);
    duel(s, 'c', 'd', { ...chat, ts: T0 + DAY + 1 }); // holder not in the ring
    duel(s, 'b', 'a', { chatId: -900, stake: 10n * USDC, ts: T0 + DAY + 2 }); // another group gets its own belt
    duel(s, 'b', 'a', { chatId: -500, stake: 5n * USDC, ts: T0 + DAY + 3 }); // under the stake floor
    expect(s.belts.get(-500)).toMatchObject({ holder: 'a', defences: 1 });
    expect(s.belts.get(-900)).toMatchObject({ holder: 'b', defences: 0 });
    const change = duel(s, 'b', 'a', { ...chat, ts: T0 + DAY * 2 })[2];
    expect(change.belt).toEqual({ chatId: -500, kind: 'change', holder: 'b', prev: 'a', defences: 0 });
    expect(s.belts.get(-500)).toMatchObject({ holder: 'b', sinceTs: T0 + DAY * 2, defences: 0, history: [{ holder: 'a', sinceTs: T0, untilTs: T0 + DAY * 2, defences: 1 }] });
  });

  it('a draw keeps the belt without counting a defence', () => {
    const s = new GameState();
    duel(s, 'a', 'b', chat);
    expect(duel(s, 'a', 'b', { ...chat, wPnl: 0, lPnl: 0, ts: T0 + DAY })[2].belt).toBeNull();
    expect(s.belts.get(-500)).toMatchObject({ holder: 'a', defences: 0 });
  });

  it('the first Friday Night Fights crowns a holder when the group has no belt yet', () => {
    const s = new GameState();
    const out = ffa(s, ['a', 'b', 'c', 'd'], { chatId: -500, eventKind: 'fnf', format: 'tournament' });
    expect(out.belt).toMatchObject({ kind: 'new', holder: 'a' });
    const again = ffa(s, ['b', 'a', 'c', 'd'], { chatId: -500, eventKind: 'fnf', format: 'tournament', ts: T0 + 7 * DAY });
    expect(again.belt).toBeNull();
    expect(s.belts.get(-500)!.holder).toBe('a');
  });

  it('a belt defence is worth 40 XP', () => {
    const s = new GameState();
    duel(s, 'a', 'b', { ...chat, ts: T0 });
    const plain = duel(s, 'a', 'c', { ts: T0 + DAY })[0].xp; // 20 + 15 + 30
    duel(s, 'z', 'a', { ts: T0 + DAY + 10 }); // break the streak so no streak badge lands below
    const defence = duel(s, 'a', 'c', { ...chat, ts: T0 + 2 * DAY })[0].xp;
    expect([plain, defence]).toEqual([65, 105]);
  });
});

describe('badges', () => {
  const has = (s: GameState, a: string) => Object.keys(s.players.get(a)?.badges ?? {}).sort();

  it('first_blood: first rated win, once', () => {
    const s = new GameState();
    expect(duel(s, 'a', 'b')[0].badges).toEqual(['first_blood']);
    expect(duel(s, 'a', 'b', { ts: T0 + 1 })[0].badges).toEqual([]);
    expect(has(s, 'b')).toEqual([]);
  });

  it('glass_jaw: liquidated during a match', () => {
    expect(duel(new GameState(), 'a', 'b', { l: { liquidated: true } })[1].badges).toEqual(['glass_jaw']);
  });

  it('towel_thrown: finish at -5000 bps or worse', () => {
    expect(duel(new GameState(), 'a', 'b', { lPnl: -5000 })[1].badges).toEqual(['towel_thrown']);
    expect(duel(new GameState(), 'a', 'b', { lPnl: -4999 })[1].badges).toEqual([]);
  });

  it('shadowboxer: zero fills, even though that result can never be rated on a real run', () => {
    const real: EngineOpts = { minRatedEquityUsd: 100, requireFills: true };
    const s = new GameState();
    const [w, l] = duel(s, 'a', 'b', { opts: real, w: { fills: 4 }, l: { fills: 0 } });
    expect([w.rated, l.rated, l.xp]).toEqual([false, false, 0]);
    expect(l.badges).toEqual(['shadowboxer']);
    expect(has(s, 'b')).toEqual(['shadowboxer']);
    expect(duel(new GameState(), 'a', 'b', { opts: real, w: { fills: 4 }, l: { fills: null } })[1].badges).toEqual([]);
    expect(duel(new GameState(), 'a', 'b', { opts: real, w: { fills: 4 }, l: { fills: 0, linked: false } })[1].badges).toEqual([]);
  });

  it('least_worst: win with negative pnl', () => {
    expect(duel(new GameState(), 'a', 'b', { wPnl: -10, lPnl: -300 })[0].badges).toContain('least_worst');
    expect(duel(new GameState(), 'a', 'b', { wPnl: 0, lPnl: -300 })[0].badges).not.toContain('least_worst');
  });

  it('knockout: duel win by 2000 bps or more. photo_finish: by under 25', () => {
    expect(duel(new GameState(), 'a', 'b', { wPnl: 1500, lPnl: -500 })[0].badges).toContain('knockout');
    expect(duel(new GameState(), 'a', 'b', { wPnl: 1499, lPnl: -500 })[0].badges).not.toContain('knockout');
    expect(duel(new GameState(), 'a', 'b', { wPnl: 124, lPnl: 100 })[0].badges).toContain('photo_finish');
    expect(duel(new GameState(), 'a', 'b', { wPnl: 125, lPnl: 100 })[0].badges).not.toContain('photo_finish');
    // Room wins do not count for either.
    expect(ffa(new GameState(), ['a', 'b', 'c'], {}, { a: { pnlBps: 9000 } }).players[0].badges).toEqual(['first_blood']);
  });

  it('rope_a_dope: duel win after trailing at 75% of the clock', () => {
    expect(duel(new GameState(), 'a', 'b', { w: { trailingAt75: true }, l: { trailingAt75: false } })[0].badges).toContain('rope_a_dope');
    expect(duel(new GameState(), 'a', 'b', { w: { trailingAt75: false } })[0].badges).not.toContain('rope_a_dope');
    expect(duel(new GameState(), 'a', 'b')[0].badges).not.toContain('rope_a_dope'); // no sample, no badge
  });

  it('giant_killer: beat someone rated 200 or more above you', () => {
    let s = new GameState();
    rate(s, 'b', 1200);
    expect(duel(s, 'a', 'b')[0].badges).toContain('giant_killer');
    s = new GameState();
    rate(s, 'b', 1199);
    expect(duel(s, 'a', 'b')[0].badges).not.toContain('giant_killer');
  });

  it('hat_trick at 3 straight wins, on_fire at 5', () => {
    const s = new GameState();
    duel(s, 'a', 'b');
    duel(s, 'a', 'b', { ts: T0 + DAY });
    expect(duel(s, 'a', 'b', { ts: T0 + 2 * DAY })[0].badges).toEqual(['hat_trick']);
    duel(s, 'a', 'b', { ts: T0 + 3 * DAY });
    expect(duel(s, 'a', 'b', { ts: T0 + 4 * DAY })[0].badges).toEqual(['on_fire']);
  });

  it('punching_bag at 5 straight losses, owned at 3 straight duel losses to one opponent', () => {
    const s = new GameState();
    duel(s, 'a', 'b');
    duel(s, 'a', 'b', { ts: T0 + DAY });
    expect(duel(s, 'a', 'b', { ts: T0 + 2 * DAY })[1].badges).toEqual(['owned']);
    duel(s, 'c', 'b', { ts: T0 + 3 * DAY });
    expect(duel(s, 'd', 'b', { ts: T0 + 4 * DAY })[1].badges).toEqual(['punching_bag']);
    // A win in between breaks the run for owned.
    const t = new GameState();
    duel(t, 'a', 'b');
    duel(t, 'a', 'b', { ts: T0 + DAY });
    duel(t, 'b', 'a', { ts: T0 + 2 * DAY });
    expect(duel(t, 'a', 'b', { ts: T0 + 3 * DAY })[1].badges).not.toContain('owned');
  });

  it('paid_in_full: win the rematch you called', () => {
    const s = new GameState();
    duel(s, 'a', 'b');
    expect(duel(s, 'b', 'a', { ts: T0 + 600, revengeBy: 'b' })[0].badges).toContain('paid_in_full');
    // The original winner winning again is no revenge.
    const t = new GameState();
    duel(t, 'a', 'b');
    const [w] = duel(t, 'a', 'b', { ts: T0 + 600, revengeBy: 'b' });
    expect(w.badges).not.toContain('paid_in_full');
    expect(w.revengeWin).toBe(false);
  });

  it('bounty_hunter: beat a bounty holder', () => {
    const s = new GameState();
    s.player('b').bounty = true;
    s.player('b').streak = 3;
    expect(duel(s, 'a', 'b')[0].badges).toContain('bounty_hunter');
    expect(duel(new GameState(), 'a', 'b')[0].badges).not.toContain('bounty_hunter');
  });

  it('iron_chin: 10 straight matches with no liquidation and nothing under -2000 bps', () => {
    const s = new GameState();
    for (let i = 0; i < 9; i++) duel(s, 'a', 'b', { ts: T0 + DAY * i, lPnl: -2000 });
    expect(has(s, 'b')).not.toContain('iron_chin');
    expect(duel(s, 'a', 'b', { ts: T0 + DAY * 9, lPnl: -2000 })[1].badges).toContain('iron_chin');
    const t = new GameState();
    for (let i = 0; i < 9; i++) duel(t, 'a', 'b', { ts: T0 + DAY * i });
    duel(t, 'a', 'b', { ts: T0 + DAY * 9, lPnl: -2001 });
    expect(has(t, 'b')).not.toContain('iron_chin');
    expect(t.players.get('b')!.chinRun).toBe(0);
  });

  it('technician: 5 wins with a known peak leverage of 5x or less', () => {
    const s = new GameState();
    for (let i = 0; i < 4; i++) duel(s, 'a', 'b', { ts: T0 + DAY * i, w: { peakLev: 5 } });
    duel(s, 'a', 'b', { ts: T0 + DAY * 4, w: { peakLev: 5.1 } });
    duel(s, 'a', 'b', { ts: T0 + DAY * 5 }); // unknown leverage does not count
    expect(has(s, 'a')).not.toContain('technician');
    expect(duel(s, 'a', 'b', { ts: T0 + DAY * 6, w: { peakLev: 0 } })[0].badges).toContain('technician');
  });

  it('long_reign: 5 belt defences', () => {
    const s = new GameState();
    const chat = { chatId: -500, stake: 10n * USDC };
    duel(s, 'a', 'b', { ...chat, ts: T0 });
    for (let i = 1; i <= 4; i++) duel(s, 'a', 'b', { ...chat, ts: T0 + DAY * i });
    expect(has(s, 'a')).not.toContain('long_reign');
    expect(duel(s, 'a', 'b', { ...chat, ts: T0 + DAY * 5 })[0].badges).toContain('long_reign');
  });

  it('clan_carry and dead_weight', () => {
    const out = war(new GameState(), [['a', 900], ['b', -100], ['c', -50]], [['d', 50], ['e', -1001], ['f', -1000]]);
    const by = Object.fromEntries(out.players.map((p) => [p.address, p.badges]));
    expect(by.a).toContain('clan_carry');
    expect(by.b).not.toContain('clan_carry');
    expect(by.e).toEqual(['dead_weight']);
    expect(by.f).toEqual([]);
    // Teammates in the green: no carry. Worst on the losing side but above -1000: no dead weight.
    const calm = war(new GameState(), [['a', 900], ['b', 100]], [['d', -100], ['e', -999]]);
    expect(calm.players.flatMap((p) => p.badges).filter((b) => b !== 'first_blood')).toEqual([]);
  });

  it('every badge id the engine awards is in the catalogue', () => {
    const ids = new Set(BADGES.map((b) => b.id));
    const s = new GameState();
    const seen = new Set<string>();
    const note = (o: { players: { badges: string[] }[] }) => o.players.forEach((p) => p.badges.forEach((b) => seen.add(b)));
    for (let i = 0; i < 12; i++) note(duel(s, 'a', 'b', { ts: T0 + DAY * i, chatId: -500, w: { peakLev: 2 }, l: { liquidated: true }, lPnl: -6000, wPnl: -1 })[2]);
    expect(seen.size).toBeGreaterThan(8);
    for (const id of seen) expect(ids.has(id)).toBe(true);
  });
});
