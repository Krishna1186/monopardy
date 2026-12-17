import { useCallback, useEffect, useRef, useState } from 'react';
import { realtimeMode, supabaseConfig } from '../config';
import type { Action, GameState, PlayerId } from '../shared/types';
import { GameClient, makePlayerId, makeRoomCode, normaliseRoomCode, type ClientSnapshot, type RoomStatus } from './client';
import { LocalTransport } from './localTransport';
import { SupabaseTransport } from './supabaseTransport';
import type { Transport } from './transport';

export interface Room {
  code: string;
  status: RoomStatus;
  error?: string;
  /** 'supabase' when online play is configured, 'local' = same-browser tabs only */
  mode: 'supabase' | 'local';
  /** shareable link that opens the join screen with this code ('' when not in a room) */
  inviteLink: string;
}

/** Actions from the UI may name which local seat they act for (hot-seat). */
export type UiAction = Action & { playerId?: PlayerId };

export interface GameApi {
  state: GameState | null;
  myId: PlayerId | null;
  isHost: boolean;
  room: Room;
  /** ids this browser may act for: [myId] online, plus any hot-seat seats */
  localIds: PlayerId[];
  /** last rejected action for this browser, e.g. "Not your turn" */
  notice: string | null;
  dispatch: (a: UiAction) => void;
  createRoom: (name: string) => void;
  joinRoom: (code: string, name: string) => void;
  startGame: () => void;
  leave: () => void;
  addLocalPlayer: (name: string) => void;
  /** ms left until a deadline in state (uses the host clock) */
  msUntil: (deadline: number | null) => number;
  /** host clock minus this device's clock (add to Date.now() to compare with deadlines) */
  clockOffset: number;
  /** someone in the room runs a newer version of the site */
  updateAvailable: boolean;
}

/** Room code from a shared link (?room=CODE), or '' if none. */
export function roomCodeFromUrl(): string {
  try {
    return normaliseRoomCode(new URLSearchParams(window.location.search).get('room') ?? '');
  } catch {
    return '';
  }
}

export function inviteLinkFor(code: string): string {
  if (!code || typeof window === 'undefined') return '';
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('room', code);
  return url.toString();
}

/** Keeps ?room=CODE in the address bar while in a room, so a refresh or a copied URL lands back here. */
function setUrlRoom(code: string) {
  try {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    window.history.replaceState(null, '', url.toString());
  } catch {
    /* ignore */
  }
}

const ID_KEY = (code: string) => `monopardy:id:${code}`;

/** Keeps the same player id per room within a tab, so a refresh rejoins the game. */
function playerIdFor(code: string): string {
  try {
    const existing = sessionStorage.getItem(ID_KEY(code));
    if (existing) return existing;
    const id = makePlayerId();
    sessionStorage.setItem(ID_KEY(code), id);
    return id;
  } catch {
    return makePlayerId();
  }
}

function makeTransport(code: string, id: PlayerId): Transport {
  if (realtimeMode === 'supabase' && supabaseConfig) return new SupabaseTransport(supabaseConfig, code, id);
  return new LocalTransport(code, id);
}

/**
 * Hot-seat: when the UI does not say which seat acts, pick the seat the
 * action belongs to (if it is played from this browser).
 */
export function inferActor(s: GameState | null, a: Action, localIds: PlayerId[]): PlayerId | null {
  if (!s || localIds.length < 2) return null;
  let id: PlayerId | null = null;
  switch (a.type) {
    case 'ROLL': case 'PAY_RENT': case 'CHALLENGE': case 'CONTINUE': id = s.currentPlayerId; break;
    case 'BUY': case 'PASS': id = s.pendingBuy?.playerId ?? null; break;
    case 'ANSWER': id = s.activeQuestion?.answeringPlayerId ?? null; break;
    case 'PROPOSE_TRADE': case 'CANCEL_TRADE': case 'PLAN_TRADE': id = s.currentPlayerId; break;
    case 'ACCEPT_TRADE': case 'REJECT_TRADE': case 'COUNTER_TRADE': id = s.trade?.awaitingId ?? null; break;
    case 'START': case 'RESTART': id = s.hostId; break;
    default: id = null;
  }
  return id && localIds.includes(id) ? id : null;
}

const IDLE: ClientSnapshot = {
  state: null, myId: '', isHost: false, status: 'idle', error: null, notice: null, clockOffset: 0, peers: [], updateAvailable: false,
};

/**
 * The one hook the UI needs. Create or join a room, then render `state` and
 * call `dispatch` with actions. See docs/API.md.
 */
export function useGame(): GameApi {
  const clientRef = useRef<GameClient | null>(null);
  const [snap, setSnap] = useState<ClientSnapshot>(IDLE);
  const [code, setCode] = useState('');
  const [localIds, setLocalIds] = useState<PlayerId[]>([]);

  const open = useCallback((roomCode: string, name: string, creating: boolean) => {
    clientRef.current?.leave();
    const id = playerIdFor(roomCode);
    const client = new GameClient(makeTransport(roomCode, id), roomCode, id, name, creating);
    clientRef.current = client;
    setCode(roomCode);
    setUrlRoom(roomCode);
    setLocalIds([...client.localIds]);
    client.subscribe(setSnap);
    void client.start();
  }, []);

  const createRoom = useCallback((name: string) => open(makeRoomCode(), name, true), [open]);
  const joinRoom = useCallback((c: string, name: string) => open(normaliseRoomCode(c), name, false), [open]);

  const dispatch = useCallback((a: UiAction) => {
    const c = clientRef.current;
    if (!c) return;
    const { playerId, ...action } = a;
    const actor = playerId ?? inferActor(c.getSnapshot().state, action as Action, c.localIds) ?? c.myId;
    c.dispatch(action as Action, actor);
  }, []);

  const startGame = useCallback(() => clientRef.current?.dispatch({ type: 'START' }), []);

  const leave = useCallback(() => {
    clientRef.current?.leave();
    clientRef.current = null;
    setSnap(IDLE);
    setCode('');
    setUrlRoom('');
    setLocalIds([]);
  }, []);

  const addLocalPlayer = useCallback((name: string) => {
    const c = clientRef.current;
    if (c && c.addLocalPlayer(name)) setLocalIds([...c.localIds]);
  }, []);

  const msUntil = useCallback((deadline: number | null) => {
    if (deadline === null) return 0;
    return Math.max(0, deadline - (Date.now() + (clientRef.current?.getSnapshot().clockOffset ?? 0)));
  }, []);

  useEffect(() => {
    const onUnload = () => clientRef.current?.leave();
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('beforeunload', onUnload);
      clientRef.current?.leave();
      clientRef.current = null;
    };
  }, []);

  return {
    state: snap.state,
    myId: snap.myId || null,
    isHost: snap.isHost,
    room: { code, status: snap.status, error: snap.error ?? undefined, mode: realtimeMode, inviteLink: inviteLinkFor(code) },
    localIds,
    notice: snap.notice,
    dispatch,
    createRoom,
    joinRoom,
    startGame,
    leave,
    addLocalPlayer,
    msUntil,
    /** host clock minus this device's clock */
    clockOffset: snap.clockOffset,
    updateAvailable: snap.updateAvailable,
  };
}
