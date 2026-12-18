// Game-layer pieces shared by the match page, profiles, the ladder and the home page.
// Everything here renders API values as they come. Missing or null shows a dash.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import type { MatchEvent, RatingDelta, Tier } from '../api/types';
import { ago, clock, DASH, who } from '../lib/format';
import { Digits } from './Bits';
import { cells } from './Pixel';

const same = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

// ------------------------------------------------------------------ tiers

const ORDER = ['unranked', 'greenhorn', 'drifter', 'ranch hand', 'deputy', 'gunslinger', 'sharpshooter', 'marshal', 'legend'];
/** Tier names from before the rename, in the same order, so a server that still sends them shows the new ones. */
const LEGACY = ['unranked', 'tomato can', 'journeyman', 'prospect', 'contender', 'gatekeeper', 'title challenger', 'champion', 'undisputed'];
const LABEL = ['Unranked', 'Greenhorn', 'Drifter', 'Ranch Hand', 'Deputy', 'Gunslinger', 'Sharpshooter', 'Marshal', 'Legend'];

/** 0 for Unranked or a tier name this build does not know, 1 (Greenhorn) to 8 (Legend). */
export function tierIndex(tier: Tier | null | undefined): number {
  const k = (tier ?? '').trim().toLowerCase();
  const i = ORDER.indexOf(k) >= 0 ? ORDER.indexOf(k) : LEGACY.indexOf(k);
  return i < 0 ? 0 : i;
}

/** The tier name to show. A name this build does not know is shown as sent, an empty one as Unranked. */
export function tierName(tier: Tier | null | undefined): string {
  const k = (tier ?? '').trim();
  if (!k) return 'Unranked';
  const i = tierIndex(k);
  return i > 0 || k.toLowerCase() === 'unranked' ? LABEL[i] : k;
}

const EM_W = 11;
const EM_H = 14;
const EM_OUTLINE = cells([
  [0, 3, 11],
  [0, 4, 1, 5],
  [10, 4, 1, 5],
  [0, 9, 2],
  [9, 9, 2],
  [1, 10, 2],
  [8, 10, 2],
  [2, 11, 2],
  [7, 11, 2],
  [3, 12, 2],
  [6, 12, 2],
  [4, 13, 3],
]);
const EM_FILL = cells([
  [0, 3, 11, 7],
  [1, 10, 9],
  [2, 11, 7],
  [3, 12, 5],
  [4, 13, 3],
]);
const EM_DOTTED = cells([
  [0, 3, 1],
  [2, 3, 1],
  [4, 3, 1],
  [6, 3, 1],
  [8, 3, 1],
  [10, 3, 1],
  [0, 5, 1],
  [10, 5, 1],
  [0, 7, 1],
  [10, 7, 1],
  [0, 9, 1],
  [10, 9, 1],
  [2, 11, 1],
  [8, 11, 1],
  [4, 13, 1],
  [6, 13, 1],
]);
const EM_CROWN_7 = cells([
  [3, 1, 5],
  [3, 0, 1],
  [5, 0, 1],
  [7, 0, 1],
]);
const EM_CROWN_8 = cells([
  [1, 1, 9],
  [1, 0, 1],
  [3, 0, 1],
  [5, 0, 1],
  [7, 0, 1],
  [9, 0, 1],
]);
/** Stripe rows per band. The lowest stripe of the middle band is shorter because the shield tapers. */
const EM_STRIPES: Record<string, [number, number, number][]> = {
  low: [
    [3, 5, 5],
    [3, 7, 5],
    [3, 9, 5],
  ],
  mid: [
    [3, 7, 5],
    [3, 9, 5],
    [4, 11, 3],
  ],
  top7: [
    [3, 6, 5],
    [3, 8, 5],
  ],
  top8: [
    [3, 5, 5],
    [3, 7, 5],
    [3, 9, 5],
  ],
};

/**
 * Tier emblem as pixel art on an 11 by 14 grid: a shield whose stripes, pip and crown grow with the tier.
 * Low tiers are outlined, the middle band adds a pip, Marshal and Legend are filled and crowned.
 * `size` is the wanted width. It snaps to a whole number of screen pixels per cell so straight edges stay crisp.
 */
