import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameApi, Phase } from '../contract';
import { Board, type BoardHandle } from '../board/Board';
import { Dice } from '../hud/Dice';
import { PlayerPanel } from '../hud/PlayerPanel';
import { PlayerSheet } from '../hud/PlayerSheet';
import { TauntPicker } from '../hud/TauntPicker';
import { QuestionCard } from '../overlays/QuestionCard';
import { BuyPanel, ChanceIntro, FaceoffBanner, GameOver, RentPanel, TurnBanner } from '../overlays/Panels';
import { TradeButton, TradeComposer, TradeOfferCard, TradeToast } from '../trade/TradePanels';
import { sfx } from '../lib/sfx';
import '../hud/hud.css';
import '../overlays/overlays.css';

const FOCUS_PHASES: Phase[] = ['question', 'buzzer', 'buy', 'rent', 'faceoff', 'chance'];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nextFrames = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
/** Where the overlay card's top edge sits, from layout (ignores its entrance animation). */
function cardTopPx(): number {
  const layer = document.querySelector<HTMLElement>('.overlay-layer');
  const card = layer?.firstElementChild as HTMLElement | null | undefined;
  if (!layer || !card) return window.innerHeight * 0.4;
  return layer.getBoundingClientRect().top + card.offsetTop - layer.scrollTop;
}

