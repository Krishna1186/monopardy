import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlayerId } from '../shared/types';
import { GameClient } from './client';
import { SeenHistory } from './seenHistory';
import type { NetMessage, Transport } from './transport';

/** In-memory room shared by several clients. */
class Hub {
  members = new Map<PlayerId, MemoryTransport>();
  peers() { return [...this.members.keys()]; }
  presence() { for (const m of this.members.values()) m.peersChanged(this.peers()); }
}
class MemoryTransport implements Transport {
  readonly kind = 'supabase' as const;
  private msgCbs: ((m: NetMessage) => void)[] = [];
  private peerCbs: ((ids: PlayerId[]) => void)[] = [];
  /** network conditions for messages this client sends and receives */
  drop = 0;
  maxDelayMs = 0;
  /** a suspended (backgrounded) tab neither sends nor receives */
  asleep = false;
  constructor(private hub: Hub, private id: PlayerId, private rnd: () => number = Math.random) {}
  async connect() { this.hub.members.set(this.id, this); this.hub.presence(); }
  send(msg: NetMessage) {
    if (this.asleep) return;
    const copy = structuredClone(msg);
    for (const [id, m] of this.hub.members) {
      if (id === this.id) continue;
      if (this.rnd() < Math.max(this.drop, m.drop)) continue;
      const delay = Math.floor(this.rnd() * Math.max(this.maxDelayMs, m.maxDelayMs));
      const deliver = () => { if (!m.asleep) m.msgCbs.forEach((cb) => cb(structuredClone(copy))); };
      if (delay > 0) setTimeout(deliver, delay);
      else queueMicrotask(deliver);
    }
  }
  onMessage(cb: (m: NetMessage) => void) { this.msgCbs.push(cb); }
  onPeers(cb: (ids: PlayerId[]) => void) { this.peerCbs.push(cb); }
  peersChanged(ids: PlayerId[]) { this.peerCbs.forEach((cb) => cb(ids)); }
  close() { this.hub.members.delete(this.id); this.hub.presence(); }
}

const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

afterEach(() => vi.useRealTimers());

