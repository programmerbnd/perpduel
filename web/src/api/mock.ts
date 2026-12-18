// Fixture data for VITE_MOCK_API=1. Nothing here is real: addresses, names and numbers are made up
// so every page can be viewed without the server. Times are relative to page load so the clocks run.
import { getAddress } from 'viem';
import type {
  ApiConfig,
  Badge,
  BeltsResponse,
  ClanDetail,
  ClanLadderResponse,
  ClanMember,
  ClanRef,
  ClanSummary,
  EventsResponse,
  H2hResponse,
  HealthResponse,
  LadderResponse,
  LadderRow,
  LeaderboardResponse,
  LeaderboardRow,
  LinkRequest,
  LinkResponse,
  MatchDetail,
  MatchEvent,
  MatchFormat,
  MatchPlayer,
  MatchRef,
  MatchResult,
  MatchState,
  MatchSummary,
  MeResponse,
  PlayerRef,
  Profile,
  RatingDelta,
  SeasonResponse,
  Tape,
  TradeSetup,
  TradeStatusResponse,
  UserResponse,
  VaultResponse,
} from './types';

const T0 = Math.floor(Date.now() / 1000);
const MIN = 60;
const HOUR = 3600;
const DAY = 86400;
const u = (n: number) => String(Math.round(n * 1_000_000));

/** A made-up address in the checksummed form the server sends. */
const addr = (n: number) => getAddress('0x' + n.toString(16).padStart(2, '0').repeat(20));

// The first ten fixture players sit on anvil's ten published test addresses, so the dev wallet
// (VITE_DEV_WALLET=1) lands on a player with history whichever account is picked.
const ANVIL = [
  '0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266',
  '0x70997970C51812dc3A010C7d01b50e0d17dc79C8',
  '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC',
  '0x90F79bf6EB2c4f870365E785982E1f101E93b906',
  '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65',
  '0x9965507D1a55bcC2695C58ba16FB37d819B0A4dc',
  '0x976EA74026E726554dB657fA54763abd0C3a0aa9',
  '0x14dC79964da2C08b23698B3D3cc7Ca32193d9955',
  '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f',
  '0xa0Ee7A142d267C1f36714E4a8F75612F20a79720',
];

interface Person {
  address: string;
  /** Null means the wallet is not linked to Telegram. */
  username: string | null;
  clan: number;
  weekly: number | null;
  /** Null until 5 rated matches. */
  rating: number | null;
  xp: number;
  w: number;
  l: number;
  streak: number;
  /** Hyperliquid account value in USD. */
  equity: number;
}

const P = (i: number, username: string | null, clan: number, weekly: number | null, rating: number | null, xp: number, w: number, l: number, streak: number, equity: number): Person => ({
  address: i < ANVIL.length ? ANVIL[i] : addr(0x50 + i),
  username, clan, weekly, rating, xp, w, l, streak, equity,
});

const PEOPLE: Person[] = [
  P(0, 'kaito_perps', 1, 1840, 1582, 4120, 31, 9, 4, 4210.5),
  P(1, 'liqd_larry', 2, -620, 968, 1310, 11, 17, 0, 1890.12),
  P(2, 'funding_fiona', 2, 910, 1312, 2890, 22, 12, 1, 6120),
  P(3, null, 1, 275, null, 0, 0, 0, 0, 820),
  P(4, 'basis_bob', 4, -140, 1004, 980, 9, 10, 0, 2250),
  P(5, 'mira_x', 1, 1210, 1236, 2140, 17, 9, 2, 2675.4),
  P(6, 'tapereader', 3, 2330, 1447, 3660, 28, 11, 3, 5100),
  P(7, null, 2, null, null, 0, 0, 0, 0, 6.2),
  P(8, 'degen_sam', 3, -1875, 842, 1490, 8, 24, 0, 990),
  P(9, 'oksana_fx', 2, 455, 1108, 760, 6, 5, 1, 62),
  P(10, 'wick_hunter', 3, 760, 1161, 1720, 14, 11, 0, 1180),
  P(11, null, 4, -55, null, 0, 0, 0, 0, 730),
  P(12, 'thin_book', 0, 130, 1023, 420, 4, 4, 0, 640),
  P(13, 'marg_call', 4, -930, 911, 1105, 7, 15, 0, 1500),
];

const person = (address: string) => PEOPLE.find((p) => p.address.toLowerCase() === address.toLowerCase());

const CLAN_BASE: { id: number; name: string; leader: number; open: boolean; w: number; l: number; d: number }[] = [
  { id: 1, name: 'night_shift', leader: 0, open: false, w: 7, l: 2, d: 1 },
  { id: 2, name: 'funding_farmers', leader: 2, open: true, w: 5, l: 4, d: 0 },
  { id: 3, name: 'liq_hunters', leader: 6, open: true, w: 4, l: 3, d: 1 },
  { id: 4, name: 'basis_boys', leader: 4, open: false, w: 1, l: 6, d: 0 },
];

const clanRef = (id: number): ClanRef | null => {
  const c = CLAN_BASE.find((x) => x.id === id);
  return c ? { id: c.id, name: c.name } : null;
};

interface Seat {
  p: number; // index into PEOPLE
  side?: 1 | 2;
  e0: number;
  /** Live: centre of the wobble. Done: the final score. */
  pnl: number;
  noEquity?: boolean;
}

