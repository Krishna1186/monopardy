import { expect, it } from 'vitest';
import { projectOrigin } from './supabaseTransport';

it('strips paths and slashes from the Supabase URL', () => {
  expect(projectOrigin('https://abc.supabase.co/rest/v1/')).toBe('https://abc.supabase.co');
  expect(projectOrigin(' https://abc.supabase.co/ ')).toBe('https://abc.supabase.co');
  expect(projectOrigin('https://abc.supabase.co')).toBe('https://abc.supabase.co');
});

/* ---- reconnecting after a drop (a phone switching apps) ---- */

import { vi, describe } from 'vitest';
import { SupabaseTransport } from './supabaseTransport';

type Cb = (status: string, err?: Error) => void;
class FakeChannel {
  state = 'joining';
  subCb: Cb | null = null;
  handlers: Record<string, (x: { payload: unknown }) => void> = {};
  tracked = 0;
  on(kind: string, _f: unknown, h: (x: { payload: unknown }) => void) { this.handlers[kind] = h; return this; }
  subscribe(cb: Cb) { this.subCb = cb; return this; }
  async track() { this.tracked += 1; return 'ok'; }
  async untrack() { return 'ok'; }
  async unsubscribe() { return 'ok'; }
  presenceState() { return {}; }
  async send() { return 'ok'; }
  /** test helpers */
  emit(status: string) { this.state = status === 'SUBSCRIBED' ? 'joined' : 'errored'; this.subCb?.(status); }
  deliver(payload: unknown) { this.handlers.broadcast?.({ payload }); }
}
const made: { channel: FakeChannel; disconnected: boolean; connected: boolean }[] = [];
vi.mock('@supabase/supabase-js', () => ({
  createClient: () => {
    const rec = { channel: new FakeChannel(), disconnected: false, connected: true };
    made.push(rec);
    return {
      channel: () => rec.channel,
      removeAllChannels: async () => [],
      realtime: { disconnect: () => { rec.disconnected = true; rec.connected = false; }, isConnected: () => rec.connected, connect: () => undefined },
    };
  },
}));

const tick = async () => { for (let i = 0; i < 20; i++) await vi.advanceTimersByTimeAsync(0); };

describe('SupabaseTransport reconnects', () => {
  it('rebuilds the channel on a fresh socket after a drop, and on resume', async () => {
    vi.useFakeTimers();
    made.length = 0;
    const t = new SupabaseTransport({ url: 'https://abc.supabase.co', anonKey: 'sb_publishable_x' }, 'ROOM1', 'me');
    const got: unknown[] = [];
    let reconnects = 0;
    t.onMessage((m) => got.push(m));
    t.onReconnect(() => { reconnects += 1; });
    const joined = t.connect();
    await tick();
    made[0].channel.emit('SUBSCRIBED');
    await joined;
    expect(made[0].channel.tracked).toBe(1);

    // the phone comes back and the socket reports an error: not fatal any more
    made[0].channel.emit('CHANNEL_ERROR');
    await vi.advanceTimersByTimeAsync(600);
    expect(made).toHaveLength(2);
    expect(made[0].disconnected).toBe(true);
    made[1].channel.emit('SUBSCRIBED');
    await tick();
    expect(reconnects).toBe(1);
    expect(made[1].channel.tracked).toBe(1);

    // only the live channel's messages count
    made[0].channel.deliver({ t: 'hello', from: 'old' });
    made[1].channel.deliver({ t: 'hello', from: 'new' });
    expect(got).toEqual([{ t: 'hello', from: 'new' }]);

    // a resume with a healthy channel only re-tracks presence
    t.refresh();
    await tick();
    expect(made).toHaveLength(2);
    expect(made[1].channel.tracked).toBe(2);

    // a resume with a dead socket rebuilds straight away
    made[1].connected = false;
    t.refresh();
    await tick();
    expect(made).toHaveLength(3);
    t.close();
    vi.useRealTimers();
  });
});
