import { roomCodeFromUrl } from '../../net/useGame';
import { motion } from 'framer-motion';
import { useState } from 'react';
import type { GameApi, PlayerColor } from '../contract';
import { Brain } from '../components/Brain';
import './screens.css';

const COLORS: PlayerColor[] = ['coral', 'sky', 'sun', 'lilac'];
const LOOKS: Record<string, string>[] = [
  { hat: 'crown', pattern: 'dots' },
  { accessory: 'shades', hat: 'cap' },
  { hat: 'party', pattern: 'stripes' },
  { hat: 'propeller', accessory: 'glasses', pattern: 'stars' },
];

export function HomeScreen({ api }: { api: GameApi }) {
  // A shared link (?room=CODE) opens straight into the join tab with the code filled in.
  const [linkCode] = useState(roomCodeFromUrl);
  const [mode, setMode] = useState<'create' | 'join'>(linkCode ? 'join' : 'create');
  const [name, setName] = useState(() => localStorage.getItem('mp-name') ?? '');
  const [code, setCode] = useState(linkCode);
  const canGo = name.trim().length > 0 && (mode === 'create' || code.trim().length >= 4);

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canGo) return;
    localStorage.setItem('mp-name', name.trim());
    if (mode === 'create') api.createRoom(name.trim());
    else api.joinRoom(code.trim(), name.trim());
  };

  return (
    <div className="screen">
      <div className="home">
        <div className="brain-row">
          {COLORS.map((c, i) => (
            <motion.div
              key={c}
              initial={{ y: 40, opacity: 0, scale: 0.6 }}
              animate={{ y: [0, -10, 0], opacity: 1, scale: 1 }}
              transition={{
                opacity: { delay: 0.1 * i, duration: 0.4 },
                scale: { delay: 0.1 * i, type: 'spring', stiffness: 300, damping: 14 },
                y: { delay: 0.6 + i * 0.18, duration: 1.6, repeat: Infinity, ease: 'easeInOut' },
              }}
            >
              <Brain color={c} look={LOOKS[i]} size={58} mood={i === 1 ? 'happy' : i === 3 ? 'think' : 'idle'} />
            </motion.div>
          ))}
        </div>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
          <h1 className="title">
            <span className="a">MONO</span>
            <span className="b">PARDY</span>
          </h1>
          <p className="subtitle">Answer to own the board. Outsmart to survive.</p>
        </motion.div>

        <motion.form
          className="panel home-card"
          onSubmit={go}
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="tabs" role="tablist">
            {(['create', 'join'] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} className={`tab${mode === m ? ' on' : ''}`} onClick={() => setMode(m)}>
                {mode === m && <motion.div layoutId="tab-pill" className="tab-pill" transition={{ type: 'spring', stiffness: 500, damping: 36 }} />}
                {m === 'create' ? 'Create a room' : 'Join a room'}
              </button>
            ))}
          </div>
          <div>
            <label className="label" htmlFor="name">Your name</label>
            <input id="name" className="field" maxLength={16} placeholder="e.g. Ananya" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          {mode === 'join' && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
              <label className="label" htmlFor="code">Room code</label>
              <input id="code" className="field code-field" maxLength={6} placeholder="ABCDE" value={code} onChange={(e) => setCode(e.target.value.replace(/[^a-z0-9]/gi, ''))} />
            </motion.div>
          )}
          {api.room.status === 'connecting' && api.room.hint && <p className="hint">{api.room.hint}</p>}
          {api.room.status === 'error' && <p className="err">{api.room.error ?? 'Could not reach that room.'}</p>}
          <button className="btn btn-lg" disabled={!canGo || api.room.status === 'connecting'}>
            {api.room.status === 'connecting' ? 'Connecting...' : mode === 'create' ? 'Create room' : 'Join room'}
          </button>
        </motion.form>
      </div>
    </div>
  );
}
