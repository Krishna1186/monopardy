import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { PlayerId } from '../shared/types';
import type { NetMessage, Transport } from './transport';

let client: SupabaseClient | null = null;

/**
 * Reduces whatever was pasted as VITE_SUPABASE_URL to the project origin, so
 * "https://ref.supabase.co/rest/v1/" or a trailing slash still works.
 */
export function projectOrigin(url: string): string {
  try {
    return new URL(url.trim()).origin;
  } catch {
    return url.trim();
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return `invalid URL "${url.slice(0, 40)}"`;
  }
}

/** Describes the key without revealing it. */
function keyKind(key: string): string {
  if (key.startsWith('sb_publishable_')) return `publishable (${key.length} chars)`;
  if (key.startsWith('eyJ')) return `legacy JWT (${key.length} chars)`;
  return `unrecognised format (${key.length} chars)`;
}

/**
 * After a realtime failure, asks the project's REST endpoint what is wrong.
 * A bad key gets 401, a wrong URL fails to connect, a paused project 5xx.
 * Returns a human message, or null when the project looks fine.
 */
async function diagnose(config: { url: string; anonKey: string }): Promise<string | null> {
  const base = config.url.replace(/\/+$/, '');
  let res: Response;
  try {
    res = await fetch(`${base}/rest/v1/`, { headers: { apikey: config.anonKey } });
  } catch {
    return `Online play is not available: ${base} cannot be reached. VITE_SUPABASE_URL should be the Project URL (https://<ref>.supabase.co), or the project may be paused.`;
  }
  if (res.status === 401 || res.status === 403) {
    return 'Online play is not available: Supabase rejected the key. VITE_SUPABASE_ANON_KEY must be this project\'s publishable (sb_publishable_...) or anon key, then redeploy.';
  }
  if (res.status >= 500) {
    return `Online play is not available: the Supabase project returned ${res.status}. It may be paused or still starting; check the Supabase dashboard.`;
  }
  return null;
}

async function getClient(url: string, anonKey: string): Promise<SupabaseClient> {
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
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

  private readonly config: { url: string; anonKey: string };

  constructor(
    config: { url: string; anonKey: string },
    private readonly roomCode: string,
    private readonly myId: PlayerId,
  ) {
    this.config = { url: projectOrigin(config.url), anonKey: config.anonKey.trim() };
  }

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
          if (status === 'TIMED_OUT') {
            reject(new Error('Could not reach the game server. Check your connection and try again.'));
            return;
          }
          void diagnose(this.config).then((why) => reject(new Error(
            why ?? `Online play is not available: the realtime server refused the connection${detail}. ` +
              `Server: ${hostOf(this.config.url)}, key: ${keyKind(this.config.anonKey)}. ` +
              'The site owner should check the Supabase keys and Realtime settings (see docs/DEPLOY.md).',
          )));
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
