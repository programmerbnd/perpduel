import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { parseUnits } from 'viem';
import { useAccount, useReadContract, useSimulateContract } from 'wagmi';
import { arenaAbi, clansAbi, mockUSDCAbi } from '../abi';
import { useAppConfig, useMatch, useMe } from '../api/hooks';
import type { MatchDetail } from '../api/types';
import { ErrorNote, FormatTag, Loading, MatchClock, PhaseTag, Pnl, Sec } from '../components/Bits';
import { Scoreboard } from '../components/Boards';
import { PlayerLink, Ticker } from '../components/Game';
import { MintButton } from '../components/MintButton';
import { Gate, TxStatus } from '../components/Wallet';
import { isNotFound } from '../lib/errors';
import { bpsPct, dateTime, DASH, span, usd, usdc } from '../lib/format';
import { grossPrize, matchTitle, netPrize, phaseOf, ranked, safeBig, seatsTotal, type Phase } from '../lib/match';
import { useNow } from '../lib/now';
import { useAddrs, useTx } from '../lib/tx';

const VOID_GRACE = 86_400; // Arena.VOID_GRACE

// --------------------------------------------------------------- actions

/** Before the start: approve and join in one flow, or leave. Rendered only with a wallet on the right chain. */
function JoinPanel({ m }: { m: MatchDetail }) {
  const a = useAddrs();
  const { address } = useAccount();
  const tx = useTx();
  const id = BigInt(m.id);
  const stake = safeBig(m.stake);
  const enabled = !!address;
  const me = address as `0x${string}`;

  const side = useReadContract({ address: a.arena, abi: arenaAbi, functionName: 'sideOf', args: [id, me], chainId: a.chainId, query: { enabled } });
  const balance = useReadContract({ address: a.usdc, abi: mockUSDCAbi, functionName: 'balanceOf', args: [me], chainId: a.chainId, query: { enabled } });
  const allowance = useReadContract({ address: a.usdc, abi: mockUSDCAbi, functionName: 'allowance', args: [me, a.arena], chainId: a.chainId, query: { enabled } });
  const myClan = useReadContract({
    address: a.clans, abi: clansAbi, functionName: 'clanOf', args: [me], chainId: a.chainId,
    query: { enabled: enabled && m.mode === 'team' },
  });

  if (side.isLoading || balance.isLoading) return <Loading what="Reading your wallet" />;
  if (side.isError || balance.isError) {
    return <p className="msg msg-err">Could not read the chain. Check that the RPC is reachable, then reload.</p>;
  }

  const joined = (side.data ?? 0) > 0;

  if (joined) {
    return (
      <div className="stack-s">
        <p className="msg msg-ok">You are in. {usdc(stake)} USDC is staked.</p>
        <button
          type="button"
          className="btn btn-ghost btn-block"
          disabled={tx.state.busy}
          onClick={() =>
            void tx.run(async () => {
              await tx.send('Leave', () => tx.write({ address: a.arena, abi: arenaAbi, functionName: 'leave', args: [id], chainId: a.chainId }));
              return 'You left. Your stake is back in your wallet.';
            })
          }
        >
          Leave and take the stake back
        </button>
        <p className="fine">You can leave until the match starts. After that the stake is locked until it settles.</p>
        <TxStatus state={tx.state} />
      </div>
    );
  }

  // Seats
  let mySide: 1 | 2 = 1;
  if (m.mode === 'team') {
    const clan = Number(myClan.data ?? 0n);
    if (myClan.isLoading) return <Loading what="Checking your clan" />;
    if (clan !== m.clanA?.id && clan !== m.clanB?.id) {
      return (
        <div className="stack-s">
          <p className="msg">
            Only members of {m.clanA?.name ?? 'side A'} and {m.clanB?.name ?? 'side B'} can join this war.
          </p>
          <div className="row-s">
            {m.clanA ? <Link className="btn btn-ghost btn-sm" to={`/clans/${m.clanA.id}`}>{m.clanA.name}</Link> : null}
            {m.clanB ? <Link className="btn btn-ghost btn-sm" to={`/clans/${m.clanB.id}`}>{m.clanB.name}</Link> : null}
          </div>
        </div>
      );
    }
    mySide = clan === m.clanA?.id ? 1 : 2;
    if (m.players.filter((p) => p.side === mySide).length >= m.maxPlayers) {
      return <p className="msg">Your clan's side is full.</p>;
    }
  } else if (m.playerCount >= m.maxPlayers) {
    return <p className="msg">This match is full.</p>;
  }

  const bal = balance.data ?? 0n;
  const short = bal < stake;
  const needsApprove = (allowance.data ?? 0n) < stake;

  const join = () =>
    tx.run(async () => {
      const fresh = await allowance.refetch();
      if ((fresh.data ?? 0n) < stake) {
        await tx.send('Approve USDC', () =>
          tx.write({ address: a.usdc, abi: mockUSDCAbi, functionName: 'approve', args: [a.arena, stake], chainId: a.chainId }),
        );
      }
      await tx.send('Join', () => tx.write({ address: a.arena, abi: arenaAbi, functionName: 'join', args: [id], chainId: a.chainId }));
      return 'You are in. Good luck.';
    });

  return (
    <div className="stack-s">
      <button type="button" className="btn btn-accent btn-lg btn-block" disabled={tx.state.busy || short} onClick={() => void join()}>
        Stake {usdc(stake)} USDC and join
      </button>
      {short ? (
        <p className="msg msg-err">
          You need {usdc(stake)} USDC to join. Your balance is {usdc(bal)} USDC.
        </p>
      ) : (
        <p className="fine">
          {needsApprove ? 'Two wallet prompts: approve the stake, then join.' : 'One wallet prompt. The stake is already approved.'}{' '}
          {m.mode === 'team' ? `You join for ${mySide === 1 ? m.clanA?.name : m.clanB?.name}. ` : ''}
          Balance {usdc(bal)} USDC.
        </p>
      )}
      <TxStatus state={tx.state} />
      <MintButton />
    </div>
  );
}

