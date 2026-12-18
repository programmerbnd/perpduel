import { Link } from 'react-router-dom';
import type { MatchSummary } from '../api/types';
import { span, usdc } from '../lib/format';
import { grossPrize, matchTitle, phaseOf, seatsTotal } from '../lib/match';
import { FormatTag, MatchClock, PhaseTag } from './Bits';

/** One line of the card. The whole row is the link. */
export function MatchRow({ m, now }: { m: MatchSummary; now: number }) {
  const phase = phaseOf(m, now);
  return (
    <Link to={`/m/${m.id}`} className={`mrow mrow-${phase}`}>
      <span className="mrow-tags">
        <FormatTag m={m} />
        <PhaseTag phase={phase} />
      </span>
      <span className="mrow-title">{matchTitle(m)}</span>
      <span className="mrow-facts">
        <span>
          <b>{usdc(m.stake)}</b> USDC stake
        </span>
        <span>
          <b>{usdc(grossPrize(m))}</b> prize pool
        </span>
        <span>
          <b>
            {m.playerCount}/{seatsTotal(m)}
          </b>{' '}
          in
        </span>
        <span>
          <b>{span(m.endTs - m.startTs)}</b> long
        </span>
      </span>
      <span className="mrow-clock">
        <MatchClock m={m} now={now} />
      </span>
    </Link>
  );
}
