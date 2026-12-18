import { describe, expect, it } from 'vitest';
import type { AnyAction, GameState } from '../shared/types';
import { ECONOMY, TIMING } from './config';
import { correctIndexOf } from './questions';
import { createGame, getRentQuote, inflationMultiplier, reduce } from './reducer';
import { simulateGame } from './simulate';

let now = 1_000_000;
const S = ECONOMY.startingBrainCells;

function run(s: GameState, a: AnyAction, by: string | null): GameState {
  // players act once the question has opened (see 'every question opens at once')
  const openAt = s.activeQuestion?.openAt;
  if ((a.type === 'BUZZ' || a.type === 'ANSWER') && openAt && now < openAt) now = openAt;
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

// Bank-wide checks (counts, duplicates, packs) live in src/data/questions.test.ts.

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
    expect(s.players.every((p) => p.brainCells === S)).toBe(true);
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
    expect(cash(s, 'p0')).toBe(S + ECONOMY.passStartBonus);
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
    expect(cash(s, 'p0')).toBe(S - 220);
    expect(s.currentPlayerId).toBe('p1');
  });
  it('a wrong answer opens the buzzer to others without revealing the pick, with 15 s to read and 3 s to answer', () => {
    let s = landOn(game(), 1);
    const bad = wrong(s);
    s = run(s, { type: 'ANSWER', choice: bad }, 'p0');
    expect(s.phase).toBe('buzzer');
    expect(s.buzzerEligible.sort()).toEqual(['p1', 'p2']);
    expect(s.activeQuestion!.question.struckOptions).toEqual([]);
    expect(s.activeQuestion!.misses).toEqual([{ playerId: 'p0', timedOut: false }]);
    expect(JSON.stringify(s.activeQuestion)).not.toContain(`"chosenIndex":${bad}`);
    expect(s.phaseDeadline).toBe(now + TIMING.questionLeadMs + 15000);
    expect(reduce(s, { type: 'BUZZ' }, 'p0', s.activeQuestion!.openAt!).error).toBeTruthy();
    s = run(s, { type: 'BUZZ' }, 'p2');
    expect(s.activeQuestion!.answeringPlayerId).toBe('p2');
    expect(s.phaseDeadline).toBe(now + 3000);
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
    expect(cash(s, 'p0')).toBe(S - base);
    expect(cash(s, 'p1')).toBe(S + base);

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
    expect(cash(s, 'p0')).toBe(S);
  });
  it('stakes: 25/50/100% of rent saved on a win, added on a loss', () => {
    for (const [d, share] of [['easy', 0.25], ['medium', 0.5], ['hard', 1]] as const) {
      const base = game().tiles[12].baseRent;
      const saved = Math.round((base * share) / 5) * 5;
      let w = landOn(own(game(), 'p1', 12), 12);
      w = run(w, { type: 'CHALLENGE', difficulty: d }, 'p0');
      w = run(w, { type: 'BUZZ' }, 'p0');
      w = run(w, { type: 'ANSWER', choice: right(w) }, 'p0');
      expect(cash(w, 'p0'), `${d} win`).toBe(S - (base - saved));

      let l = landOn(own(game(), 'p1', 12), 12);
      l = run(l, { type: 'CHALLENGE', difficulty: d }, 'p0');
      l = run(l, { type: 'BUZZ' }, 'p1');
      l = run(l, { type: 'ANSWER', choice: right(l) }, 'p1'); // owner buzzes and is right
      expect(cash(l, 'p0'), `${d} owner right`).toBe(S - (base + saved));
    }
  });
  it('an owner who buzzes and misses pays the lander what they would have saved', () => {
    const base = game().tiles[12].baseRent;
    let s = landOn(own(game(), 'p1', 12), 12);
    s = run(s, { type: 'CHALLENGE', difficulty: 'hard' }, 'p0');
    s = run(s, { type: 'BUZZ' }, 'p1');
    s = run(s, { type: 'ANSWER', choice: wrong(s) }, 'p1');
    expect(s.faceoff!.winnerId).toBe('p0');
    expect(cash(s, 'p0')).toBe(S + base); // hard: pays nothing and gets the full rent
    expect(cash(s, 'p1')).toBe(S - base);

    let e = landOn(own(game(), 'p1', 12), 12);
    e = run(e, { type: 'CHALLENGE', difficulty: 'easy' }, 'p0');
    e = run(e, { type: 'BUZZ' }, 'p1');
    e = run(e, { type: 'ANSWER', choice: wrong(e) }, 'p1');
    const saved = Math.round((base * 0.25) / 5) * 5;
    expect(cash(e, 'p0')).toBe(S + saved); // easy: pays nothing, gets the 25% saving
    expect(cash(e, 'p1')).toBe(S - saved);
  });
  it('nobody buzzing means the usual rent', () => {
    const base = game().tiles[12].baseRent;
    let s = landOn(own(game(), 'p1', 12), 12);
    s = run(s, { type: 'CHALLENGE', difficulty: 'medium' }, 'p0');
    s = tick(s);
    expect(cash(s, 'p0')).toBe(S - base);
    expect(s.tiles[12].ownerCorrect).toBe(0);
  });
  it('every 3 correct owner answers on a tile, not necessarily in a row, add 10% rent', () => {
    let s = own(game(), 'p1', 15);
    const base = s.tiles[15].baseRent;
    const round = (s0: GameState, ownerRight: boolean) => {
      let x = structuredClone(s0);
      x.currentPlayerId = 'p0';
      x = landOn(x, 15);
      x = run(x, { type: 'CHALLENGE', difficulty: 'easy' }, 'p0');
      if (ownerRight) {
        x = run(x, { type: 'BUZZ' }, 'p1');
        x = run(x, { type: 'ANSWER', choice: right(x) }, 'p1');
      } else {
        x = run(x, { type: 'BUZZ' }, 'p0');
        x = run(x, { type: 'ANSWER', choice: right(x) }, 'p0');
      }
      x.players.forEach((p) => (p.brainCells = S));
      return tick(x);
    };
    s = round(s, true);
    s = round(s, false); // a challenger win in between does not reset the count
    s = round(s, true);
    expect(s.tiles[15].rentBumps).toBe(0);
    expect(s.tiles[15].streak).toBe(2);
    s = round(s, true);
    expect(s.tiles[15].rentBumps).toBe(1);
    expect(getRentQuote(s, 15)!.total).toBe(Math.round((base * 1.1) / 5) * 5);
  });
  it('times out to paying rent', () => {
    let s = landOn(own(game(), 'p1', 4), 4);
    s = tick(s);
    expect(cash(s, 'p1')).toBe(S + s.tiles[4].baseRent);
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
        expect(cash(s, 'p1')).toBe(S + card.reward);
      } else {
        expect(s.activeQuestion!.answeringPlayerId).toBe('p0');
        s = run(s, { type: 'ANSWER', choice: right(s) }, 'p0');
        expect(cash(s, 'p0')).toBe(S + card.reward);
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
    expect(cash(s, 'p1')).toBe(S + 50);
  });
});

