import { useEffect, useRef, useState } from 'react';
import type { Player } from '../contract';
import { TAUNT_SHOW_MS } from '../components/taunts';

/** The taunt to show for a player right now: set when player.taunt.seq changes, cleared after a few seconds. */
export function useTaunt(p: Player): { id: string; key: number } | null {
  const seen = useRef(p.taunt?.seq ?? null);
  const [shown, setShown] = useState<{ id: string; key: number } | null>(null);
  useEffect(() => {
    const t = p.taunt;
    if (!t || t.seq === seen.current) return;
    seen.current = t.seq;
    setShown({ id: t.id, key: t.seq });
    const h = setTimeout(() => setShown(null), TAUNT_SHOW_MS);
    return () => clearTimeout(h);
  }, [p.taunt]);
  return shown;
}
