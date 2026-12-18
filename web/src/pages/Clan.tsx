import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { isAddress } from 'viem';
import { useAccount, useReadContract } from 'wagmi';
import { clansAbi } from '../abi';
import { useClan } from '../api/hooks';
import type { ClanDetail } from '../api/types';
import { Empty, ErrorNote, Loading, Pnl, Sec } from '../components/Bits';
import { MatchRow } from '../components/MatchRow';
import { Gate, TxStatus } from '../components/Wallet';
import { isNotFound } from '../lib/errors';
import { shortAddr, who } from '../lib/format';
import { useNow } from '../lib/now';
import { useAddrs, useTx } from '../lib/tx';

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Invite, open or close the doors, kick, hand over. Leader only. */
function LeaderTools({ clan }: { clan: ClanDetail }) {
  const a = useAddrs();
  const { address } = useAccount();
  const tx = useTx();
  const [invitee, setInvitee] = useState('');
  const others = clan.memberList.filter((m) => !same(m.address, address));
  const [picked, setPicked] = useState('');
  const target = others.find((m) => m.address === picked) ?? null;
  const inviteOk = isAddress(invitee.trim());

  const call = (label: string, done: string, fn: () => Promise<`0x${string}`>) =>
    void tx.run(async () => {
      await tx.send(label, fn);
      return done;
    });

  return (
    <div className="stack">
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!inviteOk) return;
          const member = invitee.trim() as `0x${string}`;
          call('Invite', `Invited ${shortAddr(member)}. They can join from this page.`, () =>
            tx.write({ address: a.clans, abi: clansAbi, functionName: 'invite', args: [member], chainId: a.chainId }),
          );
        }}
      >
        <label htmlFor="invitee">Invite a wallet</label>
        <div className="form-row">
          <input
            id="invitee"
            className="input mono"
            placeholder="0x address"
            value={invitee}
            onChange={(e) => setInvitee(e.target.value)}
            autoComplete="off"
            spellCheck={false}
          />
          <button type="submit" className="btn btn-accent" disabled={tx.state.busy || !inviteOk}>
            Invite
          </button>
        </div>
        {invitee && !inviteOk ? <p className="fine">Enter a full 0x address.</p> : null}
      </form>

      <div className="form">
        <span className="label">Doors</span>
        <div className="form-row">
          <p className="grow">{clan.open ? 'Open. Anyone can join.' : 'Invite only. You pick who joins.'}</p>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={tx.state.busy}
            onClick={() => {
              const want = !clan.open;
              void tx.run(async () => {
                // The page can be a few seconds behind the chain. Never send a toggle that changes nothing.
                const onChain = await tx.client?.readContract({ address: a.clans, abi: clansAbi, functionName: 'clans', args: [BigInt(clan.id)] });
                const isOpen = onChain ? onChain[2] : clan.open;
                if (isOpen === want) return want ? 'The clan is already open.' : 'The clan is already invite only.';
                await tx.send(want ? 'Open the clan' : 'Close the clan', () =>
                  tx.write({ address: a.clans, abi: clansAbi, functionName: 'setOpen', args: [want], chainId: a.chainId }),
                );
                return want ? 'The clan is now open.' : 'The clan is now invite only.';
              });
            }}
          >
            {clan.open ? 'Make invite only' : 'Open to anyone'}
          </button>
        </div>
      </div>

      <div className="form">
        <label htmlFor="member">Manage a member</label>
        {others.length === 0 ? (
          <p className="fine">You are the only member.</p>
        ) : (
          <>
            <select id="member" className="input" value={picked} onChange={(e) => setPicked(e.target.value)}>
              <option value="">Pick a member</option>
              {others.map((m) => (
                <option key={m.address} value={m.address}>
                  {who(m)}
                </option>
              ))}
            </select>
            <div className="row-s">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={tx.state.busy || !target}
                onClick={() =>
                  target &&
                  call('Kick', `Removed ${who(target)}.`, () =>
                    tx.write({ address: a.clans, abi: clansAbi, functionName: 'kick', args: [target.address as `0x${string}`], chainId: a.chainId }),
                  )
                }
              >
                Kick
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                disabled={tx.state.busy || !target}
                onClick={() =>
                  target &&
                  call('Hand over', `${who(target)} is the leader now.`, () =>
                    tx.write({ address: a.clans, abi: clansAbi, functionName: 'setLeader', args: [target.address as `0x${string}`], chainId: a.chainId }),
                  )
                }
              >
                Make leader
              </button>
            </div>
          </>
        )}
      </div>
      <TxStatus state={tx.state} />
    </div>
  );
}