describe('economy', () => {
  it('Brain Fever starts once the leader has finished the configured laps', () => {
    const after = ECONOMY.inflationAfterLap;
    expect(inflationMultiplier(after)).toBe(1); // leader still on lap 8
    expect(inflationMultiplier(after + 1)).toBeCloseTo(1 + ECONOMY.inflationPerLap);
    expect(inflationMultiplier(after + 2)).toBeCloseTo((1 + ECONOMY.inflationPerLap) ** 2);
  });
  it('crossing Start counts laps and moves the leader lap', () => {
    let s = game(2);
    s.players[0].position = 19;
    s = run(s, { type: 'ROLL' }, 'p0');
    expect(s.players[0].laps).toBe(1);
    expect(s.lap).toBe(2);
  });
  it('bot games always finish in a reasonable number of rounds', () => {
    for (const n of [2, 4]) {
      for (let seed = 1; seed <= 8; seed++) {
        const r = simulateGame(n, seed, [], 400);
        expect(r.finished).toBe(true);
        expect(r.rounds).toBeLessThan(300);
      }
    }
  });
});

describe('trading', () => {
  const T = (giveTiles: number[], giveCash: number, wantTiles: number[], wantCash: number) => ({ giveTiles, giveCash, wantTiles, wantCash });

  it('swaps tiles and cash after counters, keeping rent level but resetting the counter', () => {
    let s = own(own(game(), 'p0', 1, 7), 'p1', 2, 8);
    s.tiles[2].rentBumps = 1; s.tiles[2].rentMultiplier = 1.1; s.tiles[2].ownerCorrect = 2; s.tiles[2].streak = 2;
    s = run(s, { type: 'PROPOSE_TRADE', kind: 'swap', toId: 'p1', terms: T([7], 0, [2], 0) }, 'p0');
    expect(s.phase).toBe('trade');
    expect(s.trade!.awaitingId).toBe('p1');
    expect(reduce(s, { type: 'ACCEPT_TRADE' }, 'p2', now).error).toBeTruthy();
    s = run(s, { type: 'COUNTER_TRADE', terms: T([7], 100, [2], 0) }, 'p1'); // p1 wants 100 on top
    expect(s.trade!.awaitingId).toBe('p0');
    s = run(s, { type: 'COUNTER_TRADE', terms: T([7], 50, [2], 0) }, 'p0');
    expect(reduce(s, { type: 'COUNTER_TRADE', terms: T([7], 60, [2], 0) }, 'p1', now).error).toMatch(/No more counter/);
    s = run(s, { type: 'ACCEPT_TRADE' }, 'p1');
    expect(s.phase).toBe('rolling');
    expect(s.tiles[2].ownerId).toBe('p0');
    expect(s.tiles[7].ownerId).toBe('p1');
    expect(s.tiles[2].rentBumps).toBe(1);
    expect(s.tiles[2].ownerCorrect).toBe(0);
    expect(cash(s, 'p0')).toBe(S - 50);
    expect(cash(s, 'p1')).toBe(S + 50);
    expect(s.lastTradeResult!.accepted).toBe(true);
    // Group rent follows ownership: p0 now owns 1 and 2 (Food group).
    expect(getRentQuote(s, 1)!.groupBonus).toBeGreaterThan(0);
  });

  it('sells a tile to the first player at the table who accepts', () => {
    let s = own(game(), 'p0', 4);
    s = run(s, { type: 'PROPOSE_TRADE', kind: 'sell', toId: null, terms: T([4], 0, [], 120) }, 'p0');
    expect(s.trade!.awaitingId).toBeNull();
    s = run(s, { type: 'REJECT_TRADE' }, 'p1');
    expect(s.phase).toBe('trade');
    s = run(s, { type: 'ACCEPT_TRADE' }, 'p2');
    expect(s.tiles[4].ownerId).toBe('p2');
    expect(cash(s, 'p2')).toBe(S - 120);
    expect(cash(s, 'p0')).toBe(S + 120);
  });

  it('ends a table sale when everyone passes, and expires unanswered offers', () => {
    let s = own(game(), 'p0', 4);
    s = run(s, { type: 'PROPOSE_TRADE', kind: 'sell', toId: null, terms: T([4], 0, [], 120) }, 'p0');
    s = run(s, { type: 'REJECT_TRADE' }, 'p1');
    s = run(s, { type: 'REJECT_TRADE' }, 'p2');
    expect(s.phase).toBe('rolling');
    expect(s.lastTradeResult!.accepted).toBe(false);

    s = run(s, { type: 'PROPOSE_TRADE', kind: 'sell', toId: 'p1', terms: T([4], 0, [], 100) }, 'p0');
    s = tick(s);
    expect(s.phase).toBe('rolling');
    expect(s.tiles[4].ownerId).toBe('p0');
  });

  it('rejects bad offers', () => {
    const s = own(own(game(), 'p0', 1), 'p1', 2);
    const bad = (terms: ReturnType<typeof T>, by = 'p0', toId: string | null = 'p1', kind: 'swap' | 'sell' = 'swap') =>
      reduce(s, { type: 'PROPOSE_TRADE', kind, toId, terms }, by, now).error;
    expect(bad(T([2], 0, [], 0))).toMatch(/own tiles/);
    expect(bad(T([1], 0, [4], 0))).toMatch(/their tiles/);
    expect(bad(T([1], 0, [2], 0), 'p1')).toMatch(/turn/);
    expect(bad(T([1], S, [2], 0))).toMatch(/Not enough/);
    expect(bad(T([], 0, [], 0))).toMatch(/at least one tile/);
    expect(bad(T([1], 0, [], 100), 'p0', null, 'swap')).toMatch(/Pick who/);
  });
  it('nobody is auto-rolled while connected; a dropped player is rolled for after a minute', () => {
    let s = game(2);
    expect(s.phase).toBe('rolling');
    expect(s.phaseDeadline).toBeNull();
    now += 10 * 60000;
    s = run(s, { type: 'TICK' }, null);
    expect(s.phase).toBe('rolling'); // still waiting for p0
    s = run(s, { type: 'PRESENCE', connected: ['p1'] }, null);
    expect(s.phaseDeadline).toBe(now + 60000);
    s = run(s, { type: 'PRESENCE', connected: ['p0', 'p1'] }, null); // back before the minute is up
    expect(s.phaseDeadline).toBeNull();
    s = run(s, { type: 'PRESENCE', connected: ['p1'] }, null);
    s = tick(s);
    expect(s.phase).toBe('moving');
  });
  it('a host hand-over bumps the term and gives running timers a grace period', () => {
    let s = landOn(game(2), 1); // gatekeeper question with a deadline
    const before = s.phaseDeadline!;
    now = before + 5000; // deadline already passed when the new host takes over
    s = run(s, { type: 'SET_HOST', playerId: 'p1' }, null);
    expect(s.hostTerm).toBe(1);
    expect(s.phaseDeadline).toBeGreaterThanOrEqual(now + 8000);
  });
});

