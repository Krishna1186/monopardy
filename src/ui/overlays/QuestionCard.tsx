import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameApi, GameState, Player } from '../contract';
import { Brain } from '../components/Brain';
import { CellGlyph } from '../board/Board';
import { DIFF_LABEL, swatch } from '../theme';
import { sfx } from '../lib/sfx';

const LETTERS = ['A', 'B', 'C', 'D'];
export const SEAT_KEYS = ['Q', 'P', 'Z', 'M'];

function useRemaining(deadline: number, key: string) {
  const total = useRef(Math.max(1, deadline - Date.now()));
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    total.current = Math.max(1, deadline - Date.now());
    let raf = 0;
    const loop = () => {
      setNow(Date.now());
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [deadline, key]);
  const left = Math.max(0, deadline - now);
  return { left, frac: Math.min(1, left / total.current) };
}

export function TimerBar({ deadline, k, paused }: { deadline: number; k: string; paused?: boolean }) {
  const { left, frac } = useRemaining(deadline, k);
  const secs = Math.ceil(left / 1000);
  const lastSec = useRef(secs);
  useEffect(() => {
    if (!paused && secs !== lastSec.current && secs <= 5 && secs > 0) sfx.tick();
    lastSec.current = secs;
  }, [secs, paused]);
  const urgent = frac < 0.25;
  return (
    <div className={`timer${urgent ? ' urgent' : ''}`}>
      <div className="timer-track">
        <div className="timer-fill" style={{ transform: `scaleX(${paused ? 1 : frac})` }} />
      </div>
      <span className="timer-n">{paused ? '' : secs}</span>
    </div>
  );
}

