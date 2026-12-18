import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useTransform,
  type MotionValue,
} from 'framer-motion';
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Group, Player, Tile } from '../contract';
import { Brain } from '../components/Brain';
import { swatch } from '../theme';
import { sfx } from '../lib/sfx';
import {
  FOCUS_RZ,
  ISO,
  LABEL_ROT,
  PLANE,
  SEAT_OFFSET,
  SLAB,
  TILE,
  TILE_H,
  cellOf,
  centerOf,
} from './geometry';
import { ChanceIcon, StartIcon, cornerIcon } from './TileIcons';
import { TauntArt } from '../components/taunts';
import { useTaunt } from '../lib/useTaunt';
import './board.css';

export interface BoardHandle {
  hop: (playerId: string, path: number[]) => Promise<void>;
  /** zoom to a top view of the tile, centred on screen (null: back to the board) */
  focus: (tile: number | null) => Promise<void>;
  /** slide the focused tile up into the gap above the card, whose top edge is at cardTop (px) */
  park: (tile: number, cardTop: number) => Promise<void>;
  snap: (playerId: string, tile: number) => void;
}

interface Camera {
  s: MotionValue<number>;
  rx: MotionValue<number>;
  rz: MotionValue<number>;
  px: MotionValue<number>;
  py: MotionValue<number>;
  oy: MotionValue<number>;
}

interface TokenCtl {
  x: MotionValue<number>;
  y: MotionValue<number>;
  z: MotionValue<number>;
  squash: MotionValue<number>;
}

function useViewport() {
  const [vp, setVp] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return vp;
}

function overviewScale(w: number, h: number) {
  const diamondW = PLANE * Math.SQRT2;
  const diamondH = diamondW * Math.cos((ISO.rx * Math.PI) / 180) + SLAB + 60;
  return Math.min((w * (w < 700 ? 0.97 : 0.9)) / diamondW, (h - 190) / diamondH, 1.25);
}

const isCompact = (w: number, h: number) => w < 700 && h > w;

/** Where the camera rests between turns. Phones in portrait follow the active token, zoomed in. */
function restTarget(w: number, h: number, follow: number | null, wide: boolean) {
  const fit = overviewScale(w, h);
  if (!isCompact(w, h) || wide || follow === null) return { s: fit, px: 0, py: 0, oy: 18 };
  const c = centerOf(follow);
  return { s: fit * 2.05, px: c.x * 0.82, py: c.y * 0.82, oy: 30 };
}

export const Board = forwardRef<
  BoardHandle,
  {
    tiles: Tile[];
    groups: Group[];
    players: Player[];
    currentPlayerId: string | null;
    focused: number | null;
    /** tile the camera follows on phones (the current player's) */
    follow?: number | null;
    /** show the whole board on phones instead of following */
    wide?: boolean;
  }
