// PerpDuel game rules. Pure math and constants, no I/O. GAME.md is the source of truth.

export const START_RATING = 1000;
export const CLAN_K = 32;
export const USDC = 1_000_000n;
export const DAY = 86_400;
export const WEEK = 7 * DAY;
export const SEASON_SEC = 4 * WEEK;
export const REVENGE_WINDOW_SEC = 30 * 60;
export const BELT_MIN_STAKE = 10n * USDC;
export const BOUNTY_RATING_GAP = 300;

// ------------------------------------------------------------------ rating

export const TIERS: { name: string; min: number }[] = [
  { name: 'Greenhorn', min: -Infinity },
  { name: 'Drifter', min: 900 },
  { name: 'Ranch Hand', min: 1000 },
  { name: 'Deputy', min: 1100 },
  { name: 'Gunslinger', min: 1200 },
  { name: 'Sharpshooter', min: 1300 },
  { name: 'Marshal', min: 1400 },
  { name: 'Legend', min: 1550 },
];
export const UNRANKED = 'Unranked';
export const RANKED_AFTER = 5;

/** Index into TIERS, or -1 while a player has fewer than 5 rated matches. */
export function tierIndex(rating: number, ratedMatches: number): number {
  if (ratedMatches < RANKED_AFTER) return -1;
  let i = 0;
  for (let k = 0; k < TIERS.length; k++) if (rating >= TIERS[k].min) i = k;
  return i;
}

export const tierName = (index: number): string => (index < 0 ? UNRANKED : TIERS[index].name);
export const tierOf = (rating: number, ratedMatches: number): string => tierName(tierIndex(rating, ratedMatches));

/** Elo expectation of a player rated `ra` against `rb`. */
export function expected(ra: number, rb: number): number {
  return 1 / (1 + 10 ** ((rb - ra) / 400));
}

/** K is 40 for the first 10 rated matches and for 5 matches after a season reset, then 24. */
export function kFactor(ratedMatches: number, seasonBoost: number): number {
  return ratedMatches < 10 || seasonBoost > 0 ? 40 : 24;
}

/** Stake multiplier: 0.5 under 5 USDC, 1.0 for 5 to 49.99, 1.25 for 50 and up. */
export function stakeMult(stake: bigint): number {
  if (stake < 5n * USDC) return 0.5;
  if (stake < 50n * USDC) return 1;
  return 1.25;
}

/** Risk factor on rating gains. An unknown leverage is not punished. */
export function riskFactor(peakLev: number | null): number {
  if (peakLev === null || peakLev <= 10) return 1;
  if (peakLev <= 20) return 0.75;
  return 0.5;
}

/** Ratings are whole numbers. Halves round away from zero so wins and losses mirror. */
export function roundDelta(x: number): number {
  const r = Math.round(Math.abs(x) + 1e-9);
  return x < 0 ? -r : r;
}

/** Gains are scaled by the risk factor and wiped by a liquidation. Losses are never reduced. */
export function applyRisk(raw: number, peakLev: number | null, liquidated: boolean): number {
  if (raw <= 0) return raw;
  if (liquidated) return 0;
  return raw * riskFactor(peakLev);
}

export function softReset(rating: number): number {
  return START_RATING + roundDelta(0.5 * (rating - START_RATING));
}

// ---------------------------------------------------------------- xp, level

export const XP = {
  played: 20,
  duelWin: 30,
  ffaPerPlace: 10,
  ffaCap: 60,
  clanWin: 25,
  firstOfDay: 15,
  upset: 20,
  cleanWin: 15,
  revenge: 25,
  beltDefence: 40,
  bountyWin: 50,
  badge: 25,
  matchesPerDay: 10,
} as const;

/** Total XP needed to reach a level. Inverse of level = floor((1 + sqrt(1 + 0.08 * xp)) / 2). */
export const xpForLevel = (level: number): number => 50 * level * (level - 1);

export function levelOf(xp: number): number {
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + 0.08 * Math.max(0, xp))) / 2));
  while (xpForLevel(level + 1) <= xp) level++;
  while (level > 1 && xpForLevel(level) > xp) level--;
  return level;
}

// ------------------------------------------------------------------ badges

export interface BadgeDef {
  id: string;
  name: string;
  desc: string;
}

