import type {
  ActionResult, AnyAction, Difficulty, GameEvent, GameState, LogEntry, Player, PlayerId, RentQuote, Reveal, Trade, TradeTerms,
} from '../shared/types';
import { BOARD_SIZE, ECONOMY, PLAYER_COLORS, TIMING, buildBoard } from './config';
import { correctIndexOf, drawChanceQuestion, drawTileQuestion } from './questions';
import { Rng } from './rng';

const LOG_LIMIT = 40;
/** Nobody is ever auto-rolled while connected. A player who has dropped out
 * (no presence) is rolled for after this long so the game is not stuck forever. */
const DISCONNECTED_ROLL_MS = 60000;
/** After a host hand-over, every running timer gets at least this long so the
 * new host does not fire deadlines that passed while the room was catching up. */
const HANDOVER_GRACE_MS = 8000;

/* ------------------------------------------------------------------ */
/* Creation                                                            */
/* ------------------------------------------------------------------ */

export function createGame(roomId: string, seed: number): GameState {
  const { tiles, groups } = buildBoard();
  return {
    id: roomId,
    version: 0,
    hostTerm: 0,
    phase: 'lobby',
    hostId: null,
    players: [],
    turnOrder: [],
    currentPlayerId: null,
    round: 0,
    lap: 0,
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
    trade: null,
    lastTradeResult: null,
    reveal: null,
    phaseDeadline: null,
    winnerId: null,
    log: [],
    internal: {
      rngState: seed >>> 0,
      tradeSeq: 0,
      tradesThisTurn: 0,
      tradePlans: 0,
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

/** Rent multiplier from Brain Fever for the leader's lap (1 until the leader has finished inflationAfterLap laps). */
export function inflationMultiplier(lap: number): number {
  const laps = lap - ECONOMY.inflationAfterLap;
  return laps > 0 ? Math.pow(1 + ECONOMY.inflationPerLap, laps) : 1;
}

export function getRentQuote(state: GameState, tileIndex: number): RentQuote | null {
  const tile = state.tiles[tileIndex];
  if (tile.kind !== 'property' || !tile.ownerId) return null;
  const base = tile.baseRent;
  const groupBonus = ownsFullGroup(state, tile.ownerId, tile.groupId) ? base * (ECONOMY.groupRentMultiplier - 1) : 0;
  const withStreak = round5((base + groupBonus) * tile.rentMultiplier);
  const streakBonus = withStreak - base - groupBonus;
  const inflation = inflationMultiplier(state.lap || 1);
  const total = round5(withStreak * inflation);
  const inflationBonus = total - withStreak;
  const challenge = {} as RentQuote['challenge'];
  for (const d of ['easy', 'medium', 'hard'] as const) {
    const saved = round5(total * ECONOMY.faceoffStake[d]);
    challenge[d] = { saved, ifWin: total - saved, ifLose: total + saved, ownerMissPays: saved };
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
      if (changed && s.phase === 'rolling') setRollDeadline(ctx);
      return changed;
    }
    case 'SET_HOST': {
      if (!getPlayer(s, action.playerId)) reject('Unknown player');
      if (s.hostId === action.playerId) return false;
      setHost(s, action.playerId);
      s.hostTerm = (s.hostTerm ?? 0) + 1;
      if (s.phaseDeadline !== null) s.phaseDeadline = Math.max(s.phaseDeadline, ctx.now + HANDOVER_GRACE_MS);
      return true;
    }
    case 'START': return start(ctx, senderId);
    case 'CUSTOMIZE': return customize(ctx, senderId, action.color, action.look);
    case 'TAUNT': {
      const p = getPlayer(s, senderId);
      if (!p) reject('Join the room first');
      const id = typeof action.taunt === 'string' ? action.taunt : '';
      if (!/^[a-z0-9_-]{1,16}$/.test(id)) reject('Unknown taunt');
      if (p!.taunt && ctx.now - p!.taunt.at < TIMING.tauntCooldownMs) reject('Slow down');
      p!.taunt = { id, seq: (p!.taunt?.seq ?? 0) + 1, at: ctx.now };
      return true;
    }
    case 'PROPOSE_TRADE': return proposeTrade(ctx, senderId, action.kind, action.toId, action.terms);
    case 'ACCEPT_TRADE': return acceptTrade(ctx, senderId);
    case 'REJECT_TRADE': return rejectTrade(ctx, senderId);
    case 'COUNTER_TRADE': return counterTrade(ctx, senderId, action.terms);
    case 'PLAN_TRADE': {
      requirePhase(s, 'rolling');
      requireCurrent(s, senderId);
      if (s.internal.tradesThisTurn >= ECONOMY.maxTradesPerTurn) reject('No more offers this turn');
      if (s.internal.tradePlans > s.internal.tradesThisTurn) return false;
      s.internal.tradePlans += 1;
      if (s.phaseDeadline !== null) s.phaseDeadline = Math.max(s.phaseDeadline, ctx.now + TIMING.tradeComposeMs);
      return true;
    }
    case 'CANCEL_TRADE': {
      requirePhase(s, 'trade');
      if (senderId !== s.trade!.fromId) reject('Only the proposer can withdraw');
      endTrade(ctx, false, `${getPlayer(s, senderId)?.name ?? 'Proposer'} withdrew the offer`);
      return true;
    }
    case 'CONTINUE': {
      // Skips the chance card intro, or ends the answer + fun fact reveal early.
      // Only the player whose turn it is can do it.
      if (s.phase !== 'chance' && s.phase !== 'reveal') reject(`Not allowed during ${s.phase}`);
      requireCurrent(s, senderId);
      if (s.phase === 'chance') askChance(ctx);
      else afterReveal(ctx);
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
      if (aq.openAt && ctx.now < aq.openAt) reject('Wait for the question');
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
    eliminated: false, isHost: false, connected: true, joinedAt: ctx.now, laps: 0,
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
    if (s.hostId === p.id) {
      setHost(s, s.players[0]?.id ?? null);
      s.hostTerm = (s.hostTerm ?? 0) + 1;
    }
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
  s.lap = 1;
  for (const p of s.players) p.laps = 0;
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
    ...p, position: 0, brainCells: ECONOMY.startingBrainCells, eliminated: false, laps: 0,
  }));
  fresh.hostId = s.hostId;
  fresh.hostTerm = s.hostTerm;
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
  s.trade = null;
  s.lastTradeResult = null;
  s.internal.tradesThisTurn = 0;
  s.internal.tradePlans = 0;
  setPhase(ctx, 'rolling', null);
  setRollDeadline(ctx);
}

/** Only a player who has dropped out of the room is ever rolled for. */
function setRollDeadline(ctx: Ctx) {
  const { s } = ctx;
  const connected = getPlayer(s, s.currentPlayerId)?.connected ?? true;
  s.phaseDeadline = connected ? null : ctx.now + DISCONNECTED_ROLL_MS;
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
    p.laps = (p.laps ?? 0) + 1;
    s.lap = Math.max(s.lap || 1, p.laps + 1);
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
    const openAt = ctx.now + TIMING.questionLeadMs;
    const deadline = openAt + TIMING.questionMs[tile.difficulty];
    s.activeQuestion = {
      question, context: { kind: 'gatekeeper', tileIndex: tile.index }, value: tile.price,
      answeringPlayerId: p.id, triedPlayerIds: [], deadline, revealed: null, openAt,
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
    aq.openAt = ctx.now + TIMING.questionLeadMs;
    aq.deadline = aq.openAt + TIMING.questionMs[aq.question.difficulty];
    setPhase(ctx, 'question', aq.deadline);
  }
}

function openBuzzer(ctx: Ctx, candidates: PlayerId[]) {
  const { s } = ctx;
  const aq = s.activeQuestion!;
  const eligible = candidates.filter((id) => !aq.triedPlayerIds.includes(id) && !getPlayer(s, id)?.eliminated);
  if (eligible.length === 0) return false;
  aq.answeringPlayerId = null;
  // Everyone else sees the question for the first time now: show it on every
  // screen at the same moment, and only then let anyone buzz.
  aq.openAt = ctx.now + TIMING.questionLeadMs;
  aq.deadline = aq.openAt + TIMING.buzzerWindowMs;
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
  if (aq.openAt && ctx.now < aq.openAt) reject('Wait for the question');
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
  // Record the miss but not the option, so nobody buzzing next sees what was picked.
  (aq.misses ??= []).push({ playerId, timedOut: choice < 0 });
  if (aq.context.kind === 'chance' && aq.context.allPlay) {
    // Buzzing in on ALL PLAY is a gamble: a miss costs half the reward.
    const p = getPlayer(s, playerId)!;
    const amount = Math.min(p.brainCells, Math.round((aq.context.reward * ECONOMY.chanceAllPlayPenalty) / 5) * 5);
    if (amount > 0) {
      p.brainCells -= amount;
      log(ctx, { type: 'chancePenalty', playerId, amount });
      if (p.brainCells <= 0) eliminate(ctx, playerId);
    }
  }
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
    factAt: ctx.now + TIMING.factDelayMs,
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
  tile.ownerCorrect = 0;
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
      t.ownerCorrect = 0;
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
  const openAt = ctx.now + TIMING.questionLeadMs;
  const deadline = openAt + TIMING.faceoffBuzzMs;
  s.faceoff = { challengerId: s.currentPlayerId!, ownerId: quote.ownerId, difficulty, tileIndex: tile.index, quote, winnerId: null };
  s.activeQuestion = {
    question, context: { kind: 'faceoff', tileIndex: tile.index }, value: quote.total,
    answeringPlayerId: null, triedPlayerIds: [], deadline, revealed: null, openAt,
  };
  // Both players race to buzz; whoever buzzes first answers.
  s.buzzerEligible = [s.currentPlayerId!, quote.ownerId];
  s.rentDeadline = null;
  setPhase(ctx, 'faceoff', deadline);
}

/**
 * Settles a face-off. `answererId` buzzed first and chose `choice` (-1 = ran
 * out of time); null means nobody buzzed. See ECONOMY.faceoffStake.
 */
function resolveFaceoff(ctx: Ctx, answererId: PlayerId | null, choice: number) {
  const { s } = ctx;
  const f = s.faceoff!;
  const aq = s.activeQuestion!;
  const correctIndex = correctIndexOf(aq.question);
  const correct = answererId !== null && choice === correctIndex;
  const stakes = f.quote.challenge[f.difficulty];
  const ownerAnswered = answererId === f.ownerId;
  const tile = s.tiles[f.tileIndex];
  const cName = getPlayer(s, f.challengerId)?.name ?? 'Challenger';
  const oName = getPlayer(s, f.ownerId)?.name ?? 'Owner';

  let rent: number;
  let refund = 0;
  let winnerId: PlayerId;
  let message: string;
  if (answererId === null) {
    rent = f.quote.total;
    winnerId = f.ownerId;
    message = `Nobody buzzed. ${cName} pays the usual ${rent}`;
  } else if (!ownerAnswered && correct) {
    rent = stakes.ifWin;
    winnerId = f.challengerId;
    message = rent === 0 ? `${cName} wins the face-off and pays nothing` : `${cName} wins the face-off and pays ${rent}`;
  } else if (!ownerAnswered) {
    rent = stakes.ifLose;
    winnerId = f.ownerId;
    message = `${cName} missed and pays ${rent}`;
  } else if (correct) {
    rent = stakes.ifLose;
    winnerId = f.ownerId;
    message = `${oName} defends the tile. ${cName} pays ${rent}`;
  } else {
    rent = 0;
    refund = stakes.ownerMissPays;
    winnerId = f.challengerId;
    message = `${oName} missed. ${cName} pays nothing and gets ${refund} from ${oName}`;
  }

  if (answererId !== null) log(ctx, { type: 'answer', playerId: answererId, correct });
  if (ownerAnswered && correct) {
    tile.ownerCorrect += 1;
    tile.streak = tile.ownerCorrect % ECONOMY.streakLength;
    if (tile.ownerCorrect % ECONOMY.streakLength === 0) {
      tile.rentMultiplier = Math.round(tile.rentMultiplier * (1 + ECONOMY.streakIncrease) * 1000) / 1000;
      tile.rentBumps += 1;
      log(ctx, { type: 'streakBonus', tileIndex: tile.index, multiplier: tile.rentMultiplier });
    }
  }
  const paid = rent > 0 ? transfer(ctx, f.challengerId, f.ownerId, rent) : 0;
  if (refund > 0 && !getPlayer(s, f.ownerId)!.eliminated && !getPlayer(s, f.challengerId)!.eliminated) {
    transfer(ctx, f.ownerId, f.challengerId, refund);
  }
  log(ctx, { type: 'faceoffResult', challengerId: f.challengerId, ownerId: f.ownerId, winnerId, difficulty: f.difficulty, paid, refund });
  const answers = answererId === null ? [] : [{ playerId: answererId, choice, correct }];
  showReveal(ctx, correctIndex, answers, winnerId, message, { kind: 'endTurn' });
  if (aq.revealed && answererId !== null) {
    aq.revealed = { correctIndex, chosenIndex: choice >= 0 ? choice : null, byPlayerId: answererId, correct };
  }
  if (s.phase === 'gameover') return;
}

/* ---------------------------- trading ---------------------------- */

function cleanTerms(t: TradeTerms): TradeTerms {
  const ints = (xs: unknown) => (Array.isArray(xs) ? [...new Set(xs.filter((x) => Number.isInteger(x)) as number[])] : []);
  const cash = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, Math.round(x)) : 0);
  return { giveTiles: ints(t?.giveTiles), giveCash: cash(t?.giveCash), wantTiles: ints(t?.wantTiles), wantCash: cash(t?.wantCash) };
}