interface Fixture {
  id: number;
  format: MatchFormat;
  stake: number;
  start: number; // seconds relative to T0
  duration: number;
  max: number;
  payout: number[];
  bonus: number;
  clanA?: number;
  clanB?: number;
  seats: Seat[];
  /** Set for matches that are already settled or voided. */
  done?: { outcome: MatchResult['outcome']; voidReason?: string };
}

const FEE_BPS = 250;
const OPERATOR = addr(0x99);

const FIXTURES: Fixture[] = [
  {
    id: 12, format: 'duel', stake: 50, start: -8 * MIN, duration: 15 * MIN, max: 2, payout: [10000], bonus: 0,
    seats: [
      { p: 0, e0: 4210.5, pnl: 212 },
      { p: 1, e0: 1890.12, pnl: 164 },
    ],
  },
  {
    id: 11, format: 'clanwar', stake: 25, start: -20 * MIN, duration: HOUR, max: 4, payout: [], bonus: 0, clanA: 1, clanB: 2,
    seats: [
      { p: 0, side: 1, e0: 4210.5, pnl: 310 },
      { p: 3, side: 1, e0: 820.0, pnl: -95 },
      { p: 5, side: 1, e0: 2675.4, pnl: 148 },
      { p: 1, side: 2, e0: 1890.12, pnl: -210 },
      { p: 2, side: 2, e0: 6120.0, pnl: 265 },
      { p: 7, side: 2, e0: 6.2, pnl: 0, noEquity: true },
      { p: 9, side: 2, e0: 1433.9, pnl: 72 },
    ],
  },
  {
    id: 13, format: 'room', stake: 10, start: 4 * MIN, duration: 30 * MIN, max: 16, payout: [10000], bonus: 0,
    seats: [
      { p: 6, e0: 0, pnl: 0 },
      { p: 8, e0: 0, pnl: 0 },
      { p: 10, e0: 0, pnl: 0 },
      { p: 12, e0: 0, pnl: 0 },
      { p: 3, e0: 0, pnl: 0 },
    ],
  },
  {
    id: 14, format: 'tournament', stake: 20, start: 2 * HOUR, duration: DAY, max: 32, payout: [6000, 3000, 1000], bonus: 500,
    seats: [0, 1, 2, 4, 5, 6, 8, 9, 10, 12, 13].map((p) => ({ p, e0: 0, pnl: 0 })),
  },
  {
    id: 15, format: 'duel', stake: 100, start: 12 * MIN, duration: HOUR, max: 2, payout: [10000], bonus: 0,
    seats: [{ p: 6, e0: 0, pnl: 0 }],
  },
  {
    id: 10, format: 'duel', stake: 25, start: -DAY - 30 * MIN, duration: 30 * MIN, max: 2, payout: [10000], bonus: 0,
    seats: [
      { p: 5, e0: 2590.0, pnl: 431 },
      { p: 8, e0: 940.75, pnl: -288 },
    ],
    done: { outcome: 'settled' },
  },
  {
    id: 9, format: 'tournament', stake: 20, start: -3 * DAY, duration: DAY, max: 16, payout: [6000, 3000, 1000], bonus: 250,
    seats: [
      { p: 6, e0: 5100.0, pnl: 1284 },
      { p: 0, e0: 3980.2, pnl: 902 },
      { p: 2, e0: 5870.0, pnl: 377 },
      { p: 10, e0: 1210.0, pnl: 120 },
      { p: 12, e0: 640.0, pnl: -45 },
      { p: 4, e0: 2200.0, pnl: -310 },
      { p: 13, e0: 1500.0, pnl: -820 },
      { p: 8, e0: 990.0, pnl: -1490 },
    ],
    done: { outcome: 'settled' },
  },
  {
    id: 8, format: 'clanwar', stake: 50, start: -4 * DAY, duration: 4 * HOUR, max: 3, payout: [], bonus: 0, clanA: 3, clanB: 4,
    seats: [
      { p: 6, side: 1, e0: 4800.0, pnl: 540 },
      { p: 8, side: 1, e0: 1010.0, pnl: -120 },
      { p: 10, side: 1, e0: 1180.0, pnl: 215 },
      { p: 4, side: 2, e0: 2250.0, pnl: -64 },
      { p: 11, side: 2, e0: 730.0, pnl: 88 },
      { p: 13, side: 2, e0: 1620.0, pnl: -402 },
    ],
    done: { outcome: 'settled' },
  },
  {
    id: 7, format: 'room', stake: 10, start: -5 * DAY, duration: HOUR, max: 8, payout: [10000], bonus: 0,
    seats: [{ p: 12, e0: 0, pnl: 0 }],
    done: { outcome: 'voided', voidReason: 'not enough players' },
  },
];

function stateOf(f: Fixture, now: number): MatchState {
  if (f.done) return 'done';
  return now < T0 + f.start ? 'open' : 'live';
}

