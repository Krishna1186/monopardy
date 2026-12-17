import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import type { GameApi } from '../contract';
import { Brain } from '../components/Brain';
import { swatch } from '../theme';
import { BrainStudio } from './BrainStudio';
import './screens.css';

const RULES: [string, string][] = [
  ['Roll and hop', 'Everyone starts with 2000 brain cells. Crossing Start earns 500.'],
  ['Answer to buy', 'Land on a topic and answer its gatekeeper question. Get it right to buy. Miss, and the others can buzz in for it.'],
  ['Pay or challenge', 'On someone else\'s tile, pay rent or challenge the owner to a face-off. Easy cuts rent by a third, Medium by two thirds, Hard wipes it.'],
  ['Build a monopoly', 'Own a whole topic group and its rents double. Three face-off wins in a row raise a tile\'s rent by 10%.'],
  ['Stay sharp', 'Hit zero and you are braindead. The last brain standing wins.'],
];

export function LobbyScreen({ api }: { api: GameApi }) {
  const { state, room, isHost } = api;
  const [local, setLocal] = useState('');
  const [copied, setCopied] = useState(false);
  const [side, setSide] = useState<'brain' | 'rules'>('brain');
  if (!state) return null;
  const players = state.players;
  const seats = Array.from({ length: 4 }, (_, i) => players[i] ?? null);
  const canStart = isHost && players.length >= 2;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(room.inviteLink || room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      /* clipboard blocked: code stays visible */
    }
  };

  return (
    <div className="screen">
      <div className="lobby">
        <motion.section className="panel lobby-main" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}>
          <div className="lobby-head">
            <h2>Game lobby</h2>
            <div className="room-code">
              <div>
                <small>Room code</small>
                <span>{room.code}</span>
              </div>
              <button className="btn btn-sm btn-cream" onClick={copy} type="button">
                {copied ? 'Link copied' : 'Copy invite link'}
              </button>
            </div>
          </div>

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
                    Waiting for a player
                  </motion.div>
                )}
              </AnimatePresence>
            ))}
          </div>

          {api.addLocalPlayer && players.length < 4 && (
            <form
              className="hotseat"
              onSubmit={(e) => {
                e.preventDefault();
                api.addLocalPlayer!(local.trim() || `Player ${players.length + 1}`);
                setLocal('');
              }}
            >
              <input className="field" placeholder="Add a player on this device" maxLength={16} value={local} onChange={(e) => setLocal(e.target.value)} />
              <button className="btn btn-sm btn-green" type="submit">Add</button>
            </form>
          )}

          <div className="lobby-foot">
            <button className="btn btn-ghost btn-sm" type="button" onClick={api.leave}>Leave</button>
            <span className="grow hint">
              {isHost
                ? players.length < 2
                  ? 'Share the code. You need at least 2 players.'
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