/** Join, leave or lead, depending on who is looking. Rendered only with a wallet on the right chain. */
function Membership({ clan }: { clan: ClanDetail }) {
  const a = useAddrs();
  const { address } = useAccount();
  const tx = useTx();
  const me = address as `0x${string}`;
  const clanId = BigInt(clan.id);
  const mine = useReadContract({ address: a.clans, abi: clansAbi, functionName: 'clanOf', args: [me], chainId: a.chainId, query: { enabled: !!address } });
  const invited = useReadContract({
    address: a.clans, abi: clansAbi, functionName: 'invited', args: [clanId, me], chainId: a.chainId,
    query: { enabled: !!address },
  });

  if (mine.isLoading) return <Loading what="Checking your clan" />;
  if (mine.isError) return <p className="msg msg-err">Could not read the chain. Check that the RPC is reachable, then reload.</p>;

  const myClan = Number(mine.data ?? 0n);
  const isLeader = same(clan.leader, address);

  if (myClan === clan.id) {
    const canLeave = !isLeader || clan.members <= 1;
    return (
      <div className="stack">
        <p className="msg msg-ok">{isLeader ? 'You lead this clan.' : 'You are a member.'}</p>
        {isLeader ? <LeaderTools clan={clan} /> : null}
        <div className="stack-s">
          <button
            type="button"
            className="btn btn-ghost btn-block"
            disabled={tx.state.busy || !canLeave}
            onClick={() =>
              void tx.run(async () => {
                await tx.send('Leave clan', () => tx.write({ address: a.clans, abi: clansAbi, functionName: 'leave', chainId: a.chainId }));
                return 'You left the clan.';
              })
            }
          >
            Leave the clan
          </button>
          {!canLeave ? <p className="fine">Hand the leader role to another member before you leave.</p> : null}
          <TxStatus state={tx.state} />
        </div>
      </div>
    );
  }

  if (myClan !== 0) {
    return (
      <div className="stack-s">
        <p className="msg">You are in another clan. One clan per wallet: leave yours to join this one.</p>
        <Link className="btn btn-ghost btn-sm" to={`/clans/${myClan}`}>
          Go to my clan
        </Link>
        <TxStatus state={tx.state} />
      </div>
    );
  }

  const canJoin = clan.open || invited.data === true;
  if (!canJoin) {
    return (
      <div className="stack-s">
        <p className="msg">
          Invite only. Ask {who({ address: clan.leader, username: clan.leaderUsername })} to invite your wallet, then come back here.
        </p>
        <TxStatus state={tx.state} />
      </div>
    );
  }
  return (
    <div className="stack-s">
      <button
        type="button"
        className="btn btn-accent btn-lg btn-block"
        disabled={tx.state.busy}
        onClick={() =>
          void tx.run(async () => {
            await tx.send('Join clan', () => tx.write({ address: a.clans, abi: clansAbi, functionName: 'join', args: [clanId], chainId: a.chainId }));
            return `You joined ${clan.name}.`;
          })
        }
      >
        Join {clan.name}
      </button>
      {!clan.open ? <p className="fine">You have an invite.</p> : null}
      <TxStatus state={tx.state} />
    </div>
  );
}

export function ClanPage() {
  const params = useParams();
  const id = Number(params.id);
  const valid = Number.isInteger(id) && id > 0;
  const now = useNow();
  const { address } = useAccount();
  const q = useClan(valid ? id : null);
  const clan = q.data;

  if (!valid || (q.isError && isNotFound(q.error))) {
    return (
      <div className="page-head">
        <h1>Clan not found</h1>
        <p>There is no clan with that number. This page kept checking for 20 seconds in case it was brand new.</p>
        <Link className="btn btn-accent" to="/clans">
          All clans
        </Link>
      </div>
    );
  }
  if (!clan) {
    if (q.isError) return <ErrorNote error={q.error} />;
    return <Loading what={q.failureCount > 0 ? 'Looking for the clan. A new one takes a few seconds to show up' : 'Loading the clan'} />;
  }

  const members = [...clan.memberList].sort(
    (x, y) => Number(y.isLeader) - Number(x.isLeader) || (y.weeklyPnlBps ?? -1e9) - (x.weeklyPnlBps ?? -1e9),
  );

  return (
    <>
      <div className="page-head">
        <p className="kicker">
          Clan #{clan.id}, {clan.open ? 'open' : 'invite only'}
        </p>
        <h1 className="break">{clan.name}</h1>
        <p>
          Led by <Link to={`/p/${clan.leader}`}>{who({ address: clan.leader, username: clan.leaderUsername })}</Link>
        </p>
      </div>

      <div className="stats stats-3">
        <div className="stat stat-hero">
          <span className="stat-l">War record</span>
          <span className="stat-v">
            {clan.wins}-{clan.losses}-{clan.draws}
          </span>
          <span className="stat-u">wins, losses, draws</span>
        </div>
        <div className="stat">
          <span className="stat-l">Members</span>
          <span className="stat-v">{clan.members}</span>
          <span className="stat-u">of 50</span>
        </div>
        <div className="stat">
          <span className="stat-l">7d average PnL</span>
          <Pnl bps={clan.weeklyPnlBps} className="stat-v" />
        </div>
      </div>

      <Sec title="Membership">
        <Gate>
          <Membership clan={clan} />
        </Gate>
      </Sec>

      <Sec title="Roster" aside={<span>7d PnL</span>}>
        {members.length === 0 ? (
          <Empty>No members listed yet.</Empty>
        ) : (
          <ul className="roster roster-full">
            {members.map((m) => (
              <li key={m.address} className={same(m.address, address) ? 'roster-me' : ''}>
                <span className="roster-who">
                  <span className="name">
                    <Link to={`/p/${m.address}`} className="name-t" title={m.address}>
                      {who(m)}
                    </Link>
                    {m.isLeader ? <span className="tag tag-line">Leader</span> : null}
                    {same(m.address, address) ? <span className="tag tag-you">You</span> : null}
                  </span>
                  {m.username ? <span className="rk-sub mono">{shortAddr(m.address)}</span> : null}
                </span>
                <Pnl bps={m.weeklyPnlBps} />
              </li>
            ))}
          </ul>
        )}
      </Sec>

      <Sec title="Wars">
        {clan.wars.length === 0 ? (
          <Empty>No clan wars yet. Start one from the bot with /clanwar.</Empty>
        ) : (
          <div className="card">
            {clan.wars.map((m) => (
              <MatchRow key={m.id} m={m} now={now} />
            ))}
          </div>
        )}
      </Sec>
    </>
  );
}
