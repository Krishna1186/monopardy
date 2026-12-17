import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import type { GameApi } from '../contract';
import { Brain } from '../components/Brain';
import { swatch } from '../theme';
import { BrainStudio } from './BrainStudio';
import { InviteCard } from './InviteCard';
import './screens.css';

const RULES: [string, string][] = [
  ['Roll and hop', 'Everyone starts with 1500 brain cells. Crossing Start earns 200.'],
  ['Answer to buy', 'Land on a topic and answer its gatekeeper question. Get it right to buy. Miss, and the others can buzz in for it.'],
  ['Pay or challenge', 'On someone else\'s tile, pay rent (30% of its price) or challenge the owner. Easy saves 25%, Medium 50%, Hard all of it. Miss, or let the owner steal it, and you pay that much extra. If the owner buzzes and misses, you pay nothing and they pay you the saving.'],
  ['Build a monopoly', 'Own a whole topic group and its rents double. Every 3 face-offs the owner wins on a tile add 10% to its rent.'],
  ['Swap and sell', 'On your turn, before rolling, offer tiles and cash to one player, or sell a tile to the whole table. Up to 2 counter-offers, then both must agree.'],
  ['Stay sharp', 'From the 6th lap of the leading player, every rent rises 15% each lap. Hit zero and you are braindead. The last brain standing wins.'],
];

export function LobbyScreen({ api }: { api: GameApi }) {
  const { state, room, isHost } = api;
  const [local, setLocal] = useState('');
  const [side, setSide] = useState<'brain' | 'rules'>('brain');
  if (!state) return null;
  const players = state.players;
  const seats = Array.from({ length: 4 }, (_, i) => players[i] ?? null);
  const canStart = isHost && players.length >= 2;

  return (
    <div className="screen">
      <div className="lobby">
        <motion.section className="panel lobby-main" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
          <div className="lobby-head">
            <h2>Game lobby</h2>
            <span className="lobby-count">{players.length} / 4</span>
          </div>
          <InviteCard room={room} />

          <div className="seats">
            {seats.map((p, i) => (
              <AnimatePresence key={i} mode="popLayout">
                {p ? (
                  <motion.div
                    key={p.id}
                    className="seat"
                    initial={{ scale: 0.85, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: 'spring', stiffness: 380, damping: 22 }}
                  >
                    <div className="seat-glow" style={{ background: `radial-gradient(circle at 20% 50%, ${swatch(p.color).fill}, transparent 70%)` }} />
                    <motion.div animate={{ y: [0, -4, 0] }} transition={{ duration: 1.6, repeat: Infinity, delay: i * 0.3 }}>
                      <Brain color={p.color} look={p.look} size={64} mood={p.id === api.myId ? 'happy' : 'idle'} />
                    </motion.div>
                    <div style={{ position: 'relative' }}>
                      <div className="seat-name">{p.name}</div>
                      <div className="seat-meta">
                        {swatch(p.color).label} brain
                        {p.isHost && <span className="badge">Host</span>}
                        {p.id === api.myId && <span className="badge" style={{ background: 'var(--cream)' }}>You</span>}
                      </div>
                    </div>
                  </motion.div>
                ) : (
                  <motion.div key={`empty-${i}`} className="seat empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                    <span className="seat-empty-dot" />
                <span>Open seat</span>
                  </motion.div>
                )}
              </AnimatePresence>
            ))}
          </div>

          {api.addLocalPlayer && players.length < 4 && (
            <details className="hotseat-wrap">
              <summary>Playing on one device? Add a player here</summary>
            <form
              className="hotseat"
              onSubmit={(e) => {
                e.preventDefault();
                api.addLocalPlayer!(local.trim() || `Player ${players.length + 1}`);
                setLocal('');
              }}
            >
              <input className="field" placeholder="Their name" maxLength={16} value={local} onChange={(e) => setLocal(e.target.value)} />
              <button className="btn btn-sm btn-green" type="submit">Add</button>
            </form>
            </details>
          )}

          <div className="lobby-foot">
            <button className="btn btn-ghost btn-sm" type="button" onClick={api.leave}>Leave</button>
            <span className="hint lobby-hint">
              {isHost
                ? players.length < 2
                  ? 'Invite at least one friend to start.'
                  : `${players.length} of 4 players ready.`
                : 'Waiting for the host to start.'}
            </span>
            {isHost && (
              <button className="btn btn-lg" disabled={!canStart} onClick={api.startGame} type="button">
                Start game
              </button>
            )}
          </div>
        </motion.section>

        <motion.aside className="panel rules" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.12, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
          <div className="tabs side-tabs" role="tablist">
            {(['brain', 'rules'] as const).map((t) => (
              <button key={t} type="button" role="tab" aria-selected={side === t} className={`tab${side === t ? ' on' : ''}`} onClick={() => setSide(t)}>
                {side === t && <motion.div layoutId="side-pill" className="tab-pill" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
                {t === 'brain' ? 'Your brain' : 'How to play'}
              </button>
            ))}
          </div>
          {side === 'brain' ? <BrainStudio api={api} state={state} /> : RULES.map(([t, d], i) => (
            <div className="rule" key={t}>
              <span className="rule-n">{i + 1}</span>
              <p>
                <b>{t}.</b> {d}
              </p>
            </div>
          ))}
        </motion.aside>
      </div>
    </div>
  );
}
