/**
 * The state/action shape the UI renders from.
 *
 * This mirrors the contract agreed with the gameplay track. When
 * src/shared/types.ts lands, these aliases should be re-pointed there
 * (see src/ui/game.ts, the only place the UI imports state from).
 */

export type Phase =
  | 'lobby'
  | 'rolling'
  | 'moving'
  | 'question'
  | 'buzzer'
  | 'buy'
  | 'rent'
  | 'faceoff'
  | 'chance'
  | 'trade'
  | 'gameover';

export type Difficulty = 'easy' | 'medium' | 'hard';

/** id from PLAYER_COLORS in theme.ts */
export type PlayerColor = string;

export interface Player {
  id: string;
  name: string;
  color: PlayerColor;
  /** cosmetics chosen in the lobby, synced to everyone (see CUSTOMIZE) */
  look?: Record<string, string>;
  position: number;
  brainCells: number;
  eliminated: boolean;
  isHost?: boolean;
  ready?: boolean;
  /** last emoji taunt; show it when seq changes (see TAUNT) */
  taunt?: { id: string; seq: number } | null;
}

export type TileKind = 'start' | 'property' | 'chance' | 'corner';

export interface Tile {
  index: number;
  kind: TileKind;
  name: string;
  /** short label for the isometric tile face */
  short?: string;
  groupId?: string;
  price?: number;
  /** rent before group, streak and Brain Fever bonuses */
  baseRent?: number;
  rent?: number;
  ownerId?: string | null;
  /** consecutive face-offs the owner has won on this tile */
  streak?: number;
  /** number of +10% streak bumps already applied */
  rentBumps?: number;
}

export interface Group {
  id: string;
  name: string;
  /** css colour for the group band */
  color: string;
}

export interface Question {
  id: string;
  prompt: string;
  options: string[];
  difficulty: Difficulty;
  /** brain cells at stake (tile price, chance reward, ...) */
  value: number;
  topic: string;
  /** epoch ms when answering closes */
  deadline: number;
  /** local epoch ms when the question opens for everyone; before it, show a get-ready cover */
  openAt?: number;
  answeringPlayerId: string | null;
  /** always empty now: buzzer rounds must not show what was picked */
  struck?: number[];
  /** each miss so far (who, and whether they ran out of time), without the option */
  misses?: { playerId: string; timedOut: boolean }[];
  /** short fun fact, set once the answer is revealed (shown on the back of the card) */
  fact?: string;
  revealed?: {
    correctIndex: number;
    chosenIndex: number | null;
    byPlayerId: string | null;
    correct: boolean;
    /** local epoch ms when the card flips to the fun fact (5 s after the answer) */
    factAt?: number;
  } | null;
}

export interface RentQuote {
  base: number;
  groupBonus: boolean;
  streakBumps: number;
  total: number;
  /** face-off outcomes per difficulty (see shared/types RentQuote) */
  challenge?: Record<Difficulty, { saved: number; ifWin: number; ifLose: number; ownerMissPays: number }>;
}

export interface TradeTerms {
  giveTiles: number[];
  giveCash: number;
  wantTiles: number[];
  wantCash: number;
}

export interface Trade {
  id: number;
  kind: 'swap' | 'sell';
  fromId: string;
  toId: string | null;
  terms: TradeTerms;
  counters: number;
  maxCounters: number;
  lastBy: string;
  awaitingId: string | null;
  declinedBy: string[];
  deadline: number;
}

export interface Faceoff {
  challengerId: string;
  ownerId: string;
  difficulty: Difficulty;
  winnerId?: string | null;
}

export interface ChanceCard {
  allPlay: boolean;
  difficulty: Difficulty;
  reward: number;
}

export interface LogEntry {
  id: string;
  at: number;
  text: string;
  playerId?: string;
  tone?: 'gain' | 'loss' | 'neutral';
}

export interface GameState {
  id: string;
  phase: Phase;
  players: Player[];
  currentPlayerId: string | null;
  tiles: Tile[];
  groups: Group[];
  /** one value per die (the real engine rolls one die, the mock two) */
  dice: number[] | null;
  /** increments each roll so the UI can replay dice even on doubles */
  rollId?: number;
  lastMove: { playerId: string; path: number[]; id: number } | null;
  activeQuestion: Question | null;
  buzzerEligible: string[];
  rentQuote: RentQuote | null;
  faceoff: Faceoff | null;
  chance: ChanceCard | null;
  trade?: Trade | null;
  /** epoch ms when a disconnected current player will be rolled for; null while they are connected */
  rollDeadline?: number | null;
  /** the leader's lap: round 1 is the first trip round the board */
  round?: number;
  /** first round where Brain Fever raises every rent */
  feverFromRound?: number;
  /** Brain Fever rent multiplier right now (1 before it starts) */
  rentMultiplier?: number;
  /** offers the current player can still make this turn */
  tradesLeft?: number;
  lastTradeResult?: { id: number; accepted: boolean; message: string } | null;
  winnerId: string | null;
  log: LogEntry[];
}

export type Action =
  | { type: 'ROLL' }
  | { type: 'ANSWER'; choice: number; playerId?: string }
  | { type: 'BUZZ'; playerId?: string }
  | { type: 'BUY' }
  | { type: 'PASS' }
  | { type: 'PAY_RENT' }
  | { type: 'CHALLENGE'; difficulty: Difficulty }
  | { type: 'CONTINUE' }
  | { type: 'PROPOSE_TRADE'; kind: 'swap' | 'sell'; toId: string | null; terms: TradeTerms }
  | { type: 'ACCEPT_TRADE'; playerId?: string }
  | { type: 'REJECT_TRADE'; playerId?: string }
  | { type: 'COUNTER_TRADE'; terms: TradeTerms; playerId?: string }
  | { type: 'CANCEL_TRADE' }
  /** opening the trade composer: gives the current player more time before the auto-roll */
  | { type: 'PLAN_TRADE' }
  /** emoji taunt, any phase; the host rejects one within 4 s of the last ("Slow down") */
  | { type: 'TAUNT'; taunt: string; playerId?: string }
  | { type: 'CUSTOMIZE'; color?: string; look?: Record<string, string>; playerId?: string };

export interface Room {
  code: string;
  status: 'idle' | 'connecting' | 'open' | 'playing' | 'error';
  error?: string;
  /** full link that opens the join screen with this code, e.g. https://site/?room=ABCDE */
  inviteLink?: string;
  /** progress note while connecting, e.g. waiting for a backgrounded host */
  hint?: string;
}

export interface GameApi {
  state: GameState | null;
  myId: string | null;
  isHost: boolean;
  room: Room;
  /** ids this client may act for (just [myId] online, all seats in hot-seat) */
  localIds: string[];
  dispatch: (a: Action) => void;
  createRoom: (name: string) => void;
  joinRoom: (code: string, name: string) => void;
  startGame: () => void;
  leave: () => void;
  /** hot-seat/dev only */
  addLocalPlayer?: (name: string) => void;
  /** last rejected action for this browser, e.g. "Not enough brain cells" */
  notice?: string | null;
  /** someone in the room runs a newer version of the site: offer a reload */
  updateAvailable?: boolean;
}