/** Throws unless `fromId` can give, and `toId` (when known) can give, everything in the terms. */
function checkTerms(s: GameState, kind: Trade['kind'], fromId: PlayerId, toId: PlayerId | null, t: TradeTerms) {
  if (t.giveTiles.length + t.wantTiles.length === 0) reject('A trade needs at least one tile');
  if (t.giveCash > 0 && t.wantCash > 0) reject('Only one side should add cash');
  if (kind === 'sell' && (t.giveTiles.length === 0 || t.wantTiles.length > 0 || t.giveCash > 0)) {
    reject('A sale offers your tiles for cash');
  }
  for (const i of t.giveTiles) if (s.tiles[i]?.ownerId !== fromId) reject('You can only offer your own tiles');
  const from = getPlayer(s, fromId)!;
  if (t.giveCash >= from.brainCells && t.giveCash > 0) reject('Not enough brain cells for that offer');
  if (toId) {
    for (const i of t.wantTiles) if (s.tiles[i]?.ownerId !== toId) reject('You can only ask for their tiles');
  } else if (t.wantTiles.length > 0) {
    reject('Pick a player to ask for their tiles');
  }
}

function proposeTrade(ctx: Ctx, senderId: PlayerId | null, kind: Trade['kind'], toId: PlayerId | null, raw: TradeTerms): boolean {
  const { s } = ctx;
  requirePhase(s, 'rolling');
  requireCurrent(s, senderId);
  if (kind !== 'swap' && kind !== 'sell') reject('Unknown trade');
  if (s.internal.tradesThisTurn >= ECONOMY.maxTradesPerTurn) reject('No more offers this turn');
  if (toId !== null) {
    const to = getPlayer(s, toId);
    if (!to || to.eliminated || to.id === senderId) reject('Pick another player');
  } else if (kind === 'swap') {
    reject('Pick who to swap with');
  }
  const terms = cleanTerms(raw);
  checkTerms(s, kind, senderId!, toId, terms);
  s.internal.tradeSeq += 1;
  s.internal.tradesThisTurn += 1;
  const deadline = ctx.now + TIMING.tradeResponseMs;
  s.trade = {
    id: s.internal.tradeSeq, kind, fromId: senderId!, toId, terms, counters: 0, lastBy: senderId!,
    awaitingId: toId, declinedBy: [], deadline,
  };
  s.lastTradeResult = null;
  log(ctx, { type: 'tradeOffer', fromId: senderId!, toId, kind });
  setPhase(ctx, 'trade', deadline);
  return true;
}

