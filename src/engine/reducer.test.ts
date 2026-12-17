import { describe, expect, it } from 'vitest';
import type { AnyAction, GameState } from '../shared/types';
import { ALL_QUESTIONS, TILE_TOPIC_NAMES } from '../data/questions';
import { ECONOMY, TIMING } from './config';
import { correctIndexOf } from './questions';
import { createGame, getRentQuote, inflationMultiplier, reduce } from './reducer';
import { simulateGame } from './simulate';

let now = 1_000_000;

function run(s: GameState, a: AnyAction, by: string | null): GameState {
  const r = reduce(s, a, by, now);
  if (r.error) throw new Error(r.error);
  return r.state;
}
function tick(s: GameState): GameState {
  now = Math.max(now, (s.phaseDeadline ?? now) + 1);
  return run(s, { type: 'TICK' }, null);
}
function game(players = 3): GameState {
  let s = createGame('TEST', 42);
  for (let i = 0; i < players; i++) s = run(s, { type: 'JOIN', name: `P${i}` }, `p${i}`);
  return run(s, { type: 'START' }, 'p0');
}
/** Puts the current player on a tile as if they just finished moving there. */
function landOn(s: GameState, index: number): GameState {
  const c = structuredClone(s);
  c.players.find((p) => p.id === c.currentPlayerId)!.position = index;
  c.phase = 'moving';
  c.phaseDeadline = now;
  c.internal.next = { kind: 'land' };
  return tick(c);
}
function own(s: GameState, owner: string, ...tiles: number[]): GameState {
  const c = structuredClone(s);
  for (const i of tiles) c.tiles[i].ownerId = owner;
  return c;
}
const right = (s: GameState) => correctIndexOf(s.activeQuestion!.question);
const wrong = (s: GameState) => (right(s) + 1) % 4;
const cash = (s: GameState, id: string) => s.players.find((p) => p.id === id)!.brainCells;

describe('question bank', () => {
  it('has 6 questions per difficulty for every tile topic', () => {
    for (const topic of TILE_TOPIC_NAMES) {
      for (const d of ['easy', 'medium', 'hard'] as const) {
        expect(ALL_QUESTIONS.filter((q) => q.topic === topic && q.difficulty === d).length, `${topic} ${d}`).toBe(6);
      }
    }
  });
  it('has unique ids and four distinct options per question', () => {
    expect(new Set(ALL_QUESTIONS.map((q) => q.id)).size).toBe(ALL_QUESTIONS.length);
    for (const q of ALL_QUESTIONS) expect(new Set([q.answer, ...q.wrong]).size, q.id).toBe(4);
  });
});

describe('lobby', () => {
  it('assigns colours, makes the first player host and caps at four', () => {
    let s = createGame('X', 1);
    for (let i = 0; i < 4; i++) s = run(s, { type: 'JOIN', name: `P${i}` }, `p${i}`);
    expect(s.hostId).toBe('p0');
    expect(new Set(s.players.map((p) => p.color)).size).toBe(4);
    expect(reduce(s, { type: 'JOIN', name: 'late' }, 'p4', now).error).toBe('Room is full');
  });
  it('only the host can start, with two or more players', () => {
    let s = createGame('X', 1);
    s = run(s, { type: 'JOIN', name: 'A' }, 'a');
    expect(reduce(s, { type: 'START' }, 'a', now).error).toMatch(/at least/);
    s = run(s, { type: 'JOIN', name: 'B' }, 'b');
    expect(reduce(s, { type: 'START' }, 'b', now).error).toMatch(/host/);
    s = run(s, { type: 'START' }, 'a');
    expect(s.phase).toBe('rolling');
    expect(s.players.every((p) => p.brainCells === 2000)).toBe(true);
  });
});

describe('names', () => {
  it('tags duplicate names so players can tell them apart', () => {
    let s = createGame('X', 1);
    s = run(s, { type: 'JOIN', name: 'Krishna' }, 'a');
    s = run(s, { type: 'JOIN', name: 'krishna' }, 'b');
    s = run(s, { type: 'JOIN', name: 'Krishna' }, 'c');
    expect(s.players.map((p) => p.name)).toEqual(['Krishna', 'krishna (2)', 'Krishna (3)']);
    s = run(s, { type: 'JOIN', name: 'Krishna' }, 'a'); // rejoin keeps own name
    expect(s.players[0].name).toBe('Krishna');
  });
});

describe('cosmetics', () => {
  it('lets players pick a unique colour and merge cosmetics in the lobby', () => {
    let s = createGame('X', 1);
    s = run(s, { type: 'JOIN', name: 'A' }, 'a');
    s = run(s, { type: 'JOIN', name: 'B' }, 'b');
    s = run(s, { type: 'CUSTOMIZE', color: 'mint', look: { hat: 'crown', pattern: 'stripes' } }, 'a');
    expect(s.players[0].color).toBe('mint');
    expect(reduce(s, { type: 'CUSTOMIZE', color: 'mint' }, 'b', now).error).toBe('Colour taken');
    s = run(s, { type: 'CUSTOMIZE', look: { hat: '' } }, 'a');
    expect(s.players[0].look).toEqual({ pattern: 'stripes' });
    s = run(s, { type: 'START' }, 'a');
    expect(reduce(s, { type: 'CUSTOMIZE', color: 'rose' }, 'a', now).error).toBeTruthy();
  });
});