/** After settlement: the viewer's claimable balance in the Arena. */
function ClaimPanel() {
  const a = useAddrs();
  const { address } = useAccount();
  const tx = useTx();
  const q = useReadContract({
    address: a.arena, abi: arenaAbi, functionName: 'claimable', args: [address as `0x${string}`], chainId: a.chainId,
    query: { enabled: !!address },
  });
  if (q.isLoading) return <Loading what="Reading your balance" />;
  const amount = q.data ?? 0n;
  if (amount === 0n) {
    return tx.state.done ? <TxStatus state={tx.state} /> : <p className="fine">Nothing to claim for this wallet.</p>;
  }
  return (
    <div className="stack-s">
      <button
        type="button"
        className="btn btn-accent btn-lg btn-block"
        disabled={tx.state.busy}
        onClick={() =>
          void tx.run(async () => {
            await tx.send('Claim', () => tx.write({ address: a.arena, abi: arenaAbi, functionName: 'claim', chainId: a.chainId }));
            return `Claimed ${usdc(amount)} USDC.`;
          })
        }
      >
        Claim {usdc(amount)} USDC
      </button>
      <p className="fine">This is your whole claimable balance across all matches.</p>
      <TxStatus state={tx.state} />
    </div>
  );
}

/** A day after the end with no final scores, anyone can void the match for full refunds. */
function VoidPanel({ m }: { m: MatchDetail }) {
  const a = useAddrs();
  const tx = useTx();
  return (
    <div className="stack-s">
      <button
        type="button"
        className="btn btn-ghost btn-block"
        disabled={tx.state.busy}
        onClick={() =>
          void tx.run(async () => {
            await tx.send('Void match', () =>
              tx.write({ address: a.arena, abi: arenaAbi, functionName: 'voidStale', args: [BigInt(m.id)], chainId: a.chainId }),
            );
            return 'Match voided. Everyone can claim their stake back.';
          })
        }
      >
        Void the match and refund everyone
      </button>
      <TxStatus state={tx.state} />
    </div>
  );
}