function summary(f: Fixture, now: number): MatchSummary {
  return {
    id: f.id,
    mode: f.format === 'clanwar' ? 'team' : 'ffa',
    format: f.format,
    state: stateOf(f, now),
    creator: OPERATOR,
    stake: u(f.stake),
    startTs: T0 + f.start,
    endTs: T0 + f.start + f.duration,
    maxPlayers: f.max,
    playerCount: f.seats.length,
    payoutBps: f.payout,
    feeBps: FEE_BPS,
    pot: u(f.stake * f.seats.length),
    bonus: u(f.bonus),
    clanA: f.clanA ? clanRef(f.clanA) : null,
    clanB: f.clanB ? clanRef(f.clanB) : null,
  };
}

/** A slow drift around the seat's centre so the live board moves between polls. */
function livePnl(f: Fixture, s: Seat, i: number, now: number): number {
  if (s.noEquity) return 0;
  const t = Math.min(now, T0 + f.start + f.duration);
  return Math.round(s.pnl + 90 * Math.sin(t / 23 + i * 1.7) + 40 * Math.sin(t / 7 + i * 0.6));
}

function detail(f: Fixture, now: number): MatchDetail {
  const base = summary(f, now);
  const started = base.state !== 'open';
  const players: MatchPlayer[] = f.seats.map((s, i) => ({
    address: PEOPLE[s.p].address,
    username: PEOPLE[s.p].username,
    side: s.side ?? 1,
    e0: started && f.done?.outcome !== 'voided' ? s.e0.toFixed(2) : null,
    pnlBps: !started || f.done?.outcome === 'voided' ? null : f.done ? s.pnl : livePnl(f, s, i, now),
    noEquity: !!s.noEquity,
    rank: null,
    payout: null,
  }));

  let result: MatchResult | null = null;
  if (f.done) {
    const pot = f.stake * f.seats.length;
    const fee = (pot * FEE_BPS) / 10000;
    const prize = pot - fee + f.bonus;
    const settledTs = base.endTs + 12 * MIN;
    if (f.done.outcome === 'voided') {
      players.forEach((p) => (p.payout = base.stake));
      result = {
        outcome: 'voided', voidReason: f.done.voidReason ?? null, winningSide: null, avgA: null, avgB: null,
        prize: '0', fee: '0', settledTs, txHash: null,
      };
    } else if (base.mode === 'ffa') {
      const order = [...players].sort((a, b) => (b.pnlBps ?? 0) - (a.pnlBps ?? 0));
      let paid = 0;
      order.forEach((p, i) => {
        p.rank = i + 1;
        if (i > 0 && i < f.payout.length) {
          const amt = (prize * f.payout[i]) / 10000;
          paid += amt;
          p.payout = u(amt);
        } else if (i > 0) {
          p.payout = '0';
        }
      });
      order[0].payout = u(prize - paid);
      result = {
        outcome: 'settled', voidReason: null, winningSide: null, avgA: null, avgB: null,
        prize: u(prize), fee: u(fee), settledTs, txHash: '0x' + '5e'.repeat(32),
      };
    } else {
      const avg = (side: 1 | 2) => {
        const xs = players.filter((p) => p.side === side);
        return Math.trunc(xs.reduce((a, p) => a + (p.pnlBps ?? 0), 0) / xs.length);
      };
      const avgA = avg(1);
      const avgB = avg(2);
      const winningSide: 1 | 2 = avgA > avgB ? 1 : 2;
      const winners = players.filter((p) => p.side === winningSide);
      players.forEach((p) => (p.payout = p.side === winningSide ? u(prize / winners.length) : '0'));
      result = {
        outcome: 'settled', voidReason: null, winningSide, avgA, avgB,
        prize: u(prize), fee: u(fee), settledTs, txHash: '0x' + '7a'.repeat(32),
      };
    }
  }
  return { ...base, players, result, ...gameLayer(f, base, players, result, now) };
}

function clanSummary(c: (typeof CLAN_BASE)[number]): ClanSummary {
  const members = PEOPLE.filter((p) => p.clan === c.id);
  const known = members.filter((m) => m.weekly !== null);
  return {
    id: c.id,
    name: c.name,
    leader: PEOPLE[c.leader].address,
    leaderUsername: PEOPLE[c.leader].username,
    open: c.open,
    members: members.length,
    wins: c.w,
    losses: c.l,
    draws: c.d,
    weeklyPnlBps: known.length ? Math.round(known.reduce((a, m) => a + (m.weekly ?? 0), 0) / known.length) : null,
  };
}

function clanDetail(id: number, now: number): ClanDetail | null {
  const c = CLAN_BASE.find((x) => x.id === id);
  if (!c) return null;
  const memberList: ClanMember[] = PEOPLE.filter((p) => p.clan === id).map((p) => ({
    address: p.address,
    username: p.username,
    isLeader: p.address === PEOPLE[c.leader].address,
    weeklyPnlBps: p.weekly,
  }));
  const wars = FIXTURES.filter((f) => f.clanA === id || f.clanB === id).map((f) => summary(f, now));
  return { ...clanSummary(c), memberList, wars };
}

