import { motion } from 'framer-motion';
import type { Difficulty, GameApi, GameState, Player, Tile } from '../contract';
import { Brain } from '../components/Brain';
import { CellGlyph } from '../board/Board';
import { DIFF_LABEL, swatch } from '../theme';

const pop = {
  initial: { opacity: 0, y: 60, scale: 0.9, rotateX: -40 },
  animate: { opacity: 1, y: 0, scale: 1, rotateX: 0 },
  exit: { opacity: 0, y: 30, scale: 0.94, transition: { duration: 0.22 } },
  transition: { type: 'spring' as const, stiffness: 190, damping: 20 },
};

function Deed({ tile, groupName, color, children, compact }: { tile: Tile; groupName?: string; color: string; children?: React.ReactNode; compact?: boolean }) {
  return (
    <div className="deed" style={{ ['--band' as string]: color }}>
      <div className="deed-band">
        <span className="deed-group">{groupName ?? 'Topic'}</span>
        <span className="deed-name">{tile.name}</span>
      </div>
      <div className="deed-rows">
        <div><span>Price</span><b><CellGlyph size={14} /> {tile.price}</b></div>
        <div><span>Rent</span><b><CellGlyph size={14} /> {tile.rent}</b></div>
        {!compact && (
          <>
            <div><span>Whole group owned</span><b>Rent x2</b></div>
            <div><span>Every 3 face-offs the owner wins</span><b>Rent +10%</b></div>
          </>
        )}
      </div>
      {children}
    </div>
  );
}

const Waiting = ({ p, text }: { p?: Player; text: string }) =>
  p ? (
    <div className="who center">
      <Brain color={p.color} look={p.look} size={30} mood="think" />
      <span>{text}</span>
    </div>
  ) : null;

export function BuyPanel({ state, api, tile, groupName, color }: { state: GameState; api: GameApi; tile: Tile; groupName?: string; color: string }) {
  const buyerId = state.activeQuestion?.revealed?.byPlayerId;
  const buyer = state.players.find((p) => p.id === buyerId);
  const mine = !!buyer && api.localIds.includes(buyer.id);
  const afford = (buyer?.brainCells ?? 0) > (tile.price ?? 0);
  return (
    <motion.div className="sheet" {...pop}>
      <div className="sheet-kicker">Earned the right to buy</div>
      <Deed tile={tile} groupName={groupName} color={color} />
      {mine ? (
        <>
          {!afford && <p className="warn">Buying this would leave {buyer!.name} braindead.</p>}
          <div className="sheet-actions">
            <button className="btn btn-ghost" onClick={() => api.dispatch({ type: 'PASS' })}>Pass</button>
            <button className="btn btn-lg" onClick={() => api.dispatch({ type: 'BUY' })} disabled={!afford}>
              Buy for {tile.price}
            </button>
          </div>
        </>
      ) : (
        <Waiting p={buyer} text={`${buyer?.name} is deciding whether to buy`} />
      )}
    </motion.div>
  );
}

/** share of the rent each difficulty saves (fallback when the quote has no challenge table) */
const STAKE: Record<Difficulty, number> = { easy: 0.25, medium: 0.5, hard: 1 };
const r5 = (n: number) => Math.round(n / 5) * 5;

