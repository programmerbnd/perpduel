import type { MatchFormat, MatchPlayer, MatchSummary } from '../api/types';

/**
 * open: before high noon. live: on the clock. scoring: the clock ran out and final scores are
 * being posted and waiting out the veto window. done: settled or voided on chain.
 */
export type Phase = 'open' | 'live' | 'scoring' | 'done';

export function phaseOf(m: Pick<MatchSummary, 'state' | 'startTs' | 'endTs'>, now: number): Phase {
  if (m.state === 'done') return 'done';
  if (now < m.startTs) return 'open';
  if (now < m.endTs) return 'live';
  return 'scoring';
}

export const FORMAT_LABEL: Record<MatchFormat, string> = {
  duel: 'Duel',
  room: 'Room',
  tournament: 'Tournament',
  clanwar: 'Clan war',
};

/** Pot plus sponsor bonus, before the fee. Base units. */
export function grossPrize(m: Pick<MatchSummary, 'pot' | 'bonus'>): bigint {
  return safeBig(m.pot) + safeBig(m.bonus);
}

/** What winners share if it settled with the current entries: pot minus fee, plus bonus. */
export function netPrize(m: Pick<MatchSummary, 'pot' | 'bonus' | 'feeBps'>): bigint {
  const pot = safeBig(m.pot);
  return pot - (pot * BigInt(m.feeBps)) / 10_000n + safeBig(m.bonus);
}

export function safeBig(v: string | null | undefined): bigint {
  try {
    return BigInt(v ?? '0');
  } catch {
    return 0n;
  }
}

export function seatsTotal(m: Pick<MatchSummary, 'mode' | 'maxPlayers'>): number {
  return m.mode === 'team' ? m.maxPlayers * 2 : m.maxPlayers;
}

/** Best first. Uses the final rank when there is one, otherwise the live score. */
export function ranked(players: MatchPlayer[]): MatchPlayer[] {
  return [...players].sort((a, b) => {
    if (a.rank !== null && b.rank !== null) return a.rank - b.rank;
    if (a.pnlBps === null && b.pnlBps === null) return 0;
    if (a.pnlBps === null) return 1;
    if (b.pnlBps === null) return -1;
    return b.pnlBps - a.pnlBps;
  });
}

/** Average score of a side, the way the Arena compares clan wars. Null when nothing is scored yet. */
export function sideAvg(players: MatchPlayer[], side: 1 | 2): number | null {
  const xs = players.filter((p) => p.side === side);
  if (xs.length === 0 || xs.some((p) => p.pnlBps === null)) return null;
  return Math.trunc(xs.reduce((a, p) => a + (p.pnlBps ?? 0), 0) / xs.length);
}

/** Where the head-to-head bar splits, as side A's share in percent (10 to 90). */
export function tugShare(a: number | null, b: number | null): number {
  if (a === null || b === null) return 50;
  const diff = a - b;
  const scale = Math.abs(a) + Math.abs(b) + 50;
  return Math.max(10, Math.min(90, 50 + (50 * diff) / scale));
}

export function matchTitle(m: MatchSummary): string {
  if (m.mode === 'team' && m.clanA && m.clanB) return `${m.clanA.name} vs ${m.clanB.name}`;
  return `${FORMAT_LABEL[m.format]} #${m.id}`;
}
