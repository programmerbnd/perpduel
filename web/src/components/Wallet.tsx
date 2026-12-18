import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAccount, useConnect, useDisconnect, useSwitchChain, type Connector } from 'wagmi';
import { useAppConfig, useUser } from '../api/hooks';
import { BRAND } from '../brand';
import { chainFor } from '../lib/chains';
import { DEV_WALLET_ID } from '../lib/devWalletId';
import { friendlyError } from '../lib/errors';
import { shortAddr } from '../lib/format';
import type { TxState } from '../lib/tx';

function hasInjected(): boolean {
  return typeof window !== 'undefined' && typeof (window as { ethereum?: unknown }).ethereum !== 'undefined';
}

/**
 * Links that open this exact page inside a wallet app's browser. Only formats the wallets
 * document themselves are listed.
 */
function walletLinks(): { name: string; href: string }[] {
  const { host, pathname, search, href } = window.location;
  return [
    { name: 'MetaMask', href: `https://metamask.app.link/dapp/${host}${pathname}${search}` },
    { name: 'Coinbase Wallet', href: `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(href)}` },
    {
      name: 'OKX Wallet',
      href: `https://www.okx.com/download?deeplink=${encodeURIComponent(`okx://wallet/dapp/url?dappUrl=${encodeURIComponent(href)}`)}`,
    },
  ];
}

function CopyLink() {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-ghost btn-sm btn-block"
      onClick={() => {
        void navigator.clipboard?.writeText(window.location.href).then(() => setCopied(true));
      }}
    >
      {copied ? 'Link copied' : 'Copy this link'}
    </button>
  );
}

