/**
 * Shared contract between the rules engine (src/engine), the realtime layer
 * (src/net) and the UI (src/ui). Everything in GameState is plain JSON so it
 * can be broadcast as-is. See docs/API.md for the full walkthrough.
 */

export type PlayerId = string;
export type Difficulty = 'easy' | 'medium' | 'hard';

export type Phase =
  | 'lobby' // waiting for players, host presses start
  | 'rolling' // current player must ROLL
  | 'moving' // token is hopping along lastMove.path (UI animates, host waits)
  | 'question' // activeQuestion.answeringPlayerId must ANSWER
  | 'buzzer' // buzzerEligible players race to BUZZ
  | 'buy' // pendingBuy.playerId may BUY or PASS
  | 'rent' // current player must PAY_RENT or CHALLENGE
  | 'faceoff' // challenger and owner race to BUZZ; the first buzzer ANSWERs
  | 'chance' // chance card shown (intro beat), then becomes question/buzzer
  | 'reveal' // answer is shown for a beat, then the game moves on
  | 'trade' // the current player has an open swap/sell offer (before rolling)
  | 'gameover';

/** Colour id from the UI palette. New players get coral, sky, sun or lilac; CUSTOMIZE can pick any unique id. */
export type PlayerColor = string;

/** Free-form cosmetics, e.g. { pattern: 'stripes', hat: 'crown' }. Max 8 keys, values up to 24 chars. */
export type PlayerLook = Record<string, string>;

export interface Player {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  look: PlayerLook;
  position: number; // tile index 0..19
  brainCells: number;
  eliminated: boolean; // "braindead"
  isHost: boolean;
  connected: boolean;
  joinedAt: number;
  laps: number; // times this player has crossed Start
  /** last emoji taunt; seq goes up on every taunt so a repeat re-animates */
  taunt?: { id: string; seq: number; at: number } | null;
}

export type TileKind = 'start' | 'property' | 'chance';

export interface Tile {
  index: number; // 0..19, 0 = Start corner, clockwise; corners are 0, 5, 10, 15
  kind: TileKind;
  name: string; // subtopic, e.g. "Norse Mythology"
  groupId: string | null; // e.g. "mythology"
  price: number; // 0 for non-property tiles
  baseRent: number;
  rentMultiplier: number; // starts at 1, x1.1 each time the owner wins 3 face-offs in a row
  rentBumps: number; // how many +10% streak bumps have been applied
  rent: number; // current rent to show on the tile (0 when unowned), includes group, streak and Brain Fever
  ownerId: PlayerId | null;
  ownerCorrect: number; // face-off questions the owner has answered correctly on this tile since buying it
  streak: number; // ownerCorrect % 3: progress towards the next +10% (for the pips on the tile)
  difficulty: Difficulty; // gatekeeper difficulty, set by price
}

export interface Group {
  id: string;
  name: string; // broad topic, e.g. "Mythology"
  color: string; // hex, used for the tile band
  tiles: number[]; // tile indexes
}

/** A question as shown to players. The answer is derived from the bank by id + order. */
export interface PublicQuestion {
  id: string;
  topic: string; // subtopic name, or chance category
  prompt: string;
  options: string[]; // 4 options, already shuffled
  difficulty: Difficulty;
  /** Option indexes that are greyed out (a wrong answer already given before a buzz). */
  struckOptions: number[];
}

export type QuestionContext =
  | { kind: 'gatekeeper'; tileIndex: number }
  | { kind: 'chance'; allPlay: boolean; reward: number }
  | { kind: 'faceoff'; tileIndex: number };

export interface ActiveQuestion {
  question: PublicQuestion;
  context: QuestionContext;
  value: number; // brain cells at stake: tile price, chance reward, or rent in a face-off
  answeringPlayerId: PlayerId | null; // null while the buzzer is open
  triedPlayerIds: PlayerId[]; // players who already answered wrong (locked out of the buzzer)
  /** each miss so far, without the option picked (buzzer rounds must not show it) */
  misses?: { playerId: PlayerId; timedOut: boolean }[];
  deadline: number; // epoch ms
  /** Set during the 'reveal' phase only. */
  revealed: {
    correctIndex: number;
    chosenIndex: number | null;
    byPlayerId: PlayerId | null;
    correct: boolean;
    /** host time when every screen flips the card to its fun fact */
    factAt?: number;
  } | null;
  /** host time when the question appears on every screen; no buzzing or answering before it */
  openAt?: number;
}

