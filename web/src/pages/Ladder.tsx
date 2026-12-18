import { Link, useSearchParams } from 'react-router-dom';
import { useAccount } from 'wagmi';
import { useBelts, useClanLadder, useLadder } from '../api/hooks';
import type { LadderRow, SeasonRef } from '../api/types';
import { Empty, ErrorNote, Loading, Sec } from '../components/Bits';
import { Countdown, Marks, num, PlayerLink, TierEmblem, tierName } from '../components/Game';
import { isNotFound } from '../lib/errors';
import { ago, usdc } from '../lib/format';
import { useNow } from '../lib/now';

type Tab = 'global' | 'season' | 'clans' | 'belts';
const TABS: { id: Tab; label: string }[] = [
  { id: 'global', label: 'Global' },
  { id: 'season', label: 'Season' },
  { id: 'clans', label: 'Clans' },
  { id: 'belts', label: 'Sheriffs' },
];

function Missing({ error }: { error: unknown }) {
  if (isNotFound(error)) return <Empty>This server does not have the ladder yet.</Empty>;
  return <ErrorNote error={error} />;
}

function Rows({ rows, me }: { rows: LadderRow[]; me?: string }) {
  if (rows.length === 0) return <Empty>Nobody is ranked yet. A rating needs 5 rated matches.</Empty>;
  return (
    <ol className="board">
      {rows.map((r, i) => (
        <li key={r.address} className={`rk rk-plain ${i === 0 ? 'rk-lead' : ''} ${me && r.address.toLowerCase() === me.toLowerCase() ? 'rk-me' : ''}`}>
          <span className="rk-n">{r.rank ?? i + 1}</span>
          <span className="rk-who">
            <span className="rk-name">
              <TierEmblem tier={r.tier} size={22} />
              <PlayerLink p={r} me={me} />
              <Marks belt={r.belt} bounty={r.bounty} />
            </span>
            <span className="rk-sub">
              {tierName(r.tier)}, level {num(r.level)}, {r.wins}-{r.losses}
              {r.streak > 0 ? `, ${r.streak} win streak` : ''}
              {r.bounty ? `, bounty ${usdc(r.bounty)} USDC` : ''}
            </span>
          </span>
          <span className="rk-side">
            <span className="rk-pnl pnl">{num(r.rating)}</span>
            <span className="rk-sub">rating</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

function PlayerLadder({ scope }: { scope: 'global' | 'season' }) {
  const now = useNow();
  const { address } = useAccount();
  const q = useLadder(scope);
  const season = q.data && typeof q.data.season === 'object' ? (q.data.season as SeasonRef | null) : null;
  const number = typeof q.data?.season === 'number' ? q.data.season : season?.number;
  return (
    <Sec
      title={scope === 'season' ? (number !== undefined ? `Season ${number}` : 'Season') : 'All time'}
      aside={
        scope === 'season' && season ? (
          <span>
            Ends in <Countdown to={season.endTs} now={now} done="00:00" />
          </span>
        ) : (
          <span>By rating</span>
        )
      }
    >
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <Missing error={q.error} /> : null}
      {q.data ? <Rows rows={q.data.rows} me={address} /> : null}
      <p className="fine">
        Elo from rated matches only: linked wallet, enough starting equity and at least one trade. Keeper-scored from
        Hyperliquid's API. At a season rollover ratings are pulled halfway back to 1000.
      </p>
    </Sec>
  );
}

function ClanLadder() {
  const q = useClanLadder();
  const rows = q.data?.rows ?? [];
  return (
    <Sec title="Clan ladder" aside={<span>By clan rating</span>}>
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <Missing error={q.error} /> : null}
      {q.data && rows.length === 0 ? <Empty>No clans yet.</Empty> : null}
      {rows.length > 0 ? (
        <ol className="board">
          {rows.map((c, i) => (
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
                <span className="rk-pnl pnl">{num(c.rating)}</span>
                <span className="rk-sub">rating</span>
              </span>
            </li>
          ))}
        </ol>
      ) : null}
    </Sec>
  );
}

function Belts() {
  const now = useNow();
  const q = useBelts();
  const rows = q.data?.rows ?? [];
  return (
    <Sec title="The Star" aside={<span>One per group</span>}>
      {q.isLoading ? <Loading /> : null}
      {q.isError ? <Missing error={q.error} /> : null}
      {q.data && rows.length === 0 ? <Empty>No Sheriffs yet. A group's first rated duel at 10 USDC or more creates its Star.</Empty> : null}
      {rows.length > 0 ? (
        <ul className="roster roster-full">
          {rows.map((b, i) => (
            <li key={`${b.holder.address}-${i}`}>
              <span className="roster-who">
                <span className="rk-name">
                  <TierEmblem tier={b.holder.tier} size={22} />
                  <PlayerLink p={b.holder} />
                  <span className="tag tag-belt">Sheriff</span>
                </span>
                <span className="rk-sub">
                  {b.chatTitle ?? 'A private group'}, held since {ago(b.sinceTs, now)}
                </span>
              </span>
              <span className="rk-side">
                <span className="rk-pnl pnl">{num(b.defences)}</span>
                <span className="rk-sub">{b.defences === 1 ? 'defence' : 'defences'}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="fine">The Sheriff loses the Star by losing a rated duel in that group at a stake of 10 USDC or more. The bot shows it with /star.</p>
    </Sec>
  );
}

export function LadderPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab');
  const tab: Tab = TABS.some((t) => t.id === raw) ? (raw as Tab) : 'global';
  return (
    <>
      <div className="page-head">
        <p className="kicker">Rankings</p>
        <h1>The ladder</h1>
        <p>Everyone starts at 1000. Win rated matches to climb, from Greenhorn to Legend.</p>
        <div className="seg seg-wide" role="tablist" aria-label="Ladder">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              className={tab === t.id ? 'on' : ''}
              onClick={() => setParams(t.id === 'global' ? {} : { tab: t.id }, { replace: true })}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {tab === 'global' ? <PlayerLadder scope="global" /> : null}
      {tab === 'season' ? <PlayerLadder scope="season" /> : null}
      {tab === 'clans' ? <ClanLadder /> : null}
      {tab === 'belts' ? <Belts /> : null}
    </>
  );
}
