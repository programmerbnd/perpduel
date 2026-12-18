import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { MOCK_API } from '../api/client';
import { useAppConfig } from '../api/hooks';
import { BRAND } from '../brand';
import { chainFor } from '../lib/chains';
import { shortAddr } from '../lib/format';
import { useReveal } from '../lib/reveal';
import { BrandMark } from './Pixel';
import { WalletChip } from './Wallet';

export function Layout({ children }: { children: ReactNode }) {
  const cfg = useAppConfig();
  const chain = chainFor(cfg);
  const bot = BRAND.botLink(cfg.botUsername);
  useReveal();
  return (
    <>
      {MOCK_API ? <div className="mockbar">Mock data. Nothing here is real.</div> : null}
      <header className="top">
        <div className="wrap top-in">
          <Link to="/" className="brand" aria-label={`${BRAND.name} home`}>
            <BrandMark />
            {BRAND.name}
          </Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end>
              Lobby
            </NavLink>
            <NavLink to="/ladder">Ladder</NavLink>
            <NavLink to="/clans">Clans</NavLink>
            <NavLink to="/claim">Winnings</NavLink>
            {cfg.tradingEnabled ? <NavLink to="/trade-setup">Trade setup</NavLink> : null}
          </nav>
          <WalletChip />
        </div>
      </header>
      <main className="wrap main">{children}</main>
      <footer className="foot">
        <div className="wrap">
          <div className="foot-grid">
            <div className="foot-col foot-lead">
              <p className="label">{BRAND.tagline}</p>
              <p>
                Keeper-scored from Hyperliquid's API, with a veto window. Precompile scoring comes when Elysium ships it.
              </p>
            </div>
            <div className="foot-col">
              <p className="label">Play</p>
              <Link to="/">Lobby</Link>
              <Link to="/ladder">Ladder</Link>
              <Link to="/clans">Clans</Link>
            </div>
            <div className="foot-col">
              <p className="label">Account</p>
              <Link to="/claim">Winnings</Link>
              {cfg.tradingEnabled ? <Link to="/trade-setup">Trade setup</Link> : null}
              {bot ? (
                <a href={bot} target="_blank" rel="noreferrer">
                  Open the bot
                </a>
              ) : null}
            </div>
            <div className="foot-col">
              <p className="label">Chain</p>
              <p>
                {chain.name} (chain {cfg.chainId})
              </p>
              <p>
                Stakes are held by the Arena contract{' '}
                <span className="mono" title={cfg.addresses.arena}>
                  {shortAddr(cfg.addresses.arena)}
                </span>
              </p>
            </div>
          </div>
          <p className="foot-word" aria-hidden="true">
            {BRAND.name}
          </p>
        </div>
      </footer>
    </>
  );
}
