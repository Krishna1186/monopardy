import type { Action, GameState, PlayerId } from '../shared/types';

/** Everything that travels over the room channel. */
export type NetMessage =
  /** seq is per sending browser; the host acks it and ignores repeats, so lost actions can be resent */
  | { t: 'action'; from: PlayerId; action: Action; seq?: number; cid?: string }
  | { t: 'ack'; from: PlayerId; cid: string; seq: number }
  /** host heartbeat: lets everyone spot a missed state and request it, and proves the host is alive */
  | { t: 'beat'; from: PlayerId; term: number; version: number; sentAt: number }
  | { t: 'state'; from: PlayerId; state: GameState; sentAt: number }
  | { t: 'hello'; from: PlayerId } // "please send me the current state"
  | { t: 'error'; from: PlayerId; to: PlayerId; message: string }
  /** Recently seen question ids as [id, hours since epoch], so the host can avoid repeats. */
  | { t: 'history'; from: PlayerId; seen: [string, number][] };

/**
 * A room channel: broadcast messages to everyone else in the room and see
 * who is connected. Implemented by Supabase Realtime (online) and by
 * BroadcastChannel (same browser, for local testing without keys).
 */
export interface Transport {
  readonly kind: 'supabase' | 'local';
  connect(): Promise<void>;
  send(msg: NetMessage): void;
  onMessage(cb: (msg: NetMessage) => void): void;
  /** Called with every connected peer id (including this client) whenever it changes. */
  onPeers(cb: (peerIds: PlayerId[]) => void): void;
  close(): void;
}
