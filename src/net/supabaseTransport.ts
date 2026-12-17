import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import type { PlayerId } from '../shared/types';
import type { NetMessage, Transport } from './transport';

let clientSeq = 0;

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

/**
 * A fresh client (and so a fresh socket) per join. A rejoin must not reuse the
 * old socket: realtime-js hands back an existing channel for the same topic,
 * and the old one may be stuck after the phone suspended the page.
 */
async function newClient(url: string, anonKey: string): Promise<SupabaseClient> {
  const { createClient } = await import('@supabase/supabase-js');
  clientSeq += 1;
  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: `monopardy-${clientSeq}` },
  });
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
    await this.join(true);
  }

  private supabase: SupabaseClient | null = null;
  private closed = false;
  private joining: Promise<void> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private retries = 0;
  private reconnectCbs: (() => void)[] = [];

  /**
   * Opens (or reopens) the room channel. The first join reports setup problems
   * as errors. After that, any drop (a phone switching apps closes the socket)
   * is answered by opening a fresh channel, never by giving up: a channel that
   * failed once does not come back on its own.
   */
  private join(first = false): Promise<void> {
    if (this.joining) return this.joining;
    this.joining = this.openChannel(first).finally(() => {
      this.joining = null;
    });
    return this.joining;
  }

  private async openChannel(first: boolean): Promise<void> {
    const oldClient = this.supabase;
    this.channel = null;
    if (oldClient) {
      // Drop the old socket and everything on it.
      void oldClient.removeAllChannels().catch(() => undefined).finally(() => oldClient.realtime.disconnect());
    }
    const supabase = await newClient(this.config.url, this.config.anonKey);
    if (this.closed) {
      supabase.realtime.disconnect();
      return;
    }
    this.supabase = supabase;
    const channel = supabase.channel(`room:${this.roomCode}`, {
      config: { broadcast: { self: false, ack: false }, presence: { key: this.myId } },
    });
    this.channel = channel;
    channel.on('broadcast', { event: 'msg' }, ({ payload }) => {
      if (this.channel !== channel) return;
      for (const cb of this.messageCbs) cb(payload as NetMessage);
    });
    channel.on('presence', { event: 'sync' }, () => {
      if (this.channel !== channel) return;
      const ids = Object.keys(channel.presenceState());
      for (const cb of this.peerCbs) cb(ids);
    });
    return new Promise<void>((resolve, reject) => {
      let settled = false;
      const done = (err?: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (err) reject(err);
        else resolve();
      };
      const timer = setTimeout(() => {
        if (first) done(new Error('Could not reach the game server'));
        else {
          done();
          this.scheduleRejoin();
        }
      }, 12000);
      channel.subscribe(async (status, err) => {
        if (this.channel !== channel || this.closed) return;
        if (status === 'SUBSCRIBED') {
          // Presence is per connection: track again after every (re)join.
          this.retries = 0;
          try {
            await channel.track({ id: this.myId, at: Date.now() });
          } catch {
            /* the next rejoin tracks again */
          }
          const wasRejoin = !first || settled;
          done();
          if (wasRejoin) for (const cb of this.reconnectCbs) cb();
          first = false;
          return;
        }
        // CHANNEL_ERROR, TIMED_OUT or CLOSED
        if (first && !settled) {
          if (status === 'CLOSED') return;
          const detail = err?.message ? ` (${err.message})` : '';
          console.error('[monopardy] realtime', status, err);
          this.channel = null;
          void supabase.removeChannel(channel);
          if (status === 'TIMED_OUT') {
            done(new Error('Could not reach the game server. Check your connection and try again.'));
            return;
          }
          void diagnose(this.config).then((why) => done(new Error(
            why ?? `Online play is not available: the realtime server refused the connection${detail}. ` +
              `Server: ${hostOf(this.config.url)}, key: ${keyKind(this.config.anonKey)}. ` +
              'The site owner should check the Supabase keys and Realtime settings (see docs/DEPLOY.md).',
          )));
          return;
        }
        console.warn('[monopardy] realtime dropped, rejoining', status);
        done();
        this.scheduleRejoin();
      });
    });
  }

  private scheduleRejoin(delay?: number) {
    if (this.closed || this.retryTimer) return;
    const wait = delay ?? Math.min(8000, 500 * 2 ** this.retries);
    this.retries += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.closed) void this.join().catch(() => this.scheduleRejoin());
    }, wait);
  }

  /** True while the channel is joined and the socket is open. */
  get healthy(): boolean {
    const ch = this.channel;
    return !!ch && (ch as unknown as { state?: string }).state === 'joined' && !!this.supabase?.realtime.isConnected();
  }

  /**
   * Called when the page comes back to the foreground or the network returns.
   * A healthy channel just re-tracks presence; anything else is rebuilt now.
   */
  refresh(): void {
    if (this.closed || !this.supabase) return;
    if (this.healthy) {
      void this.channel?.track({ id: this.myId, at: Date.now() }).catch(() => undefined);
      return;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    this.retries = 0;
    void this.join().catch(() => this.scheduleRejoin());
  }

  onReconnect(cb: () => void): void {
    this.reconnectCbs.push(cb);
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
    this.closed = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const ch = this.channel;
    this.channel = null;
    this.messageCbs = [];
    this.peerCbs = [];
    this.reconnectCbs = [];
    const sb = this.supabase;
    this.supabase = null;
    if (ch) {
      void ch.untrack();
      void ch.unsubscribe();
    }
    if (sb) setTimeout(() => sb.realtime.disconnect(), 500);
  }
}