/** Anyone can add prize money while the match is open or running. */
function SponsorPanel({ m }: { m: MatchDetail }) {
  const a = useAddrs();
  const { address } = useAccount();
  const tx = useTx();
  const [raw, setRaw] = useState('');
  const me = address as `0x${string}`;
  const balance = useReadContract({ address: a.usdc, abi: mockUSDCAbi, functionName: 'balanceOf', args: [me], chainId: a.chainId, query: { enabled: !!address } });
  const allowance = useReadContract({ address: a.usdc, abi: mockUSDCAbi, functionName: 'allowance', args: [me, a.arena], chainId: a.chainId, query: { enabled: !!address } });

  let amount = 0n;
  let bad = false;
  if (raw.trim() !== '') {
    try {
      amount = parseUnits(raw.trim(), 6);
    } catch {
      bad = true;
    }
  }
  const bal = balance.data;
  const short = bal !== undefined && amount > bal;
  const ok = amount > 0n && !bad && !short;

  const go = () =>
    tx.run(async () => {
      const fresh = await allowance.refetch();
      if ((fresh.data ?? 0n) < amount) {
        await tx.send('Approve USDC', () =>
          tx.write({ address: a.usdc, abi: mockUSDCAbi, functionName: 'approve', args: [a.arena, amount], chainId: a.chainId }),
        );
      }
      await tx.send('Sponsor', () =>
        tx.write({ address: a.arena, abi: arenaAbi, functionName: 'sponsor', args: [BigInt(m.id), amount], chainId: a.chainId }),
      );
      setRaw('');
      return `Added ${usdc(amount)} USDC to the prize pool.`;
    });

  return (
    <form
      className="form"
      onSubmit={(e) => {
        e.preventDefault();
        if (ok && !tx.state.busy) void go();
      }}
    >
      <label htmlFor="sponsor-amount">Amount in USDC</label>
      <div className="form-row">
        <input
          id="sponsor-amount"
          className="input"
          inputMode="decimal"
          placeholder="25"
          value={raw}
          onChange={(e) => setRaw(e.target.value.replace(/[^0-9.]/g, ''))}
          autoComplete="off"
        />
        <button type="submit" className="btn btn-accent" disabled={!ok || tx.state.busy}>
          Add to the pool
        </button>
      </div>
      {bad ? <p className="fine fine-err">Enter a number with up to 6 decimals.</p> : null}
      {short ? <p className="fine fine-err">Your balance is {usdc(bal)} USDC.</p> : null}
      <p className="fine">
        Goes on top of the pot and no fee is taken on it. It cannot be taken back once sent. It is paid to the winners
        whoever they are, and credited back to you only if the match is voided or drawn.
        {bal !== undefined ? ` Balance ${usdc(bal)} USDC.` : ''}
      </p>
      <TxStatus state={tx.state} />
    </form>
  );
}

function Sponsor({ m }: { m: MatchDetail }) {
  return (
    <Sec title="Sponsor the prize pool">
      <Gate>
        <SponsorPanel m={m} />
      </Gate>
    </Sec>
  );
}

/**
 * Time is up. settle() is open to anyone, but it only goes through once every score is final,
 * so the button appears only when a dry run of the call succeeds.
 */
function SettlePanel({ m }: { m: MatchDetail }) {
  const a = useAddrs();
  const tx = useTx();
  const id = BigInt(m.id);
  const sim = useSimulateContract({
    address: a.arena, abi: arenaAbi, functionName: 'settle', args: [id], chainId: a.chainId,
    query: { retry: false, refetchInterval: 10_000 },
  });
  if (!sim.isSuccess && !tx.state.busy && !tx.state.done && !tx.state.error) return null;
  return (
    <div className="stack-s">
      <p className="msg msg-ok">Scores are final on chain. Anyone can settle the match now, the keeper included.</p>
      <Gate>
        <button
          type="button"
          className="btn btn-accent btn-lg btn-block"
          disabled={tx.state.busy || !sim.isSuccess}
          onClick={() =>
            void tx.run(async () => {
              await tx.send('Settle', () => tx.write({ address: a.arena, abi: arenaAbi, functionName: 'settle', args: [id], chainId: a.chainId }));
              return 'Settled. Prizes are credited and ready to claim.';
            })
          }
        >
          Settle the match
        </button>
        <TxStatus state={tx.state} />
      </Gate>
    </div>
  );
}