export interface Reveal {
  questionId: string;
  correctIndex: number;
  /** Each player's answer, -1 if they ran out of time. */
  answers: { playerId: PlayerId; choice: number; correct: boolean }[];
  winnerId: PlayerId | null;
  message: string; // human-readable outcome line, e.g. "Asha wins the face-off"
}

export interface RentQuote {
  tileIndex: number;
  ownerId: PlayerId;
  base: number;
  groupBonus: number; // extra from owning the full group (rent doubles)
  streakBonus: number; // extra from the 10% streak increases
  inflationBonus: number; // extra from Brain Fever (late-game rent inflation)
  total: number;
  /**
   * Face-off outcomes per difficulty. ifWin: challenger pays this after a win.
   * ifLose: challenger pays this after a loss. ownerMissPays: what the owner
   * pays the challenger if the owner buzzes and answers wrong; the challenger then pays no rent.
   */
  challenge: Record<Difficulty, { saved: number; ifWin: number; ifLose: number; ownerMissPays: number }>;
}

export interface Faceoff {
  challengerId: PlayerId;
  ownerId: PlayerId;
  difficulty: Difficulty;
  tileIndex: number;
  quote: RentQuote;
  winnerId: PlayerId | null; // set at reveal
}

export interface ChanceCard {
  allPlay: boolean;
  difficulty: Difficulty;
  reward: number;
}

export interface PendingBuy {
  playerId: PlayerId;
  tileIndex: number;
  price: number;
  canAfford: boolean;
  deadline: number;
}

/** What changes hands, always written from the proposer's side. */
export interface TradeTerms {
  giveTiles: number[]; // proposer -> other side
  giveCash: number;
  wantTiles: number[]; // other side -> proposer
  wantCash: number;
}

export interface Trade {
  id: number;
  kind: 'swap' | 'sell';
  fromId: PlayerId; // proposer (the current player)
  toId: PlayerId | null; // other side; null = a sell offered to the whole table
  terms: TradeTerms;
  counters: number; // counter-offers made so far (max ECONOMY.maxTradeCounters)
  lastBy: PlayerId; // who wrote the current terms
  awaitingId: PlayerId | null; // who must answer; null = anyone at the table may accept
  declinedBy: PlayerId[]; // table sells: who passed
  deadline: number;
}

export interface TradeResult {
  id: number;
  accepted: boolean;
  message: string;
}

export interface LastMove {
  playerId: PlayerId;
  from: number;
  roll: number;
  path: number[]; // tile indexes visited after `from`, last one is the landing tile
  passedStart: boolean;
  id: number; // increments every move, so the UI can tell a new move apart
}

export type GameEvent =
  | { type: 'roll'; playerId: PlayerId; roll: number }
  | { type: 'passStart'; playerId: PlayerId; amount: number }
  | { type: 'bought'; playerId: PlayerId; tileIndex: number; price: number }
  | { type: 'declined'; playerId: PlayerId; tileIndex: number }
  | { type: 'unclaimed'; tileIndex: number }
  | { type: 'rentPaid'; from: PlayerId; to: PlayerId; amount: number; tileIndex: number }
  | { type: 'faceoffResult'; challengerId: PlayerId; ownerId: PlayerId; winnerId: PlayerId; difficulty: Difficulty; paid: number; refund: number }
  | { type: 'streakBonus'; tileIndex: number; multiplier: number }
  | { type: 'chanceWin'; playerId: PlayerId; amount: number }
  | { type: 'chanceMiss'; playerId: PlayerId | null }
  | { type: 'chancePenalty'; playerId: PlayerId; amount: number }
  | { type: 'answer'; playerId: PlayerId; correct: boolean }
  | { type: 'trade'; fromId: PlayerId; toId: PlayerId; terms: TradeTerms }
  | { type: 'tradeOffer'; fromId: PlayerId; toId: PlayerId | null; kind: 'swap' | 'sell' }
  | { type: 'tradeEnded'; fromId: PlayerId; reason: string }
  | { type: 'eliminated'; playerId: PlayerId }
  | { type: 'winner'; playerId: PlayerId }
  | { type: 'info'; text: string };

