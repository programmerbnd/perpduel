<p align="center">
  <img src="brand/banner-saloon.png" width="100%" alt="PerpDuel — PvP for perps. Two gunslingers face off outside the saloon.">
</p>

<p align="center">
  <a href="#play-locally"><strong>Play locally</strong></a> &nbsp; · &nbsp;
  <a href="#the-tables">Trading tables</a> &nbsp; · &nbsp;
  <a href="#around-town">Around town</a> &nbsp; · &nbsp;
  <a href="frontier/README.md">Field guide</a> &nbsp; · &nbsp;
  <a href="https://perpduel.trade/">perpduel.trade</a>
</p>

# PerpDuel

Your friend just went short on BTC. You can see their position across the table, hear them on proximity chat, and watch the same candle turn. You have 18 seconds left. Do you hold, flip short, or close and let them sweat?

**PerpDuel is a multiplayer Western where you trade perpetual futures against friends.** The browser game is called **Frontier**. It runs on a server you host, reads live Hyperliquid prices, and gives everyone the same virtual balance. No wallet, deposits, real orders or cash prizes.

![First-person BTC duel at High Noon with a 10× long facing a 3× short across the table](docs/screenshots/high-noon.png)

## Practice at one table

The website’s **Play a practice duel** button opens [High Noon](web/public/table/) at `/table/`. Choose Full Color or Black & White, set leverage and play a 30-second BTC round against Doc. This stand-alone preview runs in the browser. Both seats share a public Hyperliquid midpoint or a clearly labelled simulated feed. Drag to look around, press **Q** for the chart, **1 / 2 / 3** to trade, **B** for color, **M** for mute and **Enter** to start or rematch.

To host just the teaser, copy the [table folder](web/public/table/) unchanged to a static HTTP site. See [setup, asset sources and licences](web/public/table/README.md). The full multiplayer town below still uses its own game server.

## Play locally