export const BADGES: BadgeDef[] = [
  { id: 'first_blood', name: 'First Blood', desc: 'Won a rated match for the first time.' },
  { id: 'glass_jaw', name: 'Boot Hill', desc: 'Got liquidated in the middle of a live match.' },
  { id: 'towel_thrown', name: 'White Flag', desc: 'Finished a match down 50% or worse.' },
  { id: 'shadowboxer', name: 'No Show', desc: 'Entered a match and never placed a trade.' },
  { id: 'least_worst', name: 'Least Worst', desc: 'Won a match while losing money.' },
  { id: 'knockout', name: 'Dead Eye', desc: 'Won a duel by 20 points of PnL or more.' },
  { id: 'photo_finish', name: 'Hair Trigger', desc: 'Won a duel by less than a quarter of a point.' },
  { id: 'rope_a_dope', name: 'Last Bullet', desc: 'Won a duel after trailing with a quarter of the clock left.' },
  { id: 'giant_killer', name: 'Giant Killer', desc: 'Beat someone rated 200 or more above them.' },
  { id: 'hat_trick', name: 'Hat Trick', desc: 'Won 3 in a row.' },
  { id: 'on_fire', name: 'On Fire', desc: 'Won 5 in a row.' },
  { id: 'punching_bag', name: 'Target Practice', desc: 'Lost 5 in a row. Still showing up.' },
  { id: 'owned', name: 'Owned', desc: 'Lost 3 straight duels to the same opponent.' },
  { id: 'paid_in_full', name: 'Paid in Full', desc: 'Called a revenge rematch and won it.' },
  { id: 'bounty_hunter', name: 'Bounty Hunter', desc: 'Beat a gunslinger with a bounty on their head.' },
  { id: 'iron_chin', name: 'Bulletproof', desc: '10 straight matches with no liquidation and nothing worse than down 20%.' },
  { id: 'technician', name: 'Steady Hand', desc: 'Won 5 matches without going past 5x leverage.' },
  { id: 'long_reign', name: 'Long Arm of the Law', desc: 'Kept a group Star 5 times.' },
  { id: 'clan_carry', name: 'Clan Carry', desc: 'Top PnL on the winning side while the rest of the clan was in the red.' },
  { id: 'dead_weight', name: 'Dead Weight', desc: 'Worst PnL on the losing side, down 10% or more.' },
];

export const BADGE_BY_ID = new Map(BADGES.map((b) => [b.id, b]));

// ----------------------------------------------------------------- seasons

export const utcDay = (ts: number): number => Math.floor(ts / DAY);

/** Monday 00:00 UTC on or before ts. 1970-01-01 was a Thursday. */
export function mondayOnOrBefore(ts: number): number {
  const day = utcDay(ts);
  return (day - ((day + 3) % 7)) * DAY;
}

export interface SeasonInfo {
  number: number;
  startTs: number;
  endTs: number;
}

/** The season `ts` falls in, given the start of season 1. Times before season 1 are season 1. */
export function seasonAt(season1Start: number, ts: number): SeasonInfo {
  const n = Math.max(1, Math.floor((ts - season1Start) / SEASON_SEC) + 1);
  const startTs = season1Start + (n - 1) * SEASON_SEC;
  return { number: n, startTs, endTs: startTs + SEASON_SEC };
}

// ------------------------------------------------------------- vault money

const pct = (v: bigint, bps: number): bigint => (v * BigInt(bps)) / 10_000n;
const min = (...xs: bigint[]): bigint => xs.reduce((a, b) => (b < a ? b : a));

/** min(0.5% of vault + 0.25% per win past the third, 2% of vault, 50 USDC). */
export function bountyPrice(vault: bigint, streak: number): bigint {
  if (streak < 3 || vault <= 0n) return 0n;
  return min(pct(vault, 50) + pct(vault, 25) * BigInt(streak - 3), pct(vault, 200), 50n * USDC);
}

export type EventKind = 'sparring' | 'fnf' | 'clansunday' | 'finale';
export type OutflowKind = EventKind | 'bounty';

export const EVENTS: Record<EventKind, { name: string; stake: bigint; duration: number; payoutBps: number[]; bonusBps: number; bonusMax: bigint }> = {
  sparring: { name: 'Daily Draw', stake: 5n * USDC, duration: 3600, payoutBps: [10_000], bonusBps: 25, bonusMax: 25n * USDC },
  fnf: { name: 'Friday Showdown', stake: 10n * USDC, duration: DAY, payoutBps: [6000, 3000, 1000], bonusBps: 300, bonusMax: 300n * USDC },
  clansunday: { name: 'Sunday Range War', stake: 10n * USDC, duration: 4 * 3600, payoutBps: [], bonusBps: 200, bonusMax: 200n * USDC },
  finale: { name: 'Season Finale', stake: 1n * USDC, duration: DAY, payoutBps: [5000, 3000, 2000], bonusBps: 1000, bonusMax: 2000n * USDC },
};

/** The sponsor bonus an event asks for at this vault balance, before the 7 day caps. */
export function eventBonus(kind: EventKind, vault: bigint): bigint {
  if (vault <= 0n) return 0n;
  return min(pct(vault, EVENTS[kind].bonusBps), EVENTS[kind].bonusMax);
}

export const AUTO_CAP_BPS = 800;
export const GROUP_BOUNTY_CAP_BPS = 100;
export const autoCap = (vault: bigint): bigint => pct(vault, AUTO_CAP_BPS);
export const groupBountyCap = (vault: bigint): bigint => pct(vault, GROUP_BOUNTY_CAP_BPS);

/** Next start of a scheduled event strictly after `now` minus nothing: the first occurrence with startTs > now. */
export function nextEventStart(kind: Exclude<EventKind, 'finale'>, now: number): number {
  const monday = mondayOnOrBefore(now);
  const offsets: Record<string, number[]> = {
    sparring: [0, 1, 2, 3, 4, 5, 6].map((d) => d * DAY + 18 * 3600),
    fnf: [4 * DAY + 20 * 3600],
    clansunday: [6 * DAY + 16 * 3600],
  };
  for (const week of [0, 1]) {
    for (const off of offsets[kind]) {
      const ts = monday + week * WEEK + off;
      if (ts > now) return ts;
    }
  }
  return monday + 2 * WEEK + offsets[kind][0];
}
