import { Link } from 'react-router-dom';
import { useClans } from '../api/hooks';
import { Empty, ErrorNote, Loading, Pnl, Sec } from '../components/Bits';
import { who } from '../lib/format';

export function ClansPage() {
  const q = useClans();
  const clans = q.data?.clans ?? [];
  return (
    <>
      <div className="page-head">
        <p className="kicker">Clan wars</p>
        <h1>Clans</h1>
        <p>Pick a side. Clan wars are team against team, and the better average PnL splits the pot.</p>
        <Link className="btn btn-accent" to="/clans/new">
          Create a clan
        </Link>
      </div>
      <Sec title="Standings" aside={clans.length > 0 ? <span>By wins</span> : null}>
        {q.isLoading ? <Loading /> : null}
        {q.isError ? <ErrorNote error={q.error} /> : null}
        {q.data && clans.length === 0 ? <Empty>No clans yet.</Empty> : null}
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
                    {c.wins}W {c.losses}L {c.draws}D, {c.members} members, led by {who({ address: c.leader, username: c.leaderUsername })},{' '}
                    {c.open ? 'open' : 'invite only'}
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
    </>
  );
}