function leaderboard(window: LeaderboardResponse['window']): LeaderboardResponse {
  const scale = window === '1d' ? 0.2 : window === '30d' ? 2.6 : 1;
  const rows: LeaderboardRow[] = PEOPLE.map((p, i) => ({
    address: p.address,
    username: p.username,
    clan: clanRef(p.clan),
    pnlBps: p.weekly === null ? null : Math.round(p.weekly * scale),
    wins: Math.max(0, Math.round(((i * 7) % 6) * scale)),
    matches: Math.max(1, Math.round((3 + ((i * 5) % 7)) * scale)),
  }));
  const byPnl = [...rows].filter((r) => r.pnlBps !== null).sort((a, b) => (b.pnlBps ?? 0) - (a.pnlBps ?? 0));
  const byWins = [...rows].sort((a, b) => b.wins - a.wins || (b.pnlBps ?? 0) - (a.pnlBps ?? 0));
  return { window, byPnl: byPnl.slice(0, 10), byWins: byWins.slice(0, 10) };
}

function vault(): VaultResponse {
  return {
    balance: u(1846.4),
    totalDeposited: u(1500),
    totalFromFees: u(1096.4),
    totalFunded: u(750),
    recent: [
      { kind: 'funded', amount: u(500), matchId: 14, source: null, from: null, ts: T0 - 40 * MIN, txHash: null },
      { kind: 'fees', amount: u(86.4), matchId: null, source: null, from: null, ts: T0 - 40 * MIN, txHash: null },
      { kind: 'deposited', amount: u(600), matchId: null, source: 'bot', from: OPERATOR, ts: T0 - 2 * DAY, txHash: null },
      { kind: 'funded', amount: u(250), matchId: 9, source: null, from: null, ts: T0 - 3 * DAY - HOUR, txHash: null },
      { kind: 'deposited', amount: u(900), matchId: null, source: 'token', from: OPERATOR, ts: T0 - 6 * DAY, txHash: null },
    ],
    botRevenueAccruedUsd: 412.37,
    autoOutflow7d: u(92.31),
    autoCap7d: u(147.71),
    sweeps: [
      { ts: T0 - 2 * DAY, amount: u(600), source: 'bot', tx: '0x' + 'c4'.repeat(32) },
      { ts: T0 - 6 * DAY, amount: u(900), source: 'token', tx: '0x' + 'd9'.repeat(32) },
    ],
  };
}

function user(address: string, now: number): UserResponse {
  const who = person(address);
  const history: UserResponse['history'] = [];
  if (who) {
    for (const f of FIXTURES) {
      const d = detail(f, now);
      const me = d.players.find((p) => p.address === who.address);
      if (!me) continue;
      let outcome: UserResponse['history'][number]['outcome'] = 'pending';
      if (d.result?.outcome === 'voided') outcome = 'void';
      else if (d.result?.outcome === 'draw') outcome = 'draw';
      else if (d.result) outcome = me.payout && me.payout !== '0' ? 'won' : 'lost';
      history.push({
        matchId: d.id, format: d.format, stake: d.stake, endTs: d.endTs,
        pnlBps: me.pnlBps, rank: me.rank, payout: me.payout, outcome,
      });
    }
    history.sort((a, b) => b.endTs - a.endTs);
  }
  return {
    address,
    username: who?.username ?? null,
    clan: who ? clanRef(who.clan) : null,
    claimable: '0',
    history,
  };
}

// ------------------------------------------------------------ game layer

const TIERS: [number, string][] = [
  [1550, 'Legend'], [1400, 'Marshal'], [1300, 'Sharpshooter'], [1200, 'Gunslinger'],
  [1100, 'Deputy'], [1000, 'Ranch Hand'], [900, 'Drifter'],
];
const tierOf = (rating: number | null) => (rating === null ? 'Unranked' : (TIERS.find(([min]) => rating >= min)?.[1] ?? 'Greenhorn'));
const levelOf = (xp: number) => Math.floor((1 + Math.sqrt(1 + 0.08 * xp)) / 2);

const BELT_HOLDER = 0;
const BOUNTY: Record<number, number> = { 0: 9.23, 6: 4.61 };

const ref = (p: Person): PlayerRef => ({ address: p.address, username: p.username, tier: tierOf(p.rating), rating: p.rating });

const ladderRow = (p: Person, rank: number): LadderRow => {
  const i = PEOPLE.indexOf(p);
  return {
    ...ref(p), rank, level: levelOf(p.xp), wins: p.w, losses: p.l, streak: p.streak,
    belt: i === BELT_HOLDER, bounty: BOUNTY[i] ? u(BOUNTY[i]) : null,
  };
};

const SEASON = { number: 3, startTs: T0 - 9 * DAY - 5 * HOUR, endTs: T0 + 18 * DAY + 19 * HOUR };

function ladder(scope: string): LadderResponse {
  const ranked = PEOPLE.filter((p) => p.rating !== null)
    // The season ladder is squashed halfway to 1000, like a rollover, so the two tabs differ.
    .map((p) => (scope === 'season' ? { ...p, rating: Math.round(1000 + 0.6 * ((p.rating ?? 1000) - 1000)), w: Math.ceil(p.w / 3), l: Math.ceil(p.l / 3) } : p))
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
  return {
    season: SEASON,
    rows: ranked.map((p, i) => ({ ...ladderRow(PEOPLE.find((x) => x.address === p.address) as Person, i + 1), rating: p.rating, tier: tierOf(p.rating), wins: p.w, losses: p.l })),
  };
}

function season(): SeasonResponse {
  return { ...SEASON, top: ladder('season').rows.slice(0, 3), finaleMatchId: null };
}

