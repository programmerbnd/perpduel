# PerpDuel game design

Updated 18 December 2026. Only the solo practice round is available in this checkout's release build.
The multiplayer rules below are design targets. The [December baseline](https://github.com/brouiht-ui/ringside/blob/e492c4a/GAME.md)
preserves historical engine behavior. See [the audit](PROJECT_STATUS.md) for unresolved fairness and scoring issues.

## 1. Practice, casual and ranked

Practice is a recorded BTC scenario with a random direction and a fixed 4.20% move. It has no orders,
payments, rating or permanent progress. Players can pick a side again after the result.

The first multiplayer target is a casual duel. Both friends agree to the same market, time and rules.
A rematch needs fresh consent. An invite should reserve the seats for those two accounts.
Compare percentage returns only when both sides have complete evidence. Pause disputed results.

Ranked play needs a separate queue. The earlier engine checked a linked account, at least one fill
and minimum starting equity. These checks alone cannot prove independent participants. Both players
must qualify before a result affects the ladder. A void or unresolved score gives neither player
rating, XP, streaks, titles or rewards. Never weight status by spending.

For positive rating changes, the historical risk factor R is 1 up to 10x peak leverage, 0.75
above 10x through 20x, 0.5 above 20x and zero on liquidation. Losses stay unchanged. Polling alone misses short spikes. Keep these rules provisional
until exposure and liquidation evidence can be replayed. Repeated matches and chosen opponents
must not generate a path around ranked matchmaking.

## 2. Rating (Elo, start 1000)

- K = 40 for a player's first 10 rated matches, then 24. E = 1/(1+10^((Rb-Ra)/400)).
- Duel: delta = `K * R * (S-E)`. S = 1 win, 0.5 equal pnlBps, 0 loss.
- FFA (N rated entrants): delta = `K * R / (N-1)` times the sum of `S_ij - E_ij` across rated opponents.
- Clan war: team rating = mean of the side. Each rated member gets `K * (S-E_team)`. Clans have their
  own Elo (start 1000, K 32). Unequal side counts: unrated.
- Tiers (Unranked until 5 rated matches): Greenhorn <900, Drifter 900, Ranch Hand 1000,
  Deputy 1100, Gunslinger 1200, Sharpshooter 1300, Marshal 1400, Legend 1550+.
- Matches are applied in order of settle time, then id. The whole ladder must be recomputable from
  the match table (deterministic), and is also stored incrementally.

## 3. Seasons

4 weeks, starting Monday 00:00 UTC, season 1 starts the Monday on or before the first rated match.
At rollover the new rating is `1000 + 0.5 * (rating - 1000)`, K = 40 for the next 5 matches, streaks and bounties clear.
Kept forever: XP, level, badges, head-to-head, lifetime record, Star history, peak tier.

The planned season finale needs a public qualification rule. Funding remains undecided.

## 4. XP and level (never reset)

Rated match played 20. Duel win +30. FFA +10*(N-rank) capped at 60. Clan war win +25.
First match of the UTC day +15. Beat a higher rated opponent +20. Clean win (peakLev <= 10, not
liquidated) +15. Revenge win +25. Keeping the Star +40. Bounty match win +50. Each badge +25.
Cap: 10 XP-earning matches per UTC day. Level = floor((1+sqrt(1+0.08*XP))/2).

## 5. Badges (id: condition)

first_blood: first rated win. glass_jaw: liquidated during a live match. towel_thrown: finish at
<= -5000 bps. shadowboxer: zero fills in a match. least_worst: win with negative pnlBps.
knockout: duel win by >= 2000 bps. photo_finish: duel win by < 25 bps. rope_a_dope: duel win after
trailing at 75% elapsed. giant_killer: beat someone rated 200+ higher. hat_trick: 3 wins in a row.
on_fire: 5 in a row. punching_bag: 5 losses in a row. owned: 3 straight duel losses to one
opponent. paid_in_full: win a revenge rematch. bounty_hunter: beat a bounty holder. iron_chin: 10
straight matches with no liquidation and none under -2000 bps. technician: 5 wins with
peakLev <= 5. long_reign: kept the Star 5 times. clan_carry: top pnl on the winning side while teammates
averaged negative. dead_weight: lowest pnl on the losing side and under -1000 bps.

Display names (ids on the left never change): glass_jaw Boot Hill, towel_thrown White Flag, shadowboxer No Show,
knockout Dead Eye, photo_finish Hair Trigger, rope_a_dope Last Bullet, punching_bag Target Practice,
iron_chin Bulletproof, technician Steady Hand, long_reign Long Arm of the Law. The rest read as their ids.

## 6. Streaks, rivalries, the Star, revenge, bounties

- Streak: consecutive rated duel wins or FFA firsts. A duel loss or bottom-half FFA finish resets.
- Head-to-head: duel W-L per pair plus cumulative bps margin. Nemesis of X = opponent with most
  duel wins over X (min 3, positive differential, latest win breaks ties). "Rivalry" at 5+ duels.
- The Star is the group championship title. A designated group competition can crown a Sheriff.
  Publish a defence deadline and vacate inactive titles. Final eligibility rules are open.
- Revenge is a rematch request within 30 minutes from the previous loser. Casual rematches stay casual.
- Bounty challenges are a future format. Leave financial rewards disabled. Review unique opponents,
  related accounts and repeated losses before enabling any sponsored progression.

## 7. Scheduled competitions

Daily Draw, Friday Showdown, Sunday Range War and Season Finale are proposed group events.
An organizer should be able to run an unfunded event. Group participation requires an admin opt-in.
Qualification, scheduling, prize eligibility and group allocations still need review.

## 8. Live match feel

Open with the players' tiers, records, head-to-head results, Star and bounty status. Announce a
lead held for 60 seconds with a gap of at least 50 bps, a comeback from 500 bps behind, the
halfway board and the last minute. Announce liquidations immediately. Include rating changes,
new badges and titles with the result. Mirror events on the web ticker.

Allow one routine update per 90 seconds and six per match. Start, liquidation and result messages
are exempt. For rounds under ten minutes keep only those three and the final-minute call.

## 9. Sustainability

Token and trading fees are potential revenue sources. No amount has been earned or promised by the
practice build. Never treat accrued rewards or an operator balance as available cash. The proposed
rolling seven-day limit of 8% needs reserve protection and realized income checks across all events.
The historical implementation excludes finales. Do not enable it. See [the audit](PROJECT_STATUS.md).

## 10. Historical API and bot reference

The [original API and commands](https://github.com/brouiht-ui/ringside/blob/e492c4a/GAME.md#10-http-api-additions-all-amounts-are-decimal-strings-of-usdc-base-units-as-elsewhere)
describe the earlier local fixture system. The practice build calls no API. Do not present
historical commands or balance fields as available features.
