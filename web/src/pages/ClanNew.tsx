import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { parseEventLogs } from 'viem';
import { useAccount, useReadContract } from 'wagmi';
import { clansAbi } from '../abi';
import { Loading, Sec } from '../components/Bits';
import { Gate, TxStatus } from '../components/Wallet';
import { useAddrs, useTx } from '../lib/tx';

const NAME_RE = /^[a-z0-9_]{3,20}$/;

/** Lowercase and drop anything the contract would reject, so a pasted name mostly just works. */
function clean(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 20);
}

function CreateForm({ name, open }: { name: string; open: boolean }) {
  const a = useAddrs();
  const { address } = useAccount();
  const tx = useTx();
  const navigate = useNavigate();
  const mine = useReadContract({
    address: a.clans, abi: clansAbi, functionName: 'clanOf', args: [address as `0x${string}`], chainId: a.chainId,
    query: { enabled: !!address },
  });
  if (mine.isLoading) return <Loading what="Checking your clan" />;
  const myClan = Number(mine.data ?? 0n);
  if (myClan !== 0 && !tx.state.busy && !tx.state.done) {
    return (
      <div className="stack-s">
        <p className="msg">You are already in a clan. One clan per wallet: leave it before you create a new one.</p>
        <Link className="btn btn-ghost btn-sm" to={`/clans/${myClan}`}>
          Go to my clan
        </Link>
      </div>
    );
  }
  const valid = NAME_RE.test(name);
  return (
    <div className="stack-s">
      <button
        type="button"
        className="btn btn-accent btn-lg btn-block"
        disabled={tx.state.busy || !valid}
        onClick={() => {
          // Navigate only after tx.run has waited for the indexer, so the clan page finds the clan.
          let created: string | null = null;
          void tx
            .run(async () => {
              const receipt = await tx.send('Create clan', () =>
                tx.write({ address: a.clans, abi: clansAbi, functionName: 'create', args: [name, open], chainId: a.chainId }),
              );
              const log = parseEventLogs({ abi: clansAbi, eventName: 'ClanCreated', logs: receipt.logs })[0];
              if (log) created = log.args.clanId.toString();
              return `${name} is on chain.`;
            })
            .then((ok) => {
              if (ok && created) navigate(`/clans/${created}`);
            });
        }}
      >
        {valid ? `Create ${name}` : 'Create clan'}
      </button>
      <TxStatus state={tx.state} />
    </div>
  );
}

export function ClanNewPage() {
  const [params] = useSearchParams();
  const [name, setName] = useState(() => clean(params.get('name') ?? ''));
  const [open, setOpen] = useState(true);
  const valid = NAME_RE.test(name);

  return (
    <>
      <div className="page-head">
        <p className="kicker">New clan</p>
        <h1>Create a clan</h1>
        <p>The name is registered on chain and you become the leader. One clan per wallet, up to 50 members.</p>
      </div>
      <Sec title="Name and doors">
        <div className="stack">
          <div className="form">
            <label htmlFor="clan-name">Clan name</label>
            <input
              id="clan-name"
              className="input input-lg"
              value={name}
              onChange={(e) => setName(clean(e.target.value))}
              placeholder="night_shift"
              maxLength={20}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-describedby="clan-name-help"
            />
            <p id="clan-name-help" className={`fine ${name && !valid ? 'fine-err' : ''}`}>
              3 to 20 characters: a-z, 0-9 and underscore. {name.length}/20
            </p>
          </div>
          <fieldset className="form">
            <legend className="label">Who can join</legend>
            <label className="radio">
              <input type="radio" name="doors" checked={open} onChange={() => setOpen(true)} />
              <span>
                <b>Open.</b> Anyone can join.
              </span>
            </label>
            <label className="radio">
              <input type="radio" name="doors" checked={!open} onChange={() => setOpen(false)} />
              <span>
                <b>Invite only.</b> You invite each wallet.
              </span>
            </label>
            <p className="fine">You can change this later.</p>
          </fieldset>
          <Gate>
            <CreateForm name={name} open={open} />
          </Gate>
        </div>
      </Sec>
    </>
  );
}
