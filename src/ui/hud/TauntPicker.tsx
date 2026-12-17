import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import type { GameApi } from '../contract';
import { TAUNTS, TAUNT_COOLDOWN_MS, TauntArt } from '../components/taunts';
import { sfx } from '../lib/sfx';

/** Round button that opens the taunt tray; greys out with a ring while cooling down. */
export function TauntPicker({ api }: { api: GameApi }) {
  const [open, setOpen] = useState(false);
  const [coolUntil, setCoolUntil] = useState(0);
  const [, force] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const cooling = Date.now() < coolUntil;

  useEffect(() => {
    if (!cooling) return;
    const t = setTimeout(() => force((n) => n + 1), coolUntil - Date.now() + 20);
    return () => clearTimeout(t);
  }, [coolUntil, cooling]);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [open]);

  if (!api.myId) return null;

  const send = (id: string) => {
    if (cooling) return;
    sfx.buzz();
    api.dispatch({ type: 'TAUNT', taunt: id, playerId: api.myId! });
    setCoolUntil(Date.now() + TAUNT_COOLDOWN_MS);
    setOpen(false);
  };

  return (
    <div className="taunt" ref={ref}>
      <AnimatePresence>
        {open && (
          <motion.div
            className="taunt-tray panel"
            initial={{ opacity: 0, y: 12, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            role="menu"
            aria-label="Send a taunt"
          >
            {TAUNTS.map((t, i) => (
              <motion.button
                key={t.id}
                type="button"
                role="menuitem"
                className="taunt-opt"
                aria-label={t.label}
                title={t.label}
                onClick={() => send(t.id)}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.02 }}
                whileHover={{ scale: 1.15, rotate: -6 }}
                whileTap={{ scale: 0.9 }}
              >
                <TauntArt id={t.id} size={38} />
              </motion.button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        className={`taunt-btn${cooling ? ' cooling' : ''}`}
        aria-label={cooling ? 'Taunt cooling down' : 'Send a taunt'}
        aria-expanded={open}
        disabled={cooling}
        onClick={() => setOpen((o) => !o)}
      >
        <TauntArt id="lol" size={30} />
        {cooling && (
          <svg className="taunt-cool" viewBox="0 0 48 48" key={coolUntil} aria-hidden>
            <circle cx="24" cy="24" r="21" style={{ animationDuration: `${TAUNT_COOLDOWN_MS}ms` }} />
          </svg>
        )}
      </button>
    </div>
  );
}
