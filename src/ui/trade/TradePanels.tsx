import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameApi, GameState, Player, Tile, Trade, TradeTerms } from '../contract';
import { Brain } from '../components/Brain';
import { CellGlyph } from '../board/Board';
import { TimerBar } from '../overlays/QuestionCard';
import './trade.css';

type Kind = Trade['kind'];

const EMPTY: TradeTerms = { giveTiles: [], giveCash: 0, wantTiles: [], wantCash: 0 };
const STEP = 50;

const pop = {
  initial: { opacity: 0, y: 40, scale: 0.94 },
  animate: { opacity: 1, y: 0, scale: 1 },
  exit: { opacity: 0, y: 24, scale: 0.96, transition: { duration: 0.2 } },
  transition: { type: 'spring' as const, stiffness: 210, damping: 22 },
};

const byId = (s: GameState, id?: string | null) => s.players.find((p) => p.id === id);
const ownedBy = (s: GameState, id?: string | null) => (id ? s.tiles.filter((t) => t.ownerId === id && t.price) : []);
const toggle = (xs: number[], i: number) => (xs.includes(i) ? xs.filter((x) => x !== i) : [...xs, i]);

/** Why an offer cannot be sent, or null when it can. Mirrors the engine's checks. */
export function termsProblem(s: GameState, kind: Kind, fromId: string, toId: string | null, t: TradeTerms): string | null {
  const from = byId(s, fromId);
  const to = byId(s, toId);
  if (kind === 'swap' && !toId) return 'Pick who to swap with';
  if (t.giveTiles.length + t.wantTiles.length === 0) return kind === 'sell' ? 'Pick a tile to sell' : 'Pick at least one tile';
  if (kind === 'sell' && t.giveTiles.length === 0) return 'Pick a tile to sell';
  if (kind === 'sell' && t.wantCash <= 0) return 'Set an asking price';
  if (from && t.giveCash > 0 && t.giveCash >= from.brainCells) return `${from.name} cannot afford ${t.giveCash}`;
  if (to && t.wantCash > 0 && t.wantCash >= to.brainCells) return `${to.name} cannot afford ${t.wantCash}`;
  return null;
}

/* ---------- small pieces ---------- */

function TileChip({ s, tile, on, onClick, readOnly }: { s: GameState; tile: Tile; on?: boolean; onClick?: () => void; readOnly?: boolean }) {
  const g = s.groups.find((x) => x.id === tile.groupId);
  const body = (
    <>
      <span className="tchip-band" style={{ background: g?.color ?? '#1f7a52' }} />
      <span className="tchip-name">{tile.name}</span>
      <span className="tchip-meta">
        <CellGlyph size={11} /> {tile.price} <i>rent {tile.rent}</i>
      </span>
    </>
  );
  if (readOnly) return <span className="tchip ro">{body}</span>;
  return (
    <button type="button" className={`tchip${on ? ' on' : ''}`} aria-pressed={!!on} onClick={onClick}>
      {body}
      <span className="tchip-tick" aria-hidden>{on ? '✓' : '+'}</span>
    </button>
  );
}