function canRespond(s: GameState, t: Trade, id: PlayerId | null): boolean {
  if (!id) return false;
  if (t.awaitingId) return t.awaitingId === id;
  const p = getPlayer(s, id);
  return !!p && !p.eliminated && p.id !== t.fromId && !t.declinedBy.includes(id);
}

function acceptTrade(ctx: Ctx, senderId: PlayerId | null): boolean {
  const { s } = ctx;
  requirePhase(s, 'trade');
  const t = s.trade!;
  if (!canRespond(s, t, senderId)) reject('This offer is not waiting on you');
  const otherId = t.toId ?? senderId!;
  checkTerms(s, t.kind, t.fromId, otherId, t.terms);
  const other = getPlayer(s, otherId)!;
  if (t.terms.wantCash > 0 && t.terms.wantCash >= other.brainCells) reject('Not enough brain cells to accept');
  // Swap hands.
  for (const i of t.terms.giveTiles) moveTile(s, i, otherId);
  for (const i of t.terms.wantTiles) moveTile(s, i, t.fromId);
  const from = getPlayer(s, t.fromId)!;
  from.brainCells += t.terms.wantCash - t.terms.giveCash;
  other.brainCells += t.terms.giveCash - t.terms.wantCash;
  log(ctx, { type: 'trade', fromId: t.fromId, toId: otherId, terms: t.terms });
  endTrade(ctx, true, `${from.name} and ${other.name} made a deal`);
  return true;
}

