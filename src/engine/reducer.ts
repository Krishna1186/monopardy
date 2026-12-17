import type {
  ActionResult, AnyAction, Difficulty, GameEvent, GameState, LogEntry, Player, PlayerId, RentQuote, Reveal,
} from '../shared/types';
import { BOARD_SIZE, ECONOMY, PLAYER_COLORS, TIMING, buildBoard } from './config';
import { correctIndexOf, drawChanceQuestion, drawTileQuestion } from './questions';
import { Rng } from './rng';

const LOG_LIMIT = 40;
const ROLL_TIMEOUT_MS = 30000;
const DISCONNECTED_ROLL_MS = 2500;

/* ------------------------------------------------------------------ */
/* Creation                                                            */
/* ------------------------------------------------------------------ */

export function createGame(roomId: string, seed: number): GameState {
  const { tiles, groups } = buildBoard();
  return {
    id: roomId,
    version: 0,
    phase: 'lobby',
    hostId: null,
    players: [],
    turnOrder: [],
    currentPlayerId: null,
    round: 0,
    tiles,
    groups,
    dice: null,
    rollId: 0,
    lastMove: null,
    activeQuestion: null,
    buzzerEligible: [],
    pendingBuy: null,
    rentQuote: null,
    rentDeadline: null,
    faceoff: null,
    chance: null,
    reveal: null,
    phaseDeadline: null,
    winnerId: null,
    log: [],
    internal: {
      rngState: seed >>> 0,
      usedQuestions: [],
      next: null,
      logSeq: 0,
      moveSeq: 0,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Read helpers (safe for the UI to call)                              */
/* ------------------------------------------------------------------ */

export function getPlayer(state: GameState, id: PlayerId | null | undefined): Player | undefined {
  return id ? state.players.find((p) => p.id === id) : undefined;
}

export function alivePlayers(state: GameState): Player[] {
  return state.players.filter((p) => !p.eliminated);
}

export function ownsFullGroup(state: GameState, ownerId: PlayerId, groupId: string | null): boolean {
  if (!groupId) return false;
  const group = state.groups.find((g) => g.id === groupId);
  return !!group && group.tiles.every((i) => state.tiles[i].ownerId === ownerId);
}

const round5 = (n: number) => Math.round(n / 5) * 5;

/** Rent multiplier from Brain Fever for a given round (1 before it starts). */
export function inflationMultiplier(round: number): number {
  const rounds = round - ECONOMY.inflationStartRound + 1;
  return rounds > 0 ? Math.pow(1 + ECONOMY.inflationPerRound, rounds) : 1;
}

export function getRentQuote(state: GameState, tileIndex: number): RentQuote | null {
  const tile = state.tiles[tileIndex];
  if (tile.kind !== 'property' || !tile.ownerId) return null;
  const base = tile.baseRent;
  const groupBonus = ownsFullGroup(state, tile.ownerId, tile.groupId) ? base * (ECONOMY.groupRentMultiplier - 1) : 0;
  const withStreak = round5((base + groupBonus) * tile.rentMultiplier);
  const streakBonus = withStreak - base - groupBonus;
  const inflation = inflationMultiplier(state.round);
  const total = round5(withStreak * inflation);
  const inflationBonus = total - withStreak;
  const challenge = {} as RentQuote['challenge'];
  for (const d of ['easy', 'medium', 'hard'] as const) {
    challenge[d] = {
      ifWin: round5(total * ECONOMY.faceoffWinShare[d]),
      ifLose: round5(total * ECONOMY.faceoffLossMultiplier[d]),
    };
  }
  return { tileIndex, ownerId: tile.ownerId, base, groupBonus, streakBonus, inflationBonus, total, challenge };
}

/** Net worth used for tie-breaks and the scoreboard: cash plus property value. */
export function netWorth(state: GameState, id: PlayerId): number {
  const p = getPlayer(state, id);
  if (!p) return 0;
  return p.brainCells + state.tiles.filter((t) => t.ownerId === id).reduce((s, t) => s + t.price, 0);
}

/* ------------------------------------------------------------------ */
/* Reducer                                                             */
/* ------------------------------------------------------------------ */

class Rejection extends Error {}
function reject(msg: string): never {
  throw new Rejection(msg);
}

interface Ctx {
  s: GameState;
  rng: Rng;
  now: number;
}

/**
 * Pure reducer. `senderId` is the player who sent the action (stamped by the
 * host from the transport, never trusted from the payload). System actions
 * (TICK, PRESENCE, SET_HOST) pass null. `now` is epoch ms from the host clock.
 *
 * Returns the same state object when nothing changed (e.g. a TICK with no due
 * deadline), so the host can skip broadcasting.
 */
export function reduce(state: GameState, action: AnyAction, senderId: PlayerId | null, now: number): ActionResult {
  const s: GameState = structuredClone(state);
  const ctx: Ctx = { s, rng: new Rng(s.internal.rngState), now };
  try {
    const changed = apply(ctx, action, senderId);
    if (!changed) return { state };
  } catch (e) {
    if (e instanceof Rejection) return { state, error: e.message };
    throw e;
  }
  s.internal.rngState = ctx.rng.state;
  refreshDerived(s);
  s.version = state.version + 1;
  return { state: s };
}

function apply(ctx: Ctx, action: AnyAction, senderId: PlayerId | null): boolean {
  const { s } = ctx;
  switch (action.type) {
    case 'JOIN': return join(ctx, senderId, action.name);
    case 'LEAVE': return leave(ctx, senderId);
    case 'PRESENCE': {
      let changed = false;
      for (const p of s.players) {
        const c = action.connected.includes(p.id);
        if (p.connected !== c) { p.connected = c; changed = true; }
      }
      return changed;
    }
    case 'SET_HOST': {
      if (!getPlayer(s, action.playerId)) reject('Unknown player');
      if (s.hostId === action.playerId) return false;
      setHost(s, action.playerId);
      return true;
    }
    case 'START': return start(ctx, senderId);
    case 'CUSTOMIZE': return customize(ctx, senderId, action.color, action.look);
    case 'CONTINUE': {
      requirePhase(s, 'chance');
      requireCurrent(s, senderId);
      askChance(ctx);
      return true;
    }
    case 'RESTART': return restart(ctx, senderId);
    case 'TICK': return tick(ctx);
    case 'ROLL': {
      requirePhase(s, 'rolling');
      requireCurrent(s, senderId);
      roll(ctx);
      return true;
    }
    case 'ANSWER': return answer(ctx, senderId, action.choice);
    case 'BUZZ': {
      if (s.phase !== 'buzzer' && s.phase !== 'faceoff') reject(`Not allowed during ${s.phase}`);
      if (!senderId || !s.buzzerEligible.includes(senderId)) reject('You cannot buzz now');
      const aq = s.activeQuestion!;
      aq.answeringPlayerId = senderId;
      aq.deadline = ctx.now + TIMING.buzzAnswerMs;
      s.buzzerEligible = [];
      // A face-off stays in 'faceoff' while the first buzzer answers.
      setPhase(ctx, s.phase === 'faceoff' ? 'faceoff' : 'question', aq.deadline);
      return true;
    }
    case 'BUY': {
      requirePhase(s, 'buy');
      const pb = s.pendingBuy!;
      if (senderId !== pb.playerId) reject('Not your purchase');
      if (!pb.canAfford) reject('Not enough brain cells');
      buy(ctx, pb.playerId, pb.tileIndex);
      endTurn(ctx);
      return true;
    }
    case 'PASS': {
      requirePhase(s, 'buy');
      const pb = s.pendingBuy!;
      if (senderId !== pb.playerId) reject('Not your purchase');
      log(ctx, { type: 'declined', playerId: pb.playerId, tileIndex: pb.tileIndex });
      endTurn(ctx);
      return true;
    }
    case 'PAY_RENT': {
      requirePhase(s, 'rent');
      requireCurrent(s, senderId);
      payRent(ctx);
      return true;
    }
    case 'CHALLENGE': {
      requirePhase(s, 'rent');
      requireCurrent(s, senderId);
      challenge(ctx, action.difficulty);
      return true;
    }
  }
}

function requirePhase(s: GameState, phase: GameState['phase']) {
  if (s.phase !== phase) reject(`Not allowed during ${s.phase}`);
}
function requireCurrent(s: GameState, senderId: PlayerId | null) {
  if (!senderId || s.currentPlayerId !== senderId) reject('Not your turn');
}

function log(ctx: Ctx, event: GameEvent) {
  const { s } = ctx;
  s.internal.logSeq += 1;
  const { text, playerId, tone } = describe(s, event);
  s.log.push({ id: `${s.id}-${s.internal.logSeq}`, at: ctx.now, text, playerId, tone, event });
  if (s.log.length > LOG_LIMIT) s.log.splice(0, s.log.length - LOG_LIMIT);
}

function setPhase(ctx: Ctx, phase: GameState['phase'], deadline: number | null) {
  ctx.s.phase = phase;
  ctx.s.phaseDeadline = deadline;
}

function setHost(s: GameState, id: PlayerId | null) {
  s.hostId = id;
  for (const p of s.players) p.isHost = p.id === id;
}

/* ---------------------------- lobby ---------------------------- */

function join(ctx: Ctx, senderId: PlayerId | null, rawName: string): boolean {
  const { s } = ctx;
  if (!senderId) reject('Missing player id');
  const base = (rawName ?? '').trim().slice(0, 16) || 'Player';
  const name = uniqueName(s, base, senderId);
  const existing = getPlayer(s, senderId);
  if (existing) {
    const changed = existing.name !== name || !existing.connected;
    if (s.phase === 'lobby') existing.name = name;
    existing.connected = true;
    return changed;
  }
  if (s.phase !== 'lobby') reject('Game already started');
  if (s.players.length >= ECONOMY.maxPlayers) reject('Room is full');
  const used = new Set(s.players.map((p) => p.color));
  const color = PLAYER_COLORS.find((c) => !used.has(c))!;
  s.players.push({
    id: senderId, name, color, look: {}, position: 0, brainCells: ECONOMY.startingBrainCells,
    eliminated: false, isHost: false, connected: true, joinedAt: ctx.now,
  });
  if (!s.hostId) setHost(s, senderId);
  return true;
}

const LOOK_MAX_KEYS = 8;
const LOOK_MAX_LEN = 24;

function customize(ctx: Ctx, senderId: PlayerId | null, color?: string, look?: Record<string, string>): boolean {
  const { s } = ctx;
  requirePhase(s, 'lobby');
  const p = getPlayer(s, senderId);
  if (!p) reject('Join the room first');
  let changed = false;
  if (color !== undefined) {
    if (typeof color !== 'string' || !color || color.length > LOOK_MAX_LEN) reject('Invalid colour');
    if (s.players.some((o) => o.id !== p.id && o.color === color)) reject('Colour taken');
    if (p.color !== color) { p.color = color; changed = true; }
  }
  if (look !== undefined) {
    if (typeof look !== 'object' || look === null) reject('Invalid look');
    const next = { ...(p.look ?? {}) };
    for (const [k, v] of Object.entries(look)) {
      if (typeof v !== 'string' || k.length > LOOK_MAX_LEN || v.length > LOOK_MAX_LEN) reject('Invalid look');
      if (v === '') delete next[k];
      else next[k] = v;
    }
    if (Object.keys(next).length > LOOK_MAX_KEYS) reject('Too many cosmetics');
    if (JSON.stringify(next) !== JSON.stringify(p.look ?? {})) { p.look = next; changed = true; }
  }
  return changed;
}

/** "Asha" -> "Asha (2)" when another player already uses the name (case-insensitive). */
function uniqueName(s: GameState, base: string, selfId: PlayerId): string {
  const taken = new Set(s.players.filter((p) => p.id !== selfId).map((p) => p.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const candidate = `${base.slice(0, 12)} (${n})`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

function leave(ctx: Ctx, senderId: PlayerId | null): boolean {
  const { s } = ctx;
  const p = getPlayer(s, senderId);
  if (!p) return false;
  if (s.phase === 'lobby') {
    s.players = s.players.filter((x) => x.id !== p.id);
    if (s.hostId === p.id) setHost(s, s.players[0]?.id ?? null);
    return true;
  }
  p.connected = false;
  return true;
}

function start(ctx: Ctx, senderId: PlayerId | null): boolean {
  const { s } = ctx;
  requirePhase(s, 'lobby');
  if (senderId !== s.hostId) reject('Only the host can start');
  if (s.players.length < ECONOMY.minPlayers) reject(`Need at least ${ECONOMY.minPlayers} players`);
  for (const p of s.players) {
    p.position = 0;
    p.brainCells = ECONOMY.startingBrainCells;
    p.eliminated = false;
  }
  s.turnOrder = s.players.map((p) => p.id);
  s.round = 1;
  s.winnerId = null;
  startTurn(ctx, s.turnOrder[0]);
  log(ctx, { type: 'info', text: 'The game has begun' });
  return true;
}

function restart(ctx: Ctx, senderId: PlayerId | null): boolean {
  const { s } = ctx;
  requirePhase(s, 'gameover');
  if (senderId !== s.hostId) reject('Only the host can restart');
  const fresh = createGame(s.id, ctx.rng.int(4294967296));
  fresh.players = s.players.filter((p) => p.connected).map((p) => ({
    ...p, position: 0, brainCells: ECONOMY.startingBrainCells, eliminated: false,
  }));
  fresh.hostId = s.hostId;
  fresh.internal.logSeq = s.internal.logSeq;
  fresh.internal.moveSeq = s.internal.moveSeq;
  Object.assign(s, fresh);
  ctx.rng = new Rng(fresh.internal.rngState);
  return true;
}

/* ---------------------------- turns ---------------------------- */

function clearTransient(s: GameState) {
  s.activeQuestion = null;
  s.buzzerEligible = [];
  s.pendingBuy = null;
  s.rentQuote = null;
  s.rentDeadline = null;
  s.faceoff = null;
  s.chance = null;
  s.reveal = null;
  s.internal.next = null;
}

function startTurn(ctx: Ctx, playerId: PlayerId) {
  const { s } = ctx;
  clearTransient(s);
  s.currentPlayerId = playerId;
  // A disconnected player's turn auto-rolls quickly so the game keeps moving.
  const connected = getPlayer(s, playerId)?.connected ?? true;
  setPhase(ctx, 'rolling', ctx.now + (connected ? ROLL_TIMEOUT_MS : DISCONNECTED_ROLL_MS));
}

function endTurn(ctx: Ctx) {
  const { s } = ctx;
  clearTransient(s);
  if (checkGameOver(ctx)) return;
  const order = s.turnOrder;
  const curIdx = Math.max(0, order.indexOf(s.currentPlayerId ?? ''));
  for (let step = 1; step <= order.length; step++) {
    const idx = (curIdx + step) % order.length;
    const p = getPlayer(s, order[idx]);
    if (p && !p.eliminated) {
      if (idx <= curIdx) s.round += 1;
      startTurn(ctx, p.id);
      return;
    }
  }
}

function checkGameOver(ctx: Ctx): boolean {
  const { s } = ctx;
  if (s.phase === 'lobby') return false;
  const alive = alivePlayers(s);
  if (alive.length <= 1) {
    clearTransient(s);
    s.winnerId = alive[0]?.id ?? null;
    if (s.winnerId) log(ctx, { type: 'winner', playerId: s.winnerId });
    setPhase(ctx, 'gameover', null);
    return true;
  }
  return false;
}

function roll(ctx: Ctx) {
  const { s, rng } = ctx;
  const p = getPlayer(s, s.currentPlayerId)!;
  const dice: number[] = [];
  for (let i = 0; i < ECONOMY.diceCount; i++) dice.push(1 + rng.int(ECONOMY.diceSides));
  const total = dice.reduce((a, b) => a + b, 0);
  const path: number[] = [];
  for (let i = 1; i <= total; i++) path.push((p.position + i) % BOARD_SIZE);
  const passedStart = path.includes(0);
  s.dice = dice;
  s.rollId += 1;
  s.internal.moveSeq += 1;
  s.lastMove = { playerId: p.id, from: p.position, roll: total, path, passedStart, id: s.internal.moveSeq };
  p.position = path[path.length - 1];
  log(ctx, { type: 'roll', playerId: p.id, roll: total });
  if (passedStart) {
    p.brainCells += ECONOMY.passStartBonus;
    log(ctx, { type: 'passStart', playerId: p.id, amount: ECONOMY.passStartBonus });
  }
  s.internal.next = { kind: 'land' };
  setPhase(ctx, 'moving', ctx.now + TIMING.diceRollMs + total * TIMING.hopMs + TIMING.landingZoomMs);
}

function land(ctx: Ctx) {
  const { s, rng } = ctx;
  const p = getPlayer(s, s.currentPlayerId)!;
  const tile = s.tiles[p.position];
  s.internal.next = null;
  if (tile.kind === 'start') return endTurn(ctx);
  if (tile.kind === 'chance') {
    const difficulty = rng.weighted(ECONOMY.chanceDifficultyWeights);
    const allPlay = rng.next() < ECONOMY.chanceAllPlayShare;
    const question = drawChanceQuestion(difficulty, s.internal.usedQuestions, rng);
    const reward = ECONOMY.chanceReward[difficulty];
    s.chance = { allPlay, difficulty, reward };
    s.activeQuestion = {
      question,
      context: { kind: 'chance', allPlay, reward },
      value: reward,
      answeringPlayerId: allPlay ? null : p.id,
      triedPlayerIds: [],
      deadline: ctx.now + TIMING.chanceIntroMs,
     
      revealed: null,
    };
    s.internal.next = { kind: 'askChance' };
    setPhase(ctx, 'chance', ctx.now + TIMING.chanceIntroMs);
    return;
  }
  // property
  if (!tile.ownerId) {
    const question = drawTileQuestion(tile.name, tile.difficulty, s.internal.usedQuestions, rng);
    const deadline = ctx.now + TIMING.questionMs[tile.difficulty];
    s.activeQuestion = {
      question, context: { kind: 'gatekeeper', tileIndex: tile.index }, value: tile.price,
      answeringPlayerId: p.id, triedPlayerIds: [], deadline, revealed: null,
    };
    setPhase(ctx, 'question', deadline);
    return;
  }
  if (tile.ownerId === p.id) return endTurn(ctx);
  const quote = getRentQuote(s, tile.index)!;
  s.rentQuote = quote;
  s.rentDeadline = ctx.now + TIMING.rentDecisionMs;
  setPhase(ctx, 'rent', s.rentDeadline);
}

function askChance(ctx: Ctx) {
  const { s } = ctx;
  const aq = s.activeQuestion!;
  if (aq.context.kind === 'chance' && aq.context.allPlay) {
    openBuzzer(ctx, alivePlayers(s).map((p) => p.id));
  } else {
    aq.deadline = ctx.now + TIMING.questionMs[aq.question.difficulty];
    setPhase(ctx, 'question', aq.deadline);
  }
}

function openBuzzer(ctx: Ctx, candidates: PlayerId[]) {
  const { s } = ctx;
  const aq = s.activeQuestion!;
  const eligible = candidates.filter((id) => !aq.triedPlayerIds.includes(id) && !getPlayer(s, id)?.eliminated);
  if (eligible.length === 0) return false;
  aq.answeringPlayerId = null;
  aq.deadline = ctx.now + TIMING.buzzerWindowMs;
  s.buzzerEligible = eligible;
  setPhase(ctx, 'buzzer', aq.deadline);
  return true;
}

/* ---------------------------- answers ---------------------------- */

function answer(ctx: Ctx, senderId: PlayerId | null, choice: number): boolean {
  const { s } = ctx;
  if (s.phase !== 'question' && s.phase !== 'faceoff') reject(`Not allowed during ${s.phase}`);
  const aq = s.activeQuestion!;
  if (!senderId || senderId !== aq.answeringPlayerId) reject('Not your question');
  if (!Number.isInteger(choice) || choice < 0 || choice >= aq.question.options.length) reject('Invalid choice');
  if (aq.question.struckOptions.includes(choice)) reject('That option is already ruled out');
  if (s.phase === 'faceoff') resolveFaceoff(ctx, senderId, choice);
  else resolveAnswer(ctx, senderId, choice);
  return true;
}

/** choice -1 means the player ran out of time. */
function resolveAnswer(ctx: Ctx, playerId: PlayerId, choice: number) {
  const { s } = ctx;
  const aq = s.activeQuestion!;
  const correctIndex = correctIndexOf(aq.question);
  const correct = choice === correctIndex;
  const name = getPlayer(s, playerId)?.name ?? 'Player';
  log(ctx, { type: 'answer', playerId, correct });

  if (correct) {
    if (aq.context.kind === 'gatekeeper') {
      const tile = s.tiles[aq.context.tileIndex];
      showReveal(ctx, correctIndex, [{ playerId, choice, correct }], playerId,
        `${name} unlocks ${tile.name}`, { kind: 'buy', playerId, tileIndex: tile.index });
    } else if (aq.context.kind === 'chance') {
      const reward = aq.context.reward;
      getPlayer(s, playerId)!.brainCells += reward;
      log(ctx, { type: 'chanceWin', playerId, amount: reward });
      showReveal(ctx, correctIndex, [{ playerId, choice, correct }], playerId,
        `${name} earns ${reward} brain cells`, { kind: 'endTurn' });
    }
    return;
  }

  // Wrong or timed out.
  aq.triedPlayerIds.push(playerId);
  if (choice >= 0 && !aq.question.struckOptions.includes(choice)) aq.question.struckOptions.push(choice);
  const passOn = aq.context.kind === 'gatekeeper' || (aq.context.kind === 'chance' && aq.context.allPlay);
  if (passOn && openBuzzer(ctx, alivePlayers(s).map((p) => p.id))) return;

  if (aq.context.kind === 'gatekeeper') {
    log(ctx, { type: 'unclaimed', tileIndex: aq.context.tileIndex });
    showReveal(ctx, correctIndex, [{ playerId, choice, correct }], null,
      `Nobody unlocked ${s.tiles[aq.context.tileIndex].name}`, { kind: 'endTurn' });
  } else {
    log(ctx, { type: 'chanceMiss', playerId });
    showReveal(ctx, correctIndex, [{ playerId, choice, correct }], null,
      choice < 0 ? `${name} ran out of time` : `${name} missed it`, { kind: 'endTurn' });
  }
}

function buzzerExpired(ctx: Ctx) {
  const { s } = ctx;
  const aq = s.activeQuestion!;
  const correctIndex = correctIndexOf(aq.question);
  s.buzzerEligible = [];
  if (aq.context.kind === 'gatekeeper') {
    log(ctx, { type: 'unclaimed', tileIndex: aq.context.tileIndex });
    showReveal(ctx, correctIndex, [], null, `Nobody buzzed. ${s.tiles[aq.context.tileIndex].name} stays open`, { kind: 'endTurn' });
  } else {
    log(ctx, { type: 'chanceMiss', playerId: null });
    showReveal(ctx, correctIndex, [], null, 'Nobody claimed the card', { kind: 'endTurn' });
  }
}

function showReveal(
  ctx: Ctx, correctIndex: number, answers: Reveal['answers'], winnerId: PlayerId | null,
  message: string, next: NonNullable<GameState['internal']['next']>,
) {
  const { s } = ctx;
  const aq = s.activeQuestion!;
  s.reveal = { questionId: aq.question.id, correctIndex, answers, winnerId, message };
  const shown = answers.find((a) => a.playerId === winnerId) ?? answers[0];
  aq.revealed = {
    correctIndex,
    chosenIndex: shown && shown.choice >= 0 ? shown.choice : null,
    byPlayerId: shown?.playerId ?? null,
    correct: !!shown?.correct,
  };
  aq.answeringPlayerId = null;
  if (s.faceoff) s.faceoff.winnerId = winnerId;
  s.buzzerEligible = [];
  s.internal.next = next;
  setPhase(ctx, 'reveal', ctx.now + TIMING.revealMs);
}

function afterReveal(ctx: Ctx) {
  const { s } = ctx;
  const next = s.internal.next;
  s.reveal = null;
  s.internal.next = null;
  if (!next || next.kind === 'endTurn') return endTurn(ctx);
  if (next.kind === 'buy') {
    // The answered question stays in activeQuestion (with `revealed`) so the deed card can show it.
    const p = getPlayer(s, next.playerId)!;
    const tile = s.tiles[next.tileIndex];
    const deadline = ctx.now + TIMING.buyDecisionMs;
    s.pendingBuy = {
      playerId: p.id, tileIndex: tile.index, price: tile.price,
      canAfford: !p.eliminated && p.brainCells > tile.price, deadline,
    };
    setPhase(ctx, 'buy', deadline);
    return;
  }
  endTurn(ctx);
}

function buy(ctx: Ctx, playerId: PlayerId, tileIndex: number) {
  const { s } = ctx;
  const p = getPlayer(s, playerId)!;
  const tile = s.tiles[tileIndex];
  p.brainCells -= tile.price;
  tile.ownerId = p.id;
  tile.streak = 0;
  tile.rentMultiplier = 1;
  tile.rentBumps = 0;
  log(ctx, { type: 'bought', playerId: p.id, tileIndex, price: tile.price });
}

/* ---------------------------- rent & face-offs ---------------------------- */

/** Moves brain cells, capped at what the payer has. Eliminates the payer at 0. */
function transfer(ctx: Ctx, fromId: PlayerId, toId: PlayerId, amount: number): number {
  const { s } = ctx;
  const from = getPlayer(s, fromId)!;
  const to = getPlayer(s, toId)!;
  const paid = Math.max(0, Math.min(amount, from.brainCells));
  from.brainCells -= paid;
  to.brainCells += paid;
  if (from.brainCells <= 0) eliminate(ctx, from.id);
  return paid;
}

function eliminate(ctx: Ctx, id: PlayerId) {
  const { s } = ctx;
  const p = getPlayer(s, id)!;
  if (p.eliminated) return;
  p.eliminated = true;
  p.brainCells = 0;
  for (const t of s.tiles) {
    if (t.ownerId === id) {
      t.ownerId = null;
      t.streak = 0;
      t.rentMultiplier = 1;
      t.rentBumps = 0;
    }
  }
  log(ctx, { type: 'eliminated', playerId: id });
}

function payRent(ctx: Ctx) {
  const { s } = ctx;
  const q = s.rentQuote!;
  const paid = transfer(ctx, s.currentPlayerId!, q.ownerId, q.total);
  log(ctx, { type: 'rentPaid', from: s.currentPlayerId!, to: q.ownerId, amount: paid, tileIndex: q.tileIndex });
  endTurn(ctx);
}

function challenge(ctx: Ctx, difficulty: Difficulty) {
  const { s, rng } = ctx;
  if (!['easy', 'medium', 'hard'].includes(difficulty)) reject('Invalid difficulty');
  const quote = s.rentQuote!;
  const tile = s.tiles[quote.tileIndex];
  const question = drawTileQuestion(tile.name, difficulty, s.internal.usedQuestions, rng);
  const deadline = ctx.now + TIMING.faceoffBuzzMs;
  s.faceoff = { challengerId: s.currentPlayerId!, ownerId: quote.ownerId, difficulty, tileIndex: tile.index, quote, winnerId: null };
  s.activeQuestion = {
    question, context: { kind: 'faceoff', tileIndex: tile.index }, value: quote.total,
    answeringPlayerId: null, triedPlayerIds: [], deadline, revealed: null,
  };
  // Both players race to buzz; whoever buzzes first answers.
  s.buzzerEligible = [s.currentPlayerId!, quote.ownerId];
  s.rentDeadline = null;
  setPhase(ctx, 'faceoff', deadline);
}

/**
 * Settles a face-off. `answererId` buzzed first and chose `choice` (-1 = ran
 * out of time); null means nobody buzzed. A right answer wins for the
 * answerer, a wrong one hands the win to the other player, and silence
 * means the owner holds the tile.
 */
function resolveFaceoff(ctx: Ctx, answererId: PlayerId | null, choice: number) {
  const { s } = ctx;
  const f = s.faceoff!;
  const aq = s.activeQuestion!;
  const correctIndex = correctIndexOf(aq.question);
  const correct = answererId !== null && choice === correctIndex;
  let winnerId: PlayerId;
  if (answererId === null) winnerId = f.ownerId;
  else if (correct) winnerId = answererId;
  else winnerId = answererId === f.challengerId ? f.ownerId : f.challengerId;
  const challengerWins = winnerId === f.challengerId;
  const tile = s.tiles[f.tileIndex];
  const amount = challengerWins ? f.quote.challenge[f.difficulty].ifWin : f.quote.challenge[f.difficulty].ifLose;

  if (answererId !== null) log(ctx, { type: 'answer', playerId: answererId, correct });
  if (challengerWins) {
    tile.streak = 0;
  } else if (answererId !== null) {
    // An owner win counts towards the streak only when the question was actually played.
    tile.streak += 1;
    if (tile.streak >= ECONOMY.streakLength) {
      tile.rentMultiplier = Math.round(tile.rentMultiplier * (1 + ECONOMY.streakIncrease) * 1000) / 1000;
      tile.rentBumps += 1;
      tile.streak = 0;
      log(ctx, { type: 'streakBonus', tileIndex: tile.index, multiplier: tile.rentMultiplier });
    }
  }
  const paid = amount > 0 ? transfer(ctx, f.challengerId, f.ownerId, amount) : 0;
  log(ctx, { type: 'faceoffResult', challengerId: f.challengerId, ownerId: f.ownerId, winnerId, difficulty: f.difficulty, paid });
  const cName = getPlayer(s, f.challengerId)?.name ?? 'Challenger';
  const oName = getPlayer(s, f.ownerId)?.name ?? 'Owner';
  const message = challengerWins
    ? (paid === 0 ? `${cName} wins the face-off and pays nothing` : `${cName} wins the face-off and pays ${paid}`)
    : answererId === null
      ? `Nobody buzzed. ${oName} holds the tile and ${cName} pays ${paid}`
      : `${oName} defends the tile. ${cName} pays ${paid}`;
  const answers = answererId === null ? [] : [{ playerId: answererId, choice, correct }];
  // Show the answerer's pick on the card, even when the win went to the other player.
  showReveal(ctx, correctIndex, answers, winnerId, message, { kind: 'endTurn' });
  if (aq.revealed && answererId !== null) {
    aq.revealed = { correctIndex, chosenIndex: choice >= 0 ? choice : null, byPlayerId: answererId, correct };
  }
}

/* ---------------------------- timers ---------------------------- */

function tick(ctx: Ctx): boolean {
  const { s } = ctx;
  if (s.phaseDeadline === null || ctx.now < s.phaseDeadline) return false;
  switch (s.phase) {
    case 'rolling': roll(ctx); return true;
    case 'moving': land(ctx); return true;
    case 'chance': askChance(ctx); return true;
    case 'question': resolveAnswer(ctx, s.activeQuestion!.answeringPlayerId!, -1); return true;
    case 'buzzer': buzzerExpired(ctx); return true;
    case 'buy': {
      const pb = s.pendingBuy!;
      log(ctx, { type: 'declined', playerId: pb.playerId, tileIndex: pb.tileIndex });
      endTurn(ctx);
      return true;
    }
    case 'rent': payRent(ctx); return true;
    case 'faceoff': {
      const who = s.activeQuestion!.answeringPlayerId;
      resolveFaceoff(ctx, who, -1);
      return true;
    }
    case 'reveal': afterReveal(ctx); return true;
    default: return false;
  }
}

/* ---------------------------- derived fields & log text ---------------------------- */

function refreshDerived(s: GameState) {
  for (const t of s.tiles) t.rent = t.ownerId ? getRentQuote(s, t.index)?.total ?? 0 : 0;
}

function describe(s: GameState, e: GameEvent): { text: string; playerId?: PlayerId; tone: LogEntry['tone'] } {
  const n = (id: PlayerId | null | undefined) => getPlayer(s, id)?.name ?? 'Someone';
  const t = (i: number) => s.tiles[i]?.name ?? 'a tile';
  switch (e.type) {
    case 'roll': return { text: `${n(e.playerId)} rolled a ${e.roll}`, playerId: e.playerId, tone: 'neutral' };
    case 'passStart': return { text: `${n(e.playerId)} crossed Start and gained ${e.amount}`, playerId: e.playerId, tone: 'gain' };
    case 'bought': return { text: `${n(e.playerId)} bought ${t(e.tileIndex)} for ${e.price}`, playerId: e.playerId, tone: 'neutral' };
    case 'declined': return { text: `${n(e.playerId)} passed on ${t(e.tileIndex)}`, playerId: e.playerId, tone: 'neutral' };
    case 'unclaimed': return { text: `${t(e.tileIndex)} stays unclaimed`, tone: 'neutral' };
    case 'rentPaid': return { text: `${n(e.from)} paid ${e.amount} rent to ${n(e.to)}`, playerId: e.from, tone: 'loss' };
    case 'faceoffResult': return {
      text: e.winnerId === e.challengerId
        ? `${n(e.challengerId)} beat ${n(e.ownerId)} in a ${e.difficulty} face-off and paid ${e.paid}`
        : `${n(e.ownerId)} defended against ${n(e.challengerId)}, who paid ${e.paid}`,
      playerId: e.challengerId, tone: e.winnerId === e.challengerId ? 'gain' : 'loss',
    };
    case 'streakBonus': return { text: `${t(e.tileIndex)} rent is up 10% after a defence streak`, tone: 'neutral' };
    case 'chanceWin': return { text: `${n(e.playerId)} won ${e.amount} from a chance card`, playerId: e.playerId, tone: 'gain' };
    case 'chanceMiss': return { text: e.playerId ? `${n(e.playerId)} missed the chance card` : 'Nobody claimed the chance card', playerId: e.playerId ?? undefined, tone: 'neutral' };
    case 'answer': return { text: `${n(e.playerId)} answered ${e.correct ? 'correctly' : 'wrong'}`, playerId: e.playerId, tone: e.correct ? 'gain' : 'loss' };
    case 'eliminated': return { text: `${n(e.playerId)} is braindead`, playerId: e.playerId, tone: 'loss' };
    case 'winner': return { text: `${n(e.playerId)} wins the game`, playerId: e.playerId, tone: 'gain' };
    case 'info': return { text: e.text, tone: 'neutral' };
  }
}