describe('GameClient', () => {
  it('lets players join a host, start, and see the same state', async () => {
    const hub = new Hub();
    const host = new GameClient(new MemoryTransport(hub, 'a'), 'ROOM1', 'a', 'Asha', true);
    await host.start();
    const guest = new GameClient(new MemoryTransport(hub, 'b'), 'ROOM1', 'b', 'Bilal', false);
    await guest.start();
    await flush();
    expect(host.getSnapshot().state!.players.map((p) => p.name)).toEqual(['Asha', 'Bilal']);
    expect(guest.getSnapshot().state!.players).toHaveLength(2);
    expect(guest.getSnapshot().status).toBe('open');

    guest.dispatch({ type: 'START' });
    await flush();
    expect(guest.getSnapshot().notice).toMatch(/host/);

    host.dispatch({ type: 'START' });
    await flush();
    expect(guest.getSnapshot().state!.phase).toBe('rolling');
    expect(guest.getSnapshot().status).toBe('playing');

    host.dispatch({ type: 'ROLL' });
    await flush();
    expect(guest.getSnapshot().state!.lastMove!.playerId).toBe('a');
    host.leave();
    guest.leave();
  });

  it('rejects a fifth player', async () => {
    const hub = new Hub();
    const host = new GameClient(new MemoryTransport(hub, 'h'), 'R', 'h', 'H', true);
    await host.start();
    for (const id of ['b', 'c', 'd']) {
      await new GameClient(new MemoryTransport(hub, id), 'R', id, id, false).start();
    }
    await flush();
    const late = new GameClient(new MemoryTransport(hub, 'e'), 'R', 'e', 'E', false);
    await late.start();
    await flush();
    expect(late.getSnapshot().status).toBe('error');
    expect(late.getSnapshot().error).toBe('Room is full');
  });

  it('supports hot-seat players on one browser', async () => {
    const hub = new Hub();
    const host = new GameClient(new MemoryTransport(hub, 'h'), 'R', 'h', 'H', true);
    await host.start();
    const second = host.addLocalPlayer('Second')!;
    host.dispatch({ type: 'START' });
    expect(host.getSnapshot().state!.players).toHaveLength(2);
    host.dispatch({ type: 'ROLL' }); // h's turn
    expect(host.getSnapshot().state!.phase).toBe('moving');
    expect(second).toContain('~');
  });

  it('hands hosting to the next player when the host drops', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
    const hub = new Hub();
    const host = new GameClient(new MemoryTransport(hub, 'a'), 'R', 'a', 'A', true);
    await host.start();
    const b = new GameClient(new MemoryTransport(hub, 'b'), 'R', 'b', 'B', false);
    await b.start();
    await flush();
    host.dispatch({ type: 'START' });
    await flush();
    host.leave();
    await flush();
    vi.advanceTimersByTime(5000);
    await flush();
    expect(b.isHost).toBe(false); // a short silence is lag, not a lost host
    vi.advanceTimersByTime(12000);
    await flush();
    expect(b.isHost).toBe(true);
    expect(b.getSnapshot().state!.players.find((p) => p.id === 'a')!.connected).toBe(false);
    b.leave();
  });

  it('shares question history so the host avoids what any player has seen', async () => {
    const hub = new Hub();
    const hostHistory = new SeenHistory(null);
    const guestHistory = new SeenHistory(null);
    guestHistory.record('guest-saw-this', Date.now());
    const host = new GameClient(new MemoryTransport(hub, 'a'), 'ROOM2', 'a', 'Asha', true, hostHistory);
    await host.start();
    const guest = new GameClient(new MemoryTransport(hub, 'b'), 'ROOM2', 'b', 'Bilal', false, guestHistory);
    await guest.start();
    hostHistory.record('host-saw-this', Date.now());
    await flush();
    expect(hostHistory.lookup('guest-saw-this')).toBeDefined();
    expect(guestHistory.lookup('host-saw-this')).toBeUndefined(); // host shared before recording it
    host.leave();
    guest.leave();
  });

  it('records every question shown on each device', async () => {
    const hub = new Hub();
    const hostHistory = new SeenHistory(null);
    const guestHistory = new SeenHistory(null);
    const host = new GameClient(new MemoryTransport(hub, 'a'), 'ROOM3', 'a', 'Asha', true, hostHistory);
    await host.start();
    const guest = new GameClient(new MemoryTransport(hub, 'b'), 'ROOM3', 'b', 'Bilal', false, guestHistory);
    await guest.start();
    await flush();
    host.dispatch({ type: 'START' });
    await flush();
    // Play turns (fast-forwarding host timers) until a question is on screen.
    vi.useFakeTimers({ toFake: ['Date'] });
    let qid: string | undefined;
    for (let i = 0; i < 200 && !qid; i++) {
      const s = host.getSnapshot().state!;
      if (s.phase === 'rolling') (s.currentPlayerId === 'a' ? host : guest).dispatch({ type: 'ROLL' });
      else {
        vi.setSystemTime(Date.now() + 30_000);
        host['applyAsHost']({ type: 'TICK' }, null);
      }
      await flush();
      qid = host.getSnapshot().state!.activeQuestion?.question.id;
    }
    expect(qid).toBeDefined();
    await flush();
    expect(hostHistory.lookup(qid!)).toBeDefined();
    expect(guestHistory.lookup(qid!)).toBeDefined();
    host.leave();
    guest.leave();
  });
});