export function TierEmblem({ tier, size = 40 }: { tier: Tier | null | undefined; size?: number }) {
  const i = tierIndex(tier);
  const band = i === 0 ? 'none' : i <= 3 ? 'low' : i <= 6 ? 'mid' : 'top';
  const count = i === 0 ? 0 : i <= 6 ? ((i - 1) % 3) + 1 : i === 7 ? 2 : 3;
  const stripes = band === 'none' ? [] : (EM_STRIPES[band === 'top' ? `top${i}` : band] ?? []).slice(0, count);
  const px = Math.max(1, Math.round(size / EM_W));
  return (
    <svg
      className={`emblem emblem-${band}`}
      width={px * EM_W}
      height={px * EM_H}
      viewBox={`0 0 ${EM_W} ${EM_H}`}
      role="img"
      shapeRendering="crispEdges"
      aria-label={tierName(tier)}
    >
      <title>{tierName(tier)}</title>
      {i === 7 ? <path className="emblem-crown" d={EM_CROWN_7} /> : null}
      {i === 8 ? <path className="emblem-crown" d={EM_CROWN_8} /> : null}
      <path className="emblem-shield" d={band === 'none' ? EM_DOTTED : band === 'top' ? EM_FILL : EM_OUTLINE} />
      {band === 'mid' ? <path className="emblem-pip" d={cells([[5, 5, 1]])} /> : null}
      {i === 0 ? <path className="emblem-mark" d={cells([[4, 7, 3]])} /> : null}
      {stripes.length > 0 ? <path className="emblem-mark" d={cells(stripes)} /> : null}
    </svg>
  );
}

/** A rating or level as a whole number, or a dash. */
export function num(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return DASH;
  return Math.round(n).toLocaleString('en-US');
}

/** Leverage as "12.4x", or a dash. */
export function lev(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return DASH;
  return `${n >= 100 ? Math.round(n) : n.toFixed(1)}x`;
}

// ------------------------------------------------------------------ names

/** A player's name, linking to their profile. */
export function PlayerLink({ p, me, className = '' }: { p: { address: string; username?: string | null }; me?: string; className?: string }) {
  return (
    <span className={`name ${className}`} title={p.address}>
      <Link to={`/p/${p.address}`} className="name-t">
        {who(p)}
      </Link>
      {same(p.address, me) ? <span className="tag tag-you">You</span> : null}
    </span>
  );
}

// ------------------------------------------------------------- sparkline

