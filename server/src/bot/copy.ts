// Every line the bot says about a match lives here so the tone stays in one place.
// Rules: short, perpduel commentator, light on emoji, no em dashes, never call scoring trustless.

import type { Board, BoardRow } from '../boards.js';
import { formatOf } from '../boards.js';
import type { MatchRow } from '../db.js';
import { fmtBps, fmtDuration, fmtUsdc, shortAddr } from '../util/format.js';

export const SCORING_NOTE = "Keeper-scored from Hyperliquid's API, with a veto window.";
export const SCORING_LONG =
  "Scoring is keeper-scored from Hyperliquid's API, with a veto window before a result is final. " +
  'On-chain precompile scoring comes when Elysium ships it.';

export const nameOf = (r: { username: string | null; address: string }): string =>
  r.username ? `@${r.username}` : shortAddr(r.address);

const pick = <T>(xs: T[], seed: number): T => xs[Math.abs(seed) % xs.length];

const WIN_TAUNTS = [
  'Somebody check on the other side of the street.',
  'That one was not close.',
  'Steady hands, heavy pot.',
  'The chart did the talking.',
  'Rematch? The town wants a rematch.',
  'Textbook. Put it on the highlight reel.',
];

const CLOSE_TAUNTS = ['Hair trigger. Barely a tick in it.', 'Decided by a whisker. Run it back.', 'That is as tight as it gets.'];

const LIVE_LINES = ['Holsters loose. No excuses.', 'Trade well or get carried out.', 'May the best book win.', 'Charts open, mercy closed.'];

const LABEL: Record<string, string> = { duel: 'DUEL', room: 'ROOM', tournament: 'TOURNAMENT', clanwar: 'CLAN WAR' };

export function matchLabel(m: MatchRow): string {
  return `${LABEL[formatOf(m)]} #${m.id}`;
}

export function potOf(m: MatchRow, players: number): bigint {
  return BigInt(m.stake) * BigInt(players) + BigInt(m.bonus || '0');
}

export function matchLine(m: MatchRow, players: number, now: number): string {
  const seats = m.mode === 1 ? `${m.max_players} per side` : `${players}/${m.max_players} in`;
  let when: string;
  if (m.state !== 'open') when = m.state;
  else if (now < m.start_ts) when = `starts in ${fmtDuration(m.start_ts - now)}`;
  else if (now < m.end_ts) when = `LIVE, ${fmtDuration(m.end_ts - now)} left`;
  else when = 'ended, waiting on final scores';
  return `${matchLabel(m)}: ${fmtUsdc(m.stake)} USDC stake, ${seats}, ${when}`;
}

export function joinedText(m: MatchRow, who: string, count: number, webUrl: string): string {
  const seats = m.mode === 1 ? `${count} gunslingers signed` : `${count}/${m.max_players} seats taken`;
  const full = m.mode === 0 && count >= m.max_players ? ' No seats left.' : '';
  return `${who} steps into the street for ${matchLabel(m)}. ${seats}.${full}\n${webUrl}/m/${m.id}`;
}

function rowLine(r: BoardRow, i: number): string {
  const flag = r.noEquity ? ' (no equity, scored 0)' : '';
  return `${i + 1}. ${nameOf(r)} ${fmtBps(r.pnlBps)}${flag}`;
}

function teamLines(b: Board, clanA: string, clanB: string): string[] {
  const lines = [`${clanA}: ${fmtBps(b.avgA)} avg`, `${clanB}: ${fmtBps(b.avgB)} avg`];
  const side = (s: number) => b.rows.filter((r) => r.side === s).map((r) => `  ${nameOf(r)} ${fmtBps(r.pnlBps)}`);
  return [lines[0], ...side(1), lines[1], ...side(2)];
}