/** Tells the connected wallet, before it stakes, whether this match can count for it. */
function MeBanner({ joined }: { joined: boolean }) {
  const cfg = useAppConfig();
  const { address } = useAccount();
  const q = useMe(address);
  const me = q.data;
  if (!address || !me) return null;
  const min = cfg.minRatedEquityUsd;
  const eq = me.equityUsd;
  const stake = joined ? 'Your stake is in and the prize settles as normal' : 'You can stake and the prize settles as normal';
  if (!me.linked) {
    return (
      <div className="banner banner-warn" role="note">
        <b>This wallet is not linked to Telegram.</b> {stake}, but the match is exhibition for you: no rating, XP, streak, Star
        or bounty.{' '}
        {cfg.botUsername ? (
          <>
            Send /link to{' '}
            <a href={`https://t.me/${cfg.botUsername}`} target="_blank" rel="noreferrer">
              @{cfg.botUsername}
            </a>{' '}
            to link it.
          </>
        ) : (
          'Send /link to the bot to link it.'
        )}
      </div>
    );
  }
  if (eq !== null && min !== undefined && eq < min) {
    return (
      <div className="banner banner-warn" role="note">
        <b>
          Your Hyperliquid account holds {usd(String(eq))}, under the ${min} needed for a rated match.
        </b>{' '}
        {stake}, but unless the account is at ${min} or more when the clock starts this match is exhibition for you: no rating, XP,
        streak, Star or bounty. Your score is PnL as a percent of that starting equity, and an account under the
        scoring minimum when the clock starts (10 USD unless this server changed it) scores 0.
      </div>
    );
  }
  if (!me.rated) {
    return (
      <div className="banner banner-warn" role="note">
        <b>This match would be exhibition for you.</b> {stake}, but the server does not count this wallet as rated right now
        {eq === null ? ' (it could not read your Hyperliquid account value)' : ''}: no rating, XP, streak, Star or bounty.
      </div>
    );
  }
  return null;
}

function JoinedProbe({ m, children }: { m: MatchDetail; children: (joined: boolean) => JSX.Element | null }) {
  const { address } = useAccount();
  const joined = !!address && m.players.some((p) => p.address.toLowerCase() === address.toLowerCase());
  return children(joined);
}

/** The Star on the line, bounty in the pool, late snapshot. */
function Banners({ m }: { m: MatchDetail }) {
  return (
    <>
      {m.belt && m.players.some((p) => p.address.toLowerCase() === m.belt!.holder.address.toLowerCase()) ? (
        <div className="banner banner-belt">
          <span className="banner-k">The Star is on the line</span>
          <span>
            <PlayerLink p={m.belt.holder} /> is the Sheriff. Lose this one and it changes hands.
          </span>
        </div>
      ) : null}
      {m.bounty ? (
        <div className="banner banner-bounty">
          <span className="banner-k">Bounty {usdc(m.bounty.amount)} USDC</span>
          <span>
            On <PlayerLink p={m.bounty.on} />. It is paid into this prize pool from the vault, so whoever wins the match
            takes it.
          </span>
        </div>
      ) : null}
      {m.late ? (
        <div className="banner banner-warn" role="note">
          <b>Late snapshot.</b> The keeper took at least one equity snapshot for this match later than scheduled, so the
          scored window does not line up exactly with the clock.
        </div>
      ) : null}
    </>
  );
}

