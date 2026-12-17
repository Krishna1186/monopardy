import { useId } from 'react';
import type { PlayerColor } from '../contract';
import { swatch } from '../theme';
import { Accessory, Hat, patternDef } from './cosmetics';

export type BrainMood = 'idle' | 'happy' | 'worried' | 'dead' | 'think';

const LOBES: [number, number, number][] = [
  [31, 38, 19],
  [50, 27, 21],
  [69, 38, 19],
  [24, 56, 15],
  [76, 56, 15],
  [41, 60, 19],
  [59, 60, 19],
  [50, 46, 22],
];

/** Cartoon brain mascot used as each player's token and avatar. */
export function Brain({
  color,
  size = 64,
  mood = 'idle',
  className,
  blink = true,
  look,
}: {
  color: PlayerColor;
  look?: Record<string, string> | null;
  size?: number;
  mood?: BrainMood;
  className?: string;
  blink?: boolean;
}) {
  const c = swatch(color);
  const uid = useId().replace(/:/g, '');
  const fill = mood === 'dead' ? '#b9b3a3' : c.fill;
  const shade = mood === 'dead' ? '#8d8676' : c.shade;
  const light = mood === 'dead' ? '#d8d3c4' : c.light;
  const ink = '#1d2a22';
  const dead = mood === 'dead';
  const pattern = !dead && look?.pattern && look.pattern !== 'none' ? look.pattern : null;
  const hat = look?.hat && look.hat !== 'none' ? look.hat : null;
  const acc = !dead && look?.accessory && look.accessory !== 'none' ? look.accessory : null;
  return (
    <svg
      viewBox="0 0 100 96"
      width={size}
      height={size * 0.96}
      className={className}
      aria-hidden
      style={{ overflow: 'visible', display: 'block' }}
    >
      <defs>
        <radialGradient id={`g${uid}`} cx="38%" cy="30%" r="75%">
          <stop offset="0%" stopColor={light} />
          <stop offset="55%" stopColor={fill} />
          <stop offset="100%" stopColor={shade} />
        </radialGradient>
        <clipPath id={`c${uid}`}>
          {LOBES.map(([x, y, r], i) => (
            <circle key={i} cx={x} cy={y} r={r} />
          ))}
        </clipPath>
        {pattern && patternDef(pattern, `p${uid}`, c)}
      </defs>
      {/* feet */}
      <ellipse cx="38" cy="83" rx="9" ry="5.5" fill={shade} stroke={ink} strokeWidth="3" />
      <ellipse cx="62" cy="83" rx="9" ry="5.5" fill={shade} stroke={ink} strokeWidth="3" />
      {/* outline then fill gives a clean bumpy silhouette */}
      <g fill={ink}>
        {LOBES.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r + 3} />
        ))}
      </g>
      <g fill={`url(#g${uid})`}>
        {LOBES.map(([x, y, r], i) => (
          <circle key={i} cx={x} cy={y} r={r} />
        ))}
      </g>
      {pattern && <rect x="0" y="0" width="100" height="96" fill={`url(#p${uid})`} clipPath={`url(#c${uid})`} />}
      {/* folds */}
      <g fill="none" stroke={shade} strokeWidth="2.6" strokeLinecap="round" opacity="0.9">
        <path d="M50 10 C 46 18, 54 24, 50 32 S 47 40, 50 44" />
        <path d="M22 40 C 28 34, 34 42, 40 36" />
        <path d="M60 36 C 66 42, 72 34, 78 40" />
        <path d="M30 26 C 34 30, 38 24, 42 28" />
        <path d="M58 28 C 62 24, 66 30, 70 26" />
        <path d="M16 58 C 20 54, 22 62, 27 60" />
        <path d="M73 60 C 78 62, 80 54, 84 58" />
      </g>
      <ellipse cx="34" cy="24" rx="8" ry="4.5" fill="#fff" opacity="0.45" transform="rotate(-25 34 24)" />
      {/* face */}
      {mood === 'dead' ? (
        <g stroke={ink} strokeWidth="3.2" strokeLinecap="round">
          <path d="M35 49 l8 8 M43 49 l-8 8" />
          <path d="M57 49 l8 8 M65 49 l-8 8" />
          <path d="M43 70 q7 -4 14 0" fill="none" />
        </g>
      ) : (
        <g>
          <g className={blink ? 'brain-eyes' : undefined} style={{ transformOrigin: '50px 53px' }}>
            <ellipse cx="40" cy="53" rx="7" ry="8.5" fill="#fff" stroke={ink} strokeWidth="2.6" />
            <ellipse cx="60" cy="53" rx="7" ry="8.5" fill="#fff" stroke={ink} strokeWidth="2.6" />
            <circle cx={mood === 'think' ? 42 : 41} cy={mood === 'think' ? 50 : 54.5} r="3.8" fill={ink} />
            <circle cx={mood === 'think' ? 62 : 61} cy={mood === 'think' ? 50 : 54.5} r="3.8" fill={ink} />
            <circle cx="42.4" cy="52.4" r="1.3" fill="#fff" />
            <circle cx="62.4" cy="52.4" r="1.3" fill="#fff" />
          </g>
          <ellipse cx="31" cy="64" rx="4" ry="2.4" fill={shade} opacity="0.55" />
          <ellipse cx="69" cy="64" rx="4" ry="2.4" fill={shade} opacity="0.55" />
          {mood === 'happy' ? (
            <path d="M42 65 q8 10 16 0 z" fill={ink} stroke={ink} strokeWidth="2.4" strokeLinejoin="round" />
          ) : mood === 'worried' ? (
            <path d="M43 70 q7 -5 14 0" fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
          ) : (
            <path d="M43 66 q7 6 14 0" fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
          )}
        </g>
      )}
      {acc && <Accessory id={acc} c={c} />}
      {hat && <Hat id={hat} />}
    </svg>
  );
}
