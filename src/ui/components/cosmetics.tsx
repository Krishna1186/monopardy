import type { ReactNode } from 'react';
import type { Swatch } from '../theme';

/**
 * Brain cosmetics. Each item is drawn in the brain's own 100 x 96 SVG space,
 * so it lines up on tokens, avatars and the lobby preview alike.
 * Ids are synced in Player.look as { pattern, hat, accessory }.
 */

export interface Option { id: string; label: string }

export const PATTERNS: Option[] = [
  { id: 'none', label: 'Plain' },
  { id: 'stripes', label: 'Stripes' },
  { id: 'dots', label: 'Polka' },
  { id: 'stars', label: 'Stars' },
  { id: 'zigzag', label: 'Zigzag' },
  { id: 'checks', label: 'Checks' },
  { id: 'paisley', label: 'Paisley' },
  { id: 'galaxy', label: 'Galaxy' },
];

export const HATS: Option[] = [
  { id: 'none', label: 'None' },
  { id: 'crown', label: 'Crown' },
  { id: 'party', label: 'Party hat' },
  { id: 'cap', label: 'Cricket cap' },
  { id: 'pagdi', label: 'Pagdi' },
  { id: 'chef', label: 'Chef' },
  { id: 'tophat', label: 'Top hat' },
  { id: 'propeller', label: 'Propeller' },
  { id: 'grad', label: 'Graduate' },
  { id: 'halo', label: 'Halo' },
  { id: 'flower', label: 'Flower' },
];

export const ACCESSORIES: Option[] = [
  { id: 'none', label: 'None' },
  { id: 'glasses', label: 'Specs' },
  { id: 'shades', label: 'Shades' },
  { id: 'monocle', label: 'Monocle' },
  { id: 'mustache', label: 'Moustache' },
  { id: 'bowtie', label: 'Bow tie' },
  { id: 'headphones', label: 'Headphones' },
  { id: 'garland', label: 'Marigolds' },
  { id: 'bandage', label: 'Plaster' },
];

const ink = '#1d2a22';

/** Pattern tile drawn over the brain body, clipped to its silhouette. */
export function patternDef(id: string, pid: string, c: Swatch): ReactNode {
  const light = 'rgba(255,255,255,0.42)';
  const dark = c.shade;
  switch (id) {
    case 'stripes':
      return (
        <pattern id={pid} width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
          <rect width="5" height="12" fill={light} />
        </pattern>
      );
    case 'dots':
      return (
        <pattern id={pid} width="14" height="14" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="3" fill={light} />
          <circle cx="11" cy="11" r="3" fill={light} />
        </pattern>
      );
    case 'stars':
      return (
        <pattern id={pid} width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M6 1 L7.6 4.6 L11.5 5 L8.6 7.6 L9.4 11.4 L6 9.4 L2.6 11.4 L3.4 7.6 L0.5 5 L4.4 4.6 Z" fill="#fff6c9" opacity="0.85" />
          <path d="M16 11 L16.9 13 L19 13.3 L17.4 14.7 L17.9 16.8 L16 15.7 L14.1 16.8 L14.6 14.7 L13 13.3 L15.1 13 Z" fill="#fff6c9" opacity="0.7" />
        </pattern>
      );
    case 'zigzag':
      return (
        <pattern id={pid} width="16" height="12" patternUnits="userSpaceOnUse">
          <path d="M0 8 L4 3 L8 8 L12 3 L16 8" fill="none" stroke={dark} strokeWidth="2.4" opacity="0.6" />
        </pattern>
      );
    case 'checks':
      return (
        <pattern id={pid} width="16" height="16" patternUnits="userSpaceOnUse">
          <rect width="8" height="8" fill={light} />
          <rect x="8" y="8" width="8" height="8" fill={light} />
        </pattern>
      );
    case 'paisley':
      return (
        <pattern id={pid} width="22" height="22" patternUnits="userSpaceOnUse">
          <path d="M6 14 C1 12 2 4 8 4 C13 4 13 10 9 11 C7 11.5 6 13 6 14 Z" fill="none" stroke={dark} strokeWidth="1.6" opacity="0.65" />
          <circle cx="8" cy="7.5" r="1.4" fill={dark} opacity="0.65" />
          <circle cx="17" cy="17" r="1.6" fill={light} />
        </pattern>
      );
    case 'galaxy':
      return (
        <pattern id={pid} width="30" height="30" patternUnits="userSpaceOnUse">
          <rect width="30" height="30" fill="#2a1d5c" opacity="0.55" />
          <circle cx="5" cy="6" r="1" fill="#fff" />
          <circle cx="19" cy="4" r="0.7" fill="#fff" />
          <circle cx="24" cy="17" r="1.2" fill="#fff" />
          <circle cx="11" cy="21" r="0.8" fill="#fff" />
          <circle cx="15" cy="12" r="0.6" fill="#ffe49a" />
          <circle cx="3" cy="26" r="0.9" fill="#a9dbfb" />
        </pattern>
      );
    default:
      return null;
  }
}

