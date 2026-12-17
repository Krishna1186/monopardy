# Game engine and multiplayer API

Three layers, each usable on its own:

| Layer | Folder | What it is |
| --- | --- | --- |
| Rules engine | `src/engine` | Pure reducer `reduce(state, action, senderId, now)`. No DOM, no network. |
| Question bank | `src/data` | 306 tile questions (17 topics x 3 difficulties x 6) and 45 chance questions. |
| Multiplayer | `src/net` | Host-authoritative rooms over Supabase Realtime, plus the `useGame()` React hook. |

Shared types live in `src/shared/types.ts`. The UI consumes the engine through
`src/net/uiAdapter.ts`, which maps `GameState` onto `src/ui/contract.ts`.

## How a room works

- The room creator's browser is the **host**. It owns the authoritative
  `GameState`, applies every action with the reducer, runs timers by sending
  itself `TICK` every 250 ms, and broadcasts the full state after each change.
- Other players send actions. The host stamps who sent them, validates them
  (wrong turn, wrong phase, etc.) and replies with an error if rejected.
- One Supabase Realtime channel per room, `room:<CODE>`: Broadcast for messages,
  Presence for who is online. No tables or server code.
- Without `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` the app uses a
  `BroadcastChannel` transport: rooms only work between tabs of one browser.
- If the host drops, the earliest-joined connected player takes over after 4 s.
  A disconnected player's turns time out automatically. Refreshing a tab rejoins
  with the same player id (kept in `sessionStorage`).
- Joining a code with no host shows "Room not found" after 6 s.

## `useGame()` (src/net/useGame.ts)

```ts
const {
  state,        // GameState | null
  myId, isHost,
  room,         // { code, status: 'idle'|'connecting'|'open'|'playing'|'error', error?, mode: 'supabase'|'local' }
  localIds,     // seats this browser plays (more than one in hot-seat)
  notice,       // last rejected action, e.g. "Not your turn"
  dispatch,     // (action & { playerId? }) => void
  createRoom, joinRoom, startGame, leave, addLocalPlayer,
  msUntil,      // (deadline) => ms left on the host clock
} = useGame();
```

The UI imports `useGame` from `src/ui/game.ts`, which re-exports
`useUiGame()` from the adapter.

## Actions

| Action | Who | When |
| --- | --- | --- |
| `JOIN {name}` / `LEAVE` | anyone | lobby (JOIN mid-game only reconnects an existing player) |
| `START` / `RESTART` | host | lobby / gameover |
| `ROLL` | current player | `rolling`. Never automatic while the player is connected; a player gone from the room for 60 s is rolled for |
| `ANSWER {choice}` | `activeQuestion.answeringPlayerId` | `question`, or `faceoff` after buzzing |
| `BUZZ` | anyone in `buzzerEligible` | `buzzer`, `faceoff` |
| `BUY` / `PASS` | `pendingBuy.playerId` | `buy` |
| `PAY_RENT` / `CHALLENGE {difficulty}` | current player | `rent` |
| `CONTINUE` | current player | `chance` (skip the card intro), `reveal` (skip the rest of the answer and fun fact) |
| `PLAN_TRADE` | current player | `rolling`: kept for compatibility; only extends the 60 s timer of a disconnected player |
| `PROPOSE_TRADE {kind, toId, terms}` | current player | `rolling`, up to 3 offers a turn. `kind` is `swap` or `sell`; `toId` null means a sale to the whole table |
| `ACCEPT_TRADE` / `REJECT_TRADE` | `trade.awaitingId`, or any other live player for a table sale | `trade` |
| `COUNTER_TRADE {terms}` | `trade.awaitingId` | `trade`, at most 2 counters per offer (only offers to one player) |
| `CANCEL_TRADE` | `trade.fromId` | `trade` |

`terms` is always written from the proposer's side: `{giveTiles, giveCash, wantTiles, wantCash}`.
Only one side adds cash. A sale gives tiles for `wantCash` only. Accepting moves the tiles,
keeps their rent level (the group x2 follows whoever now owns the full group), and resets each
traded tile's owner-win counter.

## Phases

`lobby -> rolling -> moving -> (land) -> question | rent | chance -> ... -> rolling`

- **moving**: `lastMove.path` lists every tile hopped, `lastMove.id` changes per move.
  Deadline = 1100 ms dice + 380 ms per hop + 1100 ms zoom.
