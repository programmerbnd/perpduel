import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAccount } from 'wagmi';
import { useAppConfig, useClans, useEvents, useLeaderboard, useMatch, useMatches, useSeason, useVault } from '../api/hooks';
import type { VaultEvent } from '../api/types';
import { BRAND } from '../brand';
import { Chapter, Empty, ErrorNote, FormatTag, IndexRow, Loading, MatchClock, PhaseTag, Pnl, Sec } from '../components/Bits';
import { Scoreboard } from '../components/Boards';
import { Countdown, Marks, num, PlayerLink, TierEmblem, tierName } from '../components/Game';
import { MatchRow } from '../components/MatchRow';
import { ago, bpsPct, dateTime, DASH, shortAddr, usdc } from '../lib/format';
import { chainFor } from '../lib/chains';
import { grossPrize, matchTitle, phaseOf, safeBig } from '../lib/match';
import { useNow } from '../lib/now';

function MainEvent({ id, now }: { id: number; now: number }) {
  const { address } = useAccount();
  const q = useMatch(id);
  const m = q.data;
  if (!m) return <Loading what="Loading the showdown" />;
  return (
    <article className="feature">
      <header className="feature-h">
        <div className="feature-tags">
          <FormatTag m={m} />
          <PhaseTag phase={phaseOf(m, now)} />
          <span className="feature-title">{matchTitle(m)}</span>
        </div>
        <MatchClock m={m} now={now} big />
      </header>
      <Scoreboard m={m} me={address} compact />
      <footer className="feature-f">
        <span>
          <b>{usdc(m.stake)}</b> USDC stake
        </span>
        <span>
          <b>{usdc(grossPrize(m))}</b> USDC prize pool
        </span>
        <Link className="btn btn-accent btn-sm" to={`/m/${m.id}`}>
          Watch the board
        </Link>
      </footer>
    </article>
  );
}

