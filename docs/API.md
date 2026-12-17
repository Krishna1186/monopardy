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
| `ROLL` | current player | `rolling` (auto-rolls after 30 s) |
| `ANSWER {choice}` | `activeQuestion.answeringPlayerId` | `question`, or `faceoff` after buzzing |
| `BUZZ` | anyone in `buzzerEligible` | `buzzer`, `faceoff` |
| `BUY` / `PASS` | `pendingBuy.playerId` | `buy` |
| `PAY_RENT` / `CHALLENGE {difficulty}` | current player | `rent` |
| `CONTINUE` | current player | `chance` (skip the card intro) |

## Phases

`lobby -> rolling -> moving -> (land) -> question | rent | chance -> ... -> rolling`

- **moving**: `lastMove.path` lists every tile hopped, `lastMove.id` changes per move.
  Deadline = 1100 ms dice + 380 ms per hop + 1100 ms zoom.
- **question**: gatekeeper (unowned tile) or a chance question. Wrong answer or
  timeout on a gatekeeper opens **buzzer** to the other players with the wrong
  option in `struckOptions`. First buzzer answers; a right answer leads to **buy**.
- **rent**: `rentQuote` holds base, group bonus, streak bonus, Brain Fever bonus,
  the total, and what each face-off difficulty costs if won or lost.
- **faceoff**: challenger and owner race to `BUZZ`; the first buzzer answers.
  Right answer wins, wrong answer hands the win to the other side, silence means
  the owner holds the tile.
- **chance**: card intro (`state.chance` = `{allPlay, difficulty, reward}`), then
  a question for the lander, or a buzzer for everyone on ALL PLAY cards.
- **reveal**: `activeQuestion.revealed` and `reveal.message` show the result for 3.2 s.
- **gameover**: `winnerId` is the last player with brain cells.

All deadlines in state are epoch ms on the host's clock; use `msUntil()`.

## Question history

Besides `action`, `state`, `hello` and `error`, clients exchange
`{ t: 'history', from, seen: [questionId, hoursSinceEpoch][] }` once per peer
so the host can prefer questions nobody in the room has seen. See
docs/QUESTIONS.md.