/** Hats sit on the crown of the brain (top of the head is around y = 4). */
export function Hat({ id }: { id: string }) {
  switch (id) {
    case 'crown':
      return (
        <g transform="translate(0 -2)">
          <path d="M30 14 L28 -8 L40 2 L50 -14 L60 2 L72 -8 L70 14 Z" fill="#f2c14e" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <circle cx="50" cy="5" r="3.5" fill="#d8553f" stroke={ink} strokeWidth="1.8" />
          <circle cx="37" cy="9" r="2.4" fill="#5db7f2" stroke={ink} strokeWidth="1.4" />
          <circle cx="63" cy="9" r="2.4" fill="#5db7f2" stroke={ink} strokeWidth="1.4" />
        </g>
      );
    case 'party':
      return (
        <g transform="rotate(14 54 8)">
          <path d="M40 12 L54 -30 L68 12 Z" fill="#ff8fb8" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M45 -2 L63 -2 M49 -15 L59 -15" stroke="#fff" strokeWidth="4" opacity="0.85" />
          <circle cx="54" cy="-31" r="5" fill="#ffc93f" stroke={ink} strokeWidth="2.4" />
          <path d="M38 12 Q54 18 70 12" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case 'cap':
      return (
        <g>
          <path d="M26 16 C26 -6 74 -6 74 16 Z" fill="#2f5fb8" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M70 14 C82 12 92 14 94 18 C86 20 76 20 68 18 Z" fill="#244b93" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M50 -1 V15" stroke="#ff9f43" strokeWidth="2.4" />
          <circle cx="50" cy="-1" r="2.5" fill="#ff9f43" stroke={ink} strokeWidth="1.5" />
          <path d="M34 9 h6 M60 9 h6" stroke="#fff" strokeWidth="2" opacity="0.6" />
        </g>
      );
    case 'pagdi':
      return (
        <g>
          <path d="M24 18 C20 -6 80 -6 76 18 C64 12 36 12 24 18 Z" fill="#ff9f43" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M27 10 C40 0 60 0 73 10 M30 2 C42 -6 58 -6 70 2" fill="none" stroke="#d6741a" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M60 2 C66 -10 74 -14 72 -20 C80 -12 72 -2 66 4" fill="#ff9f43" stroke={ink} strokeWidth="2.6" strokeLinejoin="round" />
          <circle cx="50" cy="8" r="3.5" fill="#d8553f" stroke={ink} strokeWidth="1.8" />
        </g>
      );
    case 'chef':
      return (
        <g>
          <path d="M32 16 V4 C22 4 22 -14 36 -12 C38 -24 62 -24 64 -12 C78 -14 78 4 68 4 V16 Z" fill="#fffdf6" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M32 10 H68" stroke="#d9d2bd" strokeWidth="2.4" />
        </g>
      );
    case 'tophat':
      return (
        <g>
          <path d="M22 14 C30 10 70 10 78 14 C70 18 30 18 22 14 Z" fill="#2a2a2e" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M34 13 V-22 C34 -26 66 -26 66 -22 V13" fill="#2a2a2e" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <rect x="34" y="2" width="32" height="7" fill="#d8553f" />
        </g>
      );
    case 'propeller':
      return (
        <g>
          <path d="M28 16 C28 -4 72 -4 72 16 Z" fill="#ffc93f" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M28 16 C28 4 50 -4 50 -4 C50 -4 72 4 72 16" fill="none" />
          <path d="M42 0 C42 10 58 10 58 0" fill="#d8553f" opacity="0.9" />
          <path d="M50 -4 V-12" stroke={ink} strokeWidth="3" />
          <g className="propeller-spin" style={{ transformOrigin: '50px -13px' }}>
            <ellipse cx="40" cy="-13" rx="11" ry="3.2" fill="#5db7f2" stroke={ink} strokeWidth="2" />
            <ellipse cx="60" cy="-13" rx="11" ry="3.2" fill="#d8553f" stroke={ink} strokeWidth="2" />
          </g>
          <circle cx="50" cy="-13" r="2.5" fill={ink} />
        </g>
      );
    case 'grad':
      return (
        <g>
          <path d="M34 16 V6 C40 2 60 2 66 6 V16 Z" fill="#2a2a2e" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M18 2 L50 -10 L82 2 L50 14 Z" fill="#33333a" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M50 2 L76 8 V22" fill="none" stroke="#f2c14e" strokeWidth="2.4" />
          <circle cx="76" cy="24" r="3" fill="#f2c14e" stroke={ink} strokeWidth="1.5" />
        </g>
      );
    case 'halo':
      return (
        <g className="halo-float">
          <ellipse cx="50" cy="-8" rx="22" ry="6" fill="none" stroke="#ffe49a" strokeWidth="7" opacity="0.5" />
          <ellipse cx="50" cy="-8" rx="22" ry="6" fill="none" stroke="#f2c14e" strokeWidth="3.5" />
        </g>
      );
    case 'flower':
      return (
        <g transform="translate(70 10)">
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="0" cy="-8" rx="5.5" ry="8" fill="#ff8fb8" stroke={ink} strokeWidth="2" transform={`rotate(${a})`} />
          ))}
          <circle r="5" fill="#ffc93f" stroke={ink} strokeWidth="2" />
        </g>
      );
    default:
      return null;
  }
}