/** The season strip: number, time left, the three at the top. */
function SeasonStrip({ now }: { now: number }) {
  const q = useSeason();
  const d = q.data;
  if (!d) return null;
  return (
    <section className="season" aria-label={`Season ${d.number}`}>
      <div className="season-h">
        <span className="season-n">Season {num(d.number)}</span>
        <span className="season-t">
          <span className="season-l">{d.endTs > now ? 'Ends in' : 'Rolling over'}</span>
          <Countdown to={d.endTs} now={now} done="00:00" />
        </span>
      </div>
      {d.top.length > 0 ? (
        <ol className="podium">
          {d.top.slice(0, 3).map((r, i) => (
            <li key={r.address} className={i === 0 ? 'podium-1' : ''}>
              <span className="podium-n">{r.rank ?? i + 1}</span>
              <TierEmblem tier={r.tier} size={30} />
              <span className="podium-who">
                <PlayerLink p={r} />
                <span className="rk-sub">
                  {tierName(r.tier)}, {r.wins}-{r.losses} <Marks belt={r.belt} bounty={r.bounty} />
                </span>
              </span>
              <span className="podium-r">{num(r.rating)}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="fine">No rated matches this season yet.</p>
      )}
      <div className="season-f">
        <Link to="/ladder">Full ladder</Link>
        {d.finaleMatchId !== null ? <Link to={`/m/${d.finaleMatchId}`}>Season finale</Link> : null}
      </div>
    </section>
  );
}

/** Scheduled vault-funded events with countdowns. */
function VaultEvents({ now }: { now: number }) {
  const cfg = useAppConfig();
  const q = useEvents();
  const rows = q.data?.upcoming ?? [];
  if (!q.data) return null;
  return (
    <Sec n="03" title="Vault events" aside={cfg.eventsEnabled === false ? <span>Switched off</span> : null}>
      {rows.length === 0 ? (
        <Empty>No events scheduled. A group admin turns them on with /events on.</Empty>
      ) : (
        <ul className="events">
          {[...rows]
            .sort((x, y) => x.startTs - y.startTs)
            .map((e) => (
              <li key={`${e.kind}-${e.startTs}`}>
                <span className="events-who">
                  {e.matchId !== null ? (
                    <Link to={`/m/${e.matchId}`} className="name-t">
                      {e.name}
                    </Link>
                  ) : (
                    <span className="name-t">{e.name}</span>
                  )}
                  <span className="rk-sub">
                    {dateTime(e.startTs)}. Up to {usdc(e.bonus)} USDC from the vault if at least 4 join.
                    {e.matchId === null ? ' Not open to join yet.' : ''}
                  </span>
                </span>
                <span className="events-t">
                  <span className="season-l">Starts in</span>
                  <Countdown to={e.startTs} now={now} done="now" />
                </span>
              </li>
            ))}
        </ul>
      )}
    </Sec>
  );
}

function vaultLine(e: VaultEvent): string {
  if (e.kind === 'funded') return `Funded match #${e.matchId ?? DASH}`;
  if (e.kind === 'fees') return 'Match fees collected';
  return `Deposit${e.source ? `, source "${e.source}"` : ''}${e.from ? ` from ${shortAddr(e.from)}` : ''}`;
}

/** Automatic outflow (events and bounties) against its rolling 7 day cap. */
function AutoMeter({ out, cap }: { out: string | undefined; cap: string }) {
  const o = Number(out ?? '0');
  const c = Number(cap);
  const share = c > 0 && Number.isFinite(o) ? Math.max(0, Math.min(1, o / c)) : 0;
  return (
    <div className="vaultx-box">
      <span className="stat-l">Automatic payouts, last 7 days</span>
      <span className="vaultx-v">
        {usdc(out)} <span className="vaultx-of">of {usdc(cap)} USDC cap</span>
      </span>
      <div className="meter" role="img" aria-label={`${Math.round(share * 100)}% of the 7 day cap used`}>
        <div className="meter-fill" style={{ width: `${share * 100}%` }} />
      </div>
      <span className="fine">Events and bounties are funded by the keeper from the vault, never past this cap.</span>
    </div>
  );
}

function Vault({ now }: { now: number }) {
  const cfg = useAppConfig();
  const q = useVault();
  const v = q.data;
  return (
    <Sec title="In the vault">
      <div className="stats">
        <div className="stat stat-hero">
          <span className="stat-l">In the vault now</span>
          <span className="stat-v">{usdc(v?.balance)}</span>
          <span className="stat-u">USDC</span>
        </div>
        <div className="stat">
          <span className="stat-l">In from match fees</span>
          <span className="stat-v">{usdc(v?.totalFromFees)}</span>
        </div>
        <div className="stat">
          <span className="stat-l">In from deposits</span>
          <span className="stat-v">{usdc(v?.totalDeposited)}</span>
        </div>
        <div className="stat">
          <span className="stat-l">Paid into prize pools</span>
          <span className="stat-v">{usdc(v?.totalFunded)}</span>
        </div>
      </div>
      {q.isError ? <ErrorNote error={q.error} /> : null}
      {v && (v.autoCap7d !== undefined || v.botRevenueAccruedUsd !== undefined) ? (
        <div className="vaultx">
          {v.autoCap7d !== undefined ? <AutoMeter out={v.autoOutflow7d} cap={v.autoCap7d} /> : null}
          {v.botRevenueAccruedUsd !== undefined ? (
            <div className="vaultx-box">
              <span className="stat-l">Bot revenue accrued</span>
              <span className="vaultx-v">
                {v.botRevenueAccruedUsd === null ? DASH : `$${v.botRevenueAccruedUsd.toLocaleString('en-US', { maximumFractionDigits: 2 })}`}
              </span>
              <span className="fine">
                Builder fees earned on Hyperliquid. Not in the vault yet: moving it from HyperCore to Elysium is a manual
                step today.
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
      <p className="fine">
        Every match pays a {bpsPct(cfg.feeBps)} fee on the pot, and {bpsPct(cfg.prizeShareBps)} of that fee goes to the vault.
        Bot trading revenue and token fee revenue are deposited on top. The vault has no withdraw function: money leaves
        one way, into the prize pool of a match.
      </p>
      {v && v.recent.length > 0 ? (
        <ul className="ledger">
          {v.recent.slice(0, 5).map((e, i) => (
            <li key={`${e.ts}-${i}`}>
              <span className={`ledger-amt ${e.kind === 'funded' ? 'out' : 'in'}`}>
                {e.kind === 'funded' ? '-' : '+'}
                {usdc(e.amount)}
              </span>
              <span className="ledger-what">
                {e.kind === 'funded' && e.matchId !== null ? <Link to={`/m/${e.matchId}`}>{vaultLine(e)}</Link> : vaultLine(e)}
              </span>
              <span className="ledger-when">{ago(e.ts, now)}</span>
            </li>
          ))}
        </ul>
      ) : v ? (
        <Empty>No vault activity yet.</Empty>
      ) : null}
      {v?.sweeps && v.sweeps.length > 0 ? (
        <>
          <h3 className="roster-h">Revenue sweeps into the vault</h3>
          <ul className="ledger">
            {v.sweeps.slice(0, 5).map((w, i) => (
              <li key={`${w.ts}-${i}`}>
                <span className="ledger-amt in">+{usdc(w.amount)}</span>
                <span className="ledger-what">
                  {w.source === 'token' ? 'Token fee revenue' : w.source === 'bot' ? 'Bot revenue' : `Source "${w.source}"`}
                  {w.tx ? <span className="mono dim"> {shortAddr(w.tx)}</span> : null}
                </span>
                <span className="ledger-when">{ago(w.ts, now)}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </Sec>
  );
}

function TopClans() {
  const q = useClans();
  const clans = q.data?.clans.slice(0, 5) ?? [];
  return (
    <Sec n="05" title="Top clans" aside={<Link to="/clans">All clans</Link>}>
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <ErrorNote error={q.error} /> : null}
      {q.data && clans.length === 0 ? (
        <Empty>
          No clans yet. <Link to="/clans/new">Start the first one.</Link>
        </Empty>
      ) : null}
      {clans.length > 0 ? (
        <ol className="board">
          {clans.map((c, i) => (
            <li key={c.id} className={`rk rk-plain ${i === 0 ? 'rk-lead' : ''}`}>
              <span className="rk-n">{i + 1}</span>
              <span className="rk-who">
                <Link to={`/clans/${c.id}`} className="name-t">
                  {c.name}
                </Link>
                <span className="rk-sub">
                  {c.wins}W {c.losses}L {c.draws}D, {c.members} members
                </span>
              </span>
              <span className="rk-side">
                <Pnl bps={c.weeklyPnlBps} className="rk-pnl" />
                <span className="rk-sub">7d average</span>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </Sec>
  );
}

function Leaders() {
  const [by, setBy] = useState<'pnl' | 'wins'>('pnl');
  const [win, setWin] = useState<'1d' | '7d' | '30d'>('7d');
  const q = useLeaderboard(win);
  const rows = (by === 'pnl' ? q.data?.byPnl : q.data?.byWins)?.slice(0, 8) ?? [];
  return (
    <Sec
      n="04"
      title="Top traders"
      aside={
        <div className="seg-row">
          <div className="seg" role="tablist" aria-label="Window">
            {(['1d', '7d', '30d'] as const).map((w) => (
              <button key={w} type="button" role="tab" aria-selected={win === w} className={win === w ? 'on' : ''} onClick={() => setWin(w)}>
                {w}
              </button>
            ))}
          </div>
        <div className="seg" role="tablist" aria-label="Rank by">
          <button type="button" role="tab" aria-selected={by === 'pnl'} className={by === 'pnl' ? 'on' : ''} onClick={() => setBy('pnl')}>
            PnL
          </button>
          <button type="button" role="tab" aria-selected={by === 'wins'} className={by === 'wins' ? 'on' : ''} onClick={() => setBy('wins')}>
            Wins
          </button>
        </div>
        </div>
      }
    >
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <ErrorNote error={q.error} /> : null}
      {q.data && rows.length === 0 ? <Empty>No results yet.</Empty> : null}
      {rows.length > 0 ? (
        <ol className="board">
          {rows.map((r, i) => (
            <li key={r.address} className={`rk rk-plain ${i === 0 ? 'rk-lead' : ''}`}>
              <span className="rk-n">{i + 1}</span>
              <span className="rk-who">
                <PlayerLink p={r} />
                <span className="rk-sub">
                  {r.clan ? <Link to={`/clans/${r.clan.id}`}>{r.clan.name}</Link> : 'No clan'}, {r.matches} played
                </span>
              </span>
              <span className="rk-side">
                {by === 'pnl' ? <Pnl bps={r.pnlBps} className="rk-pnl" /> : <span className="rk-pnl pnl">{r.wins}</span>}
                <span className="rk-sub">{by === 'pnl' ? `${r.wins} wins` : 'wins'}</span>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </Sec>
  );
}

// ------------------------------------------------------------ landing

const FORMATS: { n: string; name: string; rule: string; cmd: string }[] = [
  { n: '01', name: 'Duel', rule: 'One against one. Same stake each, and the better PnL takes the pot.', cmd: '/duel @user 25 1h' },
  { n: '02', name: 'Room', rule: 'An open table. Everyone stakes the same and the best PnL at the end takes all.', cmd: '/room 10 30m' },
  { n: '03', name: 'Tournament', rule: 'A bigger field over a longer window. With top3 the prize splits 60/30/10.', cmd: '/tournament 20 24h 16 top3' },
  { n: '04', name: 'Clan war', rule: 'Your clan against theirs. The better team average splits the pot.', cmd: '/clanwar bears 25 24h 5' },
];

const STEPS: { n: string; name: string; text: string; tag: string }[] = [
  { n: '01', name: 'Link your wallet', text: 'Send /link to the bot and sign one message here. No transaction and no gas. Use the address you trade with: it is also your Hyperliquid account.', tag: 'Signature only' },
  { n: '02', name: 'Stake', text: 'Open a match from Telegram or join one from the lobby. Your USDC stake sits in the Arena contract until the match settles.', tag: 'USDC' },
  { n: '03', name: 'Trade your real account', text: 'Starting equity is snapshotted when the clock starts. Trade on Hyperliquid any way you like. Your score is PnL as a percent of that equity.', tag: 'Hyperliquid' },
  { n: '04', name: 'The keeper posts scores', text: "When time is up the keeper posts final scores from Hyperliquid's API, then a veto window runs before the match can settle.", tag: 'Keeper-scored' },
  { n: '05', name: 'Claim', text: 'Prizes and refunds are credited to your address. Claim them to your wallet whenever you like.', tag: 'On chain' },
];

const TIERS = ['Greenhorn', 'Drifter', 'Ranch Hand', 'Deputy', 'Gunslinger', 'Sharpshooter', 'Marshal', 'Legend'];

export function Formats() {
  return (
    <Chapter
      id="formats"
      title={
        <>
          Four ways to <em>draw</em>
        </>
      }
      caption="Every format is opened with one command in a Telegram group. You stake and claim in this app."
      left="Formats"
      right="Bot command"
    >
      <ol className="irows">
        {FORMATS.map((f) => (
          <IndexRow key={f.n} n={f.n} title={f.name} tag={<code>{f.cmd}</code>}>
            {f.rule}
          </IndexRow>
        ))}
      </ol>
    </Chapter>
  );
}

export function HowItWorks() {
  return (
    <Chapter
      id="how"
      title={
        <>
          How a match <em>works</em>
        </>
      }
      caption="Five steps from the group chat to the payout. Your trading balance never leaves Hyperliquid."
      left="Start to finish"
      right="Five steps"
    >
      <ol className="irows">
        {STEPS.map((x) => (
          <IndexRow key={x.n} n={x.n} title={x.name} tag={x.tag}>
            {x.text}
          </IndexRow>
        ))}
      </ol>
    </Chapter>
  );
}

/** Sum of the revenue sweeps the server reports for one source, or null when it reports none. */
function sweepSum(sweeps: { amount: string; source: string }[] | undefined, source: string): { total: bigint; count: number } | null {
  if (!sweeps) return null;
  const rows = sweeps.filter((w) => w.source === source);
  return { total: rows.reduce((a, w) => a + safeBig(w.amount), 0n), count: rows.length };
}

function VaultChapter({ now }: { now: number }) {
  const cfg = useAppConfig();
  const v = useVault().data;
  const bot = sweepSum(v?.sweeps, 'bot');
  const token = sweepSum(v?.sweeps, 'token');
  const sweepTag = (x: { total: bigint; count: number } | null) =>
    x === null ? DASH : `${usdc(x.total)} USDC in, last ${x.count} ${x.count === 1 ? 'sweep' : 'sweeps'}`;
  return (
    <Chapter
      id="vault"
      title={
        <>
          The prize <em>vault</em>
        </>
      }
      caption="Fees flow in and prize pools flow out. The vault has no withdraw function: money leaves one way, into the prize pool of a match."
      left={
        <>
          In the vault now <b>{usdc(v?.balance)}</b> USDC
        </>
      }
      right={
        <>
          Fee <b>{bpsPct(cfg.feeBps)}</b> of the pot, <b>{bpsPct(cfg.prizeShareBps)}</b> of it to the vault
        </>
      }
    >
      <ol className="irows">
        <IndexRow n="01" title="Match fees" tag={`${usdc(v?.totalFromFees)} USDC in`}>
          Every settled match pays a {bpsPct(cfg.feeBps)} fee on the pot, and {bpsPct(cfg.prizeShareBps)} of that fee goes to the vault.
        </IndexRow>
        <IndexRow n="02" title="Bot revenue" tag={sweepTag(bot)}>
          Builder fees earned on orders placed through the bot are swept into the vault by the operator.
        </IndexRow>
        <IndexRow n="03" title="Token fees" tag={sweepTag(token)}>
          Token fee revenue is deposited on top.
        </IndexRow>
        <IndexRow n="04" title="Prize pools" tag={`${usdc(v?.totalFunded)} USDC out`}>
          The vault pays into the prize pools of sponsored tournaments, scheduled events and bounties. Bigger pools bring more matches, and more
          matches pay more fees.
        </IndexRow>
      </ol>
      <Vault now={now} />
    </Chapter>
  );
}

function TiersChapter() {
  return (
    <Chapter
      id="tiers"
      title={
        <>
          Tiers and the <em>Star</em>
        </>
      }
      caption="Everyone starts at 1000. Win rated matches to climb from Greenhorn to Legend."
      left="Eight tiers"
      right="One Star per group"
    >
      <ol className="tiers" data-rv="">
        {TIERS.map((t) => (
          <li key={t}>
            <TierEmblem tier={t} size={40} />
            <span className="tiers-n">{t}</span>
          </li>
        ))}
      </ol>
      <ol className="irows">
        <IndexRow n="01" title="Rating" tag="Elo">
          Rated matches only: a linked wallet, enough starting equity and at least one trade. At a season rollover ratings are pulled
          halfway back to 1000.
        </IndexRow>
        <IndexRow n="02" title="The Star" tag={<code>/star</code>}>
          A group's first rated duel at 10 USDC or more creates its Star. Whoever holds it is the Sheriff, and loses it by losing a rated
          duel in that group at that stake or more.
        </IndexRow>
      </ol>
      <div className="chapter-cta" data-rv="">
        <Link className="btn btn-accent" to="/ladder">
          See the ladder
        </Link>
        <Link className="btn" to="/ladder?tab=belts">
          Who is Sheriff
        </Link>
      </div>
    </Chapter>
  );
}

function Faq() {
  const cfg = useAppConfig();
  const chain = chainFor(cfg);
  const mainnet =
    cfg.chainId === 99901
      ? `Yes. This deployment runs on ${chain.name} mainnet (chain ${cfg.chainId}).`
      : cfg.chainId === 31337
        ? `No. This deployment runs on a local development chain (${chain.name}, chain ${cfg.chainId}). Nothing here has real value.`
        : chain.testnet
          ? `No. This deployment runs on ${chain.name} (chain ${cfg.chainId}).${cfg.mockUsdc ? ' USDC here is a free test token.' : ''}`
          : `This deployment runs on chain ${cfg.chainId}. Check that number against the network you expect before you stake.`;
  const rows: { q: string; a: string }[] = [
    {
      q: 'Who holds my money?',
      a: `The Arena contract at ${cfg.addresses.arena} on ${chain.name}. It holds your stake for the match and nothing else. Your trading balance stays on your own Hyperliquid account. Prizes and refunds are credited to your address when a match settles, and you claim them from the Winnings page.`,
    },
    {
      q: 'Can the bot move my funds?',
      a: `No. The bot opens matches and reports scores in the chat. Staking, claiming and linking a wallet are things you sign yourself in this app.${
        cfg.tradingEnabled
          ? ' If you switch on trading from the chat, the agent key can place and cancel orders on your Hyperliquid account. It cannot withdraw or transfer: Hyperliquid does not let agents move funds out.'
          : ''
      }`,
    },
    {
      q: 'How is it scored?',
      a: "Your score is PnL as a percent of starting equity on your Hyperliquid perp account over the match window, with deposits and withdrawals taken out. Matches are keeper-scored: a keeper reads Hyperliquid's API and posts the final scores, then a veto window runs before the match can settle. On-chain scoring replaces the keeper when Elysium's HyperCore precompiles are live.",
    },
    {
      q: 'What are the fees?',
      a: `${bpsPct(cfg.feeBps)} of the pot, taken at settlement, and ${bpsPct(cfg.prizeShareBps)} of that fee goes to the prize vault. A draw or a voided match is credited back with no fee.${
        cfg.tradingEnabled ? ' Orders placed through the bot can carry a builder fee. The Trade setup page shows the exact rate before you approve it.' : ''
      }`,
    },
    { q: 'Is it on mainnet?', a: mainnet },
    { q: 'What if a match does not fill?', a: 'It is voided and every stake is refunded.' },
  ];
  return (
    <Chapter
      id="faq"
      title={
        <>
          Straight <em>answers</em>
        </>
      }
      caption="What the contract holds, what the bot can do and how a result is decided."
      left="Questions"
      right={`${rows.length} answers`}
    >
      <div className="faq">
        {rows.map((r, i) => (
          <details key={r.q} data-rv="">
            <summary>
              <span className="faq-n">/{String(i + 1).padStart(2, '0')}</span>
              <span className="faq-q">{r.q}</span>
              <span className="faq-x" aria-hidden="true" />
            </summary>
            <p className="faq-a break">{r.a}</p>
          </details>
        ))}
      </div>
    </Chapter>
  );
}

export function HomePage() {
  const cfg = useAppConfig();
  const chain = chainFor(cfg);
  const now = useNow();
  const live = useMatches('live');
  const open = useMatches('open');
  const done = useMatches('done');
  const liveList = live.data?.matches ?? [];
  const openList = open.data?.matches ?? [];
  const doneList = done.data?.matches.slice(0, 5) ?? [];
  const [main, ...undercard] = liveList;
  const bot = BRAND.botLink(cfg.botUsername);

  return (
    <>
      <section className="hero">
        <div className="hero-top label" data-rv="">
          <span>Duels · Tournaments · Clan wars</span>
          <span>{chain.name}</span>
        </div>
        <div className="hero-body">
          <h1 data-rv="">
            PvP for <em>perps</em>
          </h1>
          <figure className="hero-art" data-rv="">
            <img src="/duel.png" width={1254} height={1254} alt="Two pixel gunslingers in wide hats and striped ponchos, pistols drawn, muzzle to muzzle." />
          </figure>
          <div className="hero-side" data-rv="">
            <p className="caption">
              Duels, rooms, tournaments and clan wars scored on Hyperliquid. Stakes sit in the Arena contract in
              USDC and the best PnL takes the pot.
            </p>
            <div className="hero-cta">
              {bot ? (
                <a className="btn btn-accent btn-lg" href={bot} target="_blank" rel="noreferrer">
                  Open the bot
                </a>
              ) : null}
              <a className={`btn btn-lg ${bot ? '' : 'btn-accent'}`} href="#lobby">
                Enter the lobby
              </a>
            </div>
          </div>
        </div>
        <div className="labels" data-rv="">
          <span>
            Live now <b>{live.data ? liveList.length : DASH}</b>, open to join <b>{open.data ? openList.length : DASH}</b>
          </span>
          <span>Matches are opened from Telegram. You stake and claim here.</span>
        </div>
      </section>

      <Chapter
        id="lobby"
        title={
          <>
            The <em>lobby</em>
          </>
        }
        caption="Every match on the clock, what opens next and who is on top this season."
        left="Live scores are keeper-scored"
        right={BRAND.name}
      >
        <SeasonStrip now={now} />

        <Sec n="01" title="Showdowns" aside={liveList.length > 0 ? <span>{liveList.length} on the clock</span> : null}>
          {live.isLoading ? <Loading /> : null}
          {live.isError ? <ErrorNote error={live.error} /> : null}
          {live.data && liveList.length === 0 ? <Empty>Quiet in town. No matches are live right now.</Empty> : null}
          {main ? <MainEvent id={main.id} now={now} /> : null}
          {undercard.length > 0 ? (
            <div className="card">
              {undercard.map((m) => (
                <MatchRow key={m.id} m={m} now={now} />
              ))}
            </div>
          ) : null}
        </Sec>

        <Sec n="02" title="Up next" aside={openList.length > 0 ? <span>{openList.length} open to join</span> : null}>
          {open.isLoading ? <Loading /> : null}
          {open.isError ? <ErrorNote error={open.error} /> : null}
          {open.data && openList.length === 0 ? (
            <Empty>No matches yet. Open one from the bot with /duel, /room, /tournament or /clanwar.</Empty>
          ) : null}
          {openList.length > 0 ? (
            <div className="card">
              {openList.map((m) => (
                <MatchRow key={m.id} m={m} now={now} />
              ))}
            </div>
          ) : null}
        </Sec>

        <VaultEvents now={now} />
        <Leaders />
        <TopClans />

        <Sec n="06" title="Final results">
          {done.isLoading ? <Loading /> : null}
          {done.isError ? <ErrorNote error={done.error} /> : null}
          {done.data && doneList.length === 0 ? <Empty>No finished matches yet.</Empty> : null}
          {doneList.length > 0 ? (
            <div className="card">
              {doneList.map((m) => (
                <MatchRow key={m.id} m={m} now={now} />
              ))}
            </div>
          ) : null}
        </Sec>
      </Chapter>

      <Formats />
      <HowItWorks />
      <VaultChapter now={now} />
      <TiersChapter />
      <Faq />
    </>
  );
}
