import type * as Ui from '../ui/contract';
import type { GameState } from '../shared/types';
import { useGame } from './useGame';
import { ECONOMY } from '../engine/config';
import { funFactOf } from '../engine/questions';
import { inflationMultiplier } from '../engine/reducer';
import { useMemo } from 'react';

/**
 * Maps the engine's GameState onto the shape the UI renders (src/ui/contract.ts).
 * The engine has a dedicated 'reveal' phase and keeps the chance question in
 * activeQuestion from the start; the UI instead shows a reveal on the card of
 * the phase it belongs to and expects no question during the chance intro.
 */
export function toUiState(s: GameState, clockOffset = 0): Ui.GameState {
  // Deadlines are on the host's clock. Shift them onto this device's clock so
  // every screen counts down to the same moment (UI timers use Date.now()).
  const local = (t: number) => t - clockOffset;
  const aq = s.activeQuestion;
  const ctx = aq?.context.kind;

  let phase: Ui.Phase;
  if (s.phase === 'reveal') phase = ctx === 'faceoff' ? 'faceoff' : ctx === 'chance' ? 'chance' : 'question';
  else if (ctx === 'chance' && (s.phase === 'question' || s.phase === 'buzzer')) phase = 'chance';
  else phase = s.phase;

  const hideQuestion = s.phase === 'chance'; // chance intro: card face down until CONTINUE or timeout
  const activeQuestion: Ui.Question | null = aq && !hideQuestion ? {
    id: aq.question.id,
    prompt: aq.question.prompt,
    options: aq.question.options,
    difficulty: aq.question.difficulty,
    value: aq.value,
    topic: aq.question.topic,
    deadline: local(aq.deadline),
    answeringPlayerId: aq.answeringPlayerId,
    struck: [],
    misses: aq.misses ?? [],
    revealed: aq.revealed ? { ...aq.revealed, factAt: aq.revealed.factAt !== undefined ? local(aq.revealed.factAt) : undefined } : null,
    openAt: aq.openAt !== undefined ? local(aq.openAt) : undefined,
    fact: aq.revealed ? funFactOf(aq.question.id) ?? undefined : undefined,
  } : null;

  const rq = s.rentQuote;
  return {
    id: s.id,
    phase,
    players: s.players.map((p) => ({
      id: p.id, name: p.name, color: p.color as Ui.PlayerColor, look: p.look, position: p.position,
      brainCells: p.brainCells, eliminated: p.eliminated, isHost: p.isHost,
      taunt: p.taunt ? { id: p.taunt.id, seq: p.taunt.seq } : null,
    })),
    currentPlayerId: s.currentPlayerId,
    tiles: s.tiles.map((t) => ({
      index: t.index, kind: t.kind, name: t.name, groupId: t.groupId ?? undefined,
      price: t.price || undefined, baseRent: t.baseRent || undefined, rent: t.rent || t.baseRent || undefined,
      ownerId: t.ownerId, streak: t.streak, rentBumps: t.rentBumps,
    })),
    groups: s.groups.map((g) => ({ id: g.id, name: g.name, color: g.color })),
    dice: s.dice,
    rollId: s.rollId,
    lastMove: s.lastMove ? { playerId: s.lastMove.playerId, path: s.lastMove.path, id: s.lastMove.id } : null,
    activeQuestion,
    buzzerEligible: s.buzzerEligible,
    rentQuote: rq ? {
      base: rq.base,
      groupBonus: rq.groupBonus > 0,
      streakBumps: s.tiles[rq.tileIndex].rentBumps,
      total: rq.total,
      challenge: rq.challenge,
    } : null,
    faceoff: s.faceoff ? {
      challengerId: s.faceoff.challengerId, ownerId: s.faceoff.ownerId,
      difficulty: s.faceoff.difficulty, winnerId: s.faceoff.winnerId,
    } : null,
    chance: s.chance,
    trade: s.trade ? { ...s.trade, deadline: local(s.trade.deadline), maxCounters: ECONOMY.maxTradeCounters } : null,
    lastTradeResult: s.lastTradeResult,
    rollDeadline: s.phase === 'rolling' && s.phaseDeadline !== null ? local(s.phaseDeadline) : null,
    round: s.lap || 1,
    feverFromRound: ECONOMY.inflationAfterLap + 1,
    rentMultiplier: inflationMultiplier(s.lap || 1),
    tradesLeft: Math.max(0, ECONOMY.maxTradesPerTurn - s.internal.tradesThisTurn),
    winnerId: s.winnerId,
    log: s.log.map((l) => ({ id: l.id, at: l.at, text: l.text, playerId: l.playerId, tone: l.tone })),
  };
}

/** useGame() in the UI's GameApi shape. src/ui/game.ts re-exports this. */
export function useUiGame(): Ui.GameApi {
  const api = useGame();
  const uiState = useMemo(() => (api.state ? toUiState(api.state, api.clockOffset) : null), [api.state, api.clockOffset]);
  return {
    state: uiState,
    myId: api.myId,
    isHost: api.isHost,
    room: { ...api.room, hint: api.room.status === 'connecting' ? api.notice ?? undefined : undefined },
    localIds: api.localIds,
    notice: api.notice,
    updateAvailable: api.updateAvailable,
    dispatch: api.dispatch as (a: Ui.Action) => void,
    createRoom: api.createRoom,
    joinRoom: api.joinRoom,
    startGame: api.startGame,
    leave: api.leave,
    addLocalPlayer: api.addLocalPlayer,
  };
}
