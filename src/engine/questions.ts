import type { Difficulty, PublicQuestion } from '../shared/types';
import { CHANCE_QUESTIONS, CHANCE_TOPIC_NAMES, QUESTIONS_BY_ID, TILE_QUESTIONS, type BankQuestion } from '../data/questions';
import type { Rng } from './rng';

/**
 * Cross-game memory. Returns when anyone in the room last saw a question
 * (epoch ms), or undefined if nobody has. The host's GameClient installs a
 * lookup backed by every player's on-device history (see net/seenHistory.ts).
 * It stays outside GameState so broadcasts stay small; the reducer remains a
 * pure function of state + this lookup.
 */
export type SeenLookup = (id: string) => number | undefined;

let seenLookup: SeenLookup = () => undefined;

export function setSeenLookup(fn: SeenLookup | null): void {
  seenLookup = fn ?? (() => undefined);
}

/** Removes the lookup, but only if it is still the one given (another client may have replaced it). */
export function clearSeenLookup(fn: SeenLookup): void {
  if (seenLookup === fn) seenLookup = () => undefined;
}

/**
 * Pick order:
 *  1. Never repeat a question within the same game while the pool has unused ones.
 *  2. Prefer questions nobody in the room has seen before.
 *  3. Otherwise pick at random from the quarter of the pool seen longest ago.
 */
export function pickFrom(pool: BankQuestion[], used: string[], rng: Rng): BankQuestion {
  if (pool.length === 0) throw new Error('Empty question pool');
  let fresh = pool.filter((q) => !used.includes(q.id));
  if (fresh.length === 0) {
    // Every question in this pool was asked this game: forget them for this pool only.
    const ids = new Set(pool.map((q) => q.id));
    for (let i = used.length - 1; i >= 0; i--) if (ids.has(used[i])) used.splice(i, 1);
    fresh = pool;
  }
  const unseen = fresh.filter((q) => seenLookup(q.id) === undefined);
  if (unseen.length > 0) return unseen[rng.int(unseen.length)];
  const oldestFirst = [...fresh].sort((a, b) => seenLookup(a.id)! - seenLookup(b.id)! || (a.id < b.id ? -1 : 1));
  const window = Math.max(1, Math.ceil(oldestFirst.length / 4));
  return oldestFirst[rng.int(window)];
}

function toPublic(q: BankQuestion, rng: Rng): PublicQuestion {
  return {
    id: q.id,
    topic: q.topic,
    prompt: q.prompt,
    options: rng.shuffle([q.answer, ...q.wrong]),
    difficulty: q.difficulty,
    struckOptions: [],
  };
}

/** Draws an unused question for a tile topic at a difficulty and marks it used. */
export function drawTileQuestion(topic: string, difficulty: Difficulty, used: string[], rng: Rng): PublicQuestion {
  const pool = TILE_QUESTIONS.filter((q) => q.topic === topic && q.difficulty === difficulty);
  const q = pickFrom(pool, used, rng);
  used.push(q.id);
  return toPublic(q, rng);
}

/**
 * Chance cards pick a category first (so small categories still show up),
 * favouring categories that still have questions nobody has seen.
 */
export function drawChanceQuestion(difficulty: Difficulty, used: string[], rng: Rng): PublicQuestion {
  const byTopic = CHANCE_TOPIC_NAMES.map((t) => CHANCE_QUESTIONS.filter((q) => q.topic === t && q.difficulty === difficulty))
    .filter((p) => p.length > 0);
  const hasUnseen = byTopic.filter((p) => p.some((q) => !used.includes(q.id) && seenLookup(q.id) === undefined));
  const candidates = hasUnseen.length > 0 ? hasUnseen : byTopic;
  const pool = candidates[rng.int(candidates.length)];
  const q = pickFrom(pool, used, rng);
  used.push(q.id);
  return toPublic(q, rng);
}

/** The fun fact for the back of a revealed card, or null if the question has none. */
export function funFactOf(questionId: string): string | null {
  return QUESTIONS_BY_ID.get(questionId)?.fact || null;
}

/** Index of the correct option in a shown question. */
export function correctIndexOf(q: PublicQuestion): number {
  const bank = QUESTIONS_BY_ID.get(q.id);
  if (!bank) throw new Error(`Unknown question ${q.id}`);
  return q.options.indexOf(bank.answer);
}
