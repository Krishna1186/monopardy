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
export type Row = [prompt: string, answer: string, w1: string, w2: string, w3: string];

export interface BankQuestion {
  id: string;
  topic: string;
  difficulty: Difficulty;
  prompt: string;
  answer: string;
  wrong: [string, string, string];
}

export interface TopicRows {
  easy: Row[];
  medium: Row[];
  hard: Row[];
}

export function slug(s: string): string {
  return s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export function expandTopic(topic: string, rows: TopicRows): BankQuestion[] {
  const out: BankQuestion[] = [];
  for (const difficulty of ['easy', 'medium', 'hard'] as const) {
    rows[difficulty].forEach((r, i) => {
      out.push({
        id: `${slug(topic)}-${difficulty[0]}${i + 1}`,
        topic,
        difficulty,
        prompt: r[0],
        answer: r[1],
        wrong: [r[2], r[3], r[4]],
      });
    });
  }
  return out;
}
