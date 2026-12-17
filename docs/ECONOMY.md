# Economy

From the brief: 1500 starting brain cells, 200 for crossing Start, out at 0.

| Setting | Value | Why |
| --- | --- | --- |
| Dice | one d6 | On a 20-tile loop two dice skip the first tiles and lap too fast. |
| Prices | 120 to 360, rising around the board | About 8 to 24 % of a starting purse. |
| Gatekeeper difficulty | easy under 180, medium under 280, hard above | Cost tracks difficulty. |
| Rent | 30 % of price, x2 for a full group | From the brief. |
| Face-off: saving | easy 25 %, medium 50 %, hard 100 % of the rent | From the brief. |
| Face-off: challenger right | pays rent minus the saving (hard is free) | |
| Face-off: challenger wrong, or owner buzzes and is right | pays rent plus the saving (hard is 2x) | |
| Face-off: owner buzzes and is wrong | challenger pays nothing, and the owner pays the challenger the saving | From the brief. |
| Face-off: nobody buzzes | plain rent | |
| Owner wins | every 3rd correct owner answer on a tile's face-offs (not necessarily in a row) adds 10 % to that tile's rent | From the brief. |
| Chance | 100 / 150 / 200 by difficulty, 30 % ALL PLAY. On ALL PLAY a wrong answer (or none after buzzing) costs half the reward | Chosen by Krishna. |
| Brain Fever | from the leader's 6th lap, all rents +15 % for each lap the leader starts | Chosen by Krishna. See below. |

## Trading

On their turn, before rolling, a player can make up to 3 offers:

- **Swap**: tiles (and optionally cash from one side) with one other player.
  The other player can accept, decline or counter; there are at most 2 counters
  per offer, then the side it is waiting on must accept or decline.
- **Sell**: tiles for a cash price, to one player or to the whole table. A table
  sale goes to the first player who accepts.

A traded tile keeps its rent level (including owner-win bumps). The group x2
follows ownership, so it appears or disappears if the trade completes or breaks a
group. The tile's owner-win counter restarts at 0. Each answer has 45 s; silence
declines.

## Why Brain Fever

With only the rules from the brief, simulated games rarely end: with the new
rules and no fever, only 7 % of 2-player games and no 4-player games finished
within 200 rounds. Brain Fever raises every rent once the leading player has
reached lap 6, so the game always ends. A lap takes about 6
turns, so this makes for long games; counting rounds of turns instead would cut
them to about 21 rounds (2 players) and 28 rounds (4 players).

## Simulation

`src/engine/simulate.ts` plays bot games (answer accuracy 80/60/40 % by
difficulty, buy when 200 is left after buying, challenge half the time at a
random difficulty). Bots do not trade. 100 games per table size:

| Players | Rounds (10th / median / 90th pct) | Turns (median) |
| --- | --- | --- |
| 2 | 48 / 89 / 142 | 178 |
| 3 | 81 / 126 / 159 | 322 |
| 4 | 102 / 137 / 170 | 444 |

A round is every live player taking one turn.

Every game finished. All numbers are in `ECONOMY` in `src/engine/config.ts`.
