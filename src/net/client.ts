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
  /** someone in the room runs a newer build: this page should reload */
  updateAvailable: boolean;
}

export const BUILD_ID: string = typeof __BUILD_ID__ === 'string' ? __BUILD_ID__ : 'dev';
const buildTime = (b?: string) => (b && b !== 'dev' ? parseInt(b, 36) : 0);

/** How long a joiner keeps looking for the host. Long, because a phone host that
 * switched apps (e.g. to share the invite on WhatsApp) is suspended until it returns. */
const JOIN_TIMEOUT_MS = 60000;
const JOIN_RETRY_MS = 2500;
const JOIN_SLOW_NOTICE_MS = 6000;
/** Host heartbeat. Guests that miss a state notice the version gap and ask again. */
const BEAT_MS = 1500;
/** A guest asks for the state if it has heard nothing from the host for this long. */
const RESYNC_AFTER_MS = 4000;
/** Take over only after the host has been silent this long and is gone from presence... */
const HOST_SILENT_MS = 15000;
/** ...or silent this long even if presence still lists it (a frozen tab). */
const HOST_FROZEN_MS = 45000;
/** Unacked actions are resent this often, this many times. */
const RESEND_MS = 1200;
const RESEND_TRIES = 4;

/** True when `a` should replace `b`: a newer host term wins, then a newer version. */
export function isNewer(a: GameState, b: GameState | null): boolean {
  if (!b) return true;
  const ta = a.hostTerm ?? 0;
  const tb = b.hostTerm ?? 0;
  if (ta !== tb) return ta > tb;
  if (a.hostId !== b.hostId) {
    // Two hosts in the same term (both took over at once): the lower id wins.
    return (a.hostId ?? '') < (b.hostId ?? '');
  }
  return a.version > b.version;
}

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
  private syncTimer: ReturnType<typeof setInterval> | null = null;
  /** last time we heard anything from the current host (local clock) */
  private lastHostMsg = Date.now();
  private lastHello = 0;
  private lastBeat = 0;
  /** this browser's id for action acks, and its next action number */
  private readonly cid = Math.random().toString(36).slice(2, 10);
  private seq = 0;
  private pending = new Map<number, { msg: NetMessage; sentAt: number; tries: number }>();
  /** host side: actions already handled, `${cid}:${seq}` -> local time */
  private handled = new Map<string, number>();
  private joinTimer: ReturnType<typeof setInterval> | null = null;
  private updateAvailable = false;
  private onVisible = () => {
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    // Coming back from the background (iOS suspends the tab, and may have killed
    // the socket): make sure the channel is live, then pull the whole state.
    // Ask even as host: someone may have taken over while we were away.
    // Our own timers were frozen too, so do not mistake that gap for a silent host.
    this.lastHostMsg = Date.now();
    this.transport.refresh?.();
    if (this.isHost) this.broadcast();
    this.hello(true);
  };
  private onResumeEvents = ['visibilitychange', 'focus', 'online', 'pageshow'] as const;
  private noteBuild(build?: string) {
    if (!this.updateAvailable && buildTime(build) > buildTime(BUILD_ID)) {
      this.updateAvailable = true;
      this.emit();
    }
  }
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
        this.transport.send({ t: 'hello', from: this.myId, build: BUILD_ID });
        this.transport.send({ t: 'action', from: this.myId, action: { type: 'JOIN', name: this.myName } });
      };
      knock();
      this.joinTimer = setInterval(knock, JOIN_RETRY_MS);
    }
    if (typeof window !== 'undefined') {
      for (const ev of this.onResumeEvents) (ev === 'visibilitychange' ? document : window).addEventListener(ev, this.onVisible);
    }
    this.transport.onReconnect?.(() => {
      // The channel dropped and came back: whatever we missed, fetch it now.
      this.lastHostMsg = Date.now();
      if (this.isHost) this.broadcast();
      this.hello(true);
    });
    this.syncTimer = setInterval(() => this.syncLoop(), 500);
  }

  /** Heartbeats, resyncs, action resends and host takeover, twice a second. */
  private syncLoop() {
    const now = Date.now();
    if (!this.state) return;
    if (this.isHost) {
      if (now - this.lastBeat >= BEAT_MS) {
        this.lastBeat = now;
        this.transport.send({
          t: 'beat', from: this.myId, term: this.state.hostTerm ?? 0, version: this.state.version, sentAt: now + this.clockOffset, build: BUILD_ID,
        });
      }
      for (const [k, at] of this.handled) if (now - at > 60000) this.handled.delete(k);
      return;
    }
    if (now - this.lastHostMsg >= RESYNC_AFTER_MS) this.hello();
    for (const [seq, p] of this.pending) {
      if (now - p.sentAt < RESEND_MS) continue;
      if (p.tries >= RESEND_TRIES) {
        this.pending.delete(seq);
        continue;
      }
      p.tries += 1;
      p.sentAt = now;
      this.transport.send(p.msg);
    }
    this.checkHost();
  }

  /**
   * host clock minus ours. Each sample is low by the message's travel time, so
   * keep the largest of the recent samples (the fastest message) and drop old
   * ones in case either clock drifts.
   */
  private clockSamples: { v: number; at: number }[] = [];
  private noteClock(sentAt: number) {
    const now = Date.now();
    this.clockSamples.push({ v: sentAt - now, at: now });
    this.clockSamples = this.clockSamples.filter((x) => now - x.at < 30000).slice(-20);
    this.clockOffset = Math.max(...this.clockSamples.map((x) => x.v));
  }

  /** Ask the host for the full state, at most once a second unless forced. */
  private hello(force = false) {
    const now = Date.now();
    if (!force && now - this.lastHello < 1000) return;
    this.lastHello = now;
    this.transport.send({ t: 'hello', from: this.myId, build: BUILD_ID });
  }

  /** Sends an action as `as` (defaults to me). `as` must be one of localIds. */
  dispatch(action: Action, as: PlayerId = this.myId): void {
    if (!this.localIds.includes(as)) return;
    if (this.isHost) {
      this.applyAsHost(action, as);
      return;
    }
    const seq = ++this.seq;
    const msg: NetMessage = { t: 'action', from: as, action, seq, cid: this.cid };
    this.pending.set(seq, { msg, sentAt: Date.now(), tries: 0 });
    this.transport.send(msg);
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
    if (this.syncTimer) clearInterval(this.syncTimer);
    this.syncTimer = null;
    this.pending.clear();
    if (typeof window !== 'undefined') {
      for (const ev of this.onResumeEvents) (ev === 'visibilitychange' ? document : window).removeEventListener(ev, this.onVisible);
    }
    this.transport.close();
    this.listeners.clear();
    clearSeenLookup(this.history.lookup);
  }

  /* ---------------- internals ---------------- */

  private onMessage(m: NetMessage) {
    switch (m.t) {
      case 'action': {
        if (!this.isHost) break;
        if (m.cid && m.seq !== undefined) {
          const key = `${m.cid}:${m.seq}`;
          const repeat = this.handled.has(key);
          this.handled.set(key, Date.now());
          this.transport.send({ t: 'ack', from: this.myId, cid: m.cid, seq: m.seq });
          if (repeat) break; // a resend of something we already applied
        }
        this.applyAsHost(m.action, m.from);
        break;
      }
      case 'ack':
        if (m.cid === this.cid) this.pending.delete(m.seq);
        break;
      case 'hello':
        this.noteBuild(m.build);
        if (this.isHost && this.state) this.broadcast();
        break;
      case 'beat': {
        if (m.from === this.myId) return;
        this.noteBuild(m.build);
        const cur = this.state;
        if (cur && m.from === cur.hostId) {
          this.lastHostMsg = Date.now();
          this.noteClock(m.sentAt);
        }
        const term = cur?.hostTerm ?? 0;
        // We are behind (missed a state) or someone else now hosts a newer term: fetch it.
        if (!cur || m.term > term || (m.term === term && m.version > cur.version && m.from === cur.hostId)) this.hello();
        break;
      }
      case 'state': {
        if (m.from === this.myId) return;
        this.noteBuild(m.build);
        const incoming = m.state;
        const cur = this.state;
        if (cur && incoming.hostId === cur.hostId && m.from === cur.hostId) this.lastHostMsg = Date.now();
        // Only ever move forward: newer host term first, then newer version. A host
        // that wakes up from the background with an old state cannot overwrite the room,
        // and on seeing a newer term it steps down.
        if (!isNewer(incoming, cur)) return;
        const wasHost = this.isHost;
        if (cur && incoming.hostId !== cur.hostId) this.clockSamples = []; // new host, new clock
        this.state = incoming;
        if (incoming.hostId !== this.myId) this.lastHostMsg = Date.now();
        if (wasHost && !this.isHost) this.handled.clear();
        this.noteClock(m.sentAt);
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

  /**
   * If the host has gone quiet, the earliest-joined connected player takes over.
   * Presence alone is not trusted (it flickers on a laggy phone): the host must
   * also have sent nothing, not even a heartbeat, for HOST_SILENT_MS.
   */
  private checkHost() {
    const s = this.state;
    if (!s || !s.hostId || this.isHost) return;
    const silent = Date.now() - this.lastHostMsg;
    const hostPeer = s.hostId.split('~')[0];
    const gone = !this.peers.includes(hostPeer);
    if (!(gone && silent >= HOST_SILENT_MS) && silent < HOST_FROZEN_MS) return;
    const successor = s.players
      .filter((p) => this.peers.includes(p.id) && !p.id.includes('~') && p.id !== s.hostId)
      .sort((a, b) => a.joinedAt - b.joinedAt)[0];
    if (successor?.id !== this.myId) return;
    // clockOffset already maps our clock onto the old host's; SET_HOST also gives
    // every running timer a grace period so nobody is moved by a stale deadline.
    this.applyAsHost({ type: 'SET_HOST', playerId: this.myId }, null);
    const connected = s.players.filter((p) => this.peers.includes(p.id.split('~')[0]) && p.id !== s.hostId).map((p) => p.id);
    this.applyAsHost({ type: 'PRESENCE', connected }, null);
    this.pending.clear();
    this.startTicking();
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
    this.transport.send({ t: 'state', from: this.myId, state: this.state, sentAt: Date.now() + this.clockOffset, build: BUILD_ID });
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
      updateAvailable: this.updateAvailable,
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