export function GameScreen({ api }: { api: GameApi }) {
  const state = api.state!;
  const board = useRef<BoardHandle>(null);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const enqueue = useCallback((fn: () => Promise<void>) => {
    chain.current = chain.current.then(fn).catch(() => undefined);
  }, []);

  const [moving, setMoving] = useState(false);
  const [focus, setFocus] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const focusRef = useRef<number | null>(null);
  const lastMoveId = useRef(state.lastMove?.id ?? null);
  const [muted, setMuted] = useState(sfx.isMuted());
  const [showLog, setShowLog] = useState(false);
  const [wide, setWide] = useState(false);
  const [sheetId, setSheetId] = useState<string | null>(null);
  const sheetPlayer = state.players.find((p) => p.id === sheetId);
  const [composing, setComposing] = useState(false);
  const closeComposer = useCallback(() => setComposing(false), []);
  useEffect(() => {
    if (state.phase !== 'rolling') setComposing(false);
  }, [state.phase]);
  useEffect(() => setComposing(false), [state.currentPlayerId]);

  const current = state.players.find((p) => p.id === state.currentPlayerId);
  const hotseat = api.localIds.length > 1;

  // 1. a new move: dice, then hop tile by tile
  useEffect(() => {
    const mv = state.lastMove;
    if (!mv || mv.id === lastMoveId.current) return;
    lastMoveId.current = mv.id;
    setMoving(true);
    setReady(false);
    enqueue(async () => {
      if (focusRef.current !== null) {
        focusRef.current = null;
        setFocus(null);
        await board.current?.focus(null);
      }
      await sleep(1150);
      await board.current?.hop(mv.playerId, mv.path);
      await sleep(150);
      setMoving(false);
    });
  }, [state.lastMove, enqueue]);

  // 2. zoom to the landed tile for anything that needs a card, zoom out otherwise
  useEffect(() => {
    if (moving) return;
    const want = FOCUS_PHASES.includes(state.phase) && current ? current.position : null;
    if (want === focusRef.current) {
      if (want !== null) setReady(true);
      return;
    }
    focusRef.current = want;
    setReady(false);
    enqueue(async () => {
      if (focusRef.current !== want) return;
      await board.current?.focus(want);
      setFocus(want);
      if (want !== null) {
        // hold the centred top view a beat, then bring the card in and slide the tile into the gap above it
        document.documentElement.style.setProperty('--spot-y', '50%');
        await sleep(450);
        if (focusRef.current !== want) return;
        sfx.card();
        setReady(true);
        await nextFrames();
        if (focusRef.current !== want) return;
        void board.current?.park(want, cardTopPx());
      }
    });
  }, [moving, state.phase, current, enqueue]);

  // turn banner
  const [banner, setBanner] = useState<string | null>(null);
  useEffect(() => {
    if (!state.currentPlayerId || state.phase === 'gameover') return;
    setBanner(state.currentPlayerId);
    const t = setTimeout(() => setBanner(null), 2000);
    return () => clearTimeout(t);
  }, [state.currentPlayerId, state.phase === 'gameover']);

  // the tile a phone camera follows: hold the old one until a new move has finished hopping
  const stableFollow = useRef<number | null>(null);
  const movePending = !!state.lastMove && state.lastMove.id !== lastMoveId.current;
  if (!moving && !movePending && current) stableFollow.current = current.position;

  const tile = current ? state.tiles[current.position] : null;
  const group = state.groups.find((g) => g.id === tile?.groupId);
  const gColor = group?.color ?? '#1f7a52';
  const myTurn = !!current && api.localIds.includes(current.id);
  const canRoll = state.phase === 'rolling' && myTurn && !moving && !banner;

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.code === 'Space' && canRoll && !composing && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        api.dispatch({ type: 'ROLL' });
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [canRoll, composing, api]);

  const q = state.activeQuestion;
  const showCard = ready && !!q && ['question', 'buzzer', 'faceoff', 'chance'].includes(state.phase);
  const owner = state.players.find((p) => p.id === tile?.ownerId);

  let overlay: React.ReactNode = null;
  if (ready && tile) {
    if (state.phase === 'buy' && q?.revealed?.correct) {
      overlay = <BuyPanel key="buy" state={state} api={api} tile={tile} groupName={group?.name} color={gColor} />;
    } else if (state.phase === 'rent' && state.rentQuote && owner) {
      overlay = <RentPanel key="rent" state={state} api={api} tile={tile} groupName={group?.name} color={gColor} />;
    } else if (state.phase === 'chance' && !q && state.chance) {
      overlay = <ChanceIntro key="chance" state={state} api={api} />;
    } else if (showCard) {
      const title =
        state.phase === 'faceoff'
          ? 'Face-off'
          : state.phase === 'chance'
            ? state.chance?.allPlay
              ? 'Chance: all play'
              : 'Chance'
            : state.phase === 'buzzer' || !q!.answeringPlayerId
              ? 'Buzzers open'
              : `Gatekeeper for ${tile.name}`;
      overlay = (
        <QuestionCard
          key={'q' + q!.id}
          state={state}
          api={api}
          groupColor={state.phase === 'chance' ? '#1f7a52' : gColor}
          title={title}
        />
      );
    }
  }

  // trading: the live offer for everyone, the composer for the current player
  let tradeCard: React.ReactNode = null;
  if (state.phase === 'trade' && state.trade) tradeCard = <TradeOfferCard key={'trade' + state.trade.id} state={state} api={api} />;
  else if (composing && canRoll) tradeCard = <TradeComposer key="compose" state={state} api={api} onClose={closeComposer} />;
  const openComposer = () => {
    setComposing(true);
    api.dispatch({ type: 'PLAN_TRADE' });
  };
  const card = (ready && overlay) || tradeCard;

  return (
    <div className={`game${card ? ' has-card' : ''}`}>
      <Board
        ref={board}
        tiles={state.tiles}
        groups={state.groups}
        players={state.players}
        currentPlayerId={state.currentPlayerId}
        focused={focus}
        follow={stableFollow.current}
        wide={wide}
      />

      <AnimatePresence>
        {card && (
          <motion.div key="veil" className="veil" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.4 }} />
        )}
      </AnimatePresence>

      <div className="hud-tl">
        <PlayerPanel state={state} myId={api.myId} hotseat={hotseat} onPick={setSheetId} />
      </div>

      <div className="hud-tr">
        <button
          className="icon-btn"
          aria-label={muted ? 'Unmute' : 'Mute'}
          onClick={() => {
            sfx.setMuted(!muted);
            setMuted(!muted);
          }}
        >
          <SpeakerIcon off={muted} />
        </button>
        <button className="icon-btn phone-only" aria-label={wide ? 'Follow the player' : 'Show the whole board'} aria-pressed={wide} onClick={() => setWide((w) => !w)}>
          <BoardIcon wide={wide} />
        </button>
        <button className="icon-btn" aria-label="Game log" onClick={() => setShowLog((s) => !s)}>
          <LogIcon />
        </button>
        <button className="icon-btn" aria-label="Leave game" onClick={api.leave}>
          <ExitIcon />
        </button>
        <AnimatePresence>
          {showLog && (
            <motion.ol className="log panel" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }}>
              {[...state.log].reverse().slice(0, 14).map((l) => (
                <li key={l.id} className={l.tone}>{l.text}</li>
              ))}
            </motion.ol>
          )}
        </AnimatePresence>
      </div>

      <div className={`overlay-layer${tradeCard && !overlay ? ' is-trade' : ''}`}>
        {state.phase === 'faceoff' && ready && state.faceoff && <FaceoffBanner state={state} />}
        <AnimatePresence mode="wait">{overlay ?? tradeCard}</AnimatePresence>
      </div>

      <TradeToast state={state} />

      <motion.div
        className="tray"
        animate={{ y: focus !== null || tradeCard ? 140 : 0, opacity: focus !== null || tradeCard ? 0 : 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      >
        <Dice dice={state.dice} rollId={state.rollId ?? 0} />
        <div className="tray-main">
          {current && (
            <div className="tray-who">
              {state.phase === 'trade'
                ? 'Trade on the table'
                : myTurn
                  ? hotseat ? `${current.name}, roll or trade` : 'Your roll'
                  : `Waiting for ${current.name}`}
            </div>
          )}
          <div className="tray-btns">
            <button className="btn btn-lg roll" disabled={!canRoll} onClick={() => api.dispatch({ type: 'ROLL' })}>
              Roll <span className="kbd">Space</span>
            </button>
            {myTurn && <TradeButton state={state} onOpen={openComposer} disabled={!canRoll} />}
          </div>
        </div>
      </motion.div>

      <AnimatePresence>
        {banner && current && state.phase === 'rolling' && <TurnBanner key={banner} player={current} mine={myTurn && !hotseat} />}
      </AnimatePresence>

      <TauntPicker api={api} />

      <AnimatePresence>
        {sheetPlayer && (
          <PlayerSheet
            key="sheet"
            state={state}
            player={sheetPlayer}
            me={!hotseat && sheetPlayer.id === api.myId}
            onClose={() => setSheetId(null)}
          />
        )}
      </AnimatePresence>

      {state.phase === 'gameover' && <GameOver state={state} onLeave={api.leave} />}
    </div>
  );
}

function SpeakerIcon({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
      {off ? <path d="M17 9l5 6M22 9l-5 6" /> : <path d="M16.5 8.5a5 5 0 010 7M19 6a8.5 8.5 0 010 12" />}
    </svg>
  );
}
function BoardIcon({ wide }: { wide: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
      {wide ? (
        <>
          <circle cx="12" cy="12" r="3.5" />
          <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
        </>
      ) : (
        <path d="M12 3l9 9-9 9-9-9z M8 8l8 8M16 8l-8 8" />
      )}
    </svg>
  );
}
function LogIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M8 6h12M8 12h12M8 18h12" />
      <circle cx="4" cy="6" r="1.2" fill="currentColor" />
      <circle cx="4" cy="12" r="1.2" fill="currentColor" />
      <circle cx="4" cy="18" r="1.2" fill="currentColor" />
    </svg>
  );
}
function ExitIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10" />
    </svg>
  );
}
