import type {
  Action,
  Difficulty,
  GameState,
  Player,
  PlayerColor,
  Question,
  Tile,
} from '../contract';
import { MOCK_GROUPS, mockTiles } from './board';
import { MOCK_QUESTIONS, type MockQ } from './questions';

/**
 * A local, hot-seat stand-in for the real rules engine so the UI can be
 * built and demoed before src/engine + src/net land. It is deliberately
 * simple and is NOT the source of truth for rules or balance.
 */

const START_CELLS = 2000;
const PASS_START = 500;
const ANSWER_MS = 20000;
const BUZZ_MS = 9000;
const REVEAL_MS = 1900;
const COLORS: PlayerColor[] = ['coral', 'sky', 'sun', 'lilac'];
const RENT_FACTOR: Record<Difficulty, number> = { easy: 2 / 3, medium: 1 / 3, hard: 0 };

/** time the UI needs to animate dice + hops + zoom before a card is readable */
const animMs = (hops: number) => 1100 + hops * 380 + 1100;

type Listener = (s: GameState) => void;

export class MockGame {
  state: GameState;
  private answers = new Map<string, number>(); // question id -> correct index
  private listeners = new Set<Listener>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private seq = 1;
  private tried = new Set<string>();

  constructor() {
    this.state = {
      id: 'mock',
      phase: 'lobby',
      players: [],
      currentPlayerId: null,
      tiles: mockTiles(),
      groups: MOCK_GROUPS,
      dice: null,
      rollId: 0,
      lastMove: null,
      activeQuestion: null,
      buzzerEligible: [],
      rentQuote: null,
      faceoff: null,
      chance: null,
      winnerId: null,
      log: [],
    };
  }