/** Ownership changes hands; rent level is kept, the 3-correct counter restarts. */
function moveTile(s: GameState, index: number, to: PlayerId) {
  const tile = s.tiles[index];
  tile.ownerId = to;
  tile.ownerCorrect = 0;
  tile.streak = 0;
}

function rejectTrade(ctx: Ctx, senderId: PlayerId | null): boolean {
  const { s } = ctx;
  requirePhase(s, 'trade');
  const t = s.trade!;
  if (!canRespond(s, t, senderId)) reject('This offer is not waiting on you');
  const name = getPlayer(s, senderId)?.name ?? 'They';
  if (t.awaitingId) {
    endTrade(ctx, false, `${name} turned the offer down`);
    return true;
  }
  t.declinedBy.push(senderId!);
  const others = alivePlayers(s).filter((p) => p.id !== t.fromId);
  if (others.every((p) => t.declinedBy.includes(p.id))) endTrade(ctx, false, 'Nobody took the offer');
  return true;
}

function counterTrade(ctx: Ctx, senderId: PlayerId | null, raw: TradeTerms): boolean {
  const { s } = ctx;
  requirePhase(s, 'trade');
  const t = s.trade!;
  if (!t.toId || t.awaitingId !== senderId) reject('This offer is not waiting on you');
  if (t.counters >= ECONOMY.maxTradeCounters) reject('No more counter-offers: accept or decline');
  const terms = cleanTerms(raw);
  checkTerms(s, t.kind === 'sell' && terms.wantTiles.length > 0 ? 'swap' : t.kind, t.fromId, t.toId, terms);
  // The side paying cash must be able to afford it.
  const other = getPlayer(s, t.toId)!;
  if (terms.wantCash > 0 && terms.wantCash >= other.brainCells) reject(`${other.name} cannot afford that`);
  t.terms = terms;
  if (t.kind === 'sell' && terms.wantTiles.length > 0) t.kind = 'swap';
  t.counters += 1;
  t.lastBy = senderId!;
  t.awaitingId = senderId === t.fromId ? t.toId : t.fromId;
  t.deadline = ctx.now + TIMING.tradeResponseMs;
  ctx.s.phaseDeadline = t.deadline;
  return true;
}

