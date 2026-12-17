import type { Difficulty, GameState, PlayerId } from '../shared/types';
import { correctIndexOf } from './questions';
import { createGame, getPlayer, reduce } from './reducer';
import { Rng } from './rng';

/**
 * Headless bot games used to balance the economy (see docs/ECONOMY.md).
 * Bots answer correctly with a fixed probability per difficulty and follow
 * simple money rules. Time is simulated, so a full game runs in milliseconds.
 */
export interface BotProfile {
  accuracy: Record<Difficulty, number>;
  buyReserve: number; // keep at least this much after buying
  challenge: 'never' | 'easy' | 'medium' | 'hard' | 'smart';
}

export const DEFAULT_BOT: BotProfile = {
  accuracy: { easy: 0.8, medium: 0.6, hard: 0.4 },
  buyReserve: 200,
  challenge: 'smart',
};

export interface SimResult {
  rounds: number;
  turns: number;
  finished: boolean;
  winnerId: PlayerId | null;
  questionsAsked: number;
}

export function simulateGame(
  players: number, seed: number, bots: BotProfile[] = [], maxRounds = 200, onState?: (s: GameState) => void,
): SimResult {
  const rng = new Rng(seed ^ 0x9e3779b9);
  let now = 1_000_000;
  let s: GameState = createGame('SIM', seed);
  const ids = Array.from({ length: players }, (_, i) => `p${i}`);
  const act = (a: Parameters<typeof reduce>[1], by: PlayerId | null) => {
    const r = reduce(s, a, by, now);
    if (r.error) throw new Error(`${a.type} by ${by}: ${r.error} (phase ${s.phase})`);
    s = r.state;
    onState?.(s);
  };
  ids.forEach((id) => act({ type: 'JOIN', name: id }, id));
  act({ type: 'START' }, ids[0]);
  const bot = (id: PlayerId) => bots[ids.indexOf(id)] ?? DEFAULT_BOT;
  const guess = (id: PlayerId, d: Difficulty) => {
    const q = s.activeQuestion!.question;
    const correct = correctIndexOf(q);
    if (rng.next() < bot(id).accuracy[d]) return correct;
    const wrong = [0, 1, 2, 3].filter((i) => i !== correct && !q.struckOptions.includes(i));
    return wrong.length ? wrong[rng.int(wrong.length)] : correct;
  };

  let turns = 0;
  let questionsAsked = 0;
  let lastQ = '';
  let guard = 0;
  while (s.phase !== 'gameover' && s.round <= maxRounds && guard++ < 200000) {
    const cur = s.currentPlayerId!;
    if (s.activeQuestion && s.activeQuestion.question.id + s.version !== lastQ && s.phase === 'question') {
      questionsAsked++;
      lastQ = s.activeQuestion.question.id + s.version;
    }
    switch (s.phase) {
      case 'rolling': turns++; act({ type: 'ROLL' }, cur); break;
      case 'question': {
        const id = s.activeQuestion!.answeringPlayerId!;
        act({ type: 'ANSWER', choice: guess(id, s.activeQuestion!.question.difficulty) }, id);
        break;
      }
      case 'buzzer': {
        const elig = s.buzzerEligible;
        // Each eligible bot buzzes with 70% chance; first in random order wins.
        const buzzers = rng.shuffle(elig).filter(() => rng.next() < 0.7);
        if (buzzers.length) act({ type: 'BUZZ' }, buzzers[0]);
        else { now = s.phaseDeadline!; act({ type: 'TICK' }, null); }
        break;
      }
      case 'buy': {
        const pb = s.pendingBuy!;
        const p = getPlayer(s, pb.playerId)!;
        if (pb.canAfford && p.brainCells - pb.price >= bot(p.id).buyReserve) act({ type: 'BUY' }, p.id);
        else act({ type: 'PASS' }, p.id);
        break;
      }
      case 'rent': {
        const policy = bot(cur).challenge;
        const acc = bot(cur).accuracy;
        const q = s.rentQuote!;
        let pick: Difficulty | null = null;
        if (policy === 'smart') {
          // Pick the difficulty with the best expected payment, assuming the owner is equally skilled
          // and each side wins the buzz half the time: P(win) = 0.5 * acc + 0.5 * (1 - acc) = 0.5.
          let best = q.total;
          for (const d of ['easy', 'medium', 'hard'] as const) {
            const pWin = 0.5 * acc[d] + 0.5 * (1 - acc[d]);
            const exp = pWin * q.challenge[d].ifWin + (1 - pWin) * q.challenge[d].ifLose;
            if (exp < best) { best = exp; pick = d; }
          }
        } else if (policy !== 'never') pick = policy;
        if (pick) act({ type: 'CHALLENGE', difficulty: pick }, cur);
        else act({ type: 'PAY_RENT' }, cur);
        break;
      }
      case 'faceoff': {
        const f = s.faceoff!;
        const aq = s.activeQuestion!;
        if (aq.answeringPlayerId) {
          act({ type: 'ANSWER', choice: guess(aq.answeringPlayerId, f.difficulty) }, aq.answeringPlayerId);
        } else {
          // Each side buzzes 85% of the time; random order decides who is faster.
          const buzzers = rng.shuffle([f.challengerId, f.ownerId]).filter(() => rng.next() < 0.85);
          if (buzzers.length) act({ type: 'BUZZ' }, buzzers[0]);
          else { now = s.phaseDeadline!; act({ type: 'TICK' }, null); }
        }
        break;
      }
      default: {
        now = Math.max(now, s.phaseDeadline ?? now);
        act({ type: 'TICK' }, null);
      }
    }
  }
  return { rounds: s.round, turns, finished: s.phase === 'gameover', winnerId: s.winnerId, questionsAsked };
}