/** Accessories go on the face or body. Eyes are at y = 53, mouth around y = 66. */
export function Accessory({ id, c }: { id: string; c: Swatch }) {
  switch (id) {
    case 'glasses':
      return (
        <g fill="none" stroke={ink} strokeWidth="2.8">
          <circle cx="40" cy="53" r="10" fill="rgba(255,255,255,0.15)" />
          <circle cx="60" cy="53" r="10" fill="rgba(255,255,255,0.15)" />
          <path d="M50 52 h0.1 M30 51 L19 47 M70 51 L81 47" strokeLinecap="round" />
          <path d="M47 52 Q50 49 53 52" />
        </g>
      );
    case 'shades':
      return (
        <g>
          <path d="M27 46 H73 V50 C73 62 55 62 54 50 H46 C45 62 27 62 27 50 Z" fill="#1d2a22" stroke={ink} strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M31 50 L37 50 M58 50 L64 50" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity="0.6" />
          <path d="M27 47 L18 44 M73 47 L82 44" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
        </g>
      );
    case 'monocle':
      return (
        <g fill="none" stroke="#c8921a" strokeWidth="2.8">
          <circle cx="60" cy="53" r="10.5" fill="rgba(255,255,255,0.18)" />
          <path d="M68 60 Q74 72 66 84" strokeWidth="1.8" />
        </g>
      );
    case 'mustache':
      return (
        <path
          d="M50 63 C46 59 38 59 34 63 C30 67 25 66 24 62 C24 69 32 71 38 68 C42 66 46 65 50 66 C54 65 58 66 62 68 C68 71 76 69 76 62 C75 66 70 67 66 63 C62 59 54 59 50 63 Z"
          fill="#3b2a1e"
          stroke={ink}
          strokeWidth="2"
          strokeLinejoin="round"
        />
      );
    case 'bowtie':
      return (
        <g transform="translate(50 78)">
          <path d="M0 0 L-14 -8 L-14 8 Z M0 0 L14 -8 L14 8 Z" fill="#d8553f" stroke={ink} strokeWidth="2.6" strokeLinejoin="round" />
          <rect x="-4" y="-4.5" width="8" height="9" rx="2" fill="#b8412d" stroke={ink} strokeWidth="2.2" />
        </g>
      );
    case 'headphones':
      return (
        <g>
          <path d="M14 46 C12 0 88 0 86 46" fill="none" stroke={ink} strokeWidth="7" strokeLinecap="round" />
          <path d="M14 46 C12 0 88 0 86 46" fill="none" stroke="#3a4a44" strokeWidth="3.5" strokeLinecap="round" />
          <rect x="5" y="38" width="14" height="22" rx="6" fill={c.shade} stroke={ink} strokeWidth="3" />
          <rect x="81" y="38" width="14" height="22" rx="6" fill={c.shade} stroke={ink} strokeWidth="3" />
        </g>
      );
    case 'garland':
      return (
        <g stroke={ink} strokeWidth="1.6">
          {Array.from({ length: 11 }).map((_, i) => {
            const t = i / 10;
            const x = 20 + t * 60;
            const y = 70 + Math.sin(t * Math.PI) * 13;
            return <circle key={i} cx={x} cy={y} r="5" fill={i % 2 ? '#ff9f43' : '#ffc93f'} />;
          })}
        </g>
      );
    case 'bandage':
      return (
        <g transform="rotate(-30 70 30)">
          <rect x="58" y="25" width="26" height="10" rx="4" fill="#f3d2b0" stroke={ink} strokeWidth="2.2" />
          <rect x="67" y="25" width="8" height="10" fill="#e6bb92" />
        </g>
      );
    default:
      return null;
  }
}
