import { afterEach, describe, expect, it } from 'vitest';
import { drawChanceQuestion, drawTileQuestion, pickFrom, setSeenLookup } from './questions';
import { TILE_QUESTIONS } from '../data/questions';
import { Rng } from './rng';

afterEach(() => setSeenLookup(null));

const pool = TILE_QUESTIONS.filter((q) => q.topic === 'Cricket' && q.difficulty === 'easy');

describe('question selection', () => {
  it('never repeats within a game until the pool is exhausted', () => {
    const used: string[] = [];
    const rng = new Rng(7);
    const ids = pool.map(() => drawTileQuestion('Cricket', 'easy', used, rng).id);
    expect(new Set(ids).size).toBe(pool.length);
    // Next draw recycles the pool without touching other topics' entries.
    used.push('other-topic-id');
    drawTileQuestion('Cricket', 'easy', used, rng);
    expect(used).toContain('other-topic-id');
    expect(used.filter((id) => id.startsWith('cricket-'))).toHaveLength(1);
  });

  it('prefers questions nobody in the room has seen', () => {
    const fresh = pool[pool.length - 1];
    setSeenLookup((id) => (id === fresh.id ? undefined : 1000));
    for (let seed = 1; seed < 30; seed++) expect(pickFrom(pool, [], new Rng(seed)).id).toBe(fresh.id);
  });

  it('falls back to the questions seen longest ago', () => {
    const seenAt = new Map(pool.map((q, i) => [q.id, (i + 1) * 1000]));
    setSeenLookup((id) => seenAt.get(id));
    const oldestQuarter = new Set(pool.slice(0, Math.ceil(pool.length / 4)).map((q) => q.id));
    for (let seed = 1; seed < 30; seed++) expect(oldestQuarter.has(pickFrom(pool, [], new Rng(seed)).id)).toBe(true);
  });

  it('is deterministic for the same seed and history', () => {
    const a = drawChanceQuestion('medium', [], new Rng(42));
    const b = drawChanceQuestion('medium', [], new Rng(42));
    expect(a).toEqual(b);
  });

  it('gives 15 different questions to 15 landings on one tile', () => {
    const used: string[] = [];
    const rng = new Rng(3);
    const ids = Array.from({ length: 15 }, () => drawTileQuestion('Bollywood', 'medium', used, rng).id);
    expect(new Set(ids).size).toBe(15);
  });
});
