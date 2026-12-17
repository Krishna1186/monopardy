import { describe, expect, it } from 'vitest';
import { ALL_QUESTIONS, CHANCE_QUESTIONS, CHANCE_TOPIC_NAMES, TILE_QUESTIONS, TILE_TOPIC_NAMES } from './questions';
import { normalisePrompt } from './bank';
import { PACKS } from './packs';
import { GROUP_DEFS } from '../engine/config';

const TIERS = ['easy', 'medium', 'hard'] as const;
/** Floors that keep repeats rare. Raise them as packs grow; never lower them. */
const MIN_PER_TILE_TIER = 25;
const MIN_PER_CHANCE_TIER = 13;

describe('question bank', () => {
  it('covers every board tile, and only board tiles', () => {
    const boardTopics = GROUP_DEFS.flatMap((g) => g.tiles.map((t) => t.name)).sort();
    expect([...TILE_TOPIC_NAMES].sort()).toEqual(boardTopics);
    for (const q of TILE_QUESTIONS) expect(boardTopics, `${q.id} has unknown topic`).toContain(q.topic);
  });

  it(`has at least ${MIN_PER_TILE_TIER} questions per tier for every tile topic`, () => {
    for (const topic of TILE_TOPIC_NAMES) {
      for (const d of TIERS) {
        const n = TILE_QUESTIONS.filter((q) => q.topic === topic && q.difficulty === d).length;
        expect(n, `${topic} ${d}`).toBeGreaterThanOrEqual(MIN_PER_TILE_TIER);
      }
    }
  });

  it(`has at least ${MIN_PER_CHANCE_TIER} questions per tier for every chance category`, () => {
    for (const topic of CHANCE_TOPIC_NAMES) {
      for (const d of TIERS) {
        const n = CHANCE_QUESTIONS.filter((q) => q.topic === topic && q.difficulty === d).length;
        expect(n, `${topic} ${d}`).toBeGreaterThanOrEqual(MIN_PER_CHANCE_TIER);
      }
    }
  });

  it('keeps each topic balanced across tiers', () => {
    for (const topic of [...TILE_TOPIC_NAMES, ...CHANCE_TOPIC_NAMES]) {
      const counts = TIERS.map((d) => ALL_QUESTIONS.filter((q) => q.topic === topic && q.difficulty === d).length);
      expect(Math.max(...counts) - Math.min(...counts), `${topic} ${counts.join('/')}`).toBeLessThanOrEqual(3);
    }
  });

  it('has unique ids and no duplicate prompts anywhere in the bank', () => {
    expect(new Set(ALL_QUESTIONS.map((q) => q.id)).size).toBe(ALL_QUESTIONS.length);
    const seen = new Map<string, string>();
    for (const q of ALL_QUESTIONS) {
      const key = normalisePrompt(q.prompt);
      expect(seen.get(key), `duplicate prompt: ${q.prompt}`).toBeUndefined();
      seen.set(key, q.id);
    }
  });

  it('has four distinct, non-empty options and a tidy prompt for every question', () => {
    for (const q of ALL_QUESTIONS) {
      const opts = [q.answer, ...q.wrong];
      expect(new Set(opts.map((o) => o.trim().toLowerCase())).size, q.id).toBe(4);
      for (const o of opts) {
        expect(o.trim().length, `${q.id} empty option`).toBeGreaterThan(0);
        expect(o.length, `${q.id} option too long for the card: ${o}`).toBeLessThanOrEqual(40);
      }
      expect(q.prompt.length, `${q.id} prompt too long`).toBeLessThanOrEqual(120);
      expect(q.prompt.trim(), q.id).toBe(q.prompt);
      expect(q.prompt, `${q.id} should end with ? or .`).toMatch(/[?.]$/);
      if (q.answer.length > 3) {
        const answerWord = new RegExp(`\\b${q.answer.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
        expect(answerWord.test(q.prompt.toLowerCase()), `${q.id} prompt gives away the answer`).toBe(false);
      }
    }
  });

  it('has a plain, short fun fact for every question', () => {
    for (const q of ALL_QUESTIONS) {
      expect(q.fact.trim().length, `${q.id} has no fun fact`).toBeGreaterThan(20);
      expect(q.fact.length, `${q.id} fun fact too long for the card`).toBeLessThanOrEqual(320);
      expect(q.fact, `${q.id} fun fact should not use dashes`).not.toMatch(/[\u2012-\u2015]| - |--/);
      expect(q.fact, `${q.id} fun fact should end with a full stop`).toMatch(/[.!?]$/);
      expect(q.fact.trim(), q.id).toBe(q.fact);
    }
  });

  it('has well-formed packs', () => {
    const ids = PACKS.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of PACKS) {
      expect(p.added, p.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const topic of Object.keys(p.topics)) expect(TILE_TOPIC_NAMES, `${p.id}: unknown tile topic "${topic}"`).toContain(topic);
    }
  });
});