function Actions({ m, phase, now }: { m: MatchDetail; phase: Phase; now: number }) {
  if (phase === 'open') {
    return (
      <Sec title="Step up">
        <Gate>
          <JoinPanel m={m} />
        </Gate>
      </Sec>
    );
  }
  if (phase === 'scoring') {
    const stale = now >= m.endTs + VOID_GRACE;
    return (
      <Sec title="Waiting for the final score">
        <p className="msg">
          Time is up. The keeper posts final scores from Hyperliquid's API, then a veto window runs before the match can
          settle. The board below is the last live reading, not the result.
        </p>
        <SettlePanel m={m} />
        {stale ? (
          <Gate>
            <VoidPanel m={m} />
          </Gate>
        ) : null}
      </Sec>
    );
  }
  return (
    <Sec title="Your winnings">
      <Gate>
        <ClaimPanel />
      </Gate>
    </Sec>
  );
}

// ---------------------------------------------------------------- result

function Result({ m }: { m: MatchDetail }) {
  const r = m.result;
  if (!r) return null;
  if (r.outcome === 'voided') {
    return (
      <div className="result">
        <span className="result-k">Called off</span>
        <span className="result-v">Voided</span>
        <span className="result-s">
          {r.voidReason ? `Reason: ${r.voidReason}. ` : ''}Stakes and sponsor money were credited back in full.
        </span>
      </div>
    );
  }
  if (r.outcome === 'draw') {
    return (
      <div className="result">
        <span className="result-k">Standoff</span>
        <span className="result-v">Draw</span>
        <span className="result-s">Both sides finished level. Stakes were credited back and no fee was taken.</span>
      </div>
    );
  }
  if (m.mode === 'team') {
    const winner = r.winningSide === 1 ? m.clanA : r.winningSide === 2 ? m.clanB : null;
    return (
      <div className="result result-win">
        <span className="result-k">Last one standing</span>
        <span className="result-v">{winner?.name ?? DASH}</span>
        <span className="result-s">
          <Pnl bps={r.avgA} /> against <Pnl bps={r.avgB} /> on team average. {usdc(r.prize)} USDC split across the winning side.
        </span>
      </div>
    );
  }
  const top = ranked(m.players)[0];
  return (
    <div className="result result-win">
      <span className="result-k">Last one standing</span>
      <span className="result-v">{top ? <PlayerLink p={top} /> : DASH}</span>
      <span className="result-s">
        {top ? <Pnl bps={top.pnlBps} /> : null} {top?.payout ? `and ${usdc(top.payout)} USDC. ` : ''}
        Total paid out {usdc(r.prize)} USDC.
      </span>
    </div>
  );
}

// ------------------------------------------------------------------ page

function payoutLine(m: MatchDetail): string {
  if (m.mode === 'team') return 'Winning side splits the prize evenly';
  if (m.payoutBps.length <= 1) return 'Winner takes all';
  return m.payoutBps.map((b, i) => `#${i + 1} ${bpsPct(b)}`).join(', ');
}