>(function Board({ tiles, groups, players, currentPlayerId, focused, follow = null, wide = false }, ref) {
  const vp = useViewport();
  const cam: Camera = {
    s: useMotionValue(overviewScale(vp.w, vp.h) * 0.6),
    rx: useMotionValue(ISO.rx),
    rz: useMotionValue(ISO.rz - 30),
    px: useMotionValue(0),
    py: useMotionValue(0),
    oy: useMotionValue(30),
  };
  const focusRef = useRef<number | null>(null);
  const hopping = useRef(false);
  const restRef = useRef({ follow, wide });
  restRef.current = { follow, wide };
  const tokens = useRef(new Map<string, TokenCtl>());

  const transform = useTransform(
    [cam.s, cam.rx, cam.rz, cam.px, cam.py, cam.oy] as MotionValue<number>[],
    ([s, rx, rz, px, py, oy]: number[]) =>
      `translate3d(0px, ${oy}px, 0px) scale(${s}) rotateX(${rx}deg) rotateZ(${rz}deg) translate3d(${-px}px, ${-py}px, 0px)`,
  );
  const billboard = useTransform(
    [cam.rx, cam.rz] as MotionValue<number>[],
    ([rx, rz]: number[]) => `rotateZ(${-rz}deg) rotateX(${-rx}deg)`,
  );

  // intro sweep, refit on resize, follow the active player on phones
  const first = useRef(true);
  useEffect(() => {
    if (focusRef.current !== null || hopping.current) return;
    const t = restTarget(vp.w, vp.h, follow, wide);
    const opts = first.current
      ? { duration: 1.4, ease: [0.22, 1, 0.36, 1] as const }
      : { duration: 0.8, ease: [0.65, 0, 0.35, 1] as const };
    first.current = false;
    animate(cam.s, t.s, opts);
    animate(cam.rz, ISO.rz, opts);
    animate(cam.px, t.px, opts);
    animate(cam.py, t.py, opts);
    animate(cam.oy, t.oy, opts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vp.w, vp.h, follow, wide]);

  const seatOf = useMemo(() => new Map(players.map((p, i) => [p.id, i])), [players]);

  useImperativeHandle(
    ref,
    () => ({
      async hop(playerId, path) {
        const t = tokens.current.get(playerId);
        if (!t) return;
        const seat = SEAT_OFFSET[seatOf.get(playerId) ?? 0];
        const w = window.innerWidth;
        const h = window.innerHeight;
        const track = isCompact(w, h) && !restRef.current.wide && focusRef.current === null;
        hopping.current = true;
        for (let i = 0; i < path.length; i++) {
          const c = centerOf(path[i]);
          const last = i === path.length - 1;
          const ox = last ? seat[0] : 0;
          const oyy = last ? seat[1] : 0;
          sfx.hop(i);
          const d = 0.34;
          if (track) {
            const r = restTarget(w, h, path[i], false);
            animate(cam.px, r.px, { duration: d + 0.1, ease: 'easeInOut' });
            animate(cam.py, r.py, { duration: d + 0.1, ease: 'easeInOut' });
          }
          await Promise.all([
            animate(t.x, c.x + ox, { duration: d, ease: 'easeInOut' }),
            animate(t.y, c.y + oyy, { duration: d, ease: 'easeInOut' }),
            animate(t.z, [0, 46, 0], { duration: d, ease: ['easeOut', 'easeIn'], times: [0, 0.45, 1] }),
          ]);
          animate(t.squash, [0.78, 1.08, 1], { duration: 0.22 });
          await new Promise((r) => setTimeout(r, 40));
        }
        hopping.current = false;
        sfx.land();
      },
      async focus(tile) {
        focusRef.current = tile;
        const ease = [0.65, 0, 0.35, 1] as const;
        if (tile === null) {
          const r = restTarget(window.innerWidth, window.innerHeight, restRef.current.follow, restRef.current.wide);
          sfx.whoosh();
          await Promise.all([
            animate(cam.s, r.s, { duration: 1, ease }),
            animate(cam.rx, ISO.rx, { duration: 1, ease }),
            animate(cam.rz, ISO.rz, { duration: 1, ease }),
            animate(cam.px, r.px, { duration: 1, ease }),
            animate(cam.py, r.py, { duration: 1, ease }),
            animate(cam.oy, r.oy, { duration: 1, ease }),
          ]);
          return;
        }
        const { side } = cellOf(tile);
        const c = centerOf(tile);
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        // first a big top view in the middle of the screen, so everyone sees where it landed
        const tilePx = vw < 700 ? Math.min(vw * 0.46, vh * 0.26) : Math.min(vw * 0.3, vh * 0.36);
        sfx.whoosh();
        await Promise.all([
          animate(cam.s, tilePx / TILE, { duration: 1.05, ease }),
          animate(cam.rx, 0, { duration: 1.05, ease }),
          animate(cam.rz, FOCUS_RZ[side], { duration: 1.05, ease }),
          animate(cam.px, c.x, { duration: 1.05, ease }),
          animate(cam.py, c.y, { duration: 1.05, ease }),
          animate(cam.oy, 0, { duration: 1.05, ease }),
        ]);
      },
      async park(tile, cardTop) {
        if (focusRef.current !== tile) return;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const phone = vw < 700;
        // fit the tile in the gap between the top HUD and the card, centred in that gap
        const top = phone ? 58 : vh * 0.03;
        const gap = Math.max(0, cardTop - top - 10);
        const tilePx = Math.max(56, Math.min(phone ? vw * 0.42 : Math.min(vw * 0.3, vh * 0.3), gap));
        const centreY = top + Math.max(gap, tilePx) / 2;
        document.documentElement.style.setProperty('--spot-y', `${Math.round(centreY)}px`);
        const ease = [0.45, 0, 0.25, 1] as const;
        await Promise.all([
          animate(cam.s, tilePx / TILE, { duration: 0.55, ease }),
          animate(cam.oy, centreY - vh / 2, { duration: 0.55, ease }),
        ]);
      },
      snap(playerId, tile) {
        const t = tokens.current.get(playerId);
        if (!t) return;
        const c = centerOf(tile);
        const seat = SEAT_OFFSET[seatOf.get(playerId) ?? 0];
        t.x.set(c.x + seat[0]);
        t.y.set(c.y + seat[1]);
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [seatOf],
  );

  const groupColor = (id?: string) => groups.find((g) => g.id === id)?.color ?? '#999';
  const ownerOf = (id?: string | null) => players.find((p) => p.id === id);

  return (
    <div className="stage" aria-label="Game board">
      <div className="stage-glow" />
      <motion.div className="camera" style={{ transform }}>
        <div className="plane" style={{ width: PLANE, height: PLANE, left: -PLANE / 2, top: -PLANE / 2 }}>
          {/* slab sides */}
          <div className="slab slab-front" style={{ top: PLANE, width: PLANE, height: SLAB }} />
          <div className="slab slab-side" style={{ left: PLANE, width: SLAB, height: PLANE }} />
          <div className="plane-shadow" />
          <Centerpiece />
          {tiles.map((t) => {
            const { c, r, side } = cellOf(t.index);
            const owner = ownerOf(t.ownerId);
            return (
              <div
                key={t.index}
                className={`tile tile-${t.kind}${focused === t.index ? ' is-focused' : ''}${owner ? ' is-owned' : ''}`}
                style={{
                  left: c * TILE,
                  top: r * TILE,
                  width: TILE,
                  height: TILE,
                  ['--band' as string]: t.groupId ? groupColor(t.groupId) : 'transparent',
                  ['--owner' as string]: owner ? swatch(owner.color).fill : 'transparent',
                }}
              >
                <div className="tile-top">
                  <div className="tile-face" style={{ transform: `rotate(${LABEL_ROT[side]}deg)` }}>
                    <TileFace tile={t} />
                  </div>
                </div>
                <div className="tile-edge tile-edge-front" style={{ height: TILE_H }} />
                <div className="tile-edge tile-edge-side" style={{ width: TILE_H }} />
                {owner && <OwnerMarker color={owner.color} side={side} billboard={billboard} streak={t.streak ?? 0} />}
              </div>
            );
          })}
          {players.map((p, i) => (
            <Token
              key={p.id}
              player={p}
              seat={i}
              active={p.id === currentPlayerId}
              billboard={billboard}
              tilt={cam.rx}
              register={(ctl) => {
                if (ctl) tokens.current.set(p.id, ctl);
                else tokens.current.delete(p.id);
              }}
            />
          ))}
        </div>
      </motion.div>
    </div>
  );
});

function TileFace({ tile }: { tile: Tile }) {
  if (tile.kind === 'start') {
    return (
      <div className="face-corner face-start">
        <span className="face-collect">Collect 200</span>
        <span className="face-title big">START</span>
        <StartIcon />
      </div>
    );
  }
  if (tile.kind === 'chance') {
    return (
      <div className="face-chance">
        <ChanceIcon />
        <span className="face-title">CHANCE</span>
      </div>
    );
  }
  if (tile.kind === 'corner') {
    return (
      <div className="face-corner">
        {cornerIcon(tile.name)}
        <span className="face-title">{tile.short ?? tile.name}</span>
      </div>
    );
  }
  return (
    <div className="face-prop">
      <div className="face-band" />
      <span className="face-name">{tile.short ?? tile.name}</span>
      <span className="face-price">
        <CellGlyph /> {tile.price}
      </span>
    </div>
  );
}

/** Small brain-cell coin glyph used next to prices. */
export function CellGlyph({ size = 12 }: { size?: number }) {
  return (
    <svg viewBox="0 0 20 20" width={size} height={size} className="cell-glyph" aria-hidden>
      <circle cx="10" cy="10" r="8.5" fill="#f2c14e" stroke="#7a5a12" strokeWidth="2" />
      <path d="M10 5 C7 5 6 7.5 7.2 9 C5.8 10.4 7 13.5 10 13 C13 13.5 14.2 10.4 12.8 9 C14 7.5 13 5 10 5 Z M10 5 V13" fill="none" stroke="#7a5a12" strokeWidth="1.5" />
    </svg>
  );
}

function OwnerMarker({
  color,
  side,
  billboard,
  streak,
}: {
  color: Player['color'];
  side: number;
  billboard: MotionValue<string>;
  streak: number;
}) {
  // planted on the outer edge of the tile
  const pos = [
    { left: TILE - 22, top: TILE - 18 },
    { left: 18, top: TILE - 22 },
    { left: 22, top: 18 },
    { left: TILE - 18, top: 22 },
  ][side];
  const c = swatch(color);
  return (
    <div className="owner-anchor" style={{ ...pos, transform: `translateZ(${TILE_H}px)` }}>
      <motion.div className="billboard" style={{ transform: billboard }}>
        <motion.svg
          className="flag"
          viewBox="0 0 30 46"
          width="30"
          height="46"
          initial={{ scaleY: 0 }}
          animate={{ scaleY: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 14 }}
          style={{ originY: 1 }}
        >
          <rect x="3" y="2" width="3" height="44" rx="1.5" fill="#2a2a22" />
          <path d="M6 3 H27 L22 10 L27 17 H6 Z" fill={c.fill} stroke="#1d2a22" strokeWidth="2" strokeLinejoin="round" />
          {Array.from({ length: Math.min(streak, 3) }).map((_, i) => (
            <circle key={i} cx={11 + i * 5} cy="10" r="1.7" fill="#fff" />
          ))}
        </motion.svg>
      </motion.div>
    </div>
  );
}

function Token({
  player,
  seat,
  active,
  billboard,
  tilt,
  register,
}: {
  player: Player;
  seat: number;
  active: boolean;
  billboard: MotionValue<string>;
  tilt: MotionValue<number>;
  register: (ctl: TokenCtl | null) => void;
}) {
  const c0 = centerOf(player.position);
  const off = SEAT_OFFSET[seat];
  const x = useMotionValue(c0.x + off[0]);
  const y = useMotionValue(c0.y + off[1]);
  const z = useMotionValue(0);
  const squash = useMotionValue(1);
  const pos = useTransform([x, y, z] as MotionValue<number>[], ([a, b, h]: number[]) =>
    `translate3d(${a + PLANE / 2}px, ${b + PLANE / 2}px, ${h + TILE_H + 1}px)`,
  );
  const shadowPos = useTransform([x, y, z] as MotionValue<number>[], ([a, b, h]: number[]) =>
    `translate3d(${a + PLANE / 2}px, ${b + PLANE / 2}px, ${TILE_H + 0.5}px) scale(${1 - h / 140})`,
  );
  const scaleY = useTransform(squash, (v) => v);
  const scaleX = useTransform(squash, (v) => 2 - v);
  // standing on the tile in isometric view; centred on it once the camera looks straight down
  const spriteY = useTransform(tilt, (rx) => (1 - Math.min(1, rx / ISO.rx)) * 34);

  useLayoutEffect(() => {
    register({ x, y, z, squash });
    return () => register(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const taunt = useTaunt(player);
  const mood = player.eliminated ? 'dead' : active ? 'happy' : 'idle';
  return (
    <>
      <motion.div
        className={`token-shadow${active ? ' is-active' : ''}`}
        style={{ transform: shadowPos, ['--pc' as string]: swatch(player.color).fill }}
      />
      <motion.div className={`token${active ? ' is-active' : ''}${player.eliminated ? ' is-out' : ''}`} style={{ transform: pos }}>
        <motion.div className="billboard" style={{ transform: billboard }}>
          <motion.div className="token-sprite" style={{ scaleY, scaleX, originY: 1, y: spriteY }}>
            <motion.div
              className="token-bob"
              key={taunt?.key ?? 'idle'}
              animate={taunt ? { y: [0, -22, 0, -10, 0], rotate: [0, -10, 10, -6, 0] } : {}}
              transition={{ duration: 0.8 }}
            >
              <Brain color={player.color} look={player.look} size={62} mood={mood} />
            </motion.div>
            <AnimatePresence>
              {taunt && (
                <motion.div
                  key={taunt.key}
                  className="token-taunt"
                  initial={{ opacity: 0, scale: 0.2, y: 10, z: 90 }}
                  animate={{ opacity: 1, scale: 1, y: 0, z: 90 }}
                  exit={{ opacity: 0, scale: 0.5, y: -10, z: 90 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 16 }}
                >
                  <TauntArt id={taunt.id} size={44} />
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      </motion.div>
    </>
  );
}

function Centerpiece() {
  return (
    <div className="centerpiece" style={{ left: TILE, top: TILE, width: TILE * 4, height: TILE * 4 }}>
      <div className="felt">
        <div className="felt-pattern" />
        <div className="logo">
          <span className="logo-mono">MONO</span>
          <span className="logo-pardy">PARDY</span>
          <span className="logo-tag">trade knowledge, own the board</span>
        </div>
      </div>
      <div className="deck deck-trivia">
        <div className="deck-face">TRIVIA</div>
        <div className="deck-edge deck-edge-front" />
        <div className="deck-edge deck-edge-side" />
      </div>
      <div className="deck deck-chance">
        <div className="deck-face">CHANCE</div>
        <div className="deck-edge deck-edge-front" />
        <div className="deck-edge deck-edge-side" />
      </div>
    </div>
  );
}
