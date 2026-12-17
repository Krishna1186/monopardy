# Economy

Fixed by the brief: 2000 starting brain cells, 500 for crossing Start, out at 0.

| Setting | Value | Why |
| --- | --- | --- |
| Dice | one d6 | On a 20-tile loop two dice skip the first tiles and lap too fast. |
| Prices | 120 to 360, rising around the board | About 6 to 17 % of a starting purse. |
| Gatekeeper difficulty | easy under 180, medium under 280, hard above | Cost tracks difficulty. |
| Rent | 75 % of price, x2 for a full group | Rent has to bite against a 500 lap bonus. |
| Face-off: win | pay 2/3 (easy), 1/3 (medium), 0 (hard) | From the brief. |
| Face-off: lose | pay 1x (easy), 1.4x (medium), 1.75x (hard) | Keeps hard a gamble rather than a free pass. With evenly matched players each choice costs about 83 to 87 % of rent on average. |
| Streak | +10 % on a tile after 3 owner wins in a row | From the brief. |
| Chance | 100 / 200 / 300 by difficulty, 30 % ALL PLAY | |
| Brain Fever | from round 8, all rents +15 % per round | See below. |

## Why Brain Fever

With only the rules from the brief, simulated games never ended: a lap pays 500
every ~6 turns, while rent paid per lap stayed below that. Brain Fever slowly
raises every rent from round 8, so the game always ends.

## Simulation

`src/engine/simulate.ts` plays bot games (answer accuracy 80/60/40 % by
difficulty, buy when 200 is left after buying, challenge when it pays on average).
100 games per table size:

| Players | Rounds (10th / median / 90th pct) | Turns (median) |
| --- | --- | --- |
| 2 | 17 / 23 / 28 | 45 |
| 3 | 21 / 26 / 31 | 72 |
| 4 | 23 / 29 / 35 | 102 |

Every game finished, and wins were spread evenly across seats. All numbers are in
`ECONOMY` in `src/engine/config.ts`.
