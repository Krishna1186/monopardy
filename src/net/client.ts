import type { Action, AnyAction, GameState, PlayerId } from '../shared/types';
import { createGame, reduce } from '../engine/reducer';
import { TIMING } from '../engine/config';
import { randomSeed } from '../engine/rng';
import { clearSeenLookup, setSeenLookup } from '../engine/questions';
import { SeenHistory } from './seenHistory';
import type { NetMessage, Transport } from './transport';

export type RoomStatus = 'idle' | 'connecting' | 'open' | 'playing' | 'error';

export interface ClientSnapshot {
  state: GameState | null;
  myId: PlayerId;
  isHost: boolean;
  status: RoomStatus;
  error: string | null;
  /** Last action rejection for this client, e.g. "Not your turn". Cleared on the next state. */
  notice: string | null;
  /** host clock minus local clock, add it to Date.now() to compare with deadlines */
  clockOffset: number;
  /** peers currently connected to the channel */
  peers: PlayerId[];
}

/** How long a joiner keeps looking for the host. Long, because a phone host that
 * switched apps (e.g. to share the invite on WhatsApp) is suspended until it returns. */
const JOIN_TIMEOUT_MS = 60000;
const JOIN_RETRY_MS = 2500;
const JOIN_SLOW_NOTICE_MS = 6000;
const HOST_GRACE_MS = 4000;

/**
 * Host-authoritative game session over a Transport.
 *
 * The host (room creator, or whoever takes over if they drop) runs the
 * reducer, drives timers with TICK and broadcasts the whole state after every
 * change. Everyone else sends actions and renders the state they receive.
 */