/** PnL over the match so far. The dashed line is zero. */
export function Sparkline({ points, className = '' }: { points: [number, number][] | undefined; className?: string }) {
  if (!points || points.length < 2) return <span className={`spark spark-empty ${className}`} aria-hidden="true" />;
  const t0 = points[0][0];
  const t1 = points[points.length - 1][0];
  const lo = Math.min(0, ...points.map((p) => p[1]));
  const hi = Math.max(0, ...points.map((p) => p[1]));
  const spanT = Math.max(1, t1 - t0);
  const spanV = Math.max(1, hi - lo);
  const x = (t: number) => ((t - t0) / spanT) * 100;
  const y = (v: number) => 26 - ((v - lo) / spanV) * 24;
  const last = points[points.length - 1][1];
  return (
    <svg className={`spark ${last < 0 ? 'spark-down' : 'spark-up'} ${className}`} viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true">
      <line className="spark-zero" x1="0" x2="100" y1={y(0)} y2={y(0)} />
      <polyline points={points.map((p) => `${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(' ')} />
    </svg>
  );
}

// ---------------------------------------------------------- leverage gauge

const LEV_MAX = 30;

/**
 * Peak leverage against the two lines that matter for rating: gains count in full up to 10x,
 * at 0.75 up to 20x and at half above that.
 */
export function LevGauge({ value }: { value: number | null | undefined }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return (
      <span className="levg levg-none">
        <span className="levg-l">Peak lev {DASH}</span>
      </span>
    );
  }
  const zone = value <= 10 ? 'ok' : value <= 20 ? 'warn' : 'hot';
  const factor = value <= 10 ? 'Rating gains count in full' : value <= 20 ? 'Rating gains count 0.75' : 'Rating gains count 0.5';
  return (
    <span className={`levg levg-${zone}`} title={`${factor} at this peak leverage. Losses are never reduced.`}>
      <span className="levg-l">Peak lev {lev(value)}</span>
      <span className="levg-bar" aria-hidden="true">
        <span className="levg-fill" style={{ width: `${(Math.min(value, LEV_MAX) / LEV_MAX) * 100}%` }} />
        <span className="levg-tick" style={{ left: `${(10 / LEV_MAX) * 100}%` }} />
        <span className="levg-tick" style={{ left: `${(20 / LEV_MAX) * 100}%` }} />
      </span>
    </span>
  );
}

// ---------------------------------------------------------------- deltas

/** Rating change after a settled match. */
export function Delta({ d }: { d: RatingDelta | undefined }) {
  if (!d) return null;
  if (!d.rated) {
    return (
      <span className="delta delta-exh" title="Exhibition for this player: no rating change.">
        Exhibition
      </span>
    );
  }
  const sign = d.delta > 0 ? '+' : '';
  return (
    <span className={`delta ${d.delta > 0 ? 'delta-up' : d.delta < 0 ? 'delta-down' : ''}`} title={`Rating ${num(d.before)} to ${num(d.after)}`}>
      {sign}
      {Math.round(d.delta)} <span className="delta-to">{num(d.after)}</span>
    </span>
  );
}

/** A signed rating change with no before and after. Null means exhibition. */
export function DeltaNum({ delta }: { delta: number | null | undefined }) {
  if (delta === null || delta === undefined) return <span className="delta delta-exh">Exh</span>;
  return <span className={`delta ${delta > 0 ? 'delta-up' : delta < 0 ? 'delta-down' : ''}`}>{`${delta > 0 ? '+' : ''}${Math.round(delta)}`}</span>;
}

// ------------------------------------------------------------- countdown

export function Countdown({ to, now, done = 'now' }: { to: number; now: number; done?: string }) {
  return (
    <span className="countdown">
      <Digits text={to > now ? clock(to - now) : done} />
    </span>
  );
}

// ----------------------------------------------------------------- ticker

const KIND: Record<string, string> = {
  start: 'Showdown',
  lead: 'Lead',
  liq: 'Liquidated',
  half: 'Half',
  final: 'Final min',
  comeback: 'Comeback',
  result: 'Result',
  join: 'Joined',
  bounty: 'Bounty',
  belt: 'Star',
};

/** Match moments, newest on top. */
export function Ticker({ events, now, limit = 12 }: { events: MatchEvent[]; now: number; limit?: number }) {
  const rows = [...events].reverse().slice(0, limit);
  return (
    <ol className="ticker">
      {rows.map((e, i) => (
        <li key={`${e.ts}-${e.kind}-${i}`} className={`ticker-${e.kind} ${i === 0 ? 'ticker-new' : ''}`}>
          <span className="ticker-k">{KIND[e.kind] ?? e.kind}</span>
          <span className="ticker-t">{e.text}</span>
          <span className="ticker-w">{ago(e.ts, now)}</span>
        </li>
      ))}
      {events.length > limit ? <li className="rk-more">and {events.length - limit} earlier</li> : null}
    </ol>
  );
}

// ------------------------------------------------------------ lead pulse

/** True for a moment after `leader` changes to another non-null value. Never on first render. */
export function useLeadPulse(leader: string | number | null): boolean {
  const prev = useRef(leader);
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (leader !== null && prev.current !== null && leader !== prev.current) {
      setOn(true);
      const t = setTimeout(() => setOn(false), 1400);
      prev.current = leader;
      return () => clearTimeout(t);
    }
    prev.current = leader;
    return undefined;
  }, [leader]);
  return on;
}

// --------------------------------------------------------------- xp bar

/** XP at which a level starts: the inverse of the level formula in the game rules. */
const levelFloor = (level: number) => 50 * level * (level - 1);

export function XpBar({ level, xp, xpNext }: { level: number; xp: number; xpNext: number }) {
  const floor = Math.min(levelFloor(level), xp);
  const share = xpNext > floor ? Math.max(0, Math.min(1, (xp - floor) / (xpNext - floor))) : 0;
  return (
    <div className="xp" role="img" aria-label={`Level ${level}, ${num(xp)} of ${num(xpNext)} XP`}>
      <div className="xp-h">
        <span className="xp-lv">Level {num(level)}</span>
        <span className="xp-n">
          {num(xp)} / {num(xpNext)} XP
        </span>
      </div>
      <div className="xp-bar">
        <div className="xp-fill" style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}

/** Small Sheriff (holds the Star) and bounty markers next to a name. */
export function Marks({ belt, bounty }: { belt?: boolean; bounty?: string | null }) {
  return (
    <>
      {belt ? <span className="tag tag-belt">Sheriff</span> : null}
      {bounty ? <span className="tag tag-bounty">Bounty</span> : null}
    </>
  );
}