describe('joining a backgrounded host', () => {
  it('keeps knocking until the host comes back', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
    const hub = new Hub();
    const host = new GameClient(new MemoryTransport(hub, 'h'), 'R', 'h', 'H', true);
    await host.start();
    // Host app is suspended: it stops receiving messages.
    const hostT = hub.members.get('h')!;
    hub.members.delete('h');
    const guest = new GameClient(new MemoryTransport(hub, 'g'), 'R', 'g', 'G', false);
    await guest.start();
    vi.advanceTimersByTime(10000);
    await flush();
    expect(guest.getSnapshot().status).toBe('connecting');
    expect(guest.getSnapshot().notice).toMatch(/Waiting for the host/);
    hub.members.set('h', hostT); // host returns
    vi.advanceTimersByTime(3000);
    await flush();
    expect(guest.getSnapshot().state!.players.map((p) => p.id)).toEqual(['h', 'g']);
    host.leave();
    guest.leave();
  });

  describe('bad networks', () => {
    /** deterministic random numbers so failures reproduce */
    const seeded = (seed: number) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    const run = async (ms: number) => { for (let t = 0; t < ms; t += 100) { vi.advanceTimersByTime(100); await flush(); } };
    const same = (a: GameClient, b: GameClient) => {
      const x = a.getSnapshot().state!; const y = b.getSnapshot().state!;
      return x.version === y.version && x.hostId === y.hostId && JSON.stringify(x) === JSON.stringify(y);
    };

    async function room(rnd: () => number) {
      const hub = new Hub();
      const ta = new MemoryTransport(hub, 'a', rnd);
      const tb = new MemoryTransport(hub, 'b', rnd);
      const host = new GameClient(ta, 'R', 'a', 'A', true);
      await host.start();
      const guest = new GameClient(tb, 'R', 'b', 'B', false);
      await guest.start();
      await run(500);
      host.dispatch({ type: 'START' });
      await run(500);
      return { hub, ta, tb, host, guest };
    }

    it('converges under lag and 30% message loss, and guest actions still land', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
      const { ta, tb, host, guest } = await room(seeded(7));
      ta.drop = tb.drop = 0.3;
      ta.maxDelayMs = tb.maxDelayMs = 900;
      // play a stretch of turns: whoever's turn it is rolls, questions time out
      let guestMoves = 0;
      let lastMoveId = -1;
      for (let i = 0; i < 150; i++) {
        const mv = host.getSnapshot().state!.lastMove;
        if (mv && mv.id !== lastMoveId) { lastMoveId = mv.id; if (mv.playerId === 'b') guestMoves++; }
        const st = host.getSnapshot().state!;
        if (st.phase === 'rolling') (st.currentPlayerId === 'b' ? guest : host).dispatch({ type: 'ROLL' });
        if (st.phase === 'rent') (st.currentPlayerId === 'b' ? guest : host).dispatch({ type: 'PAY_RENT' });
        if (st.phase === 'buy') (st.pendingBuy?.playerId === 'b' ? guest : host).dispatch({ type: 'PASS' });
        await run(3000);
      }
      expect(guestMoves).toBeGreaterThan(3); // the guest's rolls got through
      ta.drop = tb.drop = 0;
      await run(6000);
      expect(same(host, guest)).toBe(true);
      expect(guest.isHost).toBe(false);
      host.leave(); guest.leave();
    });

    it('does not take over from a host whose presence flickers while it keeps beating', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
      const { ta, host, guest } = await room(seeded(3));
      ta.peersChanged(['a']); // host loses sight of nobody, but the guest sees the host vanish
      (guest as unknown as { onPeers(ids: string[]): void }).onPeers(['b']);
      await run(60000);
      expect(guest.isHost).toBe(false);
      expect(host.isHost).toBe(true);
      host.leave(); guest.leave();
    });

    it('a host that was asleep comes back, sees the new host and steps down', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
      const { hub, ta, host, guest } = await room(seeded(5));
      ta.asleep = true; // iPhone host switched apps
      hub.members.delete('a'); hub.presence();
      await run(20000);
      expect(guest.isHost).toBe(true);
      guest.dispatch({ type: 'ROLL' }); // the game moves on without the old host
      await run(1000);
      // the old host wakes up with its stale state, still believing it hosts
      ta.asleep = false;
      hub.members.set('a', ta); hub.presence();
      (host as unknown as { onVisible(): void }).onVisible();
      await run(5000);
      expect(host.isHost).toBe(false);
      expect(guest.isHost).toBe(true);
      expect(same(host, guest)).toBe(true);
      host.leave(); guest.leave();
    });

    it('never auto-rolls a connected player, however long they take', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date'] });
      const { host, guest } = await room(seeded(9));
      const before = host.getSnapshot().state!;
      await run(5 * 60000);
      const after = host.getSnapshot().state!;
      expect(after.phase).toBe('rolling');
      expect(after.currentPlayerId).toBe(before.currentPlayerId);
      expect(after.lastMove).toBeNull();
      host.leave(); guest.leave();
    });
  });
});