From the repository root, use [Node.js 20 or newer](https://nodejs.org/en/download) and a WebGL 2 browser.

```sh
cd frontier
npm ci
npm start
```

Open **[localhost:4173](http://localhost:4173)**. The server listens on all network interfaces by default. You can also launch [Play-Windows.cmd](frontier/Play-Windows.cmd) or [Play-Mac.command](frontier/Play-Mac.command) from a downloaded copy on a trusted network.

1. **Meet at Bell’s.** Choose a name, create a private lobby and share the six-character code. Bell’s Saloon is the first door on your left.
2. **Take a seat.** Press <kbd>E</kbd> at High Noon. Click **Invite** and have your friend press <kbd>J</kbd> in the same lobby. Playing solo? Choose **Ready vs house**.
3. **Pick the market.** The first player seated picks the coin. Each player chooses their own leverage, from 1× up to the lower of 20× or the market limit.
4. **Trade the round.** Click the keys on the felt or press <kbd>1</kbd> Long, <kbd>2</kbd> Flat, <kbd>3</kbd> Short. Press <kbd>Q</kbd> to lean over the chart. When the clock runs out, inspect the final positions and offer a rematch.

> **Playing together** · Friends on your Wi-Fi need your computer’s LAN address on port 4173 and the lobby code. To play both seats yourself, open a private browser window for the second rider. For remote play and microphones, read the [hosting guide](frontier/README.md#hosting-and-privacy).

## The tables

| Table | Location | Seats | Clock | Format |
| :--- | :--- | ---: | ---: | :--- |
| **High Noon** | Bell’s Saloon | 2 | 30s | Head-to-head |
| **Quickdraw** | Bell’s Saloon | 2 | 15s | Sprint duel |
| **The Pit** | Bell’s Saloon | 8 | 40s | Free-for-all |
| **Clan War** | Bell’s Saloon | 8 | 40s | Two teams, scored by average return |
| **Mine Cart** | Undertow mine | 6 | 25s | Free-for-all |
| **Eclipse** | Moonrise rooftop | 2 | 60s | Longest duel in town |

| Choose a market | Follow the trade |
| :---: | :---: |
| [![Market picker with live midpoints, volume and 24-hour changes](docs/screenshots/markets.png)](docs/screenshots/markets.png) | [![Overhead chart with the entry price, timer and controls](docs/screenshots/chart.png)](docs/screenshots/chart.png) |

Everyone starts each round with **$1,000 in paper equity**. Open a position, set a take-profit or stop-loss, then watch the nameplates update with each trader’s direction and return. The server closes open positions at the bell. The best net percentage return wins an individual round. You have to trade to qualify, and liquidation takes you out of contention.

<details>
<summary><strong>How the market feed, fills and scoring work</strong></summary>

- [Market data](frontier/feed.mjs) comes from Hyperliquid’s public best bid and offer, with REST snapshots for history and fallback quotes. The server samples the midpoint every 250 ms. Every player and spectator sees the same price series.
- [Paper fills](frontier/paper.mjs) use that sampled price. Each leg costs 0.03% of its notional value in simulated fees. Position size stays fixed until exit. The simulation omits funding, slippage and order book depth.
- [Round control](frontier/server.mjs) pauses trading and the clock when a quote is more than eight seconds old. After 20 seconds of interruption, the round is void and awards no XP. Select **PDX** for a deliberately simulated market when offline.
- Clan War averages the returns of all seats on each team. A team needs at least one qualifying trader. Only qualifying players on the winning side earn a win.

</details>

## Around town

The road now runs past the last storefront. Ride out between the buildings or press <kbd>L</kbd> outdoors to choose a stagecoach stop. The expanded county spans 180 × 180 metres, with twenty new walk-in buildings. Look for the telegram about the bay mare and the clock stuck at ten to two.

| Lantern Row | Spur Range |
| :--- | :--- |
| [![Looking past the Lantern Hotel toward the clock tower](docs/screenshots/lantern-row.jpg)](docs/screenshots/lantern-row.jpg) | [![Saddled horses outside the red livery](docs/screenshots/spur-livery.jpg)](docs/screenshots/spur-livery.jpg) |
| **North Cut** | **South Station** |
| [![Prospectors' camp, fire and ore hoist under moonlight](docs/screenshots/north-cut.jpg)](docs/screenshots/north-cut.jpg) | [![No. 7 steaming alongside the night platform](docs/screenshots/south-station.jpg)](docs/screenshots/south-station.jpg) |

Mercy Switch stays up all night. Call your horse with <kbd>R</kbd>, switch to third person with <kbd>V</kbd> or open the town guide with <kbd>L</kbd>. Choose **Black & white** on the title screen or under **Menu → Settings**. Color is the default, and your browser remembers your choice.

| Color | Black & White |
| :---: | :---: |
| [![Main Street lit by lanterns and moonlight](docs/screenshots/color.png)](docs/screenshots/color.png) | [![The same street in black and white](docs/screenshots/black-and-white.png)](docs/screenshots/black-and-white.png) |

| Silver Ace | Dead Man’s Saloon |
| :--- | :--- |
| ![Chandelier over the Silver Ace casino](frontier/public/casino.png) | ![The sheriff’s showdown counter at Dead Man’s](frontier/public/den.png) |
| Pull up one of five chairs for blackjack. Watch the dealer deal, then hit, stand or double. Roulette and slots use practice chips too. | Face a friend or the sheriff. Wait for **DRAW**. Fire early and you’re out. There’s a dice table by the bar. |
| **Undertow** | **Moonrise** |
| ![Mine Cart trading floor below town](frontier/public/mine.png) | ![The rooftop Eclipse table under the moon](frontier/public/roof.png) |
| Follow a missing record underground in **The Missing Minute**. Press <kbd>N</kbd> to reopen the journal or head straight for Mine Cart. | Ride the lift up for Eclipse. Find Ada to finish the story and choose which chip design you take home. |

**Bring your crew.** Add friends, invite them to a table and toggle proximity voice with <kbd>M</kbd>. Start a clan with <kbd>K</kbd>, design a crest and choose who can join. The clan ladder tracks members’ wins and XP. Back at Bell’s, play Cup Pong or Ride the Bus between rounds.

**Dress the part.** Press <kbd>C</kbd> to change your hat, mustache, outfit and companion. The other players see your character across the table.

## What we’re building next

The current build is for casual games among friends. The [competition design](GAME.md) describes a broader circuit for groups that play together every week.

- **Group competitions.** Start a duel from Telegram, bring a group into a tournament, and carry the result back to chat with a rematch link.
- **Ranked seasons.** Separate casual tables from ranked matchmaking. Track individual and clan Elo across four-week seasons, with rivalries, badges and a title for each group.
- **Fair results.** Check for repeat opponents and coordinated accounts, replay exposure before awarding rating, and hold disputed results out of the standings.
- **Elysium research.** Test how a verifiable onchain read could support match records. A proposed prize vault would use token and trading fees to fund scheduled events. Funding, eligibility rules and settlement remain open design questions.

The Telegram, ranked and prize systems above are outside the playable Frontier build. Frontier runs independently of Elysium.

## Inside the repo

| Path | What’s inside |
| :--- | :--- |
| [frontier/](frontier/) | The playable game. Three.js client, Node.js server, WebSockets, WebRTC, paper engine and tests. |
| [docs/WINDOWS.md](docs/WINDOWS.md) | Windows setup, development map and playtest checklist. |
| [web/](web/) | Landing page, [static High Noon bot duel](web/public/table/) and [archived recording](web/public/practice.html). |
| [server/](server/) · [contracts/](contracts/) | Earlier Telegram, scoring and Solidity experiments. These run separately from Frontier and remain restricted to local testing. |
| [GAME.md](GAME.md) · [SPEC.md](SPEC.md) · [PROJECT_STATUS.md](PROJECT_STATUS.md) | Design proposals and the December baseline audit. These predate the multiplayer game. |

Run `npm test` inside `frontier/` to exercise pricing, paper positions, interrupted feeds, seating, multiplayer rounds, party games and clan persistence.

<details>
<summary><strong>Original demo, website and legacy test commands</strong></summary>

### Original demo and website

Open [practice.html](web/public/practice.html) in Chrome. Select **Enter the Saloon**, choose **Long**
or **Short**, watch the result and select **Rematch**. The page chooses between two prerecorded paths.
There is no real order, opponent, payment or wallet connection.

For the full landing page use Node 24 and npm from the repository root.

```powershell
Set-Location web
npm ci
npm run dev
```

Open [the local preview](http://localhost:5490). The default web app needs no backend, RPC, credentials or .env file.

### Verify the build

Run these commands from the repository root with Chrome installed. Start each command block in a fresh terminal. Foundry needs Solidity 0.8.24 cached for offline use.

```powershell
Set-Location web
npm ci
npm run build
npm run test:practice
Set-Location ../server
npm ci
npm run typecheck
npm test
Set-Location ../contracts
forge test --offline
```

The Chrome check serves the built files on loopback. It verifies the original simulation hash,
checks retired links and network requests, then exercises both outcomes on desktop and a mobile viewport.

The supplied practice demo and December work predate the hackathon window. Keep the old deployment and secret-upload scripts disabled. See the [baseline audit](PROJECT_STATUS.md) for scope and known issues.

</details>

---

[Field guide](frontier/README.md) · [3D model credits](frontier/public/props/credits.html) · [Project site](https://perpduel.trade/)
