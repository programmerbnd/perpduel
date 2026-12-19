# Quick Draw

A two-player Long versus Short duel on one HyperCore market, refereed by the contract.
No money: the contract holds no tokens, takes no fee and pays nothing. It has no owner.

Built on 19 December 2026, before the hackathon build window. It is pre-existing work.
It has not been deployed to any network.

## How a duel runs

1. `challenge(opponent, asset, challengerLong, duration, acceptBy)` names one opponent and a side. No price is read yet.
2. `accept(id)` can only be called by that opponent. The contract reads the mark price and starts the clock.
3. `settle(id)` can be called by anyone once the clock runs out. The contract reads the price again.
   A higher price means Long won, a lower price means Short won, the same price is a draw.
4. If nobody settles within the grace period, `void(id)` closes the duel with no result.

`records(address)` holds each address's wins, losses and draws.

## Where the price comes from

`QuickDraw` reads through `IHyperCorePrices`, so it does not depend on the exact shape of the precompile.

| File | What it is |
|---|---|
| `StandInPrices.sol` | A stand-in anyone can set. For local chains and tests only. |
| `EL1ReadPrices.sol` | An adapter over Elysium's EL1Read precompile. **Its interface is unconfirmed.** |

Elysium had not published the EL1Read addresses or ABI when this was written. The adapter assumes the
HyperEVM L1Read convention because Elysium testnet answers at those addresses. On 19 December only the
block height read worked there and every price read reverted with `EL1ReadUnavailable(2)`.
Run `node scripts/probe-el1read.mjs` from the repository root to see the current state.

## Rules the contract enforces

- A duel cannot open or settle on a missing price. The source's own error is passed through and the call can be retried.
- A zero price is rejected.
- With a staleness limit set, a price older than the limit, stamped too far in the future, or carrying no timestamp is rejected.
- The closing read must come from a later HyperCore block than the opening read.
- Nobody can settle before the bell, settle twice, or settle after the grace period.
- A voided or cancelled duel changes no record.

## What it does not prove

- The price is attested by Elysium's sequencer. It is not proven by HyperCore.
- The closing price is the price when `settle` is called, up to the grace period after the bell. Whoever calls it has some choice of moment.
- Records are per address. One person with two addresses can trade wins, so the tallies are casual and are not a ranking.
- `EL1ReadPrices` reports no timestamp, so it only works with the staleness limit turned off until the real interface is known.

## Tests

```powershell
Set-Location contracts
forge test --offline --match-path test/QuickDraw.t.sol
```

26 tests: the three results, challenge and timing rules, every price-source failure above, a fuzz test over
prices and sides, and the adapter against the two behaviours seen on testnet and mainnet.
