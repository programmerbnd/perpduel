import type { CSSProperties, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { MatchDetail, MatchPlayer, PnlSeries, RatingDelta, Tape } from '../api/types';
import { bpsPct, DASH, usd, usdc } from '../lib/format';
import { ranked, sideAvg, tugShare } from '../lib/match';
import { Pnl } from './Bits';
import { Delta, lev, LevGauge, num, PlayerLink, Sparkline, TierEmblem, tierName, useLeadPulse } from './Game';

interface BoardProps {
  m: MatchDetail;
  /** Connected address, to mark the viewer's own row. */
  me?: string;
}

const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const isMe = (p: MatchPlayer, me?: string) => !!me && eq(p.address, me);

const tapeOf = (m: MatchDetail, p: MatchPlayer | undefined): Tape | undefined => (p ? m.tape?.find((t) => eq(t.address, p.address)) : undefined);
const seriesOf = (m: MatchDetail, p: MatchPlayer | undefined): PnlSeries['points'] | undefined =>
  p ? m.series?.find((s) => eq(s.address, p.address))?.points : undefined;
const deltaOf = (m: MatchDetail, p: MatchPlayer | undefined): RatingDelta | undefined =>
  p ? m.ratingDeltas?.find((d) => eq(d.address, p.address)) : undefined;

function Flags({ p, t }: { p: MatchPlayer; t?: Tape }) {
  return (
    <>
      {t?.liquidated ? (
        <span className="flag flag-liq" title="Liquidated during this match. No rating gain.">
          Liquidated
        </span>
      ) : null}
      {p.noEquity ? (
        <span className="flag" title="Starting equity was under the minimum, so this score counts as 0.">
          No equity
        </span>
      ) : null}
    </>
  );
}

/** The split bar under a head-to-head. The leading side is lit and pulses when the lead changes hands. */
function Tug({ a, b }: { a: number | null; b: number | null }) {
  const share = tugShare(a, b);
  const lead = a === null || b === null || a === b ? 0 : a > b ? 1 : 2;
  const pulse = useLeadPulse(lead === 0 ? null : lead);
  return (
    <div className={`tug ${pulse ? 'tug-pulse' : ''}`} aria-hidden="true">
      <div className={`tug-a ${lead === 1 ? 'on' : ''}`} style={{ width: `${share}%` }} />
      <div className={`tug-b ${lead === 2 ? 'on' : ''}`} />
      <div className="tug-mid" />
    </div>
  );
}

// ------------------------------------------------------------------ duel

function Corner({ m, p, side, lead, me, payout, full }: { m: MatchDetail; p: MatchPlayer | undefined; side: 'a' | 'b'; lead: boolean; me?: string; payout: boolean; full: boolean }) {
  if (!p) {
    return (
      <div className={`corner corner-${side} corner-empty`}>
        <span className={`slinger slinger-${side}`} aria-hidden="true" />
        <span className="corner-k">Open seat</span>
        <span className="corner-pnl pnl pnl-flat">{DASH}</span>
        <span className="corner-sub">Waiting for a challenger</span>
      </div>
    );
  }
  const t = tapeOf(m, p);
  return (
    <div className={`corner corner-${side} ${lead ? 'corner-lead' : ''} ${t?.liquidated ? 'corner-liq' : ''}`}>
      <span className={`slinger slinger-${side}`} aria-hidden="true" />
      <span className="corner-k">
        {full && t ? <TierEmblem tier={t.tier} size={26} /> : null}
        <PlayerLink p={p} me={me} />
      </span>
      <Pnl bps={p.pnlBps} className="corner-pnl" />
      {full ? <Sparkline points={seriesOf(m, p)} className="corner-spark" /> : null}
      <span className="corner-sub">
        {payout && p.payout !== null ? `Paid ${usdc(p.payout)} USDC` : `Start equity ${usd(p.e0)}`} <Flags p={p} t={t} /> {full ? <Delta d={deltaOf(m, p)} /> : null}
      </span>
    </div>
  );
}

/** The classic side-by-side comparison. Only rows the server sent are shown. */
function TaleOfTheTape({ a, b }: { a: Tape | undefined; b: Tape | undefined }) {
  if (!a && !b) return null;
  const row = (label: string, f: (t: Tape) => ReactNode) => (
    <div className="tot-row">
      <span className="tot-a">{a ? f(a) : DASH}</span>
      <span className="tot-l">{label}</span>
      <span className="tot-b">{b ? f(b) : DASH}</span>
    </div>
  );
  return (
    <div className="tot" aria-label="The draw">
      {row('Tier', (t) => (t.tier ? tierName(t.tier) : DASH))}
      {row('Rating', (t) => num(t.rating))}
      {row('Record', (t) => `${t.wins}-${t.losses}`)}
      {row('Streak', (t) => (t.streak > 0 ? `${t.streak} W` : DASH))}
      {row('Level', (t) => num(t.level))}
      {row('Head to head', (t) => t.h2h ?? DASH)}
      {row('Peak leverage', (t) => lev(t.peakLev))}
    </div>
  );
}

/** Two gunslingers facing each other, the tug of war, and the draw. */
export function DuelBoard({ m, me, compact = false }: BoardProps & { compact?: boolean }) {
  const order = m.result ? ranked(m.players) : m.players;
  const [a, b] = order;
  const pa = a?.pnlBps ?? null;
  const pb = b?.pnlBps ?? null;
  const lead = pa === null || pb === null || pa === pb ? 0 : pa > pb ? 1 : 2;
  const settled = m.result?.outcome === 'settled';
  return (
    <div className="tape tape-duel">
      <div className="tape-row">
        <Corner m={m} p={a} side="a" lead={lead === 1} me={me} payout={settled} full={!compact} />
        <span className="tape-vs" aria-hidden="true">VS</span>
        <Corner m={m} p={b} side="b" lead={lead === 2} me={me} payout={settled} full={!compact} />
      </div>
      <Tug a={pa} b={pb} />
      {!compact ? <TaleOfTheTape a={tapeOf(m, a)} b={tapeOf(m, b)} /> : null}
    </div>
  );
}

// ------------------------------------------------------------ ranked ffa

/** Racing bars for rooms and tournaments: one lane per player, bar length is |pnl|. */
export function RankBoard({ m, me, limit }: BoardProps & { limit?: number }) {
  const rows = ranked(m.players);
  const shown = limit ? rows.slice(0, limit) : rows;
  const scale = Math.max(100, ...rows.map((p) => Math.abs(p.pnlBps ?? 0)));
  const scored = rows.some((p) => p.pnlBps !== null);
  const settled = m.result?.outcome === 'settled';
  const full = !limit;
  const pulse = useLeadPulse(scored && rows[0] ? rows[0].address : null);
  return (
    <ol className="board board-race">
      {shown.map((p, i) => {
        const inMoney = i < m.payoutBps.length;
        const w = p.pnlBps === null ? 0 : Math.round((Math.abs(p.pnlBps) / scale) * 100);
        const style = { '--w': `${w}%` } as CSSProperties;
        const t = tapeOf(m, p);
        const lead = scored && i === 0;
        return (
          <li
            key={p.address}
            className={`rk ${full ? 'rk-race' : ''} ${lead ? 'rk-lead' : ''} ${lead && pulse ? 'rk-pulse' : ''} ${isMe(p, me) ? 'rk-me' : ''} ${(p.pnlBps ?? 0) < 0 ? 'rk-neg' : ''}`}
            style={style}
          >
            <span className="rk-n">{i + 1}</span>
            <span className="rk-who">
              <span className="rk-name">
                {full && t ? <TierEmblem tier={t.tier} size={20} /> : null}
                <PlayerLink p={p} me={me} />
              </span>
              <span className="rk-sub">
                {settled && p.payout !== null && p.payout !== '0' ? (
                  <span className="rk-paid">Paid {usdc(p.payout)} USDC</span>
                ) : inMoney && scored && m.payoutBps.length > 1 ? (
                  <span className="rk-cut">{bpsPct(m.payoutBps[i])} of the prize</span>
                ) : p.e0 !== null ? (
                  <span>Start equity {usd(p.e0)}</span>
                ) : (
                  <span>Staked</span>
                )}{' '}
                <Flags p={p} t={t} /> {full ? <Delta d={deltaOf(m, p)} /> : null}
              </span>
              {full && t && scored ? <LevGauge value={t.peakLev} /> : null}
            </span>
            {full && scored ? <Sparkline points={seriesOf(m, p)} className="rk-spark" /> : null}
            {scored ? <Pnl bps={p.pnlBps} className="rk-pnl" /> : null}
          </li>
        );
      })}
      {limit && rows.length > limit ? <li className="rk-more">and {rows.length - limit} more</li> : null}
    </ol>
  );
}

// -------------------------------------------------------------- clan war

function Roster({ m, players, me, payout }: { m: MatchDetail; players: MatchPlayer[]; me?: string; payout: boolean }) {
  if (players.length === 0) return <p className="empty">No one has joined this side yet.</p>;
  return (
    <ul className="roster">
      {ranked(players).map((p) => {
        const t = tapeOf(m, p);
        return (
          <li key={p.address} className={isMe(p, me) ? 'roster-me' : ''}>
            <span className="roster-who">
              <PlayerLink p={p} me={me} />
              <span className="rk-sub">
                {payout && p.payout !== null && p.payout !== '0' ? `Paid ${usdc(p.payout)} USDC` : p.e0 !== null ? `Start equity ${usd(p.e0)}` : 'Staked'}
                {t && t.peakLev !== null ? `, peak lev ${lev(t.peakLev)}` : ''} <Flags p={p} t={t} /> <Delta d={deltaOf(m, p)} />
              </span>
            </span>
            <Pnl bps={p.pnlBps} />
          </li>
        );
      })}
    </ul>
  );
}

/** Team against team: side averages on top, rosters underneath. */
export function TeamBoard({ m, me, rosters = true }: BoardProps & { rosters?: boolean }) {
  const sideA = m.players.filter((p) => p.side === 1);
  const sideB = m.players.filter((p) => p.side === 2);
  const avgA = m.result?.avgA ?? sideAvg(m.players, 1);
  const avgB = m.result?.avgB ?? sideAvg(m.players, 2);
  const lead = avgA === null || avgB === null || avgA === avgB ? 0 : avgA > avgB ? 1 : 2;
  const settled = m.result?.outcome === 'settled';
  const head = (side: 'a' | 'b', clan: MatchDetail['clanA'], avg: number | null, count: number, on: boolean) => (
    <div className={`corner corner-${side} ${on ? 'corner-lead' : ''}`}>
      <span className="corner-k">
        {clan ? (
          <Link to={`/clans/${clan.id}`} className="name-t">
            {clan.name}
          </Link>
        ) : (
          DASH
        )}
      </span>
      <Pnl bps={avg} className="corner-pnl" />
      <span className="corner-sub">
        Team average, {count} of {m.maxPlayers} in
      </span>
    </div>
  );
  return (
    <div className="tape">
      <div className="tape-row">
        {head('a', m.clanA, avgA, sideA.length, lead === 1)}
        <span className="tape-vs" aria-hidden="true">VS</span>
        {head('b', m.clanB, avgB, sideB.length, lead === 2)}
      </div>
      <Tug a={avgA} b={avgB} />
      {rosters ? (
        <div className="rosters">
          <div>
            <h3 className="roster-h">{m.clanA?.name ?? 'Side A'}</h3>
            <Roster m={m} players={sideA} me={me} payout={settled} />
          </div>
          <div>
            <h3 className="roster-h">{m.clanB?.name ?? 'Side B'}</h3>
            <Roster m={m} players={sideB} me={me} payout={settled} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Picks the right board for the format. */
export function Scoreboard({ m, me, compact = false }: BoardProps & { compact?: boolean }) {
  if (m.mode === 'team') return <TeamBoard m={m} me={me} rosters={!compact} />;
  if (m.maxPlayers === 2) return <DuelBoard m={m} me={me} compact={compact} />;
  if (m.players.length === 0) return <p className="empty">No one has joined yet.</p>;
  return <RankBoard m={m} me={me} limit={compact ? 5 : undefined} />;
}
