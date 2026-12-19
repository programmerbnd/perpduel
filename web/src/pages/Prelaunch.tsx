import { BRAND } from '../brand';
import { BrandMark } from '../components/Pixel';
import { useReveal } from '../lib/reveal';
import { Chapter, IndexRow } from '../components/Bits';

const formats = [
  ['Duel', 'Challenge a friend to trade the same market on the same clock.', '1 vs 1'],
  ['Room', 'Open the floor to your group and follow the lead as it changes hands.', 'Free for all'],
  ['Tournament', 'Get the group back together for a longer contest on one leaderboard.', 'Group event'],
  ['Clan war', 'Bring a crew and compare your average return against a rival clan.', 'Team vs team'],
];

export function PrelaunchPage() {
  useReveal();
  return (
    <>
      <header className="top">
        <div className="wrap top-in">
          <a href="/" className="brand" aria-label={`${BRAND.name} home`}>
            <BrandMark />
            {BRAND.name}
          </a>
          <nav className="nav" aria-label="Main">
            <a href="#how">Rules</a>
            <a href="#formats">Formats</a>
          </nav>
        </div>
      </header>
      <main className="wrap main">
        <section className="hero">
          <div className="hero-top label" data-rv="">
            <span>BTC · Practice duel</span>
            <span>Paper only</span>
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
                Take a seat at High Noon. Trade BTC against a saloon bot for 30 seconds on the same price chart.
              </p>
              <div className="hero-cta">
                <a className="btn btn-accent btn-lg" href="/table/">
                  Play a practice duel
                </a>
              </div>
            </div>
          </div>
          <div className="labels" data-rv="">
            <span>Live BTC or simulated fallback · No real orders</span>
            <span>No wallet needed</span>
          </div>
        </section>
        <Chapter
          id="how"
          title={<>Saloon <em>rules</em></>}
          caption="One table, one bot and $1,000 in paper equity each."
          left="Practice"
          right="BTC perpetual"
        >
          <ol className="irows">
            <IndexRow n="01" title="Take your seat" tag="High Noon">
              Choose Full Color or Black &amp; White, set your leverage and start the clock.
            </IndexRow>
            <IndexRow n="02" title="Trade the round" tag="30 seconds">
              Go Long, Flat or Short. Both seats use the same Hyperliquid quotes, with a labelled simulation if the feed drops.
            </IndexRow>
            <IndexRow n="03" title="Run it back" tag="Rematch">
              Trade at least once and avoid liquidation. Best net return wins at the bell. Rematch with fresh paper equity.
            </IndexRow>
          </ol>
        </Chapter>
        <Chapter
          id="formats"
          title={<>Beyond the <em>saloon</em></>}
          caption="We plan to bring timed matches to Telegram groups. Players would trade on Hyperliquid and compare percentage returns over the same window."
          left="Planned formats"
          right="Multiplayer lobby closed"
        >
          <ol className="irows">
            {formats.map(([title, rule, tag], i) => (
              <IndexRow key={title} n={String(i + 1).padStart(2, '0')} title={title} tag={tag}>
                {rule}
              </IndexRow>
            ))}
          </ol>
        </Chapter>
      </main>
      <footer className="foot">
        <div className="wrap">
          <p className="dim">
            {BRAND.name} · Practice only. Live matches and keeper scoring are still in development.
          </p>
        </div>
      </footer>
    </>
  );
}