function endTrade(ctx: Ctx, accepted: boolean, message: string) {
  const { s } = ctx;
  const t = s.trade!;
  s.lastTradeResult = { id: t.id, accepted, message };
  if (!accepted) log(ctx, { type: 'tradeEnded', fromId: t.fromId, reason: message });
  s.trade = null;
  setPhase(ctx, 'rolling', null);
  setRollDeadline(ctx);
}

/* ---------------------------- timers ---------------------------- */

function tick(ctx: Ctx): boolean {
  const { s } = ctx;
  if (s.phaseDeadline === null) return false;
  // Answers travel over the network: an answer sent as the timer hits zero on the
  // player's screen still counts if it reaches the host within this grace.
  const answering = (s.phase === 'question' || s.phase === 'faceoff') && !!s.activeQuestion?.answeringPlayerId;
  if (ctx.now < s.phaseDeadline + (answering ? TIMING.answerGraceMs : 0)) return false;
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
    case 'trade': {
      const t = s.trade!;
      const who = t.awaitingId ? getPlayer(s, t.awaitingId)?.name ?? 'They' : 'Nobody';
      endTrade(ctx, false, t.awaitingId ? `${who} did not answer in time` : 'Nobody took the offer');
      return true;
    }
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
        ? `${n(e.challengerId)} beat ${n(e.ownerId)} in a ${e.difficulty} face-off and paid ${e.paid}${e.refund ? `, getting ${e.refund} back` : ''}`
        : `${n(e.ownerId)} defended against ${n(e.challengerId)}, who paid ${e.paid}`,
      playerId: e.challengerId, tone: e.winnerId === e.challengerId ? 'gain' : 'loss',
    };
    case 'trade': {
      const parts = (ids: number[], cash: number) => [...ids.map(t), ...(cash ? [`${cash} brain cells`] : [])].join(' and ') || 'nothing';
      return {
        text: `${n(e.fromId)} traded ${parts(e.terms.giveTiles, e.terms.giveCash)} to ${n(e.toId)} for ${parts(e.terms.wantTiles, e.terms.wantCash)}`,
        playerId: e.fromId, tone: 'neutral',
      };
    }
    case 'tradeOffer': return {
      text: e.kind === 'sell' && !e.toId ? `${n(e.fromId)} put a tile up for sale` : `${n(e.fromId)} sent ${n(e.toId)} a ${e.kind === 'sell' ? 'sale' : 'trade'} offer`,
      playerId: e.fromId, tone: 'neutral',
    };
    case 'tradeEnded': return { text: e.reason, playerId: e.fromId, tone: 'neutral' };
    case 'streakBonus': return { text: `${t(e.tileIndex)} rent is up 10% after 3 correct defences`, tone: 'neutral' };
    case 'chanceWin': return { text: `${n(e.playerId)} won ${e.amount} from a chance card`, playerId: e.playerId, tone: 'gain' };
    case 'chancePenalty': return { text: `${n(e.playerId)} lost ${e.amount} on the chance card`, playerId: e.playerId, tone: 'loss' };
    case 'chanceMiss': return { text: e.playerId ? `${n(e.playerId)} missed the chance card` : 'Nobody claimed the chance card', playerId: e.playerId ?? undefined, tone: 'neutral' };
    case 'answer': return { text: `${n(e.playerId)} answered ${e.correct ? 'correctly' : 'wrong'}`, playerId: e.playerId, tone: e.correct ? 'gain' : 'loss' };
    case 'eliminated': return { text: `${n(e.playerId)} is braindead`, playerId: e.playerId, tone: 'loss' };
    case 'winner': return { text: `${n(e.playerId)} wins the game`, playerId: e.playerId, tone: 'gain' };
    case 'info': return { text: e.text, tone: 'neutral' };
  }
}