- **question**: gatekeeper (unowned tile) or a chance question. Wrong answer or
  timeout on a gatekeeper opens **buzzer** to the other players (the wrong pick
  is not shown). First buzzer answers; a right answer leads to **buy**.
- **rent**: `rentQuote` holds base, group bonus, streak bonus, Brain Fever bonus
  (from `state.lap`, the leader's lap; each player has `laps` completed),
  the total, and what each face-off difficulty costs if won or lost.
- **faceoff**: challenger and owner have 15 s to read and race to `BUZZ`; the first buzzer answers within 3 s.
  Each difficulty saves part of the rent (`challenge[d].saved`: 25/50/100 %).
  Challenger right pays `ifWin` (rent minus saved). Challenger wrong, or owner
  right, pays `ifLose` (rent plus saved). Owner buzzes and misses: the challenger
  pays nothing and the owner pays them `ownerMissPays`. Nobody buzzes: plain rent.
- **trade**: `trade` holds the live offer: `awaitingId`, `counters`, `declinedBy`
  and a 45 s `deadline` (silence declines). When it ends, `lastTradeResult`
  `{id, accepted, message}` is set and the phase returns to `rolling`.
- **chance**: card intro (`state.chance` = `{allPlay, difficulty, reward}`), then
  a question for the lander, or a buzzer for everyone on ALL PLAY cards.
- **reveal**: `activeQuestion.revealed` and `reveal.message` show the result for 15 s (5 s on the answer, then the fun fact).
- **gameover**: `winnerId` is the last player with brain cells.

All deadlines in state are epoch ms on the host's clock; use `msUntil()`.

## Question history

Besides `action`, `state`, `hello` and `error`, clients exchange
`{ t: 'history', from, seen: [questionId, hoursSinceEpoch][] }` once per peer
so the host can prefer questions nobody in the room has seen. See
docs/QUESTIONS.md.

## Staying in sync

- The host broadcasts the full state after every change, plus a small heartbeat
  (`{t:'beat', term, version}`) every 1.5 s. A guest that sees a newer version
  than it has, or hears nothing for 4 s, asks again with `hello`.
- States only move forward: a higher `hostTerm` wins, then a higher `version`.
  `hostTerm` goes up on every host hand-over, so an old host coming back from the
  background adopts the room's state and steps down.
- Guest actions carry `{cid, seq}`. The host acks each one and ignores repeats;
  unacked actions are resent every 1.2 s, up to 4 times.
- A guest takes over hosting only when the host has sent nothing, not even a
  heartbeat, for 15 s and is gone from presence (or 45 s if presence still lists
  it). The hand-over gives running timers 8 s of grace.

## Timers and taunts

- The lander's own question (gatekeeper or solo chance): 20 s. Every buzzer
  round (after a miss, ALL PLAY chance, face-offs): 15 s to read and buzz, then
  3 s to answer. The rent screen (pay or pick a face-off): 30 s. Reveal: 15 s
  (the answered card stays up 5 s, then flips to the fun fact at
  `revealed.factAt` on every screen, then 10 s to read).
- Every question opens 1.2 s after it is set, at `activeQuestion.openAt`. Until
  then the card shows "Get ready" on every screen and the host rejects BUZZ and
  ANSWER, so a player whose state arrives first gets no head start. The answer or
  buzz timer runs from `openAt`. The host allows 0.7 s of
  network grace after an answer timer runs out.
- A miss is recorded in `activeQuestion.misses` as `{playerId, timedOut}`; the
  option picked is never sent, so buzzers can't see it.
- The UI adapter shifts every deadline onto the device's own clock using the
  host clock offset (best of the last 30 s of samples), so timers match on every screen.
- `TAUNT {taunt}`: any player, any phase, ids `[a-z0-9_-]{1,16}`, one per 4 s per
  player ("Slow down"). Sets `player.taunt = {id, seq, at}`; seq goes up each time.
- The Supabase channel is rebuilt on a fresh socket whenever it drops (a phone
  that switched apps often comes back to a dead socket), and on every return to
  the foreground (`visibilitychange`, `focus`, `pageshow`, `online`) the client
  checks the channel and asks for the full state. A resume never counts as host
  silence.
- Every `hello`, `state` and `beat` carries the build id. A client that sees a
  newer build shows a Reload bar, so mixed versions don't play together.
