import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { GameState, Player } from '../contract';
import { Brain } from '../components/Brain';
import { CellGlyph } from '../board/Board';
import { swatch } from '../theme';
import { useCountUp } from '../lib/useCountUp';
import { sfx } from '../lib/sfx';

interface Delta { id: number; amount: number }

function PlayerRow({ p, active, owned, me }: { p: Player; active: boolean; owned: number; me: boolean }) {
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
    const t = setTimeout(() => setDeltas((x) => x.filter((y) => y.id !== d.id)), 1800);
    return () => clearTimeout(t);
  }, [p.brainCells]);

  const c = swatch(p.color);
  const low = p.brainCells > 0 && p.brainCells < 400;
  return (
    <motion.li
      layout
      className={`prow${active ? ' active' : ''}${p.eliminated ? ' out' : ''}`}
      style={{ ['--pc' as string]: c.fill }}
      transition={{ type: 'spring', stiffness: 400, damping: 32 }}
    >
      {active && <motion.div layoutId="active-bar" className="prow-active" transition={{ type: 'spring', stiffness: 400, damping: 34 }} />}
      <div className="prow-avatar">
        <Brain color={p.color} look={p.look} size={40} mood={p.eliminated ? 'dead' : low ? 'worried' : active ? 'happy' : 'idle'} />
      </div>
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
        {deltas.map((d) => (
          <motion.span
            key={d.id}
            className={`delta ${d.amount > 0 ? 'up' : 'down'}`}
            initial={{ opacity: 0, y: 6, scale: 0.8 }}
            animate={{ opacity: 1, y: -18, scale: 1 }}
            exit={{ opacity: 0, y: -34 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
          >
            {d.amount > 0 ? '+' : '-'}
            {Math.abs(d.amount)}
          </motion.span>
        ))}
      </AnimatePresence>
    </motion.li>
  );
}

export function PlayerPanel({ state, myId, hotseat }: { state: GameState; myId: string | null; hotseat: boolean }) {
  return (
    <motion.ul className="players panel" initial={{ x: -40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ delay: 0.3, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
      {state.players.map((p) => (
        <PlayerRow
          key={p.id}
          p={p}
          active={p.id === state.currentPlayerId}
          owned={state.tiles.filter((t) => t.ownerId === p.id).length}
          me={!hotseat && p.id === myId}
        />
      ))}
    </motion.ul>
  );
}
