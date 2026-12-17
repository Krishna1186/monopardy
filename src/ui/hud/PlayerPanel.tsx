import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { GameState, Player } from '../contract';
import { Brain } from '../components/Brain';
import { CellGlyph } from '../board/Board';
import { swatch } from '../theme';
import { useCountUp } from '../lib/useCountUp';
import { sfx } from '../lib/sfx';
import { useTaunt } from '../lib/useTaunt';
import { TauntArt } from '../components/taunts';

interface Delta { id: number; amount: number }

function PlayerRow({ p, active, owned, me, onPick }: { p: Player; active: boolean; owned: number; me: boolean; onPick?: (id: string) => void }) {
  const taunt = useTaunt(p);
  const cells = useCountUp(p.brainCells);
  const prev = useRef(p.brainCells);
  const [deltas, setDeltas] = useState<Delta[]>([]);
  useEffect(() => {
    const diff = p.brainCells - prev.current;
    prev.current = p.brainCells;
    if (!diff) return;
    if (diff > 0) sfx.coins();
    const d = { id: Date.now() + Math.random(), amount: diff };
    setDeltas((x) => [...x, d]);
    // not cleaned up on the next change: each delta must always clear itself
    setTimeout(() => setDeltas((x) => x.filter((y) => y.id !== d.id)), DELTA_MS);
  }, [p.brainCells]);

  const c = swatch(p.color);
  const low = p.brainCells > 0 && p.brainCells < 400;
  return (
    <motion.li
      layout
      className={`prow${active ? ' active' : ''}${p.eliminated ? ' out' : ''}${taunt ? ' taunting' : ''}`}
      style={{ ['--pc' as string]: c.fill }}
      role="button"
      tabIndex={0}
      aria-label={`See ${p.name}'s properties`}
      onClick={() => onPick?.(p.id)}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onPick?.(p.id)}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
    >
      {active && <motion.div layoutId="active-bar" className="prow-active" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
      <motion.div
        className="prow-avatar"
        animate={taunt ? { rotate: [0, -12, 12, -8, 0], y: [0, -6, 0] } : { rotate: 0, y: 0 }}
        transition={{ duration: 0.6 }}
        key={taunt?.key ?? 'idle'}
      >
        <Brain color={p.color} look={p.look} size={40} mood={p.eliminated ? 'dead' : low ? 'worried' : active ? 'happy' : 'idle'} />
      </motion.div>
      <AnimatePresence>
        {taunt && (
          <motion.div
            key={taunt.key}
            className="prow-taunt"
            initial={{ opacity: 0, scale: 0.3, x: -10 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ type: 'spring', stiffness: 500, damping: 18 }}
          >
            <TauntArt id={taunt.id} size={34} />
          </motion.div>
        )}
      </AnimatePresence>
      <div className="prow-body">
        <div className="prow-name">
          <span className="prow-n">{p.name}</span>
          {me && <span className="prow-you">You</span>}
          <AnimatePresence>
            {active && !p.eliminated && (
              <motion.span className="prow-turn" initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -8 }}>
                Playing
              </motion.span>
            )}
          </AnimatePresence>
        </div>
        <div className="prow-stats">
          {p.eliminated ? (
            <span className="prow-dead">Braindead</span>
          ) : (
            <>
              <CellGlyph size={14} />
              <motion.span className={`prow-cells${low ? ' low' : ''}`}>{cells}</motion.span>
              <span className="prow-owned">{owned} {owned === 1 ? 'tile' : 'tiles'}</span>
            </>
          )}
        </div>
      </div>
      <AnimatePresence>
        {deltas.slice(-3).map((d, i, all) => (
          <motion.span
            key={d.id}
            className={`delta ${d.amount > 0 ? 'up' : 'down'}`}
            initial={{ opacity: 0, x: -8, scale: 0.6 }}
            animate={{ opacity: 1, x: 0, y: (all.length - 1 - i) * -26, scale: 1 }}
            exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.6 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 22 }}
          >
            {d.amount > 0 ? '+' : '-'}
            {Math.abs(d.amount)}
          </motion.span>
        ))}
      </AnimatePresence>
    </motion.li>
  );
}

/** how long a +/- brain cell change stays next to a player */
const DELTA_MS = 5000;

export function PlayerPanel({ state, myId, hotseat, onPick }: { state: GameState; myId: string | null; hotseat: boolean; onPick?: (id: string) => void }) {
  return (
    <motion.ul className="players panel" initial={{ x: -40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.3, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
      {state.players.map((p) => (
        <PlayerRow
          key={p.id}
          p={p}
          active={p.id === state.currentPlayerId}
          owned={state.tiles.filter((t) => t.ownerId === p.id).length}
          me={!hotseat && p.id === myId}
          onPick={onPick}
        />
      ))}
    </motion.ul>
  );
}