/** Connect buttons, one per discovered wallet. With no wallet in the browser: open-in-wallet links. */
export function ConnectOptions({ compact = false }: { compact?: boolean }) {
  const { connectors, connect, isPending, error } = useConnect();
  const dev = connectors.find((c) => c.id === DEV_WALLET_ID);
  const wc = connectors.find((c) => c.type === 'walletConnect');
  const discovered = connectors.filter((c) => c.type === 'injected' && c.id !== 'injected');
  const browser = discovered.length > 0 ? discovered : hasInjected() ? connectors.filter((c) => c.id === 'injected') : [];
  const single = browser.length === 1 && !wc && !dev;

  const button = (c: Connector, label: string, accent = true) => (
    <button key={c.uid} type="button" className={`btn ${accent ? 'btn-accent' : 'btn-ghost'} btn-block`} disabled={isPending} onClick={() => connect({ connector: c })}>
      {isPending ? 'Check your wallet' : label}
    </button>
  );

  return (
    <div className="stack-s">
      {browser.map((c) => button(c, single ? 'Connect wallet' : `Connect ${c.name}`))}
      {browser.length === 0 ? (
        <div className="note">
          <p>
            <strong>No wallet in this browser.</strong>{' '}
            {compact ? 'Open this page inside your wallet app.' : "Telegram's built-in browser has no wallet. Open this page inside your wallet app:"}
          </p>
          <div className="walletlinks">
            {walletLinks().map((w) => (
              <a key={w.name} className="btn btn-accent btn-sm btn-block" href={w.href} target="_blank" rel="noreferrer">
                Open in {w.name}
              </a>
            ))}
          </div>
          <CopyLink />
          {!compact ? <p className="fine">Using another wallet? Copy the link and paste it into that wallet's browser.</p> : null}
        </div>
      ) : null}
      {wc ? button(wc, 'WalletConnect', browser.length === 0) : null}
      {dev ? (
        <>
          {button(dev, 'Dev wallet', browser.length === 0 && !wc)}
          {!compact ? <p className="fine">Dev wallet: anvil's published test accounts, local chain 31337 only. Never real funds.</p> : null}
        </>
      ) : null}
      {error ? <p className="msg msg-err">{friendlyError(error)}</p> : null}
    </div>
  );
}

/**
 * Renders children only when a wallet is connected and, unless `chain` is false, on the right chain.
 * Otherwise shows the connect or switch prompt in place.
 */
export function Gate({ children, chain = true }: { children: ReactNode; chain?: boolean }) {
  const cfg = useAppConfig();
  const { isConnected, chainId } = useAccount();
  const { switchChain, isPending, error } = useSwitchChain();
  if (!isConnected) return <ConnectOptions />;
  if (chain && chainId !== cfg.chainId) {
    const target = chainFor(cfg);
    return (
      <div className="stack-s">
        <p className="msg">Your wallet is on another network. {BRAND.name} runs on {target.name}.</p>
        <button type="button" className="btn btn-accent btn-block" disabled={isPending} onClick={() => switchChain({ chainId: cfg.chainId })}>
          {isPending ? 'Check your wallet' : `Switch to ${target.name}`}
        </button>
        {error ? <p className="msg msg-err">{friendlyError(error)}</p> : null}
      </div>
    );
  }
  return <>{children}</>;
}

type DevConnector = Connector & { selectAccount(index: number): Promise<void>; accountIndex(): number };

/** Dev wallet only: pick which of anvil's ten accounts is connected. */
function DevAccountPicker({ connector, address }: { connector: DevConnector; address: string }) {
  const [list, setList] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    void import('../lib/devWallet').then((m) => {
      if (live) setList(m.devWalletAddresses());
    });
    return () => {
      live = false;
    };
  }, []);
  const current = list.findIndex((a) => a.toLowerCase() === address.toLowerCase());
  return (
    <div className="form">
      <label htmlFor="dev-account">Dev account</label>
      <select
        id="dev-account"
        className="input mono"
        value={current < 0 ? '' : String(current)}
        onChange={(e) => void connector.selectAccount(Number(e.target.value))}
      >
        {current < 0 ? <option value="">{shortAddr(address)}</option> : null}
        {list.map((a, i) => (
          <option key={a} value={i}>
            #{i} {shortAddr(a)}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Header control: connect, or the connected identity with a disconnect option. */
export function WalletChip() {
  const { address, isConnected, connector } = useAccount();
  const { disconnect } = useDisconnect();
  const user = useUser(address);
  const [open, setOpen] = useState(false);

  if (!isConnected || !address) {
    return (
      <div className="chip-wrap">
        <button type="button" className="btn btn-accent btn-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          Connect
        </button>
        {open ? (
          <div className="chip-menu">
            <ConnectOptions compact />
          </div>
        ) : null}
      </div>
    );
  }
  const name = user.data?.username ? `@${user.data.username}` : shortAddr(address);
  return (
    <div className="chip-wrap">
      <button type="button" className="btn btn-ghost btn-sm chip" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="chip-dot" aria-hidden="true" />
        {connector?.id === DEV_WALLET_ID ? <span className="chip-dev">Dev</span> : null}
        {name}
      </button>
      {open ? (
        <div className="chip-menu">
          <p className="mono dim">{shortAddr(address)}</p>
          {connector?.id === DEV_WALLET_ID ? <DevAccountPicker connector={connector as DevConnector} address={address} /> : null}
          <Link className="btn btn-ghost btn-sm btn-block" to={`/p/${address}`} onClick={() => setOpen(false)}>
            My profile
          </Link>
          {user.data?.clan ? (
            <Link className="btn btn-ghost btn-sm btn-block" to={`/clans/${user.data.clan.id}`} onClick={() => setOpen(false)}>
              Clan: {user.data.clan.name}
            </Link>
          ) : null}
          <Link className="btn btn-ghost btn-sm btn-block" to="/claim" onClick={() => setOpen(false)}>
            Winnings
          </Link>
          <button
            type="button"
            className="btn btn-ghost btn-sm btn-block"
            onClick={() => {
              disconnect();
              setOpen(false);
            }}
          >
            Disconnect
          </button>
        </div>
      ) : null}
    </div>
  );
}

/** Progress, success and error lines for a useTx() action. */
export function TxStatus({ state }: { state: TxState }) {
  if (state.busy && state.step) return <p className="msg msg-busy" role="status">{state.step}</p>;
  if (state.error) return <p className="msg msg-err" role="alert">{state.error}</p>;
  if (state.done) return <p className="msg msg-ok" role="status">{state.done}</p>;
  return null;
}