function CashField({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  const set = (v: number) => onChange(Math.max(0, Math.min(Math.max(0, max), Math.round(v || 0))));
  return (
    <div className="cash">
      <span className="cash-label">{label}</span>
      <div className="cash-ctl">
        <button type="button" className="cash-step" aria-label="Less" onClick={() => set(value - STEP)} disabled={value <= 0}>−</button>
        <label className="cash-input">
          <CellGlyph size={14} />
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={max}
            step={STEP}
            value={value || ''}
            placeholder="0"
            onChange={(e) => set(Number(e.target.value))}
            aria-label={label}
          />
        </label>
        <button type="button" className="cash-step" aria-label="More" onClick={() => set(value + STEP)} disabled={value >= max}>+</button>
      </div>
    </div>
  );
}

function Side({ p, title, children }: { p?: Player; title: string; children: React.ReactNode }) {
  return (
    <section className="tside">
      <header className="tside-head">
        {p ? <Brain color={p.color} look={p.look} size={26} blink={false} /> : <span className="tside-all" aria-hidden>ALL</span>}
        <span className="tside-title">{title}</span>
        {p && (
          <span className="tside-cells">
            <CellGlyph size={12} /> {p.brainCells}
          </span>
        )}
      </header>
      {children}
    </section>
  );
}

/**
 * Edits terms, always from the proposer's side: A (proposer) gives giveTiles +
 * giveCash, B (target, or any buyer) gives wantTiles + wantCash.
 */
function TermsEditor({ s, kind, aId, bId, terms, onChange }: {
  s: GameState; kind: Kind; aId: string; bId: string | null; terms: TradeTerms; onChange: (t: TradeTerms) => void;
}) {
  const a = byId(s, aId)!;
  const b = byId(s, bId);
  const aTiles = ownedBy(s, aId);
  const bTiles = ownedBy(s, bId);
  const sell = kind === 'sell';
  return (
    <div className="tsides">
      <Side p={a} title={`${a.name} gives`}>
        {aTiles.length ? (
          <div className="tchips">
            {aTiles.map((t) => (
              <TileChip key={t.index} s={s} tile={t} on={terms.giveTiles.includes(t.index)} onClick={() => onChange({ ...terms, giveTiles: toggle(terms.giveTiles, t.index) })} />
            ))}
          </div>
        ) : (
          <p className="tnone">No tiles yet</p>
        )}
        {!sell && (
          <CashField label="Adds cash" value={terms.giveCash} max={a.brainCells - 1} onChange={(v) => onChange({ ...terms, giveCash: v, wantCash: v > 0 ? 0 : terms.wantCash })} />
        )}
      </Side>
      <div className="tswap" aria-hidden>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8h14l-4-4M20 16H6l4 4" />
        </svg>
      </div>
      <Side p={b} title={b ? `${b.name} gives` : 'Any buyer pays'}>
        {!sell && b && (
          bTiles.length ? (
            <div className="tchips">
              {bTiles.map((t) => (
                <TileChip key={t.index} s={s} tile={t} on={terms.wantTiles.includes(t.index)} onClick={() => onChange({ ...terms, wantTiles: toggle(terms.wantTiles, t.index) })} />
              ))}
            </div>
          ) : (
            <p className="tnone">No tiles yet</p>
          )
        )}
        <CashField
          label={sell ? 'Price' : 'Adds cash'}
          value={terms.wantCash}
          max={b ? b.brainCells - 1 : 99999}
          onChange={(v) => onChange({ ...terms, wantCash: v, giveCash: v > 0 ? 0 : terms.giveCash })}
        />
      </Side>
    </div>
  );
}

function TermsView({ s, t }: { s: GameState; t: Trade }) {
  const a = byId(s, t.fromId)!;
  const b = byId(s, t.toId);
  const col = (tiles: number[], cash: number) => (
    <div className="tchips">
      {tiles.map((i) => <TileChip key={i} s={s} tile={s.tiles[i]} readOnly />)}
      {cash > 0 && (
        <span className="tcash"><CellGlyph size={14} /> {cash}</span>
      )}
      {!tiles.length && !cash && <p className="tnone">Nothing</p>}
    </div>
  );
  return (
    <div className="tsides">
      <Side p={a} title={`${a.name} gives`}>{col(t.terms.giveTiles, t.terms.giveCash)}</Side>
      <div className="tswap" aria-hidden>
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 8h14l-4-4M20 16H6l4 4" />
        </svg>
      </div>
      <Side p={b} title={b ? `${b.name} gives` : 'Buyer pays'}>{col(t.terms.wantTiles, t.terms.wantCash)}</Side>
    </div>
  );
}

/** Shows a rejected action from this browser, but only once the user has tried to send. */
function useSendNotice(api: GameApi) {
  const [armed, setArmed] = useState(false);
  return {
    arm: () => setArmed(true),
    disarm: () => setArmed(false),
    text: armed && api.notice ? api.notice : null,
  };
}

/* ---------- composer (current player) ---------- */

export function TradeComposer({ state: s, api, onClose }: { state: GameState; api: GameApi; onClose: () => void }) {
  const me = byId(s, s.currentPlayerId)!;
  const others = s.players.filter((p) => !p.eliminated && p.id !== me.id);
  const [kind, setKind] = useState<Kind>('swap');
  const [toId, setToId] = useState<string | null>(others[0]?.id ?? null);
  const [terms, setTerms] = useState<TradeTerms>(EMPTY);
  const notice = useSendNotice(api);

  // the offer went out (or the turn moved on): close
  useEffect(() => {
    if (s.phase !== 'rolling' || s.currentPlayerId !== me.id) onClose();
  }, [s.phase, s.currentPlayerId, me.id, onClose]);

  const pickKind = (k: Kind) => {
    setKind(k);
    notice.disarm();
    if (k === 'swap' && !toId) setToId(others[0]?.id ?? null);
    setTerms((t) => (k === 'sell' ? { giveTiles: t.giveTiles, giveCash: 0, wantTiles: [], wantCash: t.wantCash } : t));
  };
  const pickTo = (id: string | null) => {
    setToId(id);
    notice.disarm();
    setTerms((t) => ({ ...t, wantTiles: [] }));
  };
  const edit = (t: TradeTerms) => {
    notice.disarm();
    setTerms(t);
  };

  const problem = termsProblem(s, kind, me.id, toId, terms);
  const send = () => {
    if (problem) return;
    notice.arm();
    api.dispatch({ type: 'PROPOSE_TRADE', kind, toId, terms });
  };
  const target = byId(s, toId);

  return (
    <motion.div className="trade" role="dialog" aria-label="Make a trade" {...pop}>
      <div className="trade-head">
        <div className="trade-title">
          <span className="trade-kicker">{me.name}'s turn</span>
          <b>Make an offer</b>
        </div>
        {s.rollDeadline ? <TimerBar deadline={s.rollDeadline} k={'roll' + s.rollDeadline} /> : null}
      </div>

      <div className="trade-body">
        <div className="seg" role="tablist" aria-label="Trade type">
          <button type="button" role="tab" aria-selected={kind === 'swap'} className={kind === 'swap' ? 'on' : ''} onClick={() => pickKind('swap')}>
            Swap
          </button>
          <button type="button" role="tab" aria-selected={kind === 'sell'} className={kind === 'sell' ? 'on' : ''} onClick={() => pickKind('sell')}>
            Sell for cash
          </button>
        </div>

        <div className="tpick" aria-label="Offer to">
          <span className="tpick-label">To</span>
          {kind === 'sell' && (
            <button type="button" className={`tpchip all${toId === null ? ' on' : ''}`} onClick={() => pickTo(null)}>
              Everyone
            </button>
          )}
          {others.map((p) => (
            <button key={p.id} type="button" className={`tpchip${toId === p.id ? ' on' : ''}`} onClick={() => pickTo(p.id)}>
              <Brain color={p.color} look={p.look} size={20} blink={false} /> {p.name}
            </button>
          ))}
        </div>

        <TermsEditor s={s} kind={kind} aId={me.id} bId={toId} terms={terms} onChange={edit} />

        <p className="trade-note">
          {kind === 'sell'
            ? toId
              ? `${target?.name} can buy, counter, or say no.`
              : 'Every other player can buy. The first to accept gets it.'
            : `${target?.name ?? 'They'} can accept, counter up to 2 times, or say no.`}{' '}
          Tiles keep their rent. Their face-off counter restarts.
        </p>
      </div>

      <div className="trade-foot">
        {(notice.text || problem) && <p className={`trade-msg${notice.text ? ' err' : ''}`}>{notice.text ?? problem}</p>}
        <div className="trade-btns">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Back</button>
          <button type="button" className="btn" disabled={!!problem} onClick={send}>
            Send offer
          </button>
        </div>
      </div>
    </motion.div>
  );
}

/* ---------- live offer (everyone) ---------- */

export function TradeOfferCard({ state: s, api }: { state: GameState; api: GameApi }) {
  const t = s.trade!;
  const from = byId(s, t.fromId)!;
  const to = byId(s, t.toId);
  const awaiting = byId(s, t.awaitingId);
  const [countering, setCountering] = useState(false);
  const [draft, setDraft] = useState<TradeTerms>(t.terms);
  const notice = useSendNotice(api);

  // a new round of the negotiation: leave edit mode
  const round = `${t.id}:${t.counters}`;
  useEffect(() => {
    setCountering(false);
    setDraft(t.terms);
    notice.disarm();
  }, [round]);

  // who on this device may answer
  const responders = useMemo(() => {
    if (t.awaitingId) return api.localIds.includes(t.awaitingId) ? [t.awaitingId] : [];
    return s.players
      .filter((p) => !p.eliminated && p.id !== t.fromId && !t.declinedBy.includes(p.id) && api.localIds.includes(p.id))
      .map((p) => p.id);
  }, [t, s.players, api.localIds]);
  const isProposer = api.localIds.includes(t.fromId);
  const canWithdraw = isProposer && t.awaitingId !== t.fromId;
  const countersLeft = t.toId ? t.maxCounters - t.counters : 0;
  const multi = responders.length > 1;

  const title = t.kind === 'sell' ? `${from.name} is selling` : `${from.name} wants to swap`;
  const sub = to ? (t.counters > 0 ? `Counter-offer ${t.counters} of ${t.maxCounters}` : `Offer to ${to.name}`) : 'Open to the whole table';

  const counterKind: Kind = t.kind === 'sell' && draft.wantTiles.length === 0 ? 'sell' : 'swap';
  const counterProblem = countering
    ? termsProblem(s, counterKind, t.fromId, t.toId, draft) ??
      (JSON.stringify(draft) === JSON.stringify(t.terms) ? 'Change something to counter' : null)
    : null;

  const act = (type: 'ACCEPT_TRADE' | 'REJECT_TRADE', playerId: string) => {
    notice.arm();
    api.dispatch({ type, playerId });
  };

  return (
    <motion.div className="trade" role="dialog" aria-label={title} {...pop}>
      <div className="trade-head">
        <div className="trade-title">
          <span className="trade-kicker">{sub}</span>
          <b>{countering ? 'Your counter-offer' : title}</b>
        </div>
        <TimerBar deadline={t.deadline} k={'trade' + round} />
      </div>

      <div className="trade-body">
        {countering ? (
          <TermsEditor s={s} kind="swap" aId={t.fromId} bId={t.toId} terms={draft} onChange={(d) => { notice.disarm(); setDraft(d); }} />
        ) : (
          <TermsView s={s} t={t} />
        )}
        {!countering && t.toId && (
          <p className="trade-note">
            {countersLeft > 0 ? `${countersLeft} counter-offer${countersLeft === 1 ? '' : 's'} left.` : 'No counters left: accept or decline.'}{' '}
            Tiles keep their rent. Their face-off counter restarts.
          </p>
        )}
        {!t.toId && t.declinedBy.length > 0 && (
          <p className="trade-note">Passed: {t.declinedBy.map((id) => byId(s, id)?.name).filter(Boolean).join(', ')}</p>
        )}
      </div>

      <div className="trade-foot">
        {(notice.text || counterProblem) && <p className={`trade-msg${notice.text ? ' err' : ''}`}>{notice.text ?? counterProblem}</p>}

        {countering ? (
          <div className="trade-btns">
            <button type="button" className="btn btn-ghost" onClick={() => { setCountering(false); setDraft(t.terms); }}>Back</button>
            <button
              type="button"
              className="btn"
              disabled={!!counterProblem}
              onClick={() => {
                notice.arm();
                api.dispatch({ type: 'COUNTER_TRADE', terms: draft, playerId: responders[0] });
              }}
            >
              Send counter
            </button>
          </div>
        ) : responders.length > 0 ? (
          responders.map((id) => (
            <div className={`trade-btns${multi ? ' multi' : ''}`} key={id}>
              {multi && <span className="trade-as">{byId(s, id)?.name}</span>}
              <button type="button" className="btn btn-ghost" onClick={() => act('REJECT_TRADE', id)}>
                {t.toId ? 'Decline' : 'Pass'}
              </button>
              {countersLeft > 0 && (
                <button type="button" className="btn btn-cream" onClick={() => setCountering(true)}>Counter</button>
              )}
              <button type="button" className="btn btn-green" onClick={() => act('ACCEPT_TRADE', id)}>
                {t.kind === 'sell' && t.terms.wantTiles.length === 0 ? `Buy for ${t.terms.wantCash}` : 'Accept'}
              </button>
            </div>
          ))
        ) : (
          <div className="trade-wait">
            {awaiting ? (
              <>
                <Brain color={awaiting.color} look={awaiting.look} size={26} mood="think" />
                <span>Waiting for {awaiting.name}</span>
              </>
            ) : (
              <span>Waiting for a buyer</span>
            )}
          </div>
        )}

        {canWithdraw && !countering && (
          <div className="trade-btns">
            <button type="button" className="btn btn-red btn-sm" onClick={() => api.dispatch({ type: 'CANCEL_TRADE' })}>Withdraw offer</button>
          </div>
        )}
      </div>
    </motion.div>
  );
}

/** A short banner when a trade closes. */
export function TradeToast({ state: s }: { state: GameState }) {
  const r = s.lastTradeResult;
  const [shown, setShown] = useState<typeof r>(null);
  const seen = useRef<number | null>(r?.id ?? null);
  useEffect(() => {
    if (!r || r.id === seen.current) return;
    seen.current = r.id;
    setShown(r);
  }, [r]);
  // keyed on the shown toast so a new state broadcast can't cancel the hide timer
  useEffect(() => {
    if (!shown) return;
    const k = setTimeout(() => setShown(null), 3600);
    return () => clearTimeout(k);
  }, [shown?.id]);
  return (
    <AnimatePresence>
      {shown && (
    <motion.div
      key={shown.id}
      className={`trade-toast${shown.accepted ? ' ok' : ''}`}
      role="status"
      initial={{ opacity: 0, y: -16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -16 }}
    >
      {shown.message}
    </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Tray button for the current player. */
export function TradeButton({ state: s, onOpen, disabled }: { state: GameState; onOpen: () => void; disabled?: boolean }) {
  const anyTiles = s.tiles.some((t) => t.ownerId);
  const left = s.tradesLeft ?? 1;
  return (
    <button
      type="button"
      className="btn btn-green trade-open"
      disabled={disabled || !anyTiles || left <= 0}
      onClick={onOpen}
      title={!anyTiles ? 'Nobody owns a tile yet' : left <= 0 ? 'No more offers this turn' : 'Swap or sell tiles'}
    >
      Trade
    </button>
  );
}