export function MatchPage() {
  const params = useParams();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;
  const cfg = useAppConfig();
  const now = useNow();
  const { address } = useAccount();
  const q = useMatch(valid ? id : null);
  const m = q.data;

  if (!valid || (q.isError && isNotFound(q.error))) {
    return (
      <div className="page-head">
        <h1>Match not found</h1>
        <p>There is no match with that number. This page kept checking for 20 seconds in case it was brand new.</p>
        <Link className="btn btn-accent" to="/">
          Back to the lobby
        </Link>
      </div>
    );
  }
  if (!m) {
    if (q.isError) return <ErrorNote error={q.error} />;
    return <Loading what={q.failureCount > 0 ? 'Looking for the match. A new one takes a few seconds to show up' : 'Loading the match'} />;
  }

  const phase = phaseOf(m, now);
  const boardTitle = m.result?.outcome === 'voided' ? 'Who was in' : phase === 'done' ? 'Final board' : phase === 'open' ? 'Who is in' : 'Live board';
  const bonus = safeBig(m.bonus);

  const stats = (
        <div className="stats stats-3">
          <div className="stat stat-hero">
            <span className="stat-l">Prize pool</span>
            <span className="stat-v">{usdc(grossPrize(m))}</span>
            <span className="stat-u">
              USDC. Pot {usdc(m.pot)}
              {bonus > 0n ? ` + sponsor bonus ${usdc(bonus)}` : ''}
            </span>
          </div>
          <div className="stat">
            <span className="stat-l">Stake each</span>
            <span className="stat-v">{usdc(m.stake)}</span>
            <span className="stat-u">USDC</span>
          </div>
          <div className="stat">
            <span className="stat-l">In</span>
            <span className="stat-v">
              {m.playerCount}/{seatsTotal(m)}
            </span>
            <span className="stat-u">{m.mode === 'team' ? `${m.maxPlayers} per side` : 'seats'}</span>
          </div>
        </div>
  );
  const board = (
    <Sec
      title={boardTitle}
      aside={phase === 'live' || phase === 'scoring' ? <span>{q.isFetching ? 'Updating' : 'Updates every 5 s'}</span> : null}
    >
      <Scoreboard m={m} me={address} />
      {phase === 'open' ? <p className="fine">Scores start when the clock does. Starting equity is snapshotted then.</p> : null}
      {phase === 'live' ? <p className="fine">Entries are closed. Stakes are locked until the match settles.</p> : null}
    </Sec>
  );

  return (
    <>
      <section className="mhead">
        <div className="mhead-tags">
          <FormatTag m={m} />
          <PhaseTag phase={phase} />
          <span className="mhead-id">Match #{m.id}</span>
        </div>
        <h1>{m.mode === 'team' ? matchTitle(m) : `${usdc(m.stake)} USDC ${m.format}`}</h1>
        {phase !== 'done' ? <MatchClock m={m} now={now} big /> : null}
        {phase === 'done' ? <Result m={m} /> : null}
      </section>

      <Banners m={m} />
      {phase === 'open' || phase === 'live' ? <JoinedProbe m={m}>{(joined) => (phase === 'open' || joined ? <MeBanner joined={joined} /> : null)}</JoinedProbe> : null}

      {phase === 'open' ? stats : null}
      {phase === 'open' || phase === 'scoring' ? <Actions m={m} phase={phase} now={now} /> : null}
      {board}
      {m.events && m.events.length > 0 ? (
        <Sec title="Match feed">
          <Ticker events={m.events} now={now} />
        </Sec>
      ) : null}
      {phase === 'done' ? <Actions m={m} phase={phase} now={now} /> : null}
      {phase !== 'open' ? stats : null}
      {phase === 'open' || phase === 'live' ? <Sponsor m={m} /> : null}

      <Sec title="The rules">
        <dl className="facts">
          <div>
            <dt>Starts</dt>
            <dd>{dateTime(m.startTs)}</dd>
          </div>
          <div>
            <dt>Ends</dt>
            <dd>{dateTime(m.endTs)}</dd>
          </div>
          <div>
            <dt>Length</dt>
            <dd>{span(m.endTs - m.startTs)}</dd>
          </div>
          <div>
            <dt>Payout</dt>
            <dd>{payoutLine(m)}</dd>
          </div>
          <div>
            <dt>Fee</dt>
            <dd>
              {bpsPct(m.feeBps)} of the pot, taken at settlement. {bpsPct(cfg.prizeShareBps)} of it goes to the prize vault.
            </dd>
          </div>
          {phase !== 'done' ? (
            <div>
              <dt>Winners share</dt>
              <dd>{usdc(netPrize(m))} USDC with the current entries</dd>
            </div>
          ) : null}
          {m.result ? (
            <div>
              <dt>Settled</dt>
              <dd>{dateTime(m.result.settledTs)}</dd>
            </div>
          ) : null}
        </dl>
        <p className="fine">
          Score is PnL as a percent of starting equity on your Hyperliquid perp account over the match window, with
          deposits and withdrawals taken out. Keeper-scored from Hyperliquid's API, with a veto window. Precompile scoring
          comes when Elysium ships it. A match that does not fill is voided and refunded.
        </p>
      </Sec>
    </>
  );
}
