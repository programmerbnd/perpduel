import type { ReactNode } from 'react';
import type { MatchSummary } from '../api/types';
import { clock, pnl, pnlTone } from '../lib/format';
import { FORMAT_LABEL, phaseOf, type Phase } from '../lib/match';

/** A section: optional "/01" index, uppercase title, small caption on the right, hairline above. */
export function Sec({ n, title, aside, children }: { n?: string; title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="sec">
      <header className="sec-h">
        <h2>
          {n ? <span className="sec-n">/{n}</span> : null}
          {title}
        </h2>
        {aside ? <div className="sec-aside">{aside}</div> : null}
      </header>
      {children}
    </section>
  );
}

/**
 * A landing chapter: giant heading on the left, a short uppercase caption on the right, a hairline,
 * then a two-column row of tiny labels. `title` may carry an <em> for the greyed accent word.
 */
export function Chapter({
  id,
  title,
  caption,
  left,
  right,
  children,
}: {
  id?: string;
  title: ReactNode;
  caption?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="chapter" id={id}>
      <header className="chapter-h" data-rv="">
        <h2 className="display">{title}</h2>
        {caption ? <p className="caption">{caption}</p> : null}
      </header>
      {left || right ? (
        <div className="labels" data-rv="">
          <span>{left}</span>
          <span>{right}</span>
        </div>
      ) : (
        <div className="labels labels-empty" />
      )}
      {children}
    </section>
  );
}

/** A full-width hairline row: "/01" on the left, title and a line in the middle, a tag on the right. */
export function IndexRow({ n, title, tag, children }: { n: string; title: ReactNode; tag?: ReactNode; children?: ReactNode }) {
  return (
    <li className="irow" data-rv="">
      <span className="irow-n">/{n}</span>
      <span className="irow-t">{title}</span>
      <span className="irow-d">{children}</span>
      {tag ? <span className="irow-tag">{tag}</span> : null}
    </li>
  );
}

/** A ticking figure with every digit in a cell of the same width, so the face does not shift as it counts. */
export function Digits({ text }: { text: string }) {
  return (
    <>
      {text.split('').map((c, i) =>
        c >= '0' && c <= '9' ? (
          <span key={i} className="dg">
            {c}
          </span>
        ) : (
          c
        ),
      )}
    </>
  );
}

export function Pnl({ bps, className = '' }: { bps: number | null | undefined; className?: string }) {
  return <span className={`pnl pnl-${pnlTone(bps)} ${className}`}>{pnl(bps)}</span>;
}

export function PhaseTag({ phase }: { phase: Phase }) {
  if (phase === 'live') {
    return (
      <span className="tag tag-live">
        <span className="blink" aria-hidden="true" />
        Live
      </span>
    );
  }
  if (phase === 'open') return <span className="tag tag-line">Open</span>;
  if (phase === 'scoring') return <span className="tag tag-line">Scoring</span>;
  return <span className="tag tag-dim">Final</span>;
}

export function FormatTag({ m }: { m: Pick<MatchSummary, 'format'> }) {
  return <span className="tag tag-solid">{FORMAT_LABEL[m.format]}</span>;
}

const CLOCK_LABEL: Record<Phase, string> = {
  open: 'Starts in',
  live: 'Time left',
  scoring: 'Time is up',
  done: 'Final',
};

/** The match clock: counts down to the start, then to the end. */
export function MatchClock({ m, now, big = false }: { m: Pick<MatchSummary, 'state' | 'startTs' | 'endTs'>; now: number; big?: boolean }) {
  const phase = phaseOf(m, now);
  const secs = phase === 'open' ? m.startTs - now : phase === 'live' ? m.endTs - now : 0;
  const face = phase === 'open' || phase === 'live' ? clock(secs) : '00:00';
  return (
    <div className={`clock ${big ? 'clock-big' : ''} clock-${phase}`} role="timer" aria-label={`${CLOCK_LABEL[phase]} ${face}`}>
      <span className="clock-l">{CLOCK_LABEL[phase]}</span>
      <span className="clock-t">
        <Digits text={face} />
      </span>
    </div>
  );
}

export function Loading({ what = 'Loading' }: { what?: string }) {
  return <p className="empty">{what}...</p>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty empty-art">{children}</p>;
}

export function ErrorNote({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : 'Something went wrong.';
  return <p className="msg msg-err">{message}</p>;
}