function clanLadder(): ClanLadderResponse {
  const rating: Record<number, number> = { 1: 1164, 2: 1041, 3: 1012, 4: 873 };
  return {
    rows: CLAN_BASE.map((c) => ({
      id: c.id, name: c.name, rating: rating[c.id] ?? null, wins: c.w, losses: c.l, draws: c.d,
      members: PEOPLE.filter((p) => p.clan === c.id).length,
    })).sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)),
  };
}

function belts(): BeltsResponse {
  return {
    rows: [
      { chatTitle: 'Night Shift Trading', holder: ref(PEOPLE[BELT_HOLDER]), defences: 3, sinceTs: T0 - 6 * DAY },
      { chatTitle: 'liq hunters HQ', holder: ref(PEOPLE[6]), defences: 1, sinceTs: T0 - 2 * DAY - 3 * HOUR },
      { chatTitle: null, holder: ref(PEOPLE[2]), defences: 0, sinceTs: T0 - 7 * HOUR },
    ],
  };
}

function events(): EventsResponse {
  return {
    upcoming: [
      { kind: 'sparring', name: 'Daily Draw', startTs: T0 + 3 * HOUR + 12 * MIN, matchId: null, bonus: u(4.62) },
      { kind: 'fnf', name: 'Friday Showdown', startTs: T0 + 2 * HOUR, matchId: 14, bonus: u(55.39) },
      { kind: 'clan_sunday', name: 'Sunday Range War', startTs: T0 + 4 * DAY + 2 * HOUR, matchId: null, bonus: u(36.93) },
    ],
  };
}

const ALL_BADGES: Badge[] = [
  { id: 'first_blood', name: 'First Blood', desc: 'Win your first rated match.' },
  { id: 'glass_jaw', name: 'Boot Hill', desc: 'Get liquidated during a live match.' },
  { id: 'towel_thrown', name: 'White Flag', desc: 'Finish a match at -50% or worse.' },
  { id: 'shadowboxer', name: 'No Show', desc: 'Go a whole match without a single fill.' },
  { id: 'least_worst', name: 'Least Worst', desc: 'Win with a negative PnL.' },
  { id: 'knockout', name: 'Dead Eye', desc: 'Win a duel by 20% or more.' },
  { id: 'photo_finish', name: 'Hair Trigger', desc: 'Win a duel by under 0.25%.' },
  { id: 'rope_a_dope', name: 'Last Bullet', desc: 'Win a duel after trailing with a quarter of the time left.' },
  { id: 'giant_killer', name: 'Giant Killer', desc: 'Beat someone rated 200 or more above you.' },
  { id: 'hat_trick', name: 'Hat Trick', desc: 'Win 3 in a row.' },
  { id: 'on_fire', name: 'On Fire', desc: 'Win 5 in a row.' },
  { id: 'punching_bag', name: 'Target Practice', desc: 'Lose 5 in a row.' },
  { id: 'owned', name: 'Owned', desc: 'Lose 3 straight duels to the same opponent.' },
  { id: 'paid_in_full', name: 'Paid in Full', desc: 'Win a revenge rematch.' },
  { id: 'bounty_hunter', name: 'Bounty Hunter', desc: 'Beat a player with a bounty on them.' },
  { id: 'iron_chin', name: 'Bulletproof', desc: '10 straight matches with no liquidation and none under -20%.' },
  { id: 'technician', name: 'Steady Hand', desc: 'Win 5 matches with peak leverage of 5x or less.' },
  { id: 'long_reign', name: 'Long Arm of the Law', desc: 'Defend the Star 5 times.' },
  { id: 'clan_carry', name: 'Clan Carry', desc: 'Top PnL on the winning side while your teammates averaged negative.' },
  { id: 'dead_weight', name: 'Dead Weight', desc: 'Lowest PnL on the losing side, and under -10%.' },
];

const EARNED: Record<number, string[]> = {
  0: ['first_blood', 'hat_trick', 'on_fire', 'knockout', 'giant_killer', 'iron_chin', 'technician', 'clan_carry', 'paid_in_full'],
  1: ['first_blood', 'glass_jaw', 'towel_thrown', 'punching_bag', 'owned', 'least_worst'],
  2: ['first_blood', 'hat_trick', 'photo_finish', 'bounty_hunter', 'technician'],
  5: ['first_blood', 'hat_trick', 'knockout', 'rope_a_dope'],
  6: ['first_blood', 'hat_trick', 'on_fire', 'giant_killer', 'long_reign', 'clan_carry'],
  8: ['first_blood', 'glass_jaw', 'punching_bag', 'dead_weight', 'shadowboxer'],
};

/** Head-to-head duel records, [a, b, aWins, bWins, marginBps for a]. */
const H2H: [number, number, number, number, number][] = [
  [0, 1, 3, 1, 1240],
  [0, 6, 2, 4, -860],
  [0, 5, 1, 0, 310],
  [5, 8, 4, 1, 1975],
  [2, 6, 2, 2, 45],
  [1, 8, 3, 3, -120],
];

function h2hOf(a: number, b: number): { aWins: number; bWins: number; marginBps: number } | null {
  for (const [x, y, xw, yw, m] of H2H) {
    if (x === a && y === b) return { aWins: xw, bWins: yw, marginBps: m };
    if (x === b && y === a) return { aWins: yw, bWins: xw, marginBps: -m };
  }
  return null;
}

