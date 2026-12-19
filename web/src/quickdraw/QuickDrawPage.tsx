import { useCallback, useEffect, useRef, useState } from 'react';
import type { Abi, Address } from 'viem';
import { BRAND } from '../brand';
import { BrandMark } from '../components/Pixel';
import { BTC, HOUSE, Outcome, PLAYER_ONE, PLAYER_TWO, Status, duelAbi, feedAbi, pub, reason, send } from './chain';

const DUEL = import.meta.env.VITE_QD_ADDRESS as Address | undefined;
const FEED = import.meta.env.VITE_QD_FEED as Address | undefined;

const DURATIONS = [
  [30, '30 s'],
  [60, '1 min'],
  [300, '5 min'],
] as const;

interface Duel {
  challenger: Address;
  opponent: Address;
  challengerLong: boolean;
  status: number;
  outcome: number;
  duration: number;
  startTime: bigint;
  endTime: bigint;
  openPrice: bigint;
  closePrice: bigint;
  openCoreBlock: bigint;
  closeCoreBlock: bigint;
}

interface Tally {
  wins: number;
  losses: number;
  draws: number;
}

interface Snapshot {
  id: bigint;
  duel: Duel | null;
  price: bigint;
  coreBlock: bigint;
  coreTimeMs: bigint;
  down: boolean;
  grace: number;
  chainMs: number;
  one: Tally;
  two: Tally;
}

const tally = (r: readonly [number, number, number]): Tally => ({ wins: r[0], losses: r[1], draws: r[2] });

async function read(duel: Address, feed: Address): Promise<Snapshot> {
  const [id, quote, down, grace, block, one, two] = await Promise.all([
    pub.readContract({ address: duel, abi: duelAbi, functionName: 'duelCount' }),
    pub.readContract({ address: feed, abi: feedAbi, functionName: 'quotes', args: [BTC] }),
    pub.readContract({ address: feed, abi: feedAbi, functionName: 'down' }),
    pub.readContract({ address: duel, abi: duelAbi, functionName: 'settleGrace' }),
    pub.getBlock(),
    pub.readContract({ address: duel, abi: duelAbi, functionName: 'records', args: [PLAYER_ONE] }),
    pub.readContract({ address: duel, abi: duelAbi, functionName: 'records', args: [PLAYER_TWO] }),
  ]);
  const d = id > 0n ? await pub.readContract({ address: duel, abi: duelAbi, functionName: 'getDuel', args: [id] }) : null;
  return {
    id,
    duel: d,
    price: quote[0],
    coreBlock: quote[1],
    coreTimeMs: quote[2],
    down,
    grace,
    chainMs: Number(block.timestamp) * 1000,
    one: tally(one),
    two: tally(two),
  };
}

/** HyperCore reports the BTC mark price in tenths of a dollar. */
function price(raw: bigint): string {
  const whole = raw / 10n;
  return `${whole.toLocaleString('en-US')}.${raw % 10n}`;
}

function move(open: bigint, now: bigint): { text: string; tone: 'up' | 'down' | 'flat' } {
  if (open === 0n || now === open) return { text: '0.000%', tone: 'flat' };
  const bps1000 = Number(((now - open) * 10_000_000n) / open) / 100_000;
  return { text: `${bps1000 > 0 ? '+' : ''}${bps1000.toFixed(3)}%`, tone: now > open ? 'up' : 'down' };
}

function clock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

function TallyLine({ t }: { t: Tally }) {
  return (
    <span className="qd-tally">
      {t.wins} W · {t.losses} L · {t.draws} D
    </span>
  );
}

