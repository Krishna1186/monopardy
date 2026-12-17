import type { PlayerColor } from './contract';

export const PLAYER_COLORS: Record<PlayerColor, { fill: string; shade: string; light: string; label: string }> = {
  coral: { fill: '#ff7a66', shade: '#d4523f', light: '#ffb3a6', label: 'Coral' },
  sky: { fill: '#5db7f2', shade: '#2f88c6', light: '#a9dbfb', label: 'Sky' },
  sun: { fill: '#ffc93f', shade: '#d99c12', light: '#ffe49a', label: 'Sun' },
  lilac: { fill: '#b28cf2', shade: '#8562c9', light: '#d9c6fa', label: 'Lilac' },
};

export const DIFF_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;