/** Past matches a person was in, as rating history. */
function recentOf(i: number, now: number): MatchRef[] {
  const out: MatchRef[] = [];
  for (const f of FIXTURES) {
    if (!f.done || f.done.outcome !== 'settled') continue;
    const d = detail(f, now);
    const me = d.players.find((p) => p.address === PEOPLE[i].address);
    if (!me) continue;
    const delta = d.ratingDeltas?.find((r) => r.address === me.address);
    out.push({ matchId: d.id, format: d.format, rank: me.rank, pnlBps: me.pnlBps, delta: delta?.rated ? delta.delta : null, ts: d.result?.settledTs ?? d.endTs });
  }
  return out.sort((a, b) => b.ts - a.ts);
}

function profile(address: string, now: number): Profile {
  const p = person(address);
  if (!p) {
    // A wallet the server has never seen still has a (blank) profile.
    return {
      address: getAddress(address), username: null, tier: 'Unranked', rating: null, level: 1, xp: 0, xpNext: 100, peakTier: 'Unranked',
      record: { wins: 0, losses: 0, draws: 0 }, streak: 0, bestStreak: 0, ratedMatches: 0, belt: false, bounty: null,
      badges: [], allBadges: ALL_BADGES, nemesis: null, rivals: [], clan: null, recent: [], totalWon: '0',
    };
  }
  const i = PEOPLE.indexOf(p);
  const level = levelOf(p.xp);
  const rivals = H2H.filter(([a, b]) => a === i || b === i).map(([a, b]) => {
    const opp = a === i ? b : a;
    const r = h2hOf(i, opp) as { aWins: number; bWins: number };
    return { opp: ref(PEOPLE[opp]), wins: r.aWins, losses: r.bWins };
  });
  const worst = [...rivals].filter((r) => r.losses >= 3 && r.losses > r.wins).sort((a, b) => b.losses - a.losses)[0];
  const earned = EARNED[i] ?? [];
  return {
    ...ref(p), level, xp: p.xp, xpNext: 50 * (level + 1) * level,
    peakTier: tierOf(p.rating === null ? null : p.rating + 60),
    record: { wins: p.w, losses: p.l, draws: i % 3 },
    streak: p.streak, bestStreak: Math.max(p.streak, Math.min(7, Math.floor(p.w / 4))), ratedMatches: p.w + p.l + (i % 3),
    belt: i === BELT_HOLDER, bounty: BOUNTY[i] ? u(BOUNTY[i]) : null,
    badges: earned.map((id, k) => ({ ...(ALL_BADGES.find((b) => b.id === id) as Badge), earnedTs: T0 - (k + 1) * 3 * DAY })),
    allBadges: ALL_BADGES,
    nemesis: worst ? worst.opp : null,
    rivals,
    clan: clanRef(p.clan),
    recent: recentOf(i, now),
    totalWon: u(p.w * 21.5),
  };
}

function h2h(a: string, b: string, now: number): H2hResponse {
  const pa = person(a);
  const pb = person(b);
  const blank = (address: string): PlayerRef => ({ address, username: null, tier: 'Unranked', rating: null });
  const r = pa && pb ? h2hOf(PEOPLE.indexOf(pa), PEOPLE.indexOf(pb)) : null;
  const last = pa && pb ? recentOf(PEOPLE.indexOf(pa), now).filter((m) => m.format === 'duel' && recentOf(PEOPLE.indexOf(pb), now).some((x) => x.matchId === m.matchId)) : [];
  return {
    a: pa ? ref(pa) : blank(a), b: pb ? ref(pb) : blank(b),
    aWins: r?.aWins ?? 0, bWins: r?.bWins ?? 0, marginBps: r?.marginBps ?? 0,
    rivalry: (r?.aWins ?? 0) + (r?.bWins ?? 0) >= 5,
    last: last.map((m) => ({ matchId: m.matchId, ts: m.ts, winner: m.rank === 1 ? a : b, aPnlBps: m.pnlBps, bPnlBps: null, stake: '10000000' })),
  };
}

function me(address: string): MeResponse {
  const p = person(address);
  if (!p || p.username === null) return { linked: false, username: null, equityUsd: p ? p.equity : null, rated: false };
  return { linked: true, username: p.username, equityUsd: p.equity, rated: p.equity >= MIN_RATED_EQUITY };
}

const MIN_RATED_EQUITY = 100;
const PEAK_LEV = [3.2, 24.5, 6.8, 2.1, 11.4, 8.9, 4.4, 0, 38.0, 1.5, 14.2, 2.0, 5.5, 19.0];

