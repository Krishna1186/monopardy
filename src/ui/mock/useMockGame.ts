import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Action, GameApi, GameState, Room } from '../contract';
import { MockGame } from './mockEngine';

/**
 * Same shape as the real useGame hook from src/net, backed by a local
 * hot-seat engine. Every seat is local, so localIds holds all players.
 */
export function useMockGame(): GameApi {
  const engine = useRef<MockGame | null>(null);
  const [state, setState] = useState<GameState | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [room, setRoom] = useState<Room>({ code: '', status: 'idle' });

  const ensure = () => {
    if (!engine.current) {
      engine.current = new MockGame();
      engine.current.subscribe(setState);
      if (import.meta.env.DEV) (window as unknown as { __mock: MockGame }).__mock = engine.current;
    }
    return engine.current;
  };

  useEffect(() => () => void (engine.current = null), []);

  const createRoom = useCallback((name: string) => {
    const e = ensure();
    const id = e.addPlayer(name, true);
    setMyId(id);
    setRoom({ code: Math.random().toString(36).slice(2, 7).toUpperCase(), status: 'open' });
  }, []);

  const joinRoom = useCallback((code: string, name: string) => {
    const e = ensure();
    const id = e.addPlayer(name, e.state.players.length === 0);
    setMyId(id);
    setRoom({ code: code.toUpperCase(), status: 'open' });
  }, []);

  const addLocalPlayer = useCallback((name: string) => {
    const e = ensure();
    if (e.state.players.length < 4) e.addPlayer(name);
  }, []);

  const startGame = useCallback(() => {
    ensure().start();
    setRoom((r) => ({ ...r, status: 'playing' }));
  }, []);

  const leave = useCallback(() => {
    engine.current = null;
    setState(null);
    setMyId(null);
    setRoom({ code: '', status: 'idle' });
  }, []);

  const dispatch = useCallback((a: Action) => {
    const e = engine.current;
    if (!e) return;
    // hot-seat: act as the named player, else whoever's turn it is
    const actor = ('playerId' in a && a.playerId) || e.state.activeQuestion?.answeringPlayerId || e.state.currentPlayerId;
    if (!actor) return;
    if (a.type === 'CUSTOMIZE') {
      e.dispatch(a, a.playerId ?? e.state.players[0]?.id);
    } else if (a.type === 'BUY' || a.type === 'PASS') {
      e.dispatch(a, e.state.activeQuestion?.revealed?.byPlayerId ?? actor);
    } else if (a.type === 'ROLL' || a.type === 'PAY_RENT' || a.type === 'CHALLENGE' || a.type === 'CONTINUE') {
      e.dispatch(a, e.state.currentPlayerId!);
    } else {
      e.dispatch(a, actor);
    }
  }, []);

  const localIds = useMemo(() => state?.players.map((p) => p.id) ?? [], [state?.players]);
  const isHost = !!state?.players.find((p) => p.id === myId)?.isHost;

  return { state, myId, isHost, room, localIds, dispatch, createRoom, joinRoom, startGame, leave, addLocalPlayer };
}
