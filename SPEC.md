# PerpDuel technical scope

18 December 2026 · [Audit and evidence](PROJECT_STATUS.md) · [Game design](GAME.md)

## Runnable release

The Vite entry point renders the React preview and links to the original practice HTML. The static
round embeds its two recordings. It requires no API, private key or blockchain. Production builds
exclude the earlier routed client even if an old environment file exists. All links to historical
routes fall back to the preview under the Netlify rewrite.

## Existing development fixtures

The [baseline specification](https://github.com/brouiht-ui/ringside/blob/e492c4a/SPEC.md) describes the
previous paid competition model. It is an engineering reference. The following code remains available
for regression testing and reuse.

| Area | Responsibility | Boundary |
|---|---|---|
| web/src/legacy.tsx and App.tsx | React Router, wagmi, query cache, legacy match and wallet views | Development mock mode only |
| server/src/bot and link.ts | grammY transport, command handlers, signed account binding | Real transport disabled in sandbox |
| server/src/hl, scorer.ts and scoring.ts | Hyperliquid reads, ledger normalization and keeper worker | Mock source in sandbox. Real account reliability unverified |
| server/src/indexer.ts, db.ts and game | Event projection, SQLite, status and progression | Historical rules and records. No current ladder |
| contracts/src and abi | Legacy match, clan, keeper, vault and token contracts | Local regression fixtures only. Deploy script restricted to Anvil and MockUSDC |

The legacy service binds to loopback and checks a local 31337 RPC, mock data and disabled external
services before opening its database. Treat the local operator as a disposable test identity.
The existing user environment is separate. Never import it into a demo or container.

## Proposed build-window interface

1. **Invite** binds a match identifier, market, two accounts, window, nonce, chain and rules digest.
   Both participants consent to exactly those inputs. The Telegram and web clients share the same state.
2. **Eligibility** records the source pool, market mapping, freshness and activity used to nominate
   an event. Display the reason when the market is rejected. No order routing or custody.
3. **Open and close** capture paired Elysium readings when the interface is verified. Persist the
   source height, timestamp, units and the evidence hash. Missing or incoherent readings block progress.
4. **Review** compares the keeper's archived exchange observations with the checkpoints. Publish the
   scoring method and allow review from the same data. A veto freezes the result. A timeout without
   adequate evidence voids it. Never recalculate against later account state.
5. **Result** shows relative return, a draw or the void reason. Rematch creates a separate invitation.
   If account evidence cannot support this mode, explicitly limit the demo to a direction contest.

Keep practice and future competition records separate. Do not reuse the paid Arena as the registry.
Do not implement payment, claim, vault automation or fee collection without a separate approved design.