/** Everything GAME.md section 10 adds to a match. */
function gameLayer(f: Fixture, base: MatchSummary, players: MatchPlayer[], result: MatchResult | null, now: number): Partial<MatchDetail> {
  const started = base.state !== 'open';
  const voided = result?.outcome === 'voided';
  const duel = f.format === 'duel';
  const idx = (address: string) => PEOPLE.findIndex((p) => p.address === address);
  // Fixture 11 has a liquidation on the board.
  const liquidated = (i: number) => started && !voided && ((f.id === 11 && i === 1) || (f.id === 9 && i === 8));

  const tape: Tape[] = players.map((pl) => {
    const i = idx(pl.address);
    const p = PEOPLE[i];
    const opp = duel ? players.find((x) => x.address !== pl.address) : undefined;
    const rec = opp ? h2hOf(i, idx(opp.address)) : null;
    return {
      ...ref(p), level: levelOf(p.xp), wins: p.w, losses: p.l, streak: p.streak,
      peakLev: started && !voided && !pl.noEquity ? PEAK_LEV[i] : null,
      liquidated: liquidated(i),
      h2h: duel && opp ? `${rec?.aWins ?? 0}-${rec?.bWins ?? 0}` : null,
    };
  });

  const series = !started || voided ? [] : f.seats.map((s, i) => {
    const end = Math.min(now, base.endTs);
    const n = 40;
    const step = Math.max(1, Math.floor((end - base.startTs) / n));
    const points: [number, number][] = [];
    for (let t = base.startTs; t <= end; t += step) {
      const ramp = Math.min(1, (t - base.startTs) / Math.max(1, base.endTs - base.startTs) + 0.15);
      points.push([t, f.done ? Math.round(s.pnl * ramp + 60 * Math.sin(t / 900 + i) * (1 - ramp)) : livePnl(f, s, i, t)]);
    }
    if (f.done) points.push([base.endTs, s.pnl]);
    return { address: PEOPLE[s.p].address, points };
  });

  const name = (i: number) => (PEOPLE[i].username ? `@${PEOPLE[i].username}` : `${PEOPLE[i].address.slice(0, 6)}...${PEOPLE[i].address.slice(-4)}`);
  const ev: MatchEvent[] = [];
  f.seats.forEach((s, k) => ev.push({ ts: base.startTs - (f.seats.length - k) * 4 * MIN, kind: 'join', text: `${name(s.p)} is in.`, address: PEOPLE[s.p].address }));
  if (started && !voided) {
    const len = base.endTs - base.startTs;
    const lead = f.seats[0].p;
    const other = f.seats[1]?.p;
    ev.push({ ts: base.startTs, kind: 'start', text: 'High noon. Starting equity is snapshotted.', address: null });
    if (f.id === 12) ev.push({ ts: base.startTs + 1, kind: 'bounty', text: `${u2(BOUNTY[0])} USDC bounty on ${name(0)} is in the pool.`, address: PEOPLE[0].address });
    if (other !== undefined) ev.push({ ts: base.startTs + Math.floor(len * 0.2), kind: 'lead', text: `${name(other)} takes the lead.`, address: PEOPLE[other].address });
    f.seats.forEach((s) => {
      if (liquidated(s.p)) ev.push({ ts: base.startTs + Math.floor(len * 0.3), kind: 'liq', text: `${name(s.p)} got liquidated.`, address: PEOPLE[s.p].address });
    });
    ev.push({ ts: base.startTs + Math.floor(len * 0.42), kind: 'lead', text: `${name(lead)} takes it back.`, address: PEOPLE[lead].address });
    if (now >= base.startTs + len / 2) ev.push({ ts: base.startTs + Math.floor(len / 2), kind: 'half', text: 'Halfway.', address: null });
    if (f.done) {
      ev.push({ ts: base.endTs - 60, kind: 'final', text: 'Final 60 seconds.', address: null });
      ev.push({ ts: result?.settledTs ?? base.endTs, kind: 'result', text: f.format === 'clanwar' ? 'Settled. Winning side paid.' : `${name([...f.seats].sort((a, b) => b.pnl - a.pnl)[0].p)} wins.`, address: null });
      if (f.id === 10) ev.push({ ts: (result?.settledTs ?? base.endTs) + 1, kind: 'belt', text: `${name(5)} keeps the Star.`, address: PEOPLE[5].address });
    }
  }
  ev.sort((a, b) => a.ts - b.ts);
  const events = ev.filter((e) => e.ts <= now);

  let ratingDeltas: RatingDelta[] | undefined;
  if (result?.outcome === 'settled') {
    const n = players.length;
    ratingDeltas = players.map((pl) => {
      const p = PEOPLE[idx(pl.address)];
      const rated = p.rating !== null && !pl.noEquity;
      const won = (pl.payout ?? '0') !== '0';
      const place = pl.rank ?? (won ? 1 : n);
      const delta = rated ? Math.round(22 * (1 - (2 * (place - 1)) / Math.max(1, n - 1))) + (won ? 2 : -3) : 0;
      const after = p.rating ?? 1000;
      return { address: pl.address, delta, before: after - delta, after, rated };
    });
  }

  return {
    tape,
    series,
    events,
    ratingDeltas,
    late: f.id === 11 || f.id === 9,
    belt: f.id === 12 ? { holder: ref(PEOPLE[BELT_HOLDER]) } : null,
    bounty: f.id === 12 ? { on: ref(PEOPLE[0]), amount: u(BOUNTY[0]) } : null,
  };
}

const u2 = (n: number) => n.toFixed(2);

// --------------------------------------------------------------- trading

const AGENTS = new Map<string, TradeSetup>();

function tradeStatus(address: string): TradeStatusResponse {
  const p = person(address);
  return { linked: !!p && p.username !== null, setup: AGENTS.get(address.toLowerCase()) ?? null };
}

