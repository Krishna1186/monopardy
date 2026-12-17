import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import type { GameApi, GameState, Player } from '../contract';
import { Brain } from '../components/Brain';
import { ACCESSORIES, HATS, PATTERNS, type Option } from '../components/cosmetics';
import { COLOR_IDS, swatch } from '../theme';
import { sfx } from '../lib/sfx';

type Tab = 'color' | 'pattern' | 'hat' | 'accessory';
const TABS: { id: Tab; label: string }[] = [
  { id: 'color', label: 'Colour' },
  { id: 'pattern', label: 'Pattern' },
  { id: 'hat', label: 'Hat' },
  { id: 'accessory', label: 'Extras' },
];
const LISTS: Record<Exclude<Tab, 'color'>, Option[]> = { pattern: PATTERNS, hat: HATS, accessory: ACCESSORIES };
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

/** Lobby wardrobe: colour, pattern, hat and accessory, synced to every player. */
export function BrainStudio({ api, state }: { api: GameApi; state: GameState }) {
  const mine = state.players.filter((p) => api.localIds.includes(p.id));
  const [editId, setEditId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('color');
  const me: Player | undefined = mine.find((p) => p.id === editId) ?? mine.find((p) => p.id === api.myId) ?? mine[0];
  if (!me) return null;

  const look = me.look ?? {};
  const takenBy = (color: string) => state.players.find((p) => p.id !== me.id && p.color === color);

  const send = (patch: { color?: string; look?: Record<string, string> }) => {
    sfx.hop(3);
    api.dispatch({ type: 'CUSTOMIZE', ...patch, playerId: me.id });
  };
  const setItem = (key: Exclude<Tab, 'color'>, id: string) => send({ look: { [key]: id === 'none' ? '' : id } });
  const shuffle = () => {
    const free = COLOR_IDS.filter((c) => !takenBy(c));
    send({
      color: pick(free),
      look: {
        pattern: pick(PATTERNS).id.replace('none', ''),
        hat: pick(HATS.slice(1)).id,
        accessory: pick(ACCESSORIES).id.replace('none', ''),
      },
    });
  };
  const current = (key: Exclude<Tab, 'color'>) => look[key] || 'none';

  return (
    <div className="studio">
      {mine.length > 1 && (
        <div className="studio-seats" role="tablist" aria-label="Choose whose brain to dress">
          {mine.map((p) => (
            <button key={p.id} className={`studio-seat${p.id === me.id ? ' on' : ''}`} onClick={() => setEditId(p.id)}>
              <Brain color={p.color} look={p.look} size={30} blink={false} />
              <span>{p.name}</span>
            </button>
          ))}
        </div>
      )}

      <div className="studio-stage">
        <div className="studio-spot" style={{ background: `radial-gradient(circle at 50% 70%, ${swatch(me.color).fill}55, transparent 65%)` }} />
        <AnimatePresence mode="popLayout">
          <motion.div
            key={me.color + JSON.stringify(look)}
            initial={{ scale: 0.8, y: 10 }}
            animate={{ scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 420, damping: 14 }}
          >
            <motion.div animate={{ y: [0, -6, 0] }} transition={{ repeat: Infinity, duration: 1.8, ease: 'easeInOut' }}>
              <Brain color={me.color} look={look} size={128} mood="happy" />
            </motion.div>
          </motion.div>
        </AnimatePresence>
        <div className="studio-floor" />
        <div className="studio-name">
          {me.name}
          <small>{swatch(me.color).label}</small>
        </div>
        <button className="btn btn-sm btn-cream studio-shuffle" type="button" onClick={shuffle}>
          <DiceGlyph /> Surprise me
        </button>
      </div>

      <div className="tabs studio-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`tab${tab === t.id ? ' on' : ''}`} onClick={() => setTab(t.id)}>
            {tab === t.id && <motion.div layoutId="studio-pill" className="tab-pill" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
            {t.label}
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
          {tab === 'color' ? (
            <div className="swatches">
              {COLOR_IDS.map((c) => {
                const owner = takenBy(c);
                const on = me.color === c;
                return (
                  <button
                    key={c}
                    type="button"
                    className={`swatch${on ? ' on' : ''}${owner ? ' taken' : ''}`}
                    style={{ ['--sw' as string]: swatch(c).fill, ['--sws' as string]: swatch(c).shade }}
                    disabled={!!owner}
                    title={owner ? `${swatch(c).label} is taken by ${owner.name}` : swatch(c).label}
                    aria-label={owner ? `${swatch(c).label}, taken by ${owner.name}` : swatch(c).label}
                    aria-pressed={on}
                    onClick={() => !on && send({ color: c })}
                  >
                    {owner && <span className="swatch-owner">{owner.name.slice(0, 1).toUpperCase()}</span>}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="wardrobe">
              {LISTS[tab].map((o) => {
                const on = current(tab) === o.id;
                return (
                  <motion.button
                    key={o.id}
                    type="button"
                    className={`ward${on ? ' on' : ''}`}
                    aria-pressed={on}
                    onClick={() => !on && setItem(tab, o.id)}
                    whileHover={{ y: -3 }}
                    whileTap={{ scale: 0.94 }}
                  >
                    <span className="ward-art">
                      <Brain color={me.color} look={{ ...look, [tab]: o.id }} size={46} blink={false} />
                    </span>
                    <span className="ward-label">{o.label}</span>
                  </motion.button>
                );
              })}
            </div>
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function DiceGlyph() {
  return (
    <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden style={{ marginRight: 6, verticalAlign: '-2px' }}>
      <rect x="2" y="2" width="16" height="16" rx="4" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="7" cy="7" r="1.6" fill="currentColor" />
      <circle cx="13" cy="13" r="1.6" fill="currentColor" />
      <circle cx="13" cy="7" r="1.6" fill="currentColor" />
      <circle cx="7" cy="13" r="1.6" fill="currentColor" />
    </svg>
  );
}