export function QuickDrawPage() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [offline, setOffline] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [oneLong, setOneLong] = useState(true);
  const [duration, setDuration] = useState<number>(30);
  const [marketOn, setMarketOn] = useState(true);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null);
  const latest = useRef<Snapshot | null>(null);

  const refresh = useCallback(async () => {
    if (!DUEL || !FEED) return;
    try {
      const s = await read(DUEL, FEED);
      latest.current = s;
      setSnap(s);
      setOffline(null);
    } catch (e) {
      setOffline(reason(e));
    }
  }, []);

  useEffect(() => {
    void refresh();
    const poll = setInterval(() => void refresh(), 700);
    const tick = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [refresh]);

  // The stand-in market: a small random step once a second, written to the chain by the house seat.
  useEffect(() => {
    if (!FEED || !marketOn) return;
    const feed = FEED;
    const step = setInterval(() => {
      const s = latest.current;
      if (!s || s.down || s.price === 0n) return;
      const drift = BigInt(Math.round((Math.random() - 0.5) * 12)); // up to about 0.06% either way
      const next = s.price + (s.price * drift) / 10_000n;
      const stamp = BigInt(Math.max(Date.now(), s.chainMs));
      void send(HOUSE, feed, feedAbi as Abi, 'set', [BTC, next, s.coreBlock + 14n, stamp]).catch(() => undefined);
    }, 1000);
    return () => clearInterval(step);
  }, [marketOn]);

  const act = async (label: string, seat: number, address: Address, abi: Abi, fn: string, args: readonly unknown[]) => {
    setBusy(true);
    setNote(null);
    try {
      await send(seat, address, abi, fn, args);
      setNote({ text: label, bad: false });
    } catch (e) {
      setNote({ text: reason(e), bad: true });
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  if (!DUEL || !FEED) {
    return (
      <main className="wrap main qd">
        <h1 className="qd-h1">Quick Draw</h1>
        <p className="caption">
          No local deployment found. Run <code>npm run quickdraw:chain</code> in the web folder, then restart <code>npm run dev:quickdraw</code>.
        </p>
      </main>
    );
  }

  const duelAddr = DUEL;
  const feedAddr = FEED;
  const d = snap?.duel ?? null;
  const status = d?.status ?? Status.None;
  const live = status === Status.Live;
  const pending = status === Status.Pending;
  const over = status === Status.Settled || status === Status.Voided || status === Status.Cancelled;
  const idle = !d || over;

  const nowSec = now / 1000;
  const end = d ? Number(d.endTime) : 0;
  const left = live ? end - nowSec : 0;
  const rung = live && nowSec >= end + 1;
  const voidable = live && snap !== null && nowSec > end + snap.grace + 1;

  const oneIsLong = d && !idle ? d.challengerLong : oneLong;
  const drift = live && d && snap ? move(d.openPrice, snap.price) : null;
  const final = status === Status.Settled && d ? move(d.openPrice, d.closePrice) : null;
  const stale = snap !== null && now - Number(snap.coreTimeMs) > 10_000;

  let headline = 'Pick a side';
  let sub = 'Player one calls Long or Short and throws down the challenge.';
  if (pending) {
    headline = 'Challenge thrown';
    sub = 'Waiting for player two. The contract reads the opening price the moment they accept.';
  } else if (live && !rung) {
    headline = clock(left);
    sub = 'High noon. The clock is running on the chain.';
  } else if (voidable) {
    headline = 'No shot fired';
    sub = 'Nobody settled within the grace period. The duel can only be voided.';
  } else if (rung) {
    headline = 'Last shot';
    sub = 'The clock ran out. Anyone can settle: the contract reads the closing price and names the winner.';
  } else if (status === Status.Settled && d) {
    if (d.outcome === Outcome.Draw) {
      headline = 'Draw';
      sub = 'The price closed exactly where it opened.';
    } else {
      const longWon = d.outcome === Outcome.LongWon;
      headline = `${longWon === d.challengerLong ? 'Player one' : 'Player two'} wins`;
      sub = `${longWon ? 'Long' : 'Short'} took it. The market moved ${final?.text ?? ''} from the opening price.`;
    }
  } else if (status === Status.Voided) {
    headline = 'Voided';
    sub = 'No result. Nobody’s record changed.';
  } else if (status === Status.Cancelled) {
    headline = 'Withdrawn';
    sub = 'The challenge was withdrawn before it was accepted.';
  }

  const seat = (who: 'one' | 'two') => {
    const isOne = who === 'one';
    const long = isOne ? oneIsLong : !oneIsLong;
    const won =
      status === Status.Settled && d && d.outcome !== Outcome.Draw && (d.outcome === Outcome.LongWon) === (isOne ? d.challengerLong : !d.challengerLong);
    return (
      <section className={`qd-seat${won ? ' qd-won' : ''}`}>
        <div className="label">
          <span>{isOne ? 'Player one' : 'Player two'}</span>
          <span>{isOne ? 'Challenger' : 'Opponent'}</span>
        </div>
        <div className={`qd-side ${long ? 'qd-long' : 'qd-short'}`}>{long ? 'Long' : 'Short'}</div>
        <TallyLine t={snap ? (isOne ? snap.one : snap.two) : { wins: 0, losses: 0, draws: 0 }} />
        {isOne && idle ? (
          <>
            <div className="seg qd-seg" role="group" aria-label="Side">
              <button type="button" className={oneLong ? 'on' : ''} onClick={() => setOneLong(true)}>
                Long
              </button>
              <button type="button" className={oneLong ? '' : 'on'} onClick={() => setOneLong(false)}>
                Short
              </button>
            </div>
            <div className="seg qd-seg" role="group" aria-label="Clock">
              {DURATIONS.map(([sec, label]) => (
                <button key={sec} type="button" className={duration === sec ? 'on' : ''} onClick={() => setDuration(sec)}>
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-accent btn-block"
              disabled={busy}
              onClick={() =>
                act('Challenge thrown.', 0, duelAddr, duelAbi as Abi, 'challenge', [
                  PLAYER_TWO,
                  BTC,
                  oneLong,
                  duration,
                  BigInt(Math.floor(Math.max(Date.now(), snap?.chainMs ?? 0) / 1000) + 3600),
                ])
              }
            >
              {d ? 'Rematch' : 'Challenge'}
            </button>
          </>
        ) : null}
        {isOne && pending ? (
          <button type="button" className="btn btn-block" disabled={busy} onClick={() => act('Challenge withdrawn.', 0, duelAddr, duelAbi as Abi, 'cancel', [snap!.id])}>
            Withdraw
          </button>
        ) : null}
        {!isOne && pending ? (
          <button type="button" className="btn btn-accent btn-block" disabled={busy} onClick={() => act('Accepted. Opening price recorded.', 1, duelAddr, duelAbi as Abi, 'accept', [snap!.id])}>
            Accept the duel
          </button>
        ) : null}
      </section>
    );
  };

  return (
    <>
      <header className="top">
        <div className="wrap top-in">
          <a href="/" className="brand" aria-label={`${BRAND.name} home`}>
            <BrandMark />
            {BRAND.name}
          </a>
          <nav className="nav" aria-label="Main">
            <span>Quick Draw</span>
          </nav>
        </div>
      </header>
      <main className="wrap main qd">
        <div className="qd-warn label">
          <span>Local chain · Stand-in prices · Not a real market</span>
          <span>No money · No wallet</span>
        </div>

        {offline ? <p className="qd-note qd-bad">{offline}</p> : null}

        <section className="qd-board">
          <div className="qd-price">
            <div className="label">
              <span>BTC mark · stand-in</span>
              <span>{snap?.down ? 'Feed down' : stale ? 'Stale' : marketOn ? 'Ticking' : 'Frozen'}</span>
            </div>
            <div className={`qd-num${snap?.down || stale ? ' qd-dim' : ''}`}>{snap ? price(snap.price) : '······'}</div>
            <div className="qd-sub">
              {drift ? <span className={`qd-${drift.tone}`}>{drift.text} since the open</span> : final ? <span className={`qd-${final.tone}`}>{final.text} open to close</span> : <span>HyperCore block {snap ? snap.coreBlock.toString() : ''}</span>}
            </div>
          </div>
          <div className="qd-state">
            <h1 className="qd-h1">{headline}</h1>
            <p className="caption">{sub}</p>
            {d && (live || status === Status.Settled) ? (
              <dl className="qd-facts">
                <div>
                  <dt>Open</dt>
                  <dd>{price(d.openPrice)}</dd>
                </div>
                <div>
                  <dt>{status === Status.Settled ? 'Close' : 'Now'}</dt>
                  <dd>{price(status === Status.Settled ? d.closePrice : (snap?.price ?? 0n))}</dd>
                </div>
                <div>
                  <dt>Duel</dt>
                  <dd>#{snap?.id.toString()}</dd>
                </div>
              </dl>
            ) : null}
            {rung && !voidable ? (
              <button type="button" className="btn btn-accent btn-lg" disabled={busy} onClick={() => act('Settled on the chain.', HOUSE, duelAddr, duelAbi as Abi, 'settle', [snap!.id])}>
                Settle the duel
              </button>
            ) : null}
            {voidable ? (
              <button type="button" className="btn btn-lg" disabled={busy} onClick={() => act('Duel voided.', HOUSE, duelAddr, duelAbi as Abi, 'void', [snap!.id])}>
                Void the duel
              </button>
            ) : null}
          </div>
        </section>

        {note ? <p className={`qd-note${note.bad ? ' qd-bad' : ''}`}>{note.text}</p> : null}

        <div className="qd-seats">
          {seat('one')}
          {seat('two')}
        </div>

        <section className="qd-desk">
          <div className="label">
            <span>Stand-in market desk</span>
            <span>Test the referee</span>
          </div>
          <div className="qd-desk-row">
            <button type="button" className="btn btn-sm" disabled={busy || !snap} onClick={() => act('Price pushed up 1%.', HOUSE, feedAddr, feedAbi as Abi, 'set', [BTC, snap!.price + snap!.price / 100n, snap!.coreBlock + 14n, BigInt(Math.max(Date.now(), snap!.chainMs))])}>
              Pump +1%
            </button>
            <button type="button" className="btn btn-sm" disabled={busy || !snap} onClick={() => act('Price pushed down 1%.', HOUSE, feedAddr, feedAbi as Abi, 'set', [BTC, snap!.price - snap!.price / 100n, snap!.coreBlock + 14n, BigInt(Math.max(Date.now(), snap!.chainMs))])}>
              Dump −1%
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setMarketOn((v) => !v)}>
              {marketOn ? 'Freeze the feed' : 'Unfreeze the feed'}
            </button>
            <button type="button" className="btn btn-sm" disabled={busy || !snap} onClick={() => act(snap!.down ? 'Feed restored.' : 'Feed cut.', HOUSE, feedAddr, feedAbi as Abi, 'setDown', [!snap!.down])}>
              {snap?.down ? 'Restore the feed' : 'Cut the feed'}
            </button>
          </div>
          <p className="dim qd-small">
            Freeze the feed for ten seconds and the contract refuses the price as stale. Cut it and the contract has nothing to read. Either way a duel
            cannot open or settle until a fresh price is back.
          </p>
        </section>
      </main>
      <footer className="foot">
        <div className="wrap">
          <p className="dim">
            {BRAND.name} · Quick Draw runs on a local test chain with a stand-in price anyone can set. It shows how the contract referees a duel. It is not
            a live market and nothing here has value.
          </p>
        </div>
      </footer>
    </>
  );
}