function tradeAgent(address: string): { setup: TradeSetup } {
  if (!tradeStatus(address).linked) throw new MockHttpError(403, 'Link this wallet to your Telegram account first');
  const key = address.toLowerCase();
  if (!AGENTS.has(key)) {
    AGENTS.set(key, {
      agentAddress: addr(0xa9), agentName: 'PerpDuel', agentApproved: false,
      builderAddress: addr(0xb1), builderFeeTenthsBps: 50, maxFeeRate: '0.05%', builderApproved: false,
      hyperliquidChain: 'Testnet',
    });
  }
  return { setup: AGENTS.get(key) as TradeSetup };
}

/** The mock has no Hyperliquid to read back from, so confirming flips both approvals. */
function tradeConfirm(address: string): { setup: TradeSetup } {
  const s = AGENTS.get(address.toLowerCase());
  if (!s) throw new MockHttpError(404, 'No agent for this wallet yet');
  const next = { ...s, agentApproved: true, builderApproved: true };
  AGENTS.set(address.toLowerCase(), next);
  return { setup: next };
}

// Same shape as deployments/31337.json: the addresses a fresh anvil deploy produces.
const MOCK_RPC = (import.meta.env.VITE_MOCK_RPC_URL as string | undefined) || 'http://127.0.0.1:8545';

const CONFIG: ApiConfig = {
  chainId: 31337,
  rpcUrl: MOCK_RPC,
  publicRpcUrl: MOCK_RPC,
  addresses: {
    usdc: '0x5FbDB2315678afecb367f032d93F642f64180aa3',
    clans: '0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512',
    scoreSource: '0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0',
    arena: '0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9',
    prizeVault: '0x0165878A594ca255338adfa4d48449f69242Eb8F',
  },
  feeBps: FEE_BPS,
  prizeShareBps: 6000,
  botUsername: 'perpduel_dev_bot',
  tradingEnabled: true,
  mockUsdc: true,
  minRatedEquityUsd: MIN_RATED_EQUITY,
  season: SEASON,
  eventsEnabled: true,
  devWallet: true,
};

const HEALTH: HealthResponse = { ok: true, chainId: 31337, indexedBlock: Number.MAX_SAFE_INTEGER, mockHl: true };

class MockHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function mockRequest(path: string, init?: { method?: string; body?: unknown }): Promise<unknown> {
  await wait(120);
  const now = Math.floor(Date.now() / 1000);
  const url = new URL(path, 'http://mock');
  const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]

  if (init?.method === 'POST' && url.pathname === '/api/link') {
    const body = init.body as LinkRequest;
    if (!body?.code || !body.address || !body.signature) throw new MockHttpError(400, 'Missing code, address or signature');
    if (body.code.trim().toUpperCase() === 'EXPIRED') throw new MockHttpError(400, 'This link code has expired. Send /link to the bot again.');
    const res: LinkResponse = { ok: true, username: 'you_on_telegram' };
    return res;
  }

  if (init?.method === 'POST' && parts[1] === 'trade') {
    const address = String((init.body as { address?: string })?.address ?? '');
    if (parts[2] === 'agent') return tradeAgent(address);
    if (parts[2] === 'confirm') return tradeConfirm(address);
  }
  if (parts[0] === 'health') return HEALTH;
  const q = (k: string) => url.searchParams.get(k) ?? '';
  if (parts[1] === 'config') return CONFIG;
  if (parts[1] === 'me') return me(q('address'));
  if (parts[1] === 'profile' && parts.length === 3) return profile(parts[2], now);
  if (parts[1] === 'ladder') return ladder(q('scope'));
  if (parts[1] === 'clans' && parts[2] === 'ladder') return clanLadder();
  if (parts[1] === 'h2h') return h2h(q('a'), q('b'), now);
  if (parts[1] === 'season') return season();
  if (parts[1] === 'events') return events();
  if (parts[1] === 'belts') return belts();
  if (parts[1] === 'trade' && parts[2] === 'status') return tradeStatus(q('address'));
  if (parts[1] === 'matches' && parts.length === 2) {
    const state = (url.searchParams.get('state') ?? 'open') as MatchState;
    const matches = FIXTURES.map((f) => summary(f, now))
      .filter((m) => m.state === state)
      .sort((a, b) => (state === 'done' ? b.endTs - a.endTs : a.startTs - b.startTs));
    return { matches };
  }
  if (parts[1] === 'matches' && parts.length === 3) {
    const f = FIXTURES.find((x) => x.id === Number(parts[2]));
    if (!f) throw new MockHttpError(404, 'Match not found');
    return detail(f, now);
  }
  if (parts[1] === 'clans' && parts.length === 2) {
    return { clans: CLAN_BASE.map(clanSummary).sort((a, b) => b.wins - a.wins) };
  }
  if (parts[1] === 'clans' && parts.length === 3) {
    const c = clanDetail(Number(parts[2]), now);
    if (!c) throw new MockHttpError(404, 'Clan not found');
    return c;
  }
  if (parts[1] === 'leaderboard') {
    const w = url.searchParams.get('window');
    return leaderboard(w === '1d' || w === '30d' ? w : '7d');
  }
  if (parts[1] === 'vault') return vault();
  if (parts[1] === 'user' && parts.length === 3) return user(parts[2], now);
  throw new MockHttpError(404, 'Not found');
}