describe('movement', () => {
  it('rolls, records a hop path and pays the Start bonus when crossing it', () => {
    let s = game();
    const c = structuredClone(s);
    c.players[0].position = 19;
    s = run(c, { type: 'ROLL' }, 'p0');
    expect(s.phase).toBe('moving');
    expect(s.lastMove!.path[0]).toBe(0);
    expect(s.lastMove!.passedStart).toBe(true);
    expect(cash(s, 'p0')).toBe(2000 + ECONOMY.passStartBonus);
    expect(s.phaseDeadline).toBe(now + TIMING.diceRollMs + s.lastMove!.roll * TIMING.hopMs + TIMING.landingZoomMs);
  });
  it('rejects rolls out of turn', () => {
    const s = game();
    expect(reduce(s, { type: 'ROLL' }, 'p1', now).error).toBe('Not your turn');
  });
});

describe('buying via gatekeeper trivia', () => {
  it('a correct answer lets the lander buy', () => {
    let s = landOn(game(), 9);
    expect(s.phase).toBe('question');
    expect(s.activeQuestion!.question.difficulty).toBe('medium');
    s = run(s, { type: 'ANSWER', choice: right(s) }, 'p0');
    expect(s.phase).toBe('reveal');
    expect(s.activeQuestion!.revealed!.correct).toBe(true);
    s = tick(s);
    expect(s.phase).toBe('buy');
    s = run(s, { type: 'BUY' }, 'p0');
    expect(s.tiles[9].ownerId).toBe('p0');
    expect(cash(s, 'p0')).toBe(2000 - 220);
    expect(s.currentPlayerId).toBe('p1');
  });
  it('a wrong answer opens the buzzer to others, with the wrong option struck', () => {
    let s = landOn(game(), 1);
    const bad = wrong(s);
    s = run(s, { type: 'ANSWER', choice: bad }, 'p0');
    expect(s.phase).toBe('buzzer');
    expect(s.buzzerEligible.sort()).toEqual(['p1', 'p2']);
    expect(s.activeQuestion!.question.struckOptions).toEqual([bad]);
    expect(reduce(s, { type: 'BUZZ' }, 'p0', now).error).toBeTruthy();
    s = run(s, { type: 'BUZZ' }, 'p2');
    expect(s.activeQuestion!.answeringPlayerId).toBe('p2');
    s = run(s, { type: 'ANSWER', choice: right(s) }, 'p2');
    s = tick(s);
    expect(s.pendingBuy!.playerId).toBe('p2');
    s = run(s, { type: 'BUY' }, 'p2');
    expect(s.tiles[1].ownerId).toBe('p2');
  });
  it('the tile stays unclaimed when nobody buzzes', () => {
    let s = landOn(game(), 1);
    s = run(s, { type: 'ANSWER', choice: wrong(s) }, 'p0');
    s = tick(s); // buzzer expires
    expect(s.phase).toBe('reveal');
    s = tick(s);
    expect(s.tiles[1].ownerId).toBeNull();
    expect(s.currentPlayerId).toBe('p1');
  });
  it('cannot buy without enough brain cells left over', () => {
    let s = game();
    s.players[0].brainCells = 360;
    s = landOn(s, 19);
    s = run(s, { type: 'ANSWER', choice: right(s) }, 'p0');
    s = tick(s);
    expect(s.pendingBuy!.canAfford).toBe(false);
    expect(reduce(s, { type: 'BUY' }, 'p0', now).error).toBeTruthy();
  });
});

