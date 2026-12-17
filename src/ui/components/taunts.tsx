/**
 * Taunt reactions, drawn in the game's own sticker style (no system emoji).
 * Ids are synced through the TAUNT action as player.taunt.id.
 */
export interface TauntDef { id: string; label: string }

export const TAUNTS: TauntDef[] = [
  { id: 'gg', label: 'GG' },
  { id: 'ez', label: 'EZ' },
  { id: 'nice', label: 'Nice' },
  { id: 'oops', label: 'Oops' },
  { id: 'lol', label: 'Laughing' },
  { id: 'cry', label: 'Crying' },
  { id: 'angry', label: 'Angry' },
  { id: 'wow', label: 'Shocked' },
  { id: 'fire', label: 'On fire' },
  { id: 'love', label: 'Love' },
];

/** Time a taunt stays on screen, and the wait before the same player can send another. */
export const TAUNT_SHOW_MS = 3000;
export const TAUNT_COOLDOWN_MS = 4000;

const ink = '#1d2a22';

function Face({ fill, children }: { fill: string; children: React.ReactNode }) {
  return (
    <>
      <circle cx="24" cy="25" r="19" fill={fill} stroke={ink} strokeWidth="3" />
      <ellipse cx="17" cy="16" rx="5" ry="3" fill="#fff" opacity="0.45" transform="rotate(-30 17 16)" />
      {children}
    </>
  );
}

function Word({ text, bg, fg = '#fff', size = 17 }: { text: string; bg: string; fg?: string; size?: number }) {
  return (
    <g>
      <rect x="2" y="9" width="44" height="30" rx="10" fill={bg} stroke={ink} strokeWidth="3" />
      <rect x="6" y="12" width="36" height="6" rx="3" fill="#fff" opacity="0.25" />
      <text
        x="24"
        y="30.5"
        textAnchor="middle"
        fontFamily="'Baloo 2', sans-serif"
        fontWeight="800"
        fontSize={size}
        fill={fg}
        stroke={ink}
        strokeWidth="0.8"
        letterSpacing="0.5"
      >
        {text}
      </text>
    </g>
  );
}

export function TauntArt({ id, size = 40 }: { id: string; size?: number }) {
  let art: React.ReactNode;
  switch (id) {
    case 'gg':
      art = <Word text="GG" bg="#2f9466" />;
      break;
    case 'ez':
      art = <Word text="EZ" bg="#f2c14e" fg="#3a2a04" />;
      break;
    case 'nice':
      art = <Word text="NICE" bg="#5b7bea" size={14} />;
      break;
    case 'oops':
      art = <Word text="OOPS" bg="#d8553f" size={14} />;
      break;
    case 'lol':
      art = (
        <Face fill="#ffc93f">
          <path d="M13 21 q4 -5 8 0 M27 21 q4 -5 8 0" fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M14 28 q10 13 20 0 z" fill={ink} />
          <path d="M18 33 q6 3 12 0" fill="none" stroke="#ff7a66" strokeWidth="3" strokeLinecap="round" />
          <path d="M8 20 q-4 6 -1 9 q4 -1 3 -6 z M40 20 q4 6 1 9 q-4 -1 -3 -6 z" fill="#5db7f2" stroke={ink} strokeWidth="1.5" />
        </Face>
      );
      break;
    case 'cry':
      art = (
        <Face fill="#a9dbfb">
          <path d="M13 22 q4 -3 8 0 M27 22 q4 -3 8 0" fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M17 35 q7 -7 14 0" fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M15 24 v16 q2 3 4 0 v-16 z M29 24 v16 q2 3 4 0 v-16 z" fill="#2f88c6" opacity="0.85" />
        </Face>
      );
      break;
    case 'angry':
      art = (
        <Face fill="#ff7a66">
          <path d="M12 17 l9 4 M36 17 l-9 4" stroke={ink} strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="18" cy="25" r="2.8" fill={ink} />
          <circle cx="30" cy="25" r="2.8" fill={ink} />
          <path d="M17 35 q7 -6 14 0" fill="none" stroke={ink} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M38 6 q3 -3 6 0 M40 10 q3 -3 6 0" fill="none" stroke="#9aa3a0" strokeWidth="2.4" strokeLinecap="round" />
        </Face>
      );
      break;
    case 'wow':
      art = (
        <Face fill="#ffe49a">
          <circle cx="18" cy="21" r="4.5" fill="#fff" stroke={ink} strokeWidth="2.4" />
          <circle cx="30" cy="21" r="4.5" fill="#fff" stroke={ink} strokeWidth="2.4" />
          <circle cx="18" cy="21" r="2" fill={ink} />
          <circle cx="30" cy="21" r="2" fill={ink} />
          <ellipse cx="24" cy="33" rx="4.5" ry="6" fill={ink} />
          <path d="M14 13 q4 -3 8 -1 M26 12 q4 -2 8 1" fill="none" stroke={ink} strokeWidth="2.4" strokeLinecap="round" />
        </Face>
      );
      break;
    case 'fire':
      art = (
        <g>
          <path d="M24 3 C30 14 40 18 38 31 C37 41 30 46 24 46 C16 46 9 40 10 30 C11 22 17 20 17 12 C22 16 22 22 24 24 C26 18 22 10 24 3 Z" fill="#ff9f43" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <path d="M24 22 C28 28 32 31 31 37 C30 42 27 43 24 43 C20 43 17 40 17.5 36 C18 32 22 31 22 27 C23 29 24 27 24 22 Z" fill="#ffd45e" />
        </g>
      );
      break;
    case 'love':
      art = (
        <g>
          <path d="M24 42 C10 32 4 24 6 16 C8 8 18 6 24 14 C30 6 40 8 42 16 C44 24 38 32 24 42 Z" fill="#ff7a8f" stroke={ink} strokeWidth="3" strokeLinejoin="round" />
          <ellipse cx="15" cy="17" rx="4" ry="2.6" fill="#fff" opacity="0.55" transform="rotate(-35 15 17)" />
        </g>
      );
      break;
    default:
      art = <Word text="?" bg="#999" />;
  }
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden style={{ display: 'block', overflow: 'visible' }}>
      {art}
    </svg>
  );
}
