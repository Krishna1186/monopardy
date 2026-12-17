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
  answeringPlayerId: string | null;
  /** options already answered wrongly (greyed out for the next buzzer) */
  struck?: number[];
  revealed?: {
    correctIndex: number;
    chosenIndex: number | null;
    byPlayerId: string | null;
    correct: boolean;
  } | null;
}

export interface RentQuote {
  base: number;
  groupBonus: boolean;
  streakBumps: number;
  total: number;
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
}