  subscribe(fn: Listener) {
    this.listeners.add(fn);
    fn(this.state);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<GameState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l(this.state));
  }

  private log(text: string, playerId?: string, tone: 'gain' | 'loss' | 'neutral' = 'neutral') {
    const entry = { id: String(this.seq++), at: Date.now(), text, playerId, tone };
    this.set({ log: [...this.state.log, entry].slice(-40) });
  }

  private after(ms: number, fn: () => void) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      fn();
    }, ms);
  }

  addPlayer(name: string, isHost = false): string {
    const id = 'p' + (this.state.players.length + 1) + '-' + Math.random().toString(36).slice(2, 6);
    const player: Player = {
      id,
      name: name.trim().slice(0, 16) || 'Player',
      color: COLORS[this.state.players.length % COLORS.length],
      position: 0,
      brainCells: START_CELLS,
      eliminated: false,
      isHost,
      ready: true,
    };
    this.set({ players: [...this.state.players, player] });
    return id;
  }

  start() {
    if (this.state.players.length < 2) return;
    this.set({ phase: 'rolling', currentPlayerId: this.state.players[0].id });
    this.log('The game begins. Everyone starts with 2000 brain cells.');
  }

  private player(id: string | null | undefined) {
    return this.state.players.find((p) => p.id === id);
  }

  private patchPlayer(id: string, patch: Partial<Player>) {
    this.set({ players: this.state.players.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
  }

  private patchTile(index: number, patch: Partial<Tile>) {
    this.set({ tiles: this.state.tiles.map((t) => (t.index === index ? { ...t, ...patch } : t)) });
  }

  private adjust(id: string, delta: number) {
    const p = this.player(id);
    if (!p) return;
    const cells = Math.max(0, p.brainCells + delta);
    this.patchPlayer(id, { brainCells: cells });
    if (cells <= 0 && !p.eliminated) {
      this.patchPlayer(id, { eliminated: true });
      this.set({
        tiles: this.state.tiles.map((t) => (t.ownerId === id ? { ...t, ownerId: null, streak: 0, rentBumps: 0 } : t)),
      });
      this.log(`${p.name} is braindead and out of the game.`, id, 'loss');
    }
  }

  private pickQuestion(difficulty: Difficulty, topic?: string): MockQ {
    const byTopic = topic ? MOCK_QUESTIONS.filter((q) => q.topic === topic) : [];
    const exact = byTopic.filter((q) => q.difficulty === difficulty);
    const pool = exact.length ? exact : byTopic.length ? byTopic : MOCK_QUESTIONS.filter((q) => q.difficulty === difficulty);
    const fresh = pool.filter((q) => !this.tried.has(q.prompt));
    const list = fresh.length ? fresh : pool.length ? pool : MOCK_QUESTIONS;
    const q = list[Math.floor(Math.random() * list.length)];
    this.tried.add(q.prompt);
    return q;
  }

  private makeQuestion(q: MockQ, value: number, answering: string | null, ms: number, extraDelay = 0): Question {
    const id = 'q' + this.seq++;
    this.answers.set(id, q.answer);
    return {
      id,
      prompt: q.prompt,
      options: q.options,
      difficulty: q.difficulty,
      topic: q.topic,
      value,
      deadline: Date.now() + extraDelay + ms,
      answeringPlayerId: answering,
      revealed: null,
    };
  }

  private difficultyForPrice(price: number): Difficulty {
    return price < 180 ? 'easy' : price < 280 ? 'medium' : 'hard';
  }

  rentFor(tile: Tile) {
    const base = tile.rent ?? 0;
    const groupTiles = this.state.tiles.filter((t) => t.groupId && t.groupId === tile.groupId);
    const groupBonus = groupTiles.every((t) => t.ownerId && t.ownerId === tile.ownerId);
    const bumps = tile.rentBumps ?? 0;
    let total = base * Math.pow(1.1, bumps);
    if (groupBonus) total *= 2;
    return { base, groupBonus, streakBumps: bumps, total: Math.round(total / 5) * 5 };
  }

  dispatch(a: Action, actorId: string) {
    const s = this.state;
    const current = s.currentPlayerId;
    switch (a.type) {
      case 'ROLL': {
        if (s.phase !== 'rolling' || actorId !== current) return;
        this.roll(actorId);
        return;
      }
      case 'ANSWER': {
        const q = s.activeQuestion;
        if (!q || q.revealed || q.answeringPlayerId !== actorId) return;
        this.answer(actorId, a.choice);
        return;
      }
      case 'BUZZ': {
        const q = s.activeQuestion;
        if (!q || q.answeringPlayerId || q.revealed) return;
        if (!s.buzzerEligible.includes(actorId)) return;
        this.set({
          activeQuestion: { ...q, answeringPlayerId: actorId, deadline: Date.now() + 12000 },
          buzzerEligible: s.buzzerEligible.filter((id) => id !== actorId),
        });
        this.log(`${this.player(actorId)?.name} buzzed in.`, actorId);
        this.after(12000, () => this.answer(actorId, -1));
        return;
      }
      case 'BUY': {
        if (s.phase !== 'buy' || !s.activeQuestion) return;
        const buyer = s.activeQuestion.revealed?.byPlayerId;
        if (buyer !== actorId) return;
        const tile = s.tiles[this.player(current)!.position];
        this.adjust(actorId, -(tile.price ?? 0));
        this.patchTile(tile.index, { ownerId: actorId, streak: 0, rentBumps: 0 });
        this.log(`${this.player(actorId)?.name} bought ${tile.name} for ${tile.price}.`, actorId, 'loss');
        this.nextTurn();
        return;
      }
      case 'PASS': {
        if (s.phase !== 'buy') return;
        if (s.activeQuestion?.revealed?.byPlayerId !== actorId) return;
        this.log(`${this.player(actorId)?.name} passed on the tile.`, actorId);
        this.nextTurn();
        return;
      }
      case 'PAY_RENT': {
        if (s.phase !== 'rent' || actorId !== current || !s.rentQuote) return;
        const tile = s.tiles[this.player(current)!.position];
        this.transfer(actorId, tile.ownerId!, s.rentQuote.total);
        this.nextTurn();
        return;
      }
      case 'CHALLENGE': {
        if (s.phase !== 'rent' || actorId !== current) return;
        const tile = s.tiles[this.player(current)!.position];
        const q = this.pickQuestion(a.difficulty, tile.name);
        this.set({
          phase: 'faceoff',
          faceoff: { challengerId: actorId, ownerId: tile.ownerId!, difficulty: a.difficulty, winnerId: null },
          activeQuestion: this.makeQuestion(q, s.rentQuote?.total ?? 0, null, BUZZ_MS, 2600),
          buzzerEligible: [actorId, tile.ownerId!],
        });
        this.log(`${this.player(actorId)?.name} challenged ${this.player(tile.ownerId)?.name} to a ${a.difficulty} face-off.`, actorId);
        this.after(BUZZ_MS + 2600, () => this.faceoffTimeout());
        return;
      }
      case 'CUSTOMIZE': {
        if (s.phase !== 'lobby') return;
        const p = this.player(actorId);
        if (!p) return;
        if (a.color && s.players.some((o) => o.id !== actorId && o.color === a.color)) return;
        const look = { ...(p.look ?? {}) };
        for (const [k, v] of Object.entries(a.look ?? {})) {
          if (v) look[k] = v;
          else delete look[k];
        }
        this.patchPlayer(actorId, { color: a.color ?? p.color, look });
        return;
      }
      case 'CONTINUE': {
        if (s.phase === 'chance' && s.chance && !s.activeQuestion) this.openChanceQuestion();
        return;
      }
    }
  }

  private transfer(from: string, to: string, amount: number) {
    const payer = this.player(from)!;
    const paid = Math.min(amount, payer.brainCells);
    this.adjust(from, -amount);
    this.adjust(to, paid);
    this.log(`${payer.name} paid ${paid} rent to ${this.player(to)?.name}.`, from, 'loss');
  }

  private roll(id: string) {
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const p = this.player(id)!;
    const n = this.state.tiles.length;
    const path: number[] = [];
    for (let i = 1; i <= d1 + d2; i++) path.push((p.position + i) % n);
    const passed = path.slice(0, -1).includes(0) || path[path.length - 1] === 0;
    this.set({
      dice: [d1, d2],
      rollId: (this.state.rollId ?? 0) + 1,
      phase: 'moving',
      lastMove: { playerId: id, path, id: this.seq++ },
      rentQuote: null,
      faceoff: null,
      chance: null,
      activeQuestion: null,
    });
    this.patchPlayer(id, { position: path[path.length - 1] });
    this.log(`${p.name} rolled ${d1 + d2}.`, id);
    if (passed) {
      this.adjust(id, PASS_START);
      this.log(`${p.name} crossed Start and gained ${PASS_START} brain cells.`, id, 'gain');
    }
    this.land(id, path.length);
  }

  private land(id: string, hops: number) {
    const p = this.player(id)!;
    const tile = this.state.tiles[p.position];
    const delay = animMs(hops);
    if (tile.kind === 'property') {
      if (!tile.ownerId) {
        const q = this.pickQuestion(this.difficultyForPrice(tile.price ?? 0), tile.name);
        this.set({
          phase: 'question',
          activeQuestion: this.makeQuestion(q, tile.price ?? 0, id, ANSWER_MS, delay),
          buzzerEligible: [],
        });
        this.after(delay + ANSWER_MS, () => this.answer(id, -1));
      } else if (tile.ownerId === id) {
        this.log(`${p.name} is visiting their own ${tile.name}.`, id);
        this.nextTurn(delay);
      } else {
        this.set({ phase: 'rent', rentQuote: this.rentFor(tile) });
      }
    } else if (tile.kind === 'chance') {
      const r = Math.random();
      const difficulty: Difficulty = r < 0.4 ? 'easy' : r < 0.8 ? 'medium' : 'hard';
      const reward = { easy: 100, medium: 200, hard: 350 }[difficulty];
      this.set({ phase: 'chance', chance: { allPlay: Math.random() < 0.35, difficulty, reward }, activeQuestion: null });
    } else {
      this.nextTurn(delay);
    }
  }

  private openChanceQuestion() {
    const c = this.state.chance!;
    const q = this.pickQuestion(c.difficulty);
    const id = this.state.currentPlayerId!;
    if (c.allPlay) {
      const all = this.state.players.filter((p) => !p.eliminated).map((p) => p.id);
      this.set({ activeQuestion: this.makeQuestion(q, c.reward, null, BUZZ_MS), buzzerEligible: all });
      this.after(BUZZ_MS, () => this.reveal(null, null, false, true));
    } else {
      this.set({ activeQuestion: this.makeQuestion(q, c.reward, id, ANSWER_MS), buzzerEligible: [] });
      this.after(ANSWER_MS, () => this.answer(id, -1));
    }
  }

  private reveal(by: string | null, chosen: number | null, correct: boolean, final: boolean) {
    const q = this.state.activeQuestion!;
    this.set({
      activeQuestion: {
        ...q,
        revealed: {
          correctIndex: final || correct ? this.answers.get(q.id)! : -1,
          chosenIndex: chosen,
          byPlayerId: by,
          correct,
        },
      },
    });
    if (final && !correct) {
      this.log('Nobody cracked it.');
      this.after(REVEAL_MS + 600, () => this.nextTurn());
    }
  }

  private answer(id: string, choice: number) {
    const s = this.state;
    const q = s.activeQuestion;
    if (!q || q.revealed) return;
    const correct = choice === this.answers.get(q.id);
    const name = this.player(id)?.name;

    if (s.phase === 'faceoff' && s.faceoff) {
      const f = s.faceoff;
      const other = id === f.challengerId ? f.ownerId : f.challengerId;
      const winner = correct ? id : other;
      this.reveal(id, choice, correct, true);
      this.set({ faceoff: { ...f, winnerId: winner } });
      this.after(REVEAL_MS + 700, () => this.settleFaceoff(winner));
      return;
    }

    if (s.phase === 'chance') {
      const final = correct || !s.buzzerEligible.length || !s.chance?.allPlay;
      this.reveal(id, choice, correct, final);
      if (correct) {
        this.adjust(id, q.value);
        this.log(`${name} earned ${q.value} brain cells from a chance card.`, id, 'gain');
        this.after(REVEAL_MS + 600, () => this.nextTurn());
      } else if (!final) {
        this.after(REVEAL_MS, () => this.reopenBuzzer());
      }
      return;
    }

    // property gatekeeper question or buzzer follow-up
    const last = !correct && s.phase === 'buzzer' && s.buzzerEligible.length === 0;
    const firstMiss = !correct && s.phase === 'question';
    const eligibleAfterFirst = s.players.filter((p) => !p.eliminated && p.id !== id).map((p) => p.id);
    const noOneLeft = firstMiss ? eligibleAfterFirst.length === 0 : last;
    this.reveal(id, choice, correct, correct || noOneLeft);
    if (correct) {
      this.log(`${name} answered correctly.`, id, 'gain');
      this.after(REVEAL_MS, () => this.set({ phase: 'buy' }));
    } else if (noOneLeft) {
      // reveal handles next turn
    } else if (firstMiss) {
      this.log(`${name} missed it. Buzzers open.`, id, 'loss');
      this.after(REVEAL_MS, () => {
        this.set({
          phase: 'buzzer',
          buzzerEligible: eligibleAfterFirst,
          activeQuestion: { ...this.state.activeQuestion!, answeringPlayerId: null, revealed: null, deadline: Date.now() + BUZZ_MS },
        });
        this.after(BUZZ_MS, () => this.buzzTimeout());
      });
    } else {
      this.log(`${name} missed it too.`, id, 'loss');
      this.after(REVEAL_MS, () => this.reopenBuzzer());
    }
  }

  private reopenBuzzer() {
    this.set({
      activeQuestion: { ...this.state.activeQuestion!, answeringPlayerId: null, revealed: null, deadline: Date.now() + BUZZ_MS },
    });
    this.after(BUZZ_MS, () => this.buzzTimeout());
  }

  private buzzTimeout() {
    const q = this.state.activeQuestion;
    if (!q || q.answeringPlayerId) return;
    this.reveal(null, null, false, true);
  }

  private faceoffTimeout() {
    const s = this.state;
    if (s.phase !== 'faceoff' || !s.faceoff || s.activeQuestion?.answeringPlayerId) return;
    // nobody buzzed: the owner holds the tile
    this.reveal(null, null, false, true);
    this.set({ faceoff: { ...s.faceoff, winnerId: s.faceoff.ownerId } });
    this.after(REVEAL_MS + 700, () => this.settleFaceoff(s.faceoff!.ownerId));
  }

  private settleFaceoff(winner: string) {
    const s = this.state;
    const f = s.faceoff!;
    const tile = s.tiles[this.player(f.challengerId)!.position];
    const quote = s.rentQuote!;
    if (winner === f.challengerId) {
      const due = Math.round((quote.total * RENT_FACTOR[f.difficulty]) / 5) * 5;
      this.patchTile(tile.index, { streak: 0 });
      this.log(`${this.player(winner)?.name} won the face-off.`, winner, 'gain');
      if (due > 0) this.transfer(f.challengerId, f.ownerId, due);
      else this.log(`${this.player(winner)?.name} pays no rent.`, winner, 'gain');
    } else {
      const streak = (tile.streak ?? 0) + 1;
      const bump = streak >= 3;
      this.patchTile(tile.index, { streak: bump ? 0 : streak, rentBumps: (tile.rentBumps ?? 0) + (bump ? 1 : 0) });
      this.log(`${this.player(f.ownerId)?.name} defended ${tile.name}.`, f.ownerId, 'gain');
      if (bump) this.log(`${tile.name} rent rises 10% after three defences.`, f.ownerId, 'gain');
      this.transfer(f.challengerId, f.ownerId, quote.total);
    }
    this.nextTurn();
  }

  private nextTurn(delay = 0) {
    const go = () => {
      const alive = this.state.players.filter((p) => !p.eliminated);
      if (alive.length <= 1) {
        this.set({ phase: 'gameover', winnerId: alive[0]?.id ?? null, activeQuestion: null, faceoff: null, chance: null });
        if (alive[0]) this.log(`${alive[0].name} is the last brain standing.`, alive[0].id, 'gain');
        return;
      }
      const order = this.state.players;
      let i = order.findIndex((p) => p.id === this.state.currentPlayerId);
      do i = (i + 1) % order.length;
      while (order[i].eliminated);
      this.set({
        phase: 'rolling',
        currentPlayerId: order[i].id,
        activeQuestion: null,
        buzzerEligible: [],
        rentQuote: null,
        faceoff: null,
        chance: null,
      });
    };
    if (delay) this.after(delay, go);
    else go();
  }
}
