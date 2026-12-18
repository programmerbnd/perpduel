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
            <span>Simulation</span>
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
                Your rival takes the other side of a BTC trade. Pick Long or Short in the saloon and see who wins the round.
              </p>
              <div className="hero-cta">
                <a className="btn btn-accent btn-lg" href="/practice.html">
                  Play a practice duel
                </a>
              </div>
            </div>
          </div>
          <div className="labels" data-rv="">
            <span>Simulated prices · No real orders</span>
            <span>No wallet needed</span>
          </div>
        </section>
        <Chapter
          id="how"
          title={<>Saloon <em>rules</em></>}
          caption="This is a solo preview. Your opponent is part of the recording."
          left="Practice"
          right="BTC perpetual"
        >
          <ol className="irows">
            <IndexRow n="01" title="Pick a side" tag="Long or Short">
              Enter the saloon. Choose Long if you think BTC will rise or Short if you think it will fall.
            </IndexRow>
            <IndexRow n="02" title="Watch the draw" tag="Two possible paths">
              Each round plays one of two price moves at random. The winning side finishes up 4.20% and the other loses 4.20%.
            </IndexRow>
            <IndexRow n="03" title="Run it back" tag="Rematch">
              Jump straight to another choice. Practice results stay out of the rankings.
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
