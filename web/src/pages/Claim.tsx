import { Link } from 'react-router-dom';
import { useAccount, useReadContract } from 'wagmi';
import { arenaAbi, mockUSDCAbi } from '../abi';
import { useUser } from '../api/hooks';
import type { UserHistoryRow } from '../api/types';
import { Empty, Loading, Pnl, Sec } from '../components/Bits';
import { MintButton } from '../components/MintButton';
import { Gate, TxStatus } from '../components/Wallet';
import { dateTime, DASH, shortAddr, usdc } from '../lib/format';
import { FORMAT_LABEL, safeBig } from '../lib/match';
import { useAddrs, useTx } from '../lib/tx';

const OUTCOME: Record<UserHistoryRow['outcome'], string> = {
  won: 'Won',
  lost: 'Lost',
  draw: 'Draw',
  void: 'Voided',
  pending: 'In play',
};

function Wallet() {
  const a = useAddrs();
  const { address } = useAccount();
  const tx = useTx();
  const me = address as `0x${string}`;
  const user = useUser(address);
  const claimable = useReadContract({
    address: a.arena, abi: arenaAbi, functionName: 'claimable', args: [me], chainId: a.chainId,
    query: { enabled: !!address },
  });
  const balance = useReadContract({
    address: a.usdc, abi: mockUSDCAbi, functionName: 'balanceOf', args: [me], chainId: a.chainId,
    query: { enabled: !!address },
  });

  // The chain is the source of truth. Fall back to the server's number only while the read is out.
  const amount: bigint | null = claimable.data !== undefined ? claimable.data : user.data ? safeBig(user.data.claimable) : null;
  const history = user.data?.history ?? [];

  return (
    <>
      <div className="stats stats-2">
        <div className="stat stat-hero">
          <span className="stat-l">Ready to claim</span>
          <span className="stat-v">{amount === null ? DASH : usdc(amount)}</span>
          <span className="stat-u">USDC</span>
        </div>
        <div className="stat">
          <span className="stat-l">In your wallet</span>
          <span className="stat-v">{balance.data === undefined ? DASH : usdc(balance.data)}</span>
          <span className="stat-u">USDC, {user.data?.username ? `@${user.data.username}` : shortAddr(me)}</span>
        </div>
      </div>

      <Sec title="Claim">
        <div className="stack-s">
          {claimable.isLoading ? <Loading what="Reading your balance" /> : null}
          {claimable.isError ? (
            <p className="msg msg-err">Could not read the chain. Check that the RPC is reachable, then reload.</p>
          ) : null}
          {amount !== null && amount > 0n ? (
            <button
              type="button"
              className="btn btn-accent btn-lg btn-block"
              disabled={tx.state.busy || claimable.data === undefined}
              onClick={() =>
                void tx.run(async () => {
                  await tx.send('Claim', () => tx.write({ address: a.arena, abi: arenaAbi, functionName: 'claim', chainId: a.chainId }));
                  return `Claimed ${usdc(amount)} USDC.`;
                })
              }
            >
              Claim {usdc(amount)} USDC
            </button>
          ) : amount !== null && !tx.state.done ? (
            <p className="msg">Nothing to claim. Prizes and refunds land here when a match settles.</p>
          ) : null}
          <TxStatus state={tx.state} />
          <MintButton />
        </div>
      </Sec>

      <Sec title="Your matches">
        {user.isLoading ? <Loading /> : null}
        {user.data && history.length === 0 ? <Empty>No matches yet.</Empty> : null}
        {history.length > 0 ? (
          <ul className="roster roster-full">
            {history.map((h) => (
              <li key={h.matchId}>
                <span className="roster-who">
                  <span className="name">
                    <Link to={`/m/${h.matchId}`} className="name-t">
                      {FORMAT_LABEL[h.format]} #{h.matchId}
                    </Link>
                    <span className={`tag ${h.outcome === 'won' ? 'tag-solid' : 'tag-line'}`}>{OUTCOME[h.outcome]}</span>
                  </span>
                  <span className="rk-sub">
                    {usdc(h.stake)} USDC stake, {h.outcome === 'pending' ? 'ends' : 'ended'} {dateTime(h.endTs)}
                    {h.rank !== null ? `, rank ${h.rank}` : ''}
                    {h.payout !== null && h.payout !== '0' ? `, credited ${usdc(h.payout)} USDC` : ''}
                  </span>
                </span>
                <Pnl bps={h.pnlBps} />
              </li>
            ))}
          </ul>
        ) : null}
      </Sec>
    </>
  );
}

export function ClaimPage() {
  return (
    <>
      <div className="page-head">
        <p className="kicker">Payouts</p>
        <h1>Winnings</h1>
        <p>
          Prizes and refunds are credited to your address when a match settles. Claim them to your wallet whenever you
          like.
        </p>
      </div>
      <div className="gatebox">
        <Gate>
          <Wallet />
        </Gate>
      </div>
    </>
  );
}