export class GameClient {
  private state: GameState | null = null;
  private status: RoomStatus = 'idle';
  private error: string | null = null;
  private notice: string | null = null;
  private clockOffset = 0;
  private peers: PlayerId[] = [];
  private listeners = new Set<(s: ClientSnapshot) => void>();
  private tickTimer: ReturnType<typeof setInterval> | null = null;
  private joinTimer: ReturnType<typeof setInterval> | null = null;
  private onVisible = () => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    // Coming back from the background (iOS suspends the tab): resync with the room.
    if (this.isHost) this.broadcast();
    else this.transport.send({ t: 'hello', from: this.myId });
  };
  private hostMissingSince: number | null = null;
  private snapshot: ClientSnapshot;
  /** Questions anyone in the room has seen in earlier games. */
  readonly history: SeenHistory;
  /** Peers whose history we have merged (and answered with ours). */
  private historyFrom = new Set<PlayerId>();
  private lastSeenQuestion: string | null = null;
  /** Extra seats played from this browser (hot-seat). */
  readonly localIds: PlayerId[];

  constructor(
    private readonly transport: Transport,
    readonly roomCode: string,
    readonly myId: PlayerId,
    private readonly myName: string,
    private readonly creating: boolean,
    history?: SeenHistory,
  ) {
    this.history = history ?? new SeenHistory();
    setSeenLookup(this.history.lookup);
    this.localIds = [myId];
    this.snapshot = this.makeSnapshot();
  }

  /* ---------------- public API ---------------- */

  subscribe(cb: (s: ClientSnapshot) => void): () => void {
    this.listeners.add(cb);
    cb(this.snapshot);
    return () => this.listeners.delete(cb);
  }

  getSnapshot(): ClientSnapshot {
    return this.snapshot;
  }

  get isHost(): boolean {
    return !!this.state && this.state.hostId === this.myId;
  }

  async start(): Promise<void> {
    this.setStatus('connecting');
    this.transport.onMessage((m) => this.onMessage(m));
    this.transport.onPeers((ids) => this.onPeers(ids));
    try {
      await this.transport.connect();
    } catch (e) {
      this.fail(e instanceof Error ? e.message : 'Connection failed');
      return;
    }
    this.shareHistory();
    if (this.creating) {
      this.state = createGame(this.roomCode, randomSeed());
      this.applyAsHost({ type: 'JOIN', name: this.myName }, this.myId);
      this.startTicking();
    } else {
      const startedAt = Date.now();
      const knock = () => {
        if (this.state?.players.some((p) => p.id === this.myId)) {
          if (this.joinTimer) clearInterval(this.joinTimer);
          this.joinTimer = null;
          return;
        }
        const waited = Date.now() - startedAt;
        const limit = this.transport.kind === 'local' ? JOIN_SLOW_NOTICE_MS : JOIN_TIMEOUT_MS;
        if (waited >= limit) {
          if (this.joinTimer) clearInterval(this.joinTimer);
          this.joinTimer = null;
          this.fail(this.transport.kind === 'local'
            ? 'Room not found. Online play is not set up on this site yet, so rooms only work between tabs of the same browser.'
            : 'Room not found. Check the code, and make sure the host has the game open on screen.');
          return;
        }
        if (waited >= JOIN_SLOW_NOTICE_MS && !this.state && this.notice === null) {
          this.notice = 'Waiting for the host. If they switched apps, ask them to come back to the game.';
          this.emit();
        }
        this.transport.send({ t: 'hello', from: this.myId });
        this.transport.send({ t: 'action', from: this.myId, action: { type: 'JOIN', name: this.myName } });
      };
      knock();
      this.joinTimer = setInterval(knock, JOIN_RETRY_MS);
    }
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', this.onVisible);
  }

  /** Sends an action as `as` (defaults to me). `as` must be one of localIds. */
  dispatch(action: Action, as: PlayerId = this.myId): void {
    if (!this.localIds.includes(as)) return;
    if (this.isHost) this.applyAsHost(action, as);
    else this.transport.send({ t: 'action', from: as, action });
  }

  /** Hot-seat: adds another player who plays from this browser. Lobby only. */
  addLocalPlayer(name: string): PlayerId | null {
    if (!this.state || this.state.phase !== 'lobby' || this.state.players.length >= 4) return null;
    const id = `${this.myId}~${this.localIds.length}`;
    this.localIds.push(id);
    this.dispatch({ type: 'JOIN', name }, id);
    return id;
  }

  /** Milliseconds left until a host deadline, using the host clock. */
  msUntil(deadline: number | null): number {
    if (deadline === null) return 0;
    return Math.max(0, deadline - (Date.now() + this.clockOffset));
  }

  leave(): void {
    for (const id of this.localIds) this.dispatch({ type: 'LEAVE' }, id);
    this.stopTicking();
    if (this.joinTimer) clearInterval(this.joinTimer);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', this.onVisible);
    this.transport.close();
    this.listeners.clear();
    clearSeenLookup(this.history.lookup);
  }

  /* ---------------- internals ---------------- */

  private onMessage(m: NetMessage) {
    switch (m.t) {
      case 'action':
        if (this.isHost) this.applyAsHost(m.action, m.from);
        break;
      case 'hello':
        if (this.isHost && this.state) this.broadcast();
        break;
      case 'state': {
        if (m.from === this.myId) return;
        const incoming = m.state;
        const cur = this.state;
        // Only ever move forward. Host hand-over bumps the version, so a host that
        // wakes up from the background with an old state cannot overwrite the room.
        if (cur && incoming.version <= cur.version && incoming.hostId === cur.hostId) return;
        if (cur && incoming.version < cur.version) return;
        this.state = incoming;
        this.clockOffset = m.sentAt - Date.now();
        this.notice = null;
        if (this.joinTimer && incoming.players.some((p) => p.id === this.myId)) {
          clearInterval(this.joinTimer);
          this.joinTimer = null;
        }
        if (this.isHost) this.startTicking();
        else this.stopTicking();
        this.syncStatus();
        this.emit();
        break;
      }
      case 'history':
        this.history.merge(m.seen);
        if (!this.historyFrom.has(m.from)) {
          // First time we hear from this player: answer once so they learn our history too.
          this.historyFrom.add(m.from);
          this.shareHistory();
        }
        break;
      case 'error':
        if (!this.localIds.includes(m.to)) return;
        if (!this.state?.players.some((p) => p.id === m.to) && m.to === this.myId) {
          this.fail(m.message);
        } else {
          this.notice = m.message;
          this.emit();
        }
        break;
    }
  }

  private onPeers(ids: PlayerId[]) {
    this.peers = ids;
    const s = this.state;
    if (s && this.isHost) {
      const connected = s.players.filter((p) => ids.includes(p.id.split('~')[0])).map((p) => p.id);
      this.applyAsHost({ type: 'PRESENCE', connected }, null);
    }
    this.checkHost();
    this.emit();
  }

  /** If the host vanished, the earliest-joined connected player takes over. */
  private checkHost() {
    const s = this.state;
    if (!s || !s.hostId || this.isHost) {
      this.hostMissingSince = null;
      return;
    }
    const hostPeer = s.hostId.split('~')[0];
    if (this.peers.includes(hostPeer)) {
      this.hostMissingSince = null;
      return;
    }
    const now = Date.now();
    if (this.hostMissingSince === null) {
      this.hostMissingSince = now;
      setTimeout(() => this.checkHost(), HOST_GRACE_MS + 100);
      return;
    }
    if (now - this.hostMissingSince < HOST_GRACE_MS) return;
    const successor = s.players
      .filter((p) => this.peers.includes(p.id) && !p.id.includes('~'))
      .sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (successor?.id === this.myId) {
      // clockOffset already maps our clock onto the old host's, so deadlines carry over.
      this.applyAsHost({ type: 'SET_HOST', playerId: this.myId }, null);
      const connected = s.players.filter((p) => this.peers.includes(p.id.split('~')[0])).map((p) => p.id);
      this.applyAsHost({ type: 'PRESENCE', connected }, null);
      this.startTicking();
    }
  }

  private applyAsHost(action: AnyAction, from: PlayerId | null) {
    if (!this.state) return;
    const now = Date.now() + this.clockOffset;
    const r = reduce(this.state, action, from, now);
    if (r.error) {
      if (from && this.localIds.includes(from)) {
        this.notice = r.error;
        this.emit();
      } else if (from) {
        this.transport.send({ t: 'error', from: this.myId, to: from, message: r.error });
      }
      return;
    }
    if (r.state === this.state) return;
    this.state = r.state;
    this.notice = null;
    this.broadcast();
    this.syncStatus();
    this.emit();
  }

  private shareHistory() {
    this.transport.send({ t: 'history', from: this.myId, seen: this.history.recent() });
  }

  /** Every device remembers each question it was shown, host or not. */
  private noteSeen() {
    const id = this.state?.activeQuestion?.question.id ?? null;
    if (id && id !== this.lastSeenQuestion) this.history.record(id, Date.now());
    this.lastSeenQuestion = id;
  }

  private broadcast() {
    if (!this.state) return;
    this.transport.send({ t: 'state', from: this.myId, state: this.state, sentAt: Date.now() + this.clockOffset });
  }

  private startTicking() {
    if (this.tickTimer) return;
    this.tickTimer = setInterval(() => {
      if (this.isHost) this.applyAsHost({ type: 'TICK' }, null);
      else this.stopTicking();
    }, TIMING.tickMs);
  }

  private stopTicking() {
    if (this.tickTimer) clearInterval(this.tickTimer);
    this.tickTimer = null;
  }

  private syncStatus() {
    if (this.status === 'error' || !this.state) return;
    this.status = this.state.phase === 'lobby' ? 'open' : 'playing';
  }

  private setStatus(s: RoomStatus) {
    this.status = s;
    this.emit();
  }

  private fail(message: string) {
    this.error = message;
    this.status = 'error';
    this.stopTicking();
    this.emit();
  }

  private makeSnapshot(): ClientSnapshot {
    return {
      state: this.state,
      myId: this.myId,
      isHost: this.isHost,
      status: this.status,
      error: this.error,
      notice: this.notice,
      clockOffset: this.clockOffset,
      peers: this.peers,
    };
  }

  private emit() {
    this.noteSeen();
    this.snapshot = this.makeSnapshot();
    for (const cb of this.listeners) cb(this.snapshot);
  }
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function makeRoomCode(): string {
  let code = '';
  for (let i = 0; i < 5; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  return code;
}

export function normaliseRoomCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
}

export function makePlayerId(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
