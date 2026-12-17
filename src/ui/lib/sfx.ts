/** Tiny synthesized sound effects: no audio files to ship. */
let ctx: AudioContext | null = null;
let muted = typeof localStorage !== 'undefined' && localStorage.getItem('mp-muted') === '1';

const ac = () => {
  if (!ctx) {
    const C = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
};

function tone(freq: number, dur: number, type: OscillatorType = 'sine', gain = 0.12, delay = 0, slideTo?: number) {
  const c = ac();
  if (!c || muted) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur: number, gain = 0.06, delay = 0) {
  const c = ac();
  if (!c || muted) return;
  const len = Math.floor(c.sampleRate * dur);
  const buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = c.createBufferSource();
  const f = c.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.value = 2200;
  const g = c.createGain();
  g.gain.value = gain;
  s.buffer = buf;
  s.connect(f).connect(g).connect(c.destination);
  s.start(c.currentTime + delay);
}

export const sfx = {
  roll() {
    for (let i = 0; i < 7; i++) noise(0.05, 0.08, i * 0.09 + Math.random() * 0.03);
  },
  hop(step = 0) {
    tone(420 + step * 18, 0.12, 'triangle', 0.08, 0, 640 + step * 18);
  },
  land() {
    tone(220, 0.18, 'sine', 0.12, 0, 140);
  },
  whoosh() {
    noise(0.35, 0.03);
  },
  card() {
    tone(660, 0.08, 'triangle', 0.06);
    tone(990, 0.12, 'triangle', 0.05, 0.06);
  },
  correct() {
    tone(523, 0.14, 'triangle', 0.1);
    tone(659, 0.14, 'triangle', 0.1, 0.1);
    tone(784, 0.26, 'triangle', 0.1, 0.2);
  },
  wrong() {
    tone(196, 0.32, 'sawtooth', 0.05, 0, 150);
  },
  buzz() {
    tone(330, 0.18, 'square', 0.06);
  },
  coins() {
    for (let i = 0; i < 4; i++) tone(1200 + i * 160, 0.07, 'square', 0.025, i * 0.05);
  },
  tick() {
    tone(1500, 0.03, 'square', 0.02);
  },
  isMuted: () => muted,
  setMuted(m: boolean) {
    muted = m;
    localStorage.setItem('mp-muted', m ? '1' : '0');
  },
};
