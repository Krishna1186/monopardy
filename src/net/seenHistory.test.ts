import { describe, expect, it } from 'vitest';
import { MAX_SHARED, MAX_STORED, SeenHistory } from './seenHistory';

class MemStore {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
}

const H = 3_600_000;

describe('SeenHistory', () => {
  it('persists what this device saw across sessions', () => {
    const store = new MemStore();
    const a = new SeenHistory(store);
    a.record('q1', 10 * H);
    const b = new SeenHistory(store);
    expect(b.lookup('q1')).toBe(10 * H);
    expect(b.lookup('q2')).toBeUndefined();
  });

  it('merges peers into the room view without persisting them', () => {
    const store = new MemStore();
    const a = new SeenHistory(store);
    a.merge([['peer-q', 50], ['bad'], [42, 1], ['x'.repeat(100), 1]]);
    expect(a.lookup('peer-q')).toBe(50 * H);
    expect(a.size).toBe(1);
    expect(new SeenHistory(store).lookup('peer-q')).toBeUndefined();
  });

  it('keeps the newest sighting and caps storage and sharing', () => {
    const a = new SeenHistory(new MemStore());
    for (let i = 0; i < MAX_STORED + 50; i++) a.record(`q${i}`, i * H);
    expect(a.recent()).toHaveLength(MAX_SHARED);
    expect(a.recent()[0][0]).toBe(`q${MAX_STORED + 49}`);
    a.merge([['q5', 1]]);
    expect(a.lookup('q5')).toBe(5 * H);
    expect(JSON.stringify(a.recent()).length).toBeLessThan(25_000);
  });

  it('works without storage', () => {
    const a = new SeenHistory(null);
    a.record('q', H);
    expect(a.lookup('q')).toBe(H);
  });
});
