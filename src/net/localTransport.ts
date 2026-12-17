import type { PlayerId } from '../shared/types';
import type { NetMessage, Transport } from './transport';

type Wire = { kind: 'msg'; msg: NetMessage } | { kind: 'ping'; from: PlayerId } | { kind: 'bye'; from: PlayerId };

const HEARTBEAT_MS = 1000;
const PEER_TIMEOUT_MS = 3500;

/**
 * Same-browser transport over BroadcastChannel. Open the game in several tabs
 * to play "online" without any keys. Presence is emulated with heartbeats.
 */
export class LocalTransport implements Transport {
  readonly kind = 'local' as const;
  private bc: BroadcastChannel | null = null;
  private lastSeen = new Map<PlayerId, number>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private messageCbs: ((m: NetMessage) => void)[] = [];
  private peerCbs: ((ids: PlayerId[]) => void)[] = [];
  private lastPeers = '';

  constructor(private readonly roomCode: string, private readonly myId: PlayerId) {}

  async connect(): Promise<void> {
    const bc = new BroadcastChannel(`monopardy:room:${this.roomCode}`);
    this.bc = bc;
    bc.onmessage = (e: MessageEvent<Wire>) => {
      const w = e.data;
      if (w.kind === 'msg') {
        this.seen(w.msg.from);
        for (const cb of this.messageCbs) cb(w.msg);
      } else if (w.kind === 'ping') {
        this.seen(w.from);
      } else if (w.kind === 'bye') {
        this.lastSeen.delete(w.from);
        this.emitPeers();
      }
    };
    this.lastSeen.set(this.myId, Number.POSITIVE_INFINITY);
    this.post({ kind: 'ping', from: this.myId });
    this.timer = setInterval(() => {
      this.post({ kind: 'ping', from: this.myId });
      const now = Date.now();
      for (const [id, at] of this.lastSeen) if (now - at > PEER_TIMEOUT_MS) this.lastSeen.delete(id);
      this.emitPeers();
    }, HEARTBEAT_MS);
    this.emitPeers();
  }

  private post(w: Wire) {
    this.bc?.postMessage(w);
  }

  private seen(id: PlayerId) {
    const isNew = !this.lastSeen.has(id);
    if (id !== this.myId) this.lastSeen.set(id, Date.now());
    if (isNew) this.emitPeers();
  }

  private emitPeers() {
    const ids = [...this.lastSeen.keys()].sort();
    const key = ids.join(',');
    if (key === this.lastPeers) return;
    this.lastPeers = key;
    for (const cb of this.peerCbs) cb(ids);
  }

  send(msg: NetMessage): void {
    this.post({ kind: 'msg', msg });
  }

  onMessage(cb: (m: NetMessage) => void): void {
    this.messageCbs.push(cb);
  }

  onPeers(cb: (ids: PlayerId[]) => void): void {
    this.peerCbs.push(cb);
    cb([...this.lastSeen.keys()].sort());
  }

  close(): void {
    this.post({ kind: 'bye', from: this.myId });
    if (this.timer) clearInterval(this.timer);
    this.bc?.close();
    this.bc = null;
    this.messageCbs = [];
    this.peerCbs = [];
  }
}
