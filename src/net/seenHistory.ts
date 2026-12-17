/**
 * Remembers which questions this device has seen, across games, so the host
 * can serve fresh ones. Stored in localStorage as { id: hoursSinceEpoch }.
 *
 * In a room, every player shares their recent history with a 'history'
 * message; each client keeps a merged copy for the room, so whoever is host
 * (including after a handover) avoids what anyone at the table has seen.
 */

const STORAGE_KEY = 'monopardy.seen.v1';
/** Most questions kept on a device. The full bank is ~930, so this covers a lot of play. */
export const MAX_STORED = 1500;
/** Most entries shared in one 'history' message, newest first. Keeps the broadcast to roughly 20 KB. */
export const MAX_SHARED = 600;

const HOUR = 3_600_000;
export const toHours = (ms: number) => Math.floor(ms / HOUR);

/** [question id, hours since epoch] */
export type SeenEntry = [string, number];

interface Store {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function defaultStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export class SeenHistory {
  /** This device's own history (persisted). */
  private own = new Map<string, number>();
  /** Own history merged with every peer's (in memory, this room only). */
  private room = new Map<string, number>();

  constructor(private readonly store: Store | null = defaultStore()) {
    this.load();
  }

  /** When anyone in the room last saw the question, in epoch ms. */
  lookup = (id: string): number | undefined => {
    const h = this.room.get(id);
    return h === undefined ? undefined : h * HOUR;
  };

  record(id: string, atMs: number): void {
    const h = toHours(atMs);
    this.own.delete(id); // re-insert so Map order stays oldest -> newest
    this.own.set(id, h);
    this.bump(id, h);
    while (this.own.size > MAX_STORED) this.own.delete(this.own.keys().next().value!);
    this.save();
  }

  /** Newest entries first, for sharing with the room. */
  recent(limit = MAX_SHARED): SeenEntry[] {
    return [...this.own.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
  }

  merge(entries: unknown): void {
    if (!Array.isArray(entries)) return;
    for (const e of entries.slice(0, MAX_SHARED)) {
      if (Array.isArray(e) && typeof e[0] === 'string' && e[0].length <= 64 && Number.isFinite(e[1])) this.bump(e[0], e[1]);
    }
  }

  get size(): number {
    return this.room.size;
  }

  private bump(id: string, h: number) {
    const cur = this.room.get(id);
    if (cur === undefined || h > cur) this.room.set(id, h);
  }

  private load() {
    if (!this.store) return;
    try {
      const raw = JSON.parse(this.store.getItem(STORAGE_KEY) ?? '{}') as Record<string, number>;
      const entries = Object.entries(raw).filter(([, h]) => Number.isFinite(h)).sort((a, b) => a[1] - b[1]);
      for (const [id, h] of entries.slice(-MAX_STORED)) {
        this.own.set(id, h);
        this.bump(id, h);
      }
    } catch {
      /* corrupt or blocked storage: start fresh */
    }
  }

  private save() {
    if (!this.store) return;
    try {
      this.store.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(this.own)));
    } catch {
      /* storage full or blocked: history just will not persist */
    }
  }
}