describe('taunts and face-off timing', () => {
  it('any player can taunt in any phase, once every 4 s', () => {
    let s = createGame('T', 1);
    s = run(s, { type: 'JOIN', name: 'A' }, 'p0');
    s = run(s, { type: 'TAUNT', taunt: 'gg' }, 'p0'); // lobby
    expect(s.players[0].taunt).toMatchObject({ id: 'gg', seq: 1 });
    expect(reduce(s, { type: 'TAUNT', taunt: 'ez' }, 'p0', now + 1000).error).toBe('Slow down');
    expect(reduce(s, { type: 'TAUNT', taunt: '<b>' }, 'p0', now + 5000).error).toBe('Unknown taunt');
    expect(reduce(s, { type: 'TAUNT', taunt: 'gg' }, 'nobody', now + 5000).error).toBeTruthy();
    now += 4000;
    const logBefore = s.log.length;
    s = run(s, { type: 'TAUNT', taunt: 'gg' }, 'p0');
    expect(s.log.length).toBe(logBefore); // taunts are not logged
    expect(s.players[0].taunt).toMatchObject({ id: 'gg', seq: 2 }); // a repeat re-animates
  });
  it('a face-off gives 15 s to read and buzz, then 3 s to answer; the rent screen 30 s', () => {
    let s = landOn(own(game(), 'p1', 12), 12);
    expect(s.phaseDeadline).toBe(now + 30000);
    s = run(s, { type: 'CHALLENGE', difficulty: 'easy' }, 'p0');
    expect(s.phaseDeadline).toBe(now + TIMING.questionLeadMs + 15000);
    s = run(s, { type: 'BUZZ' }, 'p1');
    expect(s.phaseDeadline).toBe(now + 3000);
  });
  it('the lander gets 20 s on their own question at every difficulty', () => {
    const s = landOn(game(), 16); // a hard (pricey) tile
    expect(s.phase).toBe('question');
    expect(s.phaseDeadline).toBe(now + TIMING.questionLeadMs + 20000);
  });
  it('a wrong ALL PLAY chance answer costs half the reward', () => {
    let s = game();
    const chance = s.tiles.find((t) => t.kind === 'chance')!.index;
    let tries = 0;
    do {
      s = game();
      s.internal.rngState = 1000 + tries++;
      s = landOn(s, chance);
    } while (!s.chance?.allPlay && tries < 200);
    expect(s.chance!.allPlay).toBe(true);
    const reward = s.chance!.reward;
    expect([100, 150, 200]).toContain(reward);
    s = run(s, { type: 'CONTINUE' }, s.currentPlayerId);
    expect(s.phase).toBe('buzzer');
    s = run(s, { type: 'BUZZ' }, 'p1');
    s = run(s, { type: 'ANSWER', choice: wrong(s) }, 'p1');
    expect(cash(s, 'p1')).toBe(S - reward / 2);
    expect(s.log.at(-1)!.text).toMatch(/lost/);
  });
  it('the reveal lasts long enough to read the fun fact, and the current player can skip it', () => {
    let s = landOn(game(), 1);
    s = run(s, { type: 'ANSWER', choice: right(s) }, 'p0');
    expect(s.phase).toBe('reveal');
    expect(s.phaseDeadline).toBe(now + 15000);
    expect(s.activeQuestion!.revealed!.factAt).toBe(now + 5000); // 5 s on the answer, then 10 s of fun fact
    expect(reduce(s, { type: 'CONTINUE' }, 'p1', now).error).toBeTruthy(); // not their turn
    s = run(s, { type: 'CONTINUE' }, 'p0');
    expect(s.phase).toBe('buy');
  });
});

describe('fair start and brain fever', () => {
  it('every question opens at the same moment for everyone, and nobody can act before it', () => {
    let s = landOn(game(), 1);
    const aq = s.activeQuestion!;
    expect(aq.openAt).toBe(now + TIMING.questionLeadMs);
    expect(reduce(s, { type: 'ANSWER', choice: 0 }, 'p0', now).error).toMatch(/Wait/);
    s = run(s, { type: 'ANSWER', choice: wrong(s) }, 'p0');
    expect(s.phase).toBe('buzzer');
    const openAt = s.activeQuestion!.openAt!;
    expect(openAt).toBe(now + TIMING.questionLeadMs);
    expect(reduce(s, { type: 'BUZZ' }, 'p1', openAt - 1).error).toMatch(/Wait/);
    expect(reduce(s, { type: 'BUZZ' }, 'p1', openAt).error).toBeUndefined();
  });
  it('rents start rising 20% a round from round 3', () => {
    expect(inflationMultiplier(1)).toBe(1);
    expect(inflationMultiplier(2)).toBe(1);
    expect(inflationMultiplier(3)).toBeCloseTo(1.2);
    expect(inflationMultiplier(4)).toBeCloseTo(1.44);
  });
});
