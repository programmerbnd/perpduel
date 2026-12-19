# Continue PerpDuel development on Windows

**Work in [`frontier/`](../frontier/).** This is the playable multiplayer game. The [game guide](../frontier/README.md) covers controls, scoring, hosting and voice.

## Start a local session

Install [Git for Windows](https://git-scm.com/download/win) and [Node.js LTS](https://nodejs.org/en/download) (20 or newer). Open PowerShell in the folder where you keep projects. For a fresh checkout, run these two commands.

```powershell
git clone --branch main https://github.com/programmerbnd/perpduel.git
Set-Location perpduel
```

If you already have a checkout, open its root instead. Check `git status` for unfinished work before editing. Run the following from the repository root.

```powershell
Set-Location frontier
npm.cmd ci --ignore-scripts
$env:HOST = '127.0.0.1'
npm.cmd start
```

Open [127.0.0.1:4173](http://127.0.0.1:4173) in Chrome or Edge with WebGL 2 enabled. Keep the terminal open. This binds the server to your computer only. For a trusted LAN playtest, the [Windows launcher](../frontier/Play-Windows.cmd) listens on all interfaces instead. Stop the first server with **Ctrl+C** before switching.

If another program is already using 4173, leave it running. From the same Frontier folder, choose a free port and open the matching address. For example, these commands use [localhost:4175](http://localhost:4175).

```powershell
$env:HOST = '127.0.0.1'
$env:PORT = '4175'
npm.cmd start
```

Use the same hostname and port on return visits. Browsers store your guest identity and display preferences separately for each origin. A different port or switching between `localhost` and `127.0.0.1` can make you appear as a new rider. Keep a single server per profile file. For isolated tests set `DATA_FILE` to a separate path outside the public directory.

## What to preserve

- **Mercy Switch at night.** Keep pixel cowboys, a detailed 3D town, warm storefronts and cool moonlight. Color is the default. Black and white is a player preference. Charts and controls must remain readable in both modes.
- **A shared table.** Players should see their opponent, the candles and both positions from their seats. The host picks the market and each player picks leverage. The server samples public Hyperliquid prices every 250 ms. Each round starts with $1,000 in virtual equity.
- **A reason to stay.** Between rounds, players can ride, play cards, change outfits, invite friends, join clans and follow *The Missing Minute*. Keep voice opt-in.
- **Paper trading only.** No wallet, staking, deposits, exchange orders or cash payouts. The separate `web/` preview includes a prerecorded solo demo. The historical `server/` and `contracts/` experiments are outside the game runtime. [GAME.md](../GAME.md) describes broader design goals.

## Where to edit

All paths below are relative to `frontier/`.

| Area | Start here |
| --- | --- |
| Rooms, seats, WebSocket messages and scoring | [server.mjs](../frontier/server.mjs) |
| Price feed, paper fills, exits and liquidation | [feed.mjs](../frontier/feed.mjs) · [paper.mjs](../frontier/paper.mjs) |
| Browser input, menus and render loop | [public/main.js](../frontier/public/main.js) · [public/index.html](../frontier/public/index.html) |
| Color and black-and-white display | [display.js](../frontier/public/display.js) · [display.css](../frontier/public/display.css) · [main.js](../frontier/public/main.js) |
| Street, lighting and characters | [avenue.js](../frontier/public/avenue.js) · [materials.js](../frontier/public/materials.js) · [actors.js](../frontier/public/actors.js) |
| Seated camera, chart and trading controls | [market.js](../frontier/public/market.js) · [exchange.js](../frontier/public/exchange.js) · [tradebar.js](../frontier/public/tradebar.js) |
| Casino, party games and clans | [jack.mjs](../frontier/jack.mjs) · [midway.mjs](../frontier/midway.mjs) · [party.mjs](../frontier/party.mjs) · [clans.mjs](../frontier/clans.mjs) |

## Check a change

1. Run `npm.cmd test` from `frontier/` in a second PowerShell window. Check [server health](http://127.0.0.1:4173/health) and [market availability](http://127.0.0.1:4173/markets.json) on your chosen port. The automated feed tests use controlled quotes. Verify that live market timestamps advance separately.
2. Create a private lobby. Join with its code in an InPrivate or Incognito window. Ordinary tabs share a character.
3. Enter Bell’s Saloon. Press **E** at High Noon, invite the second player and press **J** in their window. Pick a market before readying up. Select **PDX** for local simulation if the live feed is unavailable.
4. Take opposite positions with **1** and **3**. Compare the chart in both windows, inspect it with **Q**, finish the round and try a rematch. Check both display modes and refresh to confirm the preference persists.

Keep local profiles (`frontier-data.json`), secrets and dependencies out of Git. A fresh clone brings over source and assets. Local Git hooks, browser identities and saved player profiles stay on the original machine.
