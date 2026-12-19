# PerpDuel

PvP for perps. Pick a side in a simulated BTC duel and play a rematch in the saloon.

## Frontier · Multiplayer game

[Play Frontier locally](frontier/README.md) with Node.js 20 or newer. Explore the town, sit down with friends and trade live Hyperliquid prices using paper balances. No wallet or real orders are involved.

```sh
cd frontier
npm ci
npm start
```

Open [localhost on port 4173](http://localhost:4173). Windows and macOS launchers are also included in [frontier](frontier/).

## Original demo and website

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

## Verify the build

Run these commands from the repository root with Chrome installed. Foundry needs Solidity 0.8.24 cached for offline use.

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

## Development status

Read [PROJECT_STATUS.md](PROJECT_STATUS.md), [GAME.md](GAME.md) and [SPEC.md](SPEC.md) before changing the competition system.
The private repository retains its original Ringside name. The tag `prebuild-2026-12-18` identifies the Windows
baseline. The supplied practice game and all December work predate the hackathon window.

The historical server and contracts model player-funded matches. The web release excludes them.
Only the local mock development mode retains the old interface. The old deployment command is retired.
Do not use the testnet setup or secret-upload scripts for practice. No live integration or deployment is claimed.
