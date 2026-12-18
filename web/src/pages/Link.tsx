import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAccount, useSignMessage } from 'wagmi';
import { api } from '../api/client';
import { BRAND } from '../brand';
import { useAppConfig } from '../api/hooks';
import { Sec } from '../components/Bits';
import { Gate } from '../components/Wallet';
import { friendlyError } from '../lib/errors';
import { shortAddr } from '../lib/format';

type Status =
  | { kind: 'idle' }
  | { kind: 'busy'; step: string }
  | { kind: 'ok'; username: string | null }
  | { kind: 'err'; message: string };

function SignPanel({ code }: { code: string }) {
  const { address } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const message = `PerpDuel link: ${code}`;

  const go = async () => {
    if (!address) return;
    try {
      setStatus({ kind: 'busy', step: 'Sign the message in your wallet' });
      const signature = await signMessageAsync({ message });
      setStatus({ kind: 'busy', step: 'Linking' });
      const res = await api.link({ code, address, signature });
      if (!res.ok) throw new Error('The server did not accept the link.');
      setStatus({ kind: 'ok', username: res.username });
    } catch (e) {
      setStatus({ kind: 'err', message: friendlyError(e) });
    }
  };

  if (status.kind === 'ok') {
    return (
      <div className="result result-win">
        <span className="result-k">Linked</span>
        <span className="result-v break">{status.username ? `@${status.username}` : shortAddr(address ?? '')}</span>
        <span className="result-s">
          {shortAddr(address ?? '')} is now your {BRAND.name} wallet. Head back to Telegram and start a match.
        </span>
      </div>
    );
  }
  return (
    <div className="stack-s">
      <p className="msg">
        You will sign this text with {shortAddr(address ?? '')}: <span className="mono">{message}</span>
      </p>
      <button type="button" className="btn btn-accent btn-lg btn-block" disabled={status.kind === 'busy'} onClick={() => void go()}>
        Sign to link
      </button>
      <p className="fine">A signature only. No transaction, no gas, no approval of funds.</p>
      {status.kind === 'busy' ? (
        <p className="msg msg-busy" role="status">
          {status.step}
        </p>
      ) : null}
      {status.kind === 'err' ? (
        <p className="msg msg-err" role="alert">
          {status.message}
        </p>
      ) : null}
    </div>
  );
}

export function LinkPage() {
  const cfg = useAppConfig();
  const [params] = useSearchParams();
  // The server upper-cases the code before it rebuilds the signed message, so sign the upper-case form.
  const code = (params.get('code') ?? '').trim().toUpperCase();

  return (
    <>
      <div className="page-head">
        <p className="kicker">Step in</p>
        <h1>Link your wallet</h1>
        <p>
          Sign one message to tie this wallet to your Telegram account. Use the address you trade with: your Elysium
          address is also your Hyperliquid account, and that account is what gets scored.
        </p>
      </div>
      <Sec title={code ? `Code ${code}` : 'No code'}>
        {code ? (
          <Gate chain={false}>
            <SignPanel code={code} />
          </Gate>
        ) : (
          <div className="stack-s">
            <p className="msg">
              This page needs a link code. Send /link to the bot in a direct message and open the link it gives you.
            </p>
            {cfg.botUsername ? (
              <a className="btn btn-accent" href={`https://t.me/${cfg.botUsername}`} target="_blank" rel="noreferrer">
                Open the bot
              </a>
            ) : null}
          </div>
        )}
        <p className="fine">
          Linking again with another wallet replaces the old one. <Link to="/">Back to the lobby</Link>
        </p>
      </Sec>
    </>
  );
}