export interface LogEntry {
  id: string;
  at: number;
  text: string; // ready-to-show line, e.g. "Asha bought Bollywood for 220"
  playerId?: PlayerId; // main player involved
  tone: 'gain' | 'loss' | 'neutral';
  event: GameEvent; // structured version
}

export interface GameState {
  id: string; // room code
  version: number; // increments on every change
  hostTerm: number; // increments on every host hand-over; a higher term always wins
  phase: Phase;
  hostId: PlayerId | null;
  players: Player[];
  turnOrder: PlayerId[];
  currentPlayerId: PlayerId | null;
  round: number; // table rotations (every live player has had a turn)
  lap: number; // the lap the leading player is on: 1 + the most laps anyone has completed
  tiles: Tile[];
  groups: Group[];
  dice: number[] | null; // last roll (one die, see ECONOMY.diceCount)
  rollId: number; // increments each roll so the UI can replay the dice even on the same number
  lastMove: LastMove | null;
  activeQuestion: ActiveQuestion | null;
  buzzerEligible: PlayerId[]; // who may BUZZ right now
  pendingBuy: PendingBuy | null;
  rentQuote: RentQuote | null; // set in 'rent' phase
  rentDeadline: number | null;
  faceoff: Faceoff | null;
  chance: ChanceCard | null; // set while a chance card is in play
  trade: Trade | null; // set in the 'trade' phase
  lastTradeResult: TradeResult | null; // outcome of the latest offer, cleared when the turn ends
  reveal: Reveal | null;
  phaseDeadline: number | null; // when the host auto-advances the current phase
  winnerId: PlayerId | null;
  log: LogEntry[]; // newest last, capped
  /** Internal bookkeeping (still public, the bank ships with the client anyway). */
  internal: {
    rngState: number;
    tradeSeq: number;
    tradesThisTurn: number;
    /** composer openings this turn that extended the roll timer */
    tradePlans: number;
    usedQuestions: string[];
    next: NextStep | null; // what happens after 'reveal' / 'chance' / 'moving'
    logSeq: number;
    moveSeq: number;
  };
}

export type NextStep =
  | { kind: 'land' }
  | { kind: 'endTurn' }
  | { kind: 'buy'; playerId: PlayerId; tileIndex: number }
  | { kind: 'openBuzzer' }
  | { kind: 'askChance' };

/** Actions a client can dispatch. The host stamps the sender id. */
export type Action =
  | { type: 'JOIN'; name: string }
  | { type: 'LEAVE' }
  | { type: 'START' }
  | { type: 'ROLL' }
  | { type: 'ANSWER'; choice: number }
  | { type: 'BUZZ' }
  | { type: 'BUY' }
  | { type: 'PASS' }
  | { type: 'PAY_RENT' }
  | { type: 'CHALLENGE'; difficulty: Difficulty }
  | { type: 'CUSTOMIZE'; color?: string; look?: PlayerLook } // lobby only
  | { type: 'PROPOSE_TRADE'; kind: 'swap' | 'sell'; toId: PlayerId | null; terms: TradeTerms }
  | { type: 'ACCEPT_TRADE' }
  | { type: 'REJECT_TRADE' }
  | { type: 'COUNTER_TRADE'; terms: TradeTerms }
  | { type: 'CANCEL_TRADE' } // proposer withdraws
  | { type: 'PLAN_TRADE' } // current player opened the trade composer: extends the roll timer once per offer
  | { type: 'TAUNT'; taunt: string } // any player in the room, any phase; one every TAUNT_COOLDOWN_MS
  | { type: 'CONTINUE' } // current player skips the chance-card intro
  | { type: 'RESTART' };

/** Actions only the host itself issues (timers, presence). */
export type SystemAction =
  | { type: 'TICK' }
  | { type: 'PRESENCE'; connected: PlayerId[] }
  | { type: 'SET_HOST'; playerId: PlayerId };

export type AnyAction = Action | SystemAction;

export interface ActionResult {
  state: GameState;
  error?: string; // set when the action was rejected; state is unchanged
}