describe('rent and face-offs', () => {
  it('pays base rent, doubled for a full group', () => {
    let s = own(game(), 'p1', 7);
    s = landOn(s, 7);
    expect(s.phase).toBe('rent');
    const base = s.tiles[7].baseRent;
    expect(s.rentQuote!.total).toBe(base);
    s = run(s, { type: 'PAY_RENT' }, 'p0');
    expect(cash(s, 'p0')).toBe(2000 - base);
    expect(cash(s, 'p1')).toBe(2000 + base);

    const g = own(game(), 'p1', 7, 8);
    expect(getRentQuote(g, 7)!.total).toBe(base * 2);
  });
  it('a hard face-off win means no rent', () => {
    let s = landOn(own(game(), 'p1', 12), 12);
    s = run(s, { type: 'CHALLENGE', difficulty: 'hard' }, 'p0');
    expect(s.phase).toBe('faceoff');
    expect(s.buzzerEligible.sort()).toEqual(['p0', 'p1']);
    s = run(s, { type: 'BUZZ' }, 'p0');
    expect(s.phase).toBe('faceoff');
    expect(reduce(s, { type: 'ANSWER', choice: 0 }, 'p1', now).error).toBeTruthy();
    s = run(s, { type: 'ANSWER', choice: right(s) }, 'p0');
    expect(s.faceoff!.winnerId).toBe('p0');
    expect(cash(s, 'p0')).toBe(2000);
  });
  it('an easy face-off win cuts rent to two thirds, a wrong answer on hard costs 1.75x', () => {
    const base = game().tiles[12].baseRent;
    let s = landOn(own(game(), 'p1', 12), 12);
    s = run(s, { type: 'CHALLENGE', difficulty: 'easy' }, 'p0');
    s = run(s, { type: 'BUZZ' }, 'p1');
    s = run(s, { type: 'ANSWER', choice: wrong(s) }, 'p1'); // owner buzzed and missed: challenger wins
    expect(s.faceoff!.winnerId).toBe('p0');
    expect(cash(s, 'p0')).toBe(2000 - Math.round((base * 2) / 3 / 5) * 5);

    let t = landOn(own(game(), 'p1', 12), 12);
    t = run(t, { type: 'CHALLENGE', difficulty: 'hard' }, 'p0');
    t = run(t, { type: 'BUZZ' }, 'p0');
    t = run(t, { type: 'ANSWER', choice: wrong(t) }, 'p0');
    expect(t.faceoff!.winnerId).toBe('p1');
    expect(cash(t, 'p0')).toBe(2000 - Math.round((base * 1.75) / 5) * 5);
  });
  it('the owner holds the tile when nobody buzzes', () => {
    let s = landOn(own(game(), 'p1', 12), 12);
    s = run(s, { type: 'CHALLENGE', difficulty: 'medium' }, 'p0');
    s = tick(s);
    expect(s.faceoff!.winnerId).toBe('p1');
    expect(s.tiles[12].streak).toBe(0);
  });
  it('three owner wins in a row raise that tile\'s rent by 10%', () => {
    let s = own(game(), 'p1', 15);
    const base = s.tiles[15].baseRent;
    for (let i = 0; i < 3; i++) {
      s.currentPlayerId = 'p0';
      s = landOn(s, 15);
      s = run(s, { type: 'CHALLENGE', difficulty: 'easy' }, 'p0');
      s = run(s, { type: 'BUZZ' }, 'p1');
      s = run(s, { type: 'ANSWER', choice: right(s) }, 'p1');
      s = tick(s);
    }
    expect(s.tiles[15].rentBumps).toBe(1);
    expect(getRentQuote(s, 15)!.total).toBe(Math.round((base * 1.1) / 5) * 5);
  });
  it('times out to paying rent', () => {
    let s = landOn(own(game(), 'p1', 4), 4);
    s = tick(s);
    expect(cash(s, 'p1')).toBe(2000 + s.tiles[4].baseRent);
  });
});

describe('chance', () => {
  it('pays the reward for a correct answer, or opens to everyone on an ALL PLAY card', () => {
    for (let seed = 1; seed < 40; seed++) {
      let s = createGame('C', seed);
      for (let i = 0; i < 3; i++) s = run(s, { type: 'JOIN', name: `P${i}` }, `p${i}`);
      s = run(s, { type: 'START' }, 'p0');
      s = landOn(s, 3);
      expect(s.phase).toBe('chance');
      const card = s.chance!;
      s = run(s, { type: 'CONTINUE' }, 'p0');
      if (card.allPlay) {
        expect(s.phase).toBe('buzzer');
        expect(s.buzzerEligible).toHaveLength(3);
        s = run(s, { type: 'BUZZ' }, 'p1');
        s = run(s, { type: 'ANSWER', choice: right(s) }, 'p1');
        expect(cash(s, 'p1')).toBe(2000 + card.reward);
      } else {
        expect(s.activeQuestion!.answeringPlayerId).toBe('p0');
        s = run(s, { type: 'ANSWER', choice: right(s) }, 'p0');
        expect(cash(s, 'p0')).toBe(2000 + card.reward);
      }
    }
  });
});

describe('elimination and winning', () => {
  it('a player who hits 0 is braindead, loses their tiles, and the last one standing wins', () => {
    let s = own(game(2), 'p1', 19);
    s = own(s, 'p0', 1, 2);
    s.players[0].brainCells = 50;
    s = landOn(s, 19);
    s = run(s, { type: 'PAY_RENT' }, 'p0');
    expect(s.players[0].eliminated).toBe(true);
    expect(s.tiles[1].ownerId).toBeNull();
    expect(s.phase).toBe('gameover');
    expect(s.winnerId).toBe('p1');
    expect(cash(s, 'p1')).toBe(2050);
  });
});

describe('economy', () => {
  it('Brain Fever starts at the configured round', () => {
    expect(inflationMultiplier(ECONOMY.inflationStartRound - 1)).toBe(1);
    expect(inflationMultiplier(ECONOMY.inflationStartRound)).toBeCloseTo(1 + ECONOMY.inflationPerRound);
  });
  it('bot games always finish in a reasonable number of rounds', () => {
    for (const n of [2, 4]) {
      for (let seed = 1; seed <= 8; seed++) {
        const r = simulateGame(n, seed, [], 80);
        expect(r.finished).toBe(true);
        expect(r.rounds).toBeLessThan(60);
      }
    }
  });
});