export function liveText(b: Board, clanA: string, clanB: string, webUrl: string): string {
  const m = b.match;
  const n = b.rows.length;
  const head = `HIGH NOON. ${matchLabel(m)} is live. ${fmtDuration(m.end_ts - m.start_ts)} on the clock, ${fmtUsdc(potOf(m, n))} USDC in the pot.`;
  const who =
    m.mode === 1
      ? `${clanA} vs ${clanB}, ${n} gunslingers`
      : n > 0
        ? b.rows.map(nameOf).join(' vs ')
        : 'Nobody showed.';
  const under = m.mode === 0 ? n < 2 : !b.rows.some((r) => r.side === 1) || !b.rows.some((r) => r.side === 2);
  if (under) {
    return `${matchLabel(m)} reached high noon short on gunslingers. It will be called off and stakes refunded.`;
  }
  return `${head}\n${who}\n${pick(LIVE_LINES, m.id)}\n${webUrl}/m/${m.id}`;
}

export function boardText(b: Board, clanA: string, clanB: string): string {
  const m = b.match;
  let status: string;
  switch (b.phase) {
    case 'open':
      status = `starts in ${fmtDuration(m.start_ts - b.now)}`;
      break;
    case 'live':
      status = `${fmtDuration(m.end_ts - b.now)} left`;
      break;
    case 'ended':
      status = 'last shot fired, scores in the veto window';
      break;
    case 'settled':
      status = 'final';
      break;
    default:
      status = 'called off';
  }
  const head = `${matchLabel(m)} | ${status}`;
  if (b.rows.length === 0) return `${head}\nNo gunslingers yet.`;
  const body = m.mode === 1 ? teamLines(b, clanA, clanB) : b.rows.map(rowLine);
  return [head, ...body].join('\n');
}

export function finalText(b: Board, clanA: string, clanB: string, webUrl: string): string {
  const m = b.match;
  const claim = `Claim: ${webUrl}/claim`;
  if (m.state === 'voided' || m.draw === 1) {
    const why = m.draw === 1 ? 'dead even, a draw' : (m.void_reason ?? 'called off');
    return `${matchLabel(m)} is off: ${why}. Every stake is back in your claimable balance.\n${claim}`;
  }
  const prize = fmtUsdc(m.prize ?? '0');
  if (m.mode === 1) {
    const aWon = m.winning_side === 1;
    const winner = aWon ? clanA : clanB;
    const loser = aWon ? clanB : clanA;
    const wAvg = aWon ? m.avg_a : m.avg_b;
    const lAvg = aWon ? m.avg_b : m.avg_a;
    const gap = Math.abs((wAvg ?? 0) - (lAvg ?? 0));
    return [
      `WAR OVER. ${matchLabel(m)} goes to ${winner}.`,
      `${winner} ${fmtBps(wAvg)} avg, ${loser} ${fmtBps(lAvg)} avg.`,
      `Winners split ${prize} USDC.`,
      gap < 50 ? pick(CLOSE_TAUNTS, m.id) : pick(WIN_TAUNTS, m.id),
      claim,
      SCORING_NOTE,
    ].join('\n');
  }
  const lines = b.rows.map((r, i) => {
    const paid = r.payout && r.payout > 0n ? ` takes ${fmtUsdc(r.payout)} USDC` : '';
    return `${rowLine(r, i)}${paid}`;
  });
  const gap = b.rows.length >= 2 ? Math.abs((b.rows[0].pnlBps ?? 0) - (b.rows[1].pnlBps ?? 0)) : 1000;
  return [
    `LAST SHOT. ${matchLabel(m)}, ${prize} USDC prize.`,
    ...lines,
    gap < 50 ? pick(CLOSE_TAUNTS, m.id) : pick(WIN_TAUNTS, m.id),
    claim,
    SCORING_NOTE,
  ].join('\n');
}

// ------------------------------------------------------------ game layer

export interface TapeLine {
  address: string;
  username: string | null;
  tier: string;
  rating: number | null;
  wins: number;
  losses: number;
  streak: number;
  belt: boolean;
  /** Bounty price in USDC base units, null when there is none. */
  bounty: string | null;
}

const fighter = (t: { tier: string; rating: number | null }): string => (t.rating === null ? t.tier : `${t.tier} ${t.rating}`);

