import { Link, useParams } from 'react-router-dom';
import { isAddress } from 'viem';
import { useAccount } from 'wagmi';
import { useH2h, useProfile } from '../api/hooks';
import type { Profile } from '../api/types';
import { Empty, ErrorNote, Loading, Pnl, Sec } from '../components/Bits';
import { DeltaNum, num, PlayerLink, TierEmblem, tierName, XpBar } from '../components/Game';
import { isNotFound } from '../lib/errors';
import { ago, DASH, pnl, shortAddr, usdc, who } from '../lib/format';
import { FORMAT_LABEL } from '../lib/match';
import { useNow } from '../lib/now';

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

/** Earned badges first, then the ones still locked, each with what it takes. */
function BadgeWall({ p, now }: { p: Profile; now: number }) {
  const earned = new Map(p.badges.map((b) => [b.id, b]));
  const all = p.allBadges.length > 0 ? p.allBadges : p.badges;
  if (all.length === 0) return <Empty>No badges to show.</Empty>;
  const rows = [...all].sort((a, b) => Number(earned.has(b.id)) - Number(earned.has(a.id)));
  return (
    <ul className="badges">
      {rows.map((b) => {
        const got = earned.get(b.id);
        return (
          <li key={b.id} className={got ? 'badge badge-on' : 'badge'}>
            <span className="badge-mark" aria-hidden="true" />
            <span className="badge-n">{b.name}</span>
            <span className="badge-d">{b.desc}</span>
            <span className="badge-s">{got ? `Earned ${ago(got.earnedTs, now)}` : 'Locked'}</span>
          </li>
        );
      })}
    </ul>
  );
}

/** The connected wallet against this player. */
function VersusYou({ me, them }: { me: string; them: string }) {
  const q = useH2h(me, them);
  const d = q.data;
  if (!d) return null;
  const total = d.aWins + d.bWins;
  return (
    <div className="banner">
      <span className="banner-k">You against them</span>
      {total === 0 ? (
        <span>No duels between you yet.</span>
      ) : (
        <span>
          <b>
            {d.aWins}-{d.bWins}
          </b>{' '}
          in duels, {pnl(d.marginBps)} total margin{d.rivalry ? '. This is a rivalry.' : '.'}
        </span>
      )}
    </div>
  );
}

