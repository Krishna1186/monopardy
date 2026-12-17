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
    if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)\/?$/i.test(this.config.url)) {
      // Custom domains are fine too, but most broken setups paste the dashboard URL here.
      if (/supabase\.com\/dashboard/i.test(this.config.url)) {
        throw new Error('VITE_SUPABASE_URL is the dashboard link. Use the Project URL (https://<ref>.supabase.co).');
      }
    }
    if (/^sb_secret_/.test(this.config.anonKey)) {
      throw new Error('VITE_SUPABASE_ANON_KEY is a secret key. Use the publishable (sb_publishable_...) or anon key.');
    }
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
      channel.subscribe(async (status, err) => {
        if (status === 'SUBSCRIBED') {
          clearTimeout(timer);
          await channel.track({ id: this.myId, at: Date.now() });
          resolve();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          clearTimeout(timer);
          const detail = err?.message ? ` (${err.message})` : '';
          console.error('[monopardy] realtime', status, err);
          void supabase.removeChannel(channel);
          reject(new Error(
            status === 'TIMED_OUT'
              ? 'Could not reach the game server. Check your connection and try again.'
              : `Online play is not available: the realtime server refused the connection${detail}. ` +
                'The site owner should check the Supabase keys and Realtime settings (see docs/DEPLOY.md).',
          ));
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