/** The draw: one line per gunslinger, plus the head-to-head for a duel. */
export function tapeText(tapes: TapeLine[], h2h: { aWins: number; bWins: number; duels: number } | null): string[] {
  const lines = tapes.slice(0, 8).map((t) => {
    const bits = [`${fighter(t)}`, `${t.wins}W ${t.losses}L`];
    if (t.streak >= 2) bits.push(`${t.streak} straight`);
    if (t.belt) bits.push('Sheriff');
    if (t.bounty !== null) bits.push(BigInt(t.bounty) > 0n ? `bounty ${fmtUsdc(t.bounty)} USDC` : 'bounty on their head');
    return `${nameOf(t)}: ${bits.join(', ')}`;
  });
  if (tapes.length > 8) lines.push(`and ${tapes.length - 8} more`);
  if (h2h && tapes.length === 2) {
    lines.push(h2h.duels === 0 ? 'Head to head: first meeting.' : `Head to head: ${nameOf(tapes[0])} ${h2h.aWins}, ${nameOf(tapes[1])} ${h2h.bWins}.`);
  }
  return ['THE DRAW', ...lines];
}

export interface ResultLine {
  address: string;
  username: string | null;
  rated: boolean;
  delta: number;
  before: number;
  after: number;
  badges: string[];
  bounty: 'placed' | 'cleared' | null;
}

const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));

/** Rating moves, new badges, Star and bounty news for the result post. */
export function resultExtras(rows: ResultLine[], badgeName: (id: string) => string, beltLine: string | null): string[] {
  const out: string[] = [];
  const rated = rows.filter((r) => r.rated);
  if (rows.length > 0 && rated.length === 0) out.push('Exhibition: no ratings moved.');
  if (rated.length > 0) {
    const shown = rated.slice(0, 8).map((r) => `${nameOf(r)} ${r.before} to ${r.after} (${signed(r.delta)})`);
    out.push(`Ratings: ${shown.join(', ')}${rated.length > 8 ? ', ...' : ''}`);
  }
  const badges = rows.filter((r) => r.badges.length > 0).map((r) => `${nameOf(r)} earns ${r.badges.map(badgeName).join(', ')}`);
  if (badges.length) out.push(`New badges: ${badges.join('. ')}.`);
  if (beltLine) out.push(beltLine);
  for (const r of rows) {
    if (r.bounty === 'placed') out.push(`${nameOf(r)} is on a tear. There is a bounty on their head now.`);
    if (r.bounty === 'cleared') out.push(`The bounty on ${nameOf(r)} is off. Streak over.`);
  }
  return out;
}

export function leadText(m: MatchRow, leader: string, leaderBps: number | null, chaser: string, chaserBps: number | null): string {
  return `LEAD CHANGE in ${matchLabel(m)}. ${leader} takes over at ${fmtBps(leaderBps)}, ${chaser} is chasing at ${fmtBps(chaserBps)}.`;
}

export function comebackText(m: MatchRow, leader: string, leaderBps: number | null, downBps: number): string {
  return `COMEBACK. ${leader} was down ${(downBps / 100).toFixed(2)} points in ${matchLabel(m)} and now leads at ${fmtBps(leaderBps)}. Do not blink.`;
}

export function liquidationText(m: MatchRow, who: string): string {
  return `LIQUIDATED. ${who} just got wiped in ${matchLabel(m)}. Somebody fetch the undertaker. No rating gain from this one.`;
}

export function halfwayText(b: Board, clanA: string, clanB: string): string {
  return `HALFWAY. ${boardText(b, clanA, clanB)}`;
}

export function finalMinuteText(m: MatchRow, leader: string | null, leaderBps: number | null): string {
  const lead = leader ? ` ${leader} leads at ${fmtBps(leaderBps)}.` : '';
  return `FINAL MINUTE. ${matchLabel(m)} closes in 60s.${lead} Last chance to draw.`;
}

export function bountyPaidText(m: MatchRow, holder: string, amount: bigint): string {
  return `BOUNTY. The vault puts ${fmtUsdc(amount)} USDC on ${holder} in ${matchLabel(m)}. Whoever wins the duel takes it.`;
}