export function QuestionCard({ state, api, groupColor, title, subtitle }: {
  state: GameState;
  api: GameApi;
  groupColor: string;
  title: string;
  subtitle?: React.ReactNode;
}) {
  const q = state.activeQuestion!;
  const byId = (id?: string | null) => state.players.find((p) => p.id === id);
  const answering = byId(q.answeringPlayerId);
  // Every screen opens the question at the same moment (openAt, already in local
  // time), so a slow connection doesn't hand anyone a head start.
  const [, setTick] = useState(0);
  const waiting = !q.revealed && q.openAt !== undefined && Date.now() < q.openAt;
  useEffect(() => {
    if (!waiting || q.openAt === undefined) return;
    const t = setTimeout(() => setTick((n) => n + 1), Math.max(0, q.openAt - Date.now()) + 20);
    return () => clearTimeout(t);
  }, [waiting, q.openAt, q.id]);
  const canAnswer = !waiting && !!answering && api.localIds.includes(answering.id) && !q.revealed;
  const buzzOpen = !waiting && !answering && !q.revealed && state.buzzerEligible.length > 0;
  const myBuzzers = useMemo(
    () => (buzzOpen ? state.players.filter((p) => state.buzzerEligible.includes(p.id) && api.localIds.includes(p.id)) : []),
    [buzzOpen, state.players, state.buzzerEligible, api.localIds],
  );
  const hotseat = api.localIds.length > 1;
  const [picked, setPicked] = useState<number | null>(null);
  const struck = q.struck ?? [];
  // Only the player answering sees the question; everyone else waits until
  // the buzzers open or the answer is revealed.
  // A solo chance question is shown to everyone (read only); only the lander answers.
  // On ALL PLAY, whoever buzzed answers in private like any other buzzer round.
  const hidden = !!answering && !api.localIds.includes(answering.id) && !q.revealed && (state.phase !== 'chance' || !!state.chance?.allPlay);

  // Stamp feedback. The engine passes a miss straight on to the buzzers with no
  // reveal beat, so a miss is detected here: the answerer cleared and a new entry
  // in misses says whether they answered wrong or ran out of time. The option
  // they picked is never shown.
  const [stamp, setStamp] = useState<Stamp | null>(null);
  const misses = q.misses ?? [];
  const prev = useRef({ answerer: q.answeringPlayerId, misses: misses.length, qid: q.id });
  useEffect(() => {
    const was = prev.current;
    prev.current = { answerer: q.answeringPlayerId, misses: misses.length, qid: q.id };
    if (was.qid !== q.id || !was.answerer || q.answeringPlayerId || q.revealed) return;
    const who = byId(was.answerer)?.name ?? 'They';
    const last = misses.length > was.misses ? misses[misses.length - 1] : null;
    show(last && !last.timedOut ? { kind: 'wrong', text: 'Wrong', sub: `${who} missed it` } : { kind: 'timeout', text: "Time's up", sub: `${who} ran out of time` });
    sfx.wrong();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q.answeringPlayerId, misses.length, q.id, q.revealed]);
  const stampTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = (st: Omit<Stamp, 'key'>) => {
    if (stampTimer.current) clearTimeout(stampTimer.current);
    setStamp({ ...st, key: Date.now() });
    stampTimer.current = setTimeout(() => setStamp(null), 1700);
  };
  useEffect(() => () => void (stampTimer.current && clearTimeout(stampTimer.current)), []);

  useEffect(() => setPicked(null), [q.id, q.answeringPlayerId]);

  // reveal sounds
  const rev = q.revealed;
  useEffect(() => {
    if (!rev) return;
    const who = byId(rev.byPlayerId)?.name;
    if (rev.correct) {
      sfx.correct();
      show({ kind: 'right', text: 'Correct', sub: who ? `${who} got it` : '' });
    } else {
      sfx.wrong();
      show(
        rev.byPlayerId
          ? rev.chosenIndex == null
            ? { kind: 'timeout', text: "Time's up", sub: `${who} ran out of time` }
            : { kind: 'wrong', text: 'Wrong', sub: `${who} missed it` }
          : { kind: 'timeout', text: "Time's up", sub: 'Nobody got it' },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rev]);

  // Keep the answered question up for everyone to read, then flip the card over
  // to its fun fact at the moment the host set (factAt), on every screen.
  const fact = rev ? q.fact?.trim() : undefined;
  const flipAt = useMemo(() => (rev ? rev.factAt ?? Date.now() + FLIP_DELAY_MS : 0), [q.id, !!rev, rev?.factAt]);
  const [flipped, setFlipped] = useState(false);
  useEffect(() => {
    setFlipped(false);
    if (!fact) return;
    const t = setTimeout(() => setFlipped(true), Math.max(0, flipAt - Date.now()));
    return () => clearTimeout(t);
  }, [q.id, !!rev, fact, flipAt]);

  const answer = (i: number) => {
    if (!canAnswer || picked !== null || struck.includes(i)) return;
    setPicked(i);
    api.dispatch({ type: 'ANSWER', choice: i, playerId: answering!.id });
  };
  const buzz = (p: Player) => {
    sfx.buzz();
    api.dispatch({ type: 'BUZZ', playerId: p.id });
  };

  // keyboard: 1-4 / A-D to answer, seat keys (or space) to buzz
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      const k = e.key.toUpperCase();
      if (canAnswer) {
        const i = ['1', '2', '3', '4'].indexOf(k);
        const j = LETTERS.indexOf(k);
        if (i >= 0) answer(i);
        else if (j >= 0 && !hotseat) answer(j);
      }
      if (buzzOpen && myBuzzers.length) {
        if (!hotseat && (k === ' ' || k === 'B')) buzz(myBuzzers[0]);
        if (hotseat) {
          const seat = SEAT_KEYS.indexOf(k);
          const p = state.players[seat];
          if (p && myBuzzers.includes(p)) buzz(p);
        }
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  });

  const optionState = (i: number) => {
    if (rev) {
      if (rev.correctIndex === i) return 'right';
      if (rev.chosenIndex === i) return 'wrong';
      return 'dim';
    }
    if (struck.includes(i)) return 'struck';
    if (picked === i) return 'picked';
    return '';
  };

  return (
    <motion.div
      className="qcard"
      initial={{ opacity: 0, y: 80, rotateX: -55, scale: 0.85 }}
      animate={{ opacity: 1, y: 0, rotateX: 0, scale: 1 }}
      exit={{ opacity: 0, y: 40, scale: 0.92, transition: { duration: 0.25 } }}
      transition={{ type: 'spring', stiffness: 170, damping: 20 }}
      style={{ ['--band' as string]: groupColor }}
    >
      <div className="qcard-band">
        <div>
          <div className="qcard-kicker">{title}</div>
          <div className="qcard-topic">{q.topic}</div>
        </div>
        <div className="qcard-meta">
          <span className={`chip chip-${q.difficulty}`}>{DIFF_LABEL[q.difficulty]}</span>
          <span className="qcard-value">
            <CellGlyph size={16} /> {q.value}
          </span>
        </div>
      </div>
      {subtitle && <div className="qcard-sub">{subtitle}</div>}
      <TurnStrip
        state={state}
        answering={answering}
        canAnswer={canAnswer}
        buzzOpen={buzzOpen}
        myBuzzers={myBuzzers}
        localIds={api.localIds}
        revealed={!!rev || hidden}
      />
      <AnimatePresence mode="wait" initial={false}>
      {flipped && fact ? (
        <FactBack
          key="fact"
          fact={fact}
          endsAt={flipAt + FACT_SHOW_S * 1000}
          answer={q.options[rev!.correctIndex]}
          onNext={state.currentPlayerId && api.localIds.includes(state.currentPlayerId) ? () => api.dispatch({ type: 'CONTINUE' }) : undefined}
        />
      ) : (
      <motion.div key="front" className="qcard-face" exit={{ rotateY: 90, opacity: 0.6, transition: { duration: 0.22, ease: 'easeIn' } }}>
      {waiting ? (
        <GetReady openAt={q.openAt!} />
      ) : hidden ? (
        <HiddenQuestion player={answering!} hotseat={hotseat} />
      ) : (
      <>
      <p className="qcard-prompt">{q.prompt}</p>
      <div className="options">
        {q.options.map((o, i) => (
          <motion.button
            key={i}
            className={`option ${optionState(i)}`}
            disabled={!canAnswer || picked !== null || struck.includes(i)}
            onClick={() => answer(i)}
            initial={{ opacity: 0, y: 14 }}
            animate={
              optionState(i) === 'wrong'
                ? { opacity: 1, y: 0, x: [0, -10, 9, -6, 4, 0] }
                : { opacity: 1, y: 0, x: 0, scale: optionState(i) === 'right' ? [1, 1.05, 1] : 1 }
            }
            transition={{ delay: rev ? 0 : 0.15 + i * 0.06, duration: rev ? 0.45 : 0.3 }}
          >
            <span className="option-l">{LETTERS[i]}</span>
            <span className="option-t">{o}</span>
          </motion.button>
        ))}
      </div>
      </>
      )}
      </motion.div>
      )}
      </AnimatePresence>

      <div className="qcard-foot">
        <AnimatePresence mode="wait">
          {rev ? (
            <motion.div key="rev" className={`verdict ${rev.correct ? 'ok' : 'no'}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              {rev.byPlayerId ? (
                <>
                  <Brain color={byId(rev.byPlayerId)!.color} look={byId(rev.byPlayerId)!.look} size={30} mood={rev.correct ? 'happy' : 'worried'} blink={false} />
                  {byId(rev.byPlayerId)!.name} {rev.correct ? 'got it right' : rev.chosenIndex == null ? 'ran out of time' : 'got it wrong'}
                </>
              ) : (
                <>Time is up. Nobody answered.</>
              )}
            </motion.div>
          ) : waiting ? (
            <motion.div key="ready" className="who" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <span className="hint">Question opens for everyone at once...</span>
            </motion.div>
          ) : answering ? (
            <motion.div key={'a' + answering.id} className="who" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <Brain color={answering.color} look={answering.look} size={30} mood="think" />
              <span>
                {canAnswer && !hotseat ? 'Your answer' : `${answering.name} is answering`}
              </span>
              <TimerBar deadline={q.deadline} k={q.id + answering.id} />
            </motion.div>
          ) : buzzOpen ? (
            <motion.div key="buzz" className="buzz-row" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
              <div className="buzzers">
                {myBuzzers.length ? (
                  myBuzzers.map((p) => (
                    <motion.button
                      key={p.id}
                      className="buzzer"
                      style={{ ['--pc' as string]: swatch(p.color).fill, ['--ps' as string]: swatch(p.color).shade }}
                      onClick={() => buzz(p)}
                      whileTap={{ scale: 0.9 }}
                      animate={{ scale: [1, 1.04, 1] }}
                      transition={{ scale: { repeat: Infinity, duration: 0.9 } }}
                    >
                      <span className="buzzer-cap" />
                      <span className="buzzer-label">
                        {hotseat ? p.name : 'Buzz'} <span className="kbd">{hotseat ? SEAT_KEYS[state.players.indexOf(p)] : 'Space'}</span>
                      </span>
                    </motion.button>
                  ))
                ) : (
                  <span className="hint">Others are racing to buzz in...</span>
                )}
              </div>
              <TimerBar deadline={q.deadline} k={q.id + 'buzz'} />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {stamp && (
          <motion.div key={stamp.key} className={`stamp stamp-${stamp.kind}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.3 } }}>
            <motion.div
              className="stamp-mark"
              initial={{ scale: 2.4, rotate: -18, opacity: 0 }}
              animate={{ scale: 1, rotate: -8, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 520, damping: 17 }}
            >
              {stamp.kind === 'right' ? <TickGlyph /> : <CrossGlyph />}
              <span>{stamp.text}</span>
            </motion.div>
            {stamp.sub && (
              <motion.div className="stamp-sub" initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.15 }}>
                {stamp.sub}
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

/** fallback when the host sent no factAt (older host build) */
const FLIP_DELAY_MS = 5000;

/** Back of the card after a reveal: the answer and a short fact about it. */
const FACT_SHOW_S = 10;

function FactBack({ fact, answer, onNext, endsAt }: { fact: string; answer?: string; onNext?: () => void; endsAt: number }) {
  // The host ends the reveal 10 s after the flip; count it down here.
  const secs = () => Math.max(0, Math.min(FACT_SHOW_S, Math.ceil((endsAt - Date.now()) / 1000)));
  const [left, setLeft] = useState(secs);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setLeft(secs()), 250);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endsAt]);
  return (
    <motion.div
      className="qcard-face qcard-fact"
      initial={{ rotateY: -90, opacity: 0.6 }}
      animate={{ rotateY: 0, opacity: 1 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
    >
      <div className="fact-head">
        <BulbGlyph />
        <span>Fun fact</span>
        <span className="fact-left" aria-label={`Closes in ${left} seconds`}>{left}</span>
        {onNext && (
          <button
            type="button"
            className="btn btn-sm fact-next"
            disabled={sent}
            onClick={() => {
              setSent(true);
              onNext();
            }}
          >
            Next
          </button>
        )}
      </div>
      {answer && (
        <p className="fact-answer">
          Answer <b>{answer}</b>
        </p>
      )}
      <p className="fact-text">{fact}</p>
    </motion.div>
  );
}

function BulbGlyph() {
  return (
    <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden>
      <path d="M13 3.2a7.3 7.3 0 0 0-4.3 13.2c.8.6 1.3 1.5 1.3 2.5v.6h6v-.6c0-1 .5-1.9 1.3-2.5A7.3 7.3 0 0 0 13 3.2Z" fill="#f4c64e" stroke="#7a5512" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M10.4 22h5.2M11.2 24.4h3.6" stroke="#7a5512" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M10.6 9.4c.6-1.3 1.6-2 2.9-2.2" stroke="#fff6d4" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}

interface Stamp { kind: 'right' | 'wrong' | 'timeout'; text: string; sub: string; key: number }

/** One line that tells this player exactly what they can do right now. */
function TurnStrip({ state, answering, canAnswer, buzzOpen, myBuzzers, localIds, revealed }: {
  state: GameState;
  answering?: Player;
  canAnswer: boolean;
  buzzOpen: boolean;
  myBuzzers: Player[];
  localIds: string[];
  revealed: boolean;
}) {
  if (revealed) return null;
  const hotseat = localIds.length > 1;
  let tone = 'wait';
  let text = '';
  if (answering) {
    if (canAnswer) {
      tone = 'go';
      text = hotseat ? `${answering.name}, pick your answer` : 'Your turn. Pick an answer';
    } else {
      tone = 'lock';
      text = `${answering.name} is answering. Hang tight`;
    }
  } else if (buzzOpen) {
    if (myBuzzers.length) {
      tone = 'buzz';
      const race = state.phase === 'faceoff';
      text = hotseat
        ? `${race ? 'Race to buzz' : 'Buzzers open'}: ${myBuzzers.map((p) => p.name).join(', ')}`
        : race ? 'Race to buzz. First in answers!' : 'Buzzers open. Buzz in to steal it!';
    } else {
      tone = 'lock';
      const names = state.players.filter((p) => state.buzzerEligible.includes(p.id)).map((p) => p.name);
      text = `You can't buzz on this one. ${names.join(', ')} can`;
    }
  } else return null;
  return (
    <motion.div key={tone + text} className={`strip strip-${tone}`} initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
      {tone === 'lock' ? <LockGlyph /> : <span className="strip-dot" />}
      <span>{text}</span>
    </motion.div>
  );
}

const TickGlyph = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 12.5l5 5L20 6" />
  </svg>
);
const CrossGlyph = () => (
  <svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" aria-hidden>
    <path d="M5 5l14 14M19 5L5 19" />
  </svg>
);
const LockGlyph = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" aria-hidden>
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V8a4 4 0 018 0v3" />
  </svg>
);

/** Face-down card shown to everyone who is not the one answering. */
/** Shown on every screen until the question opens, so all players see it together. */
function GetReady({ openAt }: { openAt: number }) {
  const [left, setLeft] = useState(() => Math.max(1, Math.ceil((openAt - Date.now()) / 1000)));
  useEffect(() => {
    const t = setInterval(() => setLeft(Math.max(1, Math.ceil((openAt - Date.now()) / 1000))), 100);
    return () => clearInterval(t);
  }, [openAt]);
  return (
    <motion.div className="hidden-q get-ready" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2 }}>
      <div className="hidden-q-back">
        <div className="hidden-q-text">
          <b>Get ready</b>
          <span>The question appears for everyone in {left}...</span>
        </div>
      </div>
    </motion.div>
  );
}

function HiddenQuestion({ player, hotseat }: { player: Player; hotseat: boolean }) {
  void hotseat;
  return (
    <motion.div className="hidden-q" initial={{ opacity: 0, rotateX: -30 }} animate={{ opacity: 1, rotateX: 0 }} transition={{ duration: 0.35 }}>
      <div className="hidden-q-back">
        <motion.div animate={{ y: [0, -6, 0], rotate: [0, -3, 3, 0] }} transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}>
          <Brain color={player.color} look={player.look} size={72} mood="think" />
        </motion.div>
        <div className="hidden-q-text">
          <b>
            {player.name} is answering
            <span className="dots"><i>.</i><i>.</i><i>.</i></span>
          </b>
          <span>The question stays hidden. If they miss, buzzers open and you'll see it.</span>
        </div>
      </div>
    </motion.div>
  );
}