export function RentPanel({ state, api, tile, groupName, color }: { state: GameState; api: GameApi; tile: Tile; groupName?: string; color: string }) {
  const payer = state.players.find((p) => p.id === state.currentPlayerId)!;
  const owner = state.players.find((p) => p.id === tile.ownerId)!;
  const quote = state.rentQuote!;
  const mine = api.localIds.includes(payer.id);
  return (
    <motion.div className="sheet rent-sheet" {...pop}>
      <div className="sheet-kicker">
        <Brain color={owner.color} look={owner.look} size={26} mood="happy" blink={false} /> Owned by {owner.name}
      </div>
      <Deed tile={tile} groupName={groupName} color={color} compact>
        <div className="rent-due">
          <div className="rent-lines">
            <span>Base rent {quote.base}</span>
            {quote.groupBonus && <span className="tag">Group owned x2</span>}
            {quote.streakBumps > 0 && <span className="tag">Owner wins +{quote.streakBumps * 10}%</span>}
          </div>
          <div className="rent-total">
            <small>Rent due</small>
            <b><CellGlyph size={20} /> {quote.total}</b>
          </div>
        </div>
      </Deed>
      {mine ? (
        <>
          <div className="sheet-actions">
            <button className="btn btn-cream" onClick={() => api.dispatch({ type: 'PAY_RENT' })}>
              Pay {quote.total}
            </button>
          </div>
          <div className="challenge">
            <div className="challenge-head">
              Or challenge {owner.name}. Right: you save. Wrong, or {owner.name} steals it: you pay extra. {owner.name} buzzes and misses: you pay nothing and get the saving.
            </div>
            <div className="challenge-row">
              {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => {
                const saved = quote.challenge?.[d].saved ?? r5(quote.total * STAKE[d]);
                const c = quote.challenge?.[d] ?? { saved, ifWin: quote.total - saved, ifLose: quote.total + saved, ownerMissPays: saved };
                return (
                  <button
                    key={d}
                    className={`diff diff-${d}`}
                    onClick={() => api.dispatch({ type: 'CHALLENGE', difficulty: d })}
                    aria-label={`${DIFF_LABEL[d]}: right pays ${c.ifWin}, miss pays ${c.ifLose}, owner miss pays you ${c.ownerMissPays}`}
                  >
                    <span className="diff-name">{DIFF_LABEL[d]}</span>
                    <span className="diff-cut">{c.ifWin === 0 ? 'Rent free' : `Pay ${c.ifWin}`}</span>
                    <span className="diff-risk">Miss: pay {c.ifLose}</span>
                    <span className="diff-risk">Owner miss: +{c.ownerMissPays}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <Waiting p={payer} text={`${payer.name} must pay ${quote.total} or challenge`} />
      )}
    </motion.div>
  );
}

export function ChanceIntro({ state, api }: { state: GameState; api: GameApi }) {
  const c = state.chance!;
  const p = state.players.find((x) => x.id === state.currentPlayerId)!;
  const mine = api.localIds.includes(p.id);
  return (
    <motion.div className="chance-wrap" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <motion.div
        className="chance-card"
        initial={{ rotateY: 180, y: 80, scale: 0.7 }}
        animate={{ rotateY: 0, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 90, damping: 14, delay: 0.1 }}
      >
        <div className="chance-back">
          <span>CHANCE</span>
        </div>
        <div className="chance-front">
          <div className="chance-kicker">Chance card</div>
          <div className={`chance-mode ${c.allPlay ? 'all' : ''}`}>{c.allPlay ? 'ALL PLAY' : 'SOLO'}</div>
          <p>
            {c.allPlay
              ? 'Every player can buzz in. First correct answer takes the reward.'
              : `${p.name} answers a random trivia question.`}
          </p>
          <div className="chance-reward">
            <span className={`chip chip-${c.difficulty}`}>{DIFF_LABEL[c.difficulty]}</span>
            <b><CellGlyph size={18} /> +{c.reward}</b>
          </div>
          {mine ? (
            <button className="btn" onClick={() => api.dispatch({ type: 'CONTINUE' })}>Draw the question</button>
          ) : (
            <span className="hint">Waiting for {p.name} to draw...</span>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}

export function FaceoffBanner({ state }: { state: GameState }) {
  const f = state.faceoff!;
  const a = state.players.find((p) => p.id === f.challengerId)!;
  const b = state.players.find((p) => p.id === f.ownerId)!;
  const won = f.winnerId;
  return (
    <motion.div className="versus" initial={{ opacity: 0, y: -30 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
      <motion.div className={`vs-side${won === a.id ? ' win' : won ? ' lose' : ''}`} initial={{ x: -120 }} animate={{ x: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 16 }}>
        <Brain color={a.color} look={a.look} size={54} mood={won === a.id ? 'happy' : won ? 'worried' : 'think'} />
        <span>{a.name}</span>
        <small>Challenger</small>
      </motion.div>
      <motion.div className="vs" initial={{ scale: 3, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ delay: 0.25, type: 'spring', stiffness: 300, damping: 14 }}>
        VS
      </motion.div>
      <motion.div className={`vs-side${won === b.id ? ' win' : won ? ' lose' : ''}`} initial={{ x: 120 }} animate={{ x: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 16 }}>
        <Brain color={b.color} look={b.look} size={54} mood={won === b.id ? 'happy' : won ? 'worried' : 'think'} />
        <span>{b.name}</span>
        <small>Owner</small>
      </motion.div>
    </motion.div>
  );
}

export function TurnBanner({ player, mine }: { player: Player; mine: boolean }) {
  const c = swatch(player.color);
  return (
    <motion.div
      className="turn-banner"
      style={{ ['--pc' as string]: c.fill, ['--ps' as string]: c.shade }}
      initial={{ x: '-120vw', skewX: -12 }}
      animate={{ x: ['-120vw', '0vw', '0vw', '120vw'], skewX: [-12, 0, 0, 12] }}
      transition={{ duration: 1.9, times: [0, 0.22, 0.78, 1], ease: 'easeInOut' }}
    >
      <Brain color={player.color} look={player.look} size={56} mood="happy" />
      <span>{mine ? 'Your turn' : `${player.name}'s turn`}</span>
    </motion.div>
  );
}

function Crown() {
  return (
    <svg viewBox="0 0 80 50" width="86" height="54" aria-hidden>
      <path d="M6 44 L4 12 L22 26 L40 4 L58 26 L76 12 L74 44 Z" fill="#f2c14e" stroke="#5b4308" strokeWidth="4" strokeLinejoin="round" />
      <circle cx="40" cy="30" r="5" fill="#d8553f" stroke="#5b4308" strokeWidth="2.5" />
      <circle cx="20" cy="36" r="3.5" fill="#5db7f2" stroke="#5b4308" strokeWidth="2" />
      <circle cx="60" cy="36" r="3.5" fill="#5db7f2" stroke="#5b4308" strokeWidth="2" />
    </svg>
  );
}

export function GameOver({ state, onLeave }: { state: GameState; onLeave: () => void }) {
  const w = state.players.find((p) => p.id === state.winnerId);
  const ranked = [...state.players].sort((a, b) => b.brainCells - a.brainCells);
  return (
    <motion.div className="gameover" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
      <Confetti />
      <motion.div className="panel gameover-card" initial={{ scale: 0.7, y: 60 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 16, delay: 0.2 }}>
        {w && (
          <>
            <motion.div initial={{ y: -60, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.8, type: 'spring', stiffness: 260, damping: 12 }}>
              <Crown />
            </motion.div>
            <motion.div animate={{ y: [0, -8, 0] }} transition={{ repeat: Infinity, duration: 1.2 }}>
              <Brain color={w.color} look={w.look} size={120} mood="happy" />
            </motion.div>
            <h2>{w.name} wins</h2>
            <p className="hint">The last brain standing.</p>
          </>
        )}
        <ol className="standings">
          {ranked.map((p) => (
            <li key={p.id}>
              <Brain color={p.color} look={p.look} size={26} mood={p.eliminated ? 'dead' : 'idle'} blink={false} />
              <span>{p.name}</span>
              <b>{p.eliminated ? 'Braindead' : p.brainCells.toLocaleString('en-IN')}</b>
            </li>
          ))}
        </ol>
        <button className="btn btn-lg" onClick={onLeave}>Back to lobby</button>
      </motion.div>
    </motion.div>
  );
}

function Confetti() {
  const bits = Array.from({ length: 60 }, (_, i) => i);
  const cols = ['#f2c14e', '#ff7a66', '#5db7f2', '#b28cf2', '#f6efd9', '#3fbf7f'];
  return (
    <div className="confetti" aria-hidden>
      {bits.map((i) => (
        <motion.span
          key={i}
          style={{ left: `${(i * 37) % 100}%`, background: cols[i % cols.length], width: 6 + (i % 3) * 3, height: 10 + (i % 4) * 3 }}
          initial={{ y: -40, rotate: 0, opacity: 1 }}
          animate={{ y: '110vh', rotate: 360 * (i % 2 ? 2 : -2), x: [0, (i % 5) * 12 - 24, 0] }}
          transition={{ duration: 3 + (i % 7) * 0.4, delay: (i % 10) * 0.12, ease: 'easeIn', repeat: Infinity, repeatDelay: 1 }}
        />
      ))}
    </div>
  );
}
