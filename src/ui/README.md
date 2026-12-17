# Monopardy UI

Everything visual lives in `src/ui`. The UI renders from one `GameState` object and sends small `Action`s back.

## Integration seam

`src/ui/game.ts` is the only file that decides where state comes from. It currently re-exports a local hot-seat mock
(`src/ui/mock`) so the whole game can be played on one device. When the real hook lands in `src/net/useGame`, point
`game.ts` at it. The UI expects the hook to return `GameApi` from `src/ui/contract.ts`:

- `state`, `myId`, `isHost`, `room`, `dispatch(action)`, `createRoom(name)`, `joinRoom(code, name)`, `startGame()`, `leave()`
- `localIds`: the player ids this browser may act for. Online that is `[myId]`; in hot-seat it is every seat.

### State fields the UI relies on

| Field | Used for |
| --- | --- |
| `phase` | which overlay shows (`rolling`, `question`, `buzzer`, `buy`, `rent`, `faceoff`, `chance`, `gameover`) |
| `lastMove {id, playerId, path}` | token hops one tile per entry in `path`; a new `id` triggers the animation |
| `dice`, `rollId` | dice tumble when `rollId` changes |
| `activeQuestion` | trivia card; `answeringPlayerId` null with a non-empty `buzzerEligible` means buzzers are open |
| `activeQuestion.revealed` | reveal beat; `correctIndex` of `-1` hides the answer while others can still buzz |
| `rentQuote`, `faceoff`, `chance` | rent, face-off and chance panels |
| `tiles[].ownerId`, `streak` | owner flags and streak pips |

### Timing

The client plays the dice (about 1.1 s), then one hop per tile (about 0.38 s each), then a 1 s zoom to the tile before
it shows a card. Deadlines should allow for that, roughly `1100 + 380 * hops + 1100` ms on top of the answer time.

## Structure

- `board/` isometric board (CSS 3D, true orthographic projection), camera, tokens, tile faces
- `hud/` player panel (top left, shows who is playing), dice tray, counters
- `overlays/` trivia card, buzzers, buy deed, rent and face-off picker, chance card, game over
- `screens/` home, lobby, game
- `components/Brain.tsx` the cartoon brain mascot used for tokens and avatars
- `lib/sfx.ts` synthesized sound effects (no audio files)

Fonts are Baloo 2 and Mukta, both from the Indian type foundry Ek Type, self-hosted via `@fontsource`.

Keyboard: Space rolls, 1 to 4 answer, Space buzzes online. In hot-seat each seat buzzes with Q, P, Z or M.
