/** Hand-drawn line icons for corner and chance tiles (no emoji). */
const ink = '#173d2b';

export function StartIcon() {
  return (
    <svg viewBox="0 0 64 40" width="74" height="46" aria-hidden>
      <path d="M58 20 H14 M26 8 L12 20 L26 32" fill="none" stroke="#c2412d" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ChanceIcon() {
  return (
    <svg viewBox="0 0 40 52" width="40" height="52" aria-hidden>
      <path
        d="M10 16 C10 6, 30 4, 30 16 C30 24, 20 24, 20 32"
        fill="none"
        stroke={ink}
        strokeWidth="6"
        strokeLinecap="round"
      />
      <circle cx="20" cy="44" r="4" fill={ink} />
    </svg>
  );
}

export function ChaiIcon() {
  return (
    <svg viewBox="0 0 60 56" width="54" height="50" aria-hidden>
      <path d="M22 6 q-4 6 0 10 q4 4 0 10 M32 4 q-4 6 0 10 q4 4 0 10" fill="none" stroke={ink} strokeWidth="3" strokeLinecap="round" opacity="0.6" />
      <path d="M10 26 H44 L40 50 H14 Z" fill="#f3e3c3" stroke={ink} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M44 30 q10 0 8 8 q-2 6 -10 5" fill="none" stroke={ink} strokeWidth="3.5" />
      <path d="M12 32 H42" stroke="#b5743a" strokeWidth="5" />
    </svg>
  );
}

export function BulbIcon() {
  return (
    <svg viewBox="0 0 48 60" width="44" height="54" aria-hidden>
      <path d="M24 4 C10 4, 4 16, 10 26 C14 32, 16 36, 16 42 H32 C32 36, 34 32, 38 26 C44 16, 38 4, 24 4 Z" fill="#ffd45e" stroke={ink} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M17 48 H31 M19 54 H29" stroke={ink} strokeWidth="3.5" strokeLinecap="round" />
      <path d="M20 30 L24 22 L28 30" fill="none" stroke={ink} strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function BookIcon() {
  return (
    <svg viewBox="0 0 64 48" width="58" height="44" aria-hidden>
      <path d="M32 10 C24 4, 12 4, 4 8 V42 C12 38, 24 38, 32 44 Z" fill="#f4ecd8" stroke={ink} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M32 10 C40 4, 52 4, 60 8 V42 C52 38, 40 38, 32 44 Z" fill="#e8dcc0" stroke={ink} strokeWidth="3.5" strokeLinejoin="round" />
      <path d="M10 16 H24 M10 23 H24 M40 16 H54 M40 23 H54" stroke={ink} strokeWidth="2" opacity="0.5" />
    </svg>
  );
}

export function cornerIcon(name: string) {
  const n = name.toLowerCase();
  if (n.includes('chai') || n.includes('break')) return <ChaiIcon />;
  if (n.includes('think') || n.includes('idea')) return <BulbIcon />;
  return <BookIcon />;
}