export function ProfilePage() {
  const params = useParams();
  const address = params.address ?? '';
  const valid = isAddress(address);
  const now = useNow();
  const { address: me } = useAccount();
  const q = useProfile(valid ? address : undefined);
  const p = q.data;

  if (!valid) {
    return (
      <div className="page-head">
        <h1>Not a wallet address</h1>
        <p>A profile lives at a full 0x address.</p>
        <Link className="btn btn-accent" to="/ladder">
          The ladder
        </Link>
      </div>
    );
  }
  if (!p) {
    if (q.isError && isNotFound(q.error)) {
      return (
        <div className="page-head">
          <p className="kicker">Gunslinger</p>
          <h1 className="break">{shortAddr(address)}</h1>
          <p>No profile for this wallet. It has not played a match here, or this server does not have profiles yet.</p>
          <Link className="btn btn-accent" to="/ladder">
            The ladder
          </Link>
        </div>
      );
    }
    return q.isError ? <ErrorNote error={q.error} /> : <Loading what="Loading the gunslinger" />;
  }

  const own = same(me, p.address);

  return (
    <>
      <section className="fighter">
        <TierEmblem tier={p.tier} size={88} />
        <div className="fighter-id">
          <p className="kicker">
            {tierName(p.tier)}
            {own ? ', you' : ''}
          </p>
          <h1 className="break">{who(p)}</h1>
          <p className="mono dim" title={p.address}>
            {shortAddr(p.address)}
            {p.clan ? (
              <>
                {' '}
                of <Link to={`/clans/${p.clan.id}`}>{p.clan.name}</Link>
              </>
            ) : null}
          </p>
          <div className="row-s">
            {p.belt ? <span className="tag tag-belt">Sheriff</span> : null}
            {p.bounty ? <span className="tag tag-bounty">Bounty {usdc(p.bounty)} USDC</span> : null}
            {p.streak >= 3 ? <span className="tag tag-live">{p.streak} win streak</span> : null}
          </div>
        </div>
        <div className="fighter-rating">
          <span className="stat-l">Rating</span>
          <span className="fighter-r">{num(p.rating)}</span>
          <span className="stat-u">{p.rating === null ? 'Unranked until 5 rated matches' : `Peak tier ${p.peakTier ? tierName(p.peakTier) : DASH}`}</span>
        </div>
      </section>

      <XpBar level={p.level} xp={p.xp} xpNext={p.xpNext} />

      <div className="stats">
        <div className="stat stat-hero">
          <span className="stat-l">Record</span>
          <span className="stat-v">
            {p.record.wins}-{p.record.losses}-{p.record.draws}
          </span>
          <span className="stat-u">wins, losses, draws</span>
        </div>
        <div className="stat">
          <span className="stat-l">Streak</span>
          <span className="stat-v">{num(p.streak)}</span>
          <span className="stat-u">best {num(p.bestStreak)}</span>
        </div>
        <div className="stat">
          <span className="stat-l">Rated matches</span>
          <span className="stat-v">{num(p.ratedMatches)}</span>
          <span className="stat-u">count for rating</span>
        </div>
        <div className="stat">
          <span className="stat-l">Total won</span>
          <span className="stat-v">{usdc(p.totalWon)}</span>
          <span className="stat-u">USDC</span>
        </div>
      </div>

      {me && !own ? <VersusYou me={me} them={p.address} /> : null}

      <Sec title="Rivals" aside={p.rivals.length > 0 ? <span>Duel record</span> : null}>
        {p.nemesis ? (
          <div className="banner banner-warn">
            <span className="banner-k">Nemesis</span>
            <span className="nemesis">
              <TierEmblem tier={p.nemesis.tier} size={22} />
              <PlayerLink p={p.nemesis} />
              <span className="dim">has the most duel wins over {own ? 'you' : 'this gunslinger'}.</span>
            </span>
          </div>
        ) : null}
        {p.rivals.length === 0 ? (
          <Empty>No duel history yet.</Empty>
        ) : (
          <ul className="roster roster-full">
            {p.rivals.map((r) => (
              <li key={r.opp.address}>
                <span className="roster-who">
                  <span className="rk-name">
                    <TierEmblem tier={r.opp.tier} size={20} />
                    <PlayerLink p={r.opp} me={me} />
                    {r.wins + r.losses >= 5 ? <span className="tag tag-line">Rivalry</span> : null}
                  </span>
                  <span className="rk-sub">
                    {tierName(r.opp.tier)}, rating {num(r.opp.rating)}
                  </span>
                </span>
                <span className={`pnl h2h ${r.wins > r.losses ? 'pnl-up' : r.wins < r.losses ? 'pnl-down' : 'pnl-flat'}`}>
                  {r.wins}-{r.losses}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Sec>

      <Sec title="Badges" aside={<span>{p.badges.length} of {Math.max(p.allBadges.length, p.badges.length)}</span>}>
        <BadgeWall p={p} now={now} />
      </Sec>

      <Sec title="Recent matches" aside={p.recent.length > 0 ? <span>Rating change</span> : null}>
        {p.recent.length === 0 ? (
          <Empty>No finished matches yet.</Empty>
        ) : (
          <ul className="roster roster-full">
            {p.recent.map((r) => (
              <li key={r.matchId}>
                <span className="roster-who">
                  <span className="name">
                    <Link to={`/m/${r.matchId}`} className="name-t">
                      {FORMAT_LABEL[r.format] ?? r.format} #{r.matchId}
                    </Link>
                    {r.rank !== null ? <span className={`tag ${r.rank === 1 ? 'tag-solid' : 'tag-line'}`}>Rank {r.rank}</span> : null}
                  </span>
                  <span className="rk-sub">
                    <Pnl bps={r.pnlBps} />, {ago(r.ts, now)}
                  </span>
                </span>
                <DeltaNum delta={r.delta} />
              </li>
            ))}
          </ul>
        )}
        <p className="fine">
          Exh means exhibition: the wallet was not linked, was under the rated equity minimum, or made no trade, so the
          match paid out but did not move the rating.
        </p>
      </Sec>
    </>
  );
}
