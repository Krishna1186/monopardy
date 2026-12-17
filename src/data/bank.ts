import type { Difficulty } from '../shared/types';

/**
 * Question bank format. Each row is [prompt, correct answer, wrong, wrong, wrong].
 * The engine shuffles options with the game's seeded RNG, so the correct answer
 * can always be written first here.
 *
 * Difficulty tiers are uniform across every topic:
 *  - easy:   most Indian adults would know it from school, news or everyday life
 *  - medium: someone who follows the topic casually would know it
 *  - hard:   needs real interest or specialist knowledge of the topic
 */
/** [prompt, correct answer, wrong, wrong, wrong, fun fact]. The fun fact is shown on the back of the card after the reveal. */
export type Row = [prompt: string, answer: string, w1: string, w2: string, w3: string, fact?: string];

export interface BankQuestion {
  /** Stable id: topic slug + hash of the prompt, so it survives reordering and new packs. */
  id: string;
  topic: string;
  /** Which pack the question came from ('core' for the original bank). */
  pack: string;
  difficulty: Difficulty;
  prompt: string;
  answer: string;
  wrong: [string, string, string];
  /** One to three plain sentences shown after the answer is revealed. Empty only while a pack is being drafted. */
  fact: string;
}

export interface TopicRows {
  easy: Row[];
  medium: Row[];
  hard: Row[];
}

/**
 * A dated batch of new questions. Packs are how the bank keeps growing:
 * add a file under src/data/packs/, register it in packs/index.ts, run
 * `npm test`. Players' devices remember what they have seen, so a new pack's
 * questions are naturally served first.
 */
export interface QuestionPack {
  id: string; // e.g. '2026-12-launch'
  added: string; // ISO date
  /** Rows for board tile topics. Keys must match the tile names in engine/config.ts. */
  topics: Record<string, Partial<TopicRows>>;
  /** Rows for chance categories. A new key creates a new chance category. */
  chance?: Record<string, Partial<TopicRows>>;
}

/** FNV-1a, base36. Short and stable across builds. */
export function hashText(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36).padStart(7, '0');
}

/** Lower-case, letters and digits only. Used for ids and duplicate checks. */
export function normalisePrompt(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function mergeRows(...parts: (Partial<TopicRows> | undefined)[]): TopicRows {
  const out: TopicRows = { easy: [], medium: [], hard: [] };
  for (const p of parts) {
    if (!p) continue;
    for (const d of ['easy', 'medium', 'hard'] as const) out[d].push(...(p[d] ?? []));
  }
  return out;
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function expandTopic(topic: string, rows: Partial<TopicRows>, pack = 'core'): BankQuestion[] {
  const out: BankQuestion[] = [];
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    (rows[difficulty] ?? []).forEach((r) => {
      out.push({
        id: `${slug(topic)}-${hashText(normalisePrompt(r[0]))}`,
        topic,
        pack,
        difficulty,
        prompt: r[0],
        answer: r[1],
        wrong: [r[2], r[3], r[4]],
        fact: r[5] ?? '',
      });
    });
  }
  return out;
}
