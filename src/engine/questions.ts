import type { Difficulty, PublicQuestion } from '../shared/types';
import { CHANCE_QUESTIONS, CHANCE_TOPIC_NAMES, QUESTIONS_BY_ID, TILE_QUESTIONS, type BankQuestion } from '../data/questions';
import type { Rng } from './rng';

function pickFrom(pool: BankQuestion[], used: string[], rng: Rng): BankQuestion {
  if (pool.length === 0) throw new Error('Empty question pool');
  const fresh = pool.filter((q) => !used.includes(q.id));
  if (fresh.length === 0) {
    // Every question in this pool has been asked: allow repeats, oldest first.
    for (const q of pool) used.splice(used.indexOf(q.id), 1);
    return pool[rng.int(pool.length)];
  }
  return fresh[rng.int(fresh.length)];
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

export function drawChanceQuestion(difficulty: Difficulty, used: string[], rng: Rng): PublicQuestion {
  const topic = CHANCE_TOPIC_NAMES[rng.int(CHANCE_TOPIC_NAMES.length)];
  const pool = CHANCE_QUESTIONS.filter((q) => q.topic === topic && q.difficulty === difficulty);
  const q = pickFrom(pool, used, rng);
  used.push(q.id);
  return toPublic(q, rng);
}

/** Index of the correct option in a shown question. */
export function correctIndexOf(q: PublicQuestion): number {
  const bank = QUESTIONS_BY_ID.get(q.id);
  if (!bank) throw new Error(`Unknown question ${q.id}`);
  return q.options.indexOf(bank.answer);
}
