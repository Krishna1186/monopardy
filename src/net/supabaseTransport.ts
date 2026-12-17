import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { PlayerId } from '../shared/types';
import type { NetMessage, Transport } from './transport';

let client: SupabaseClient | null = null;

async function getClient(url: string, anonKey: string): Promise<SupabaseClient> {
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 20 } },
    });
  }
  return client;
}

/**
 * One Supabase Realtime channel per room ("room:CODE"). Uses Broadcast for
 * messages and Presence for who is online. No database tables are needed.
 */
export class SupabaseTransport implements Transport {
  readonly kind = 'supabase' as const;
  private channel: RealtimeChannel | null = null;
  private messageCbs: ((m: NetMessage) => void)[] = [];
  private peerCbs: ((ids: PlayerId[]) => void)[] = [];

  constructor(
    private readonly config: { url: string; anonKey: string },
    private readonly roomCode: string,
    private readonly myId: PlayerId,
  ) {}

  async connect(): Promise<void> {
    const supabase = await getClient(this.config.url, this.config.anonKey);
    const channel = supabase.channel(`room:${this.roomCode}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: this.myId } },
    });
    this.channel = channel;
    channel.on('broadcast', { event: 'msg' }, ({ payload }) => {
      for (const cb of this.messageCbs) cb(payload as NetMessage);
    });
    channel.on('presence', { event: 'sync' }, () => {
      const ids = Object.keys(channel.presenceState());
      for (const cb of this.peerCbs) cb(ids);
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Could not reach the game server')), 12000);
      channel.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timer);
          await channel.track({ id: this.myId, at: Date.now() });
          resolve();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timer);
          reject(new Error('Realtime connection failed'));
        }
      });
    });
  }

  send(msg: NetMessage): void {
    void this.channel?.send({ type: 'broadcast', event: 'msg', payload: msg });
  }

  onMessage(cb: (m: NetMessage) => void): void {
    this.messageCbs.push(cb);
  }

  onPeers(cb: (ids: PlayerId[]) => void): void {
    this.peerCbs.push(cb);
  }

  close(): void {
    const ch = this.channel;
    this.channel = null;
    this.messageCbs = [];
    this.peerCbs = [];
    if (ch) {
      void ch.untrack();
      void ch.unsubscribe();
    }
  }
}
