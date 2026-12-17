import { useEffect, useRef, useState } from 'react';
import type { Player } from '../contract';
import { TAUNT_SHOW_MS } from '../components/taunts';

/** The taunt to show for a player right now: set when player.taunt.seq changes, cleared after a few seconds. */
export function useTaunt(p: Player): { id: string; key: number } | null {
  const seen = useRef(p.taunt?.seq ?? null);
  const [shown, setShown] = useState<{ id: string; key: number } | null>(null);
  const id = p.taunt?.id;
  const seq = p.taunt?.seq;
  useEffect(() => {
    if (id == null || seq == null || seq === seen.current) return;
    seen.current = seq;
    setShown({ id, key: seq });
  }, [id, seq]);
  // the hide timer lives on the shown taunt, so state updates in between can't cancel it
  useEffect(() => {
    if (!shown) return;
    const h = setTimeout(() => setShown(null), TAUNT_SHOW_MS);
    return () => clearTimeout(h);
  }, [shown]);
  return shown;
}
