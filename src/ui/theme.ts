export interface Swatch { fill: string; shade: string; light: string; label: string }

/** Brain colours players can pick in the lobby. Ids are synced as Player.color. */
export const PLAYER_COLORS: Record<string, Swatch> = {
  coral: { fill: '#ff7a66', shade: '#d4523f', light: '#ffb3a6', label: 'Coral' },
  sky: { fill: '#5db7f2', shade: '#2f88c6', light: '#a9dbfb', label: 'Sky' },
  sun: { fill: '#ffc93f', shade: '#d99c12', light: '#ffe49a', label: 'Sun' },
  lilac: { fill: '#b28cf2', shade: '#8562c9', light: '#d9c6fa', label: 'Lilac' },
  mint: { fill: '#5fd6a4', shade: '#2fa476', light: '#b4f0d6', label: 'Mint' },
  mango: { fill: '#ff9f43', shade: '#d6741a', light: '#ffcf9c', label: 'Mango' },
  rose: { fill: '#ff8fb8', shade: '#d45d8a', light: '#ffc9dc', label: 'Rose' },
  teal: { fill: '#3cc3c3', shade: '#1f8f92', light: '#a3e7e5', label: 'Teal' },
  jamun: { fill: '#8b5bd6', shade: '#5f37a5', light: '#c6aef0', label: 'Jamun' },
  lime: { fill: '#b6e05a', shade: '#86ad2c', light: '#dcf2ab', label: 'Lime' },
  indigo: { fill: '#5b7bea', shade: '#3651b8', light: '#b0c0f6', label: 'Indigo' },
  cocoa: { fill: '#b07a5a', shade: '#7f5136', light: '#dcb59c', label: 'Cocoa' },
  snow: { fill: '#eef0ea', shade: '#b8bcb0', light: '#ffffff', label: 'Snow' },
  charcoal: { fill: '#5a6160', shade: '#363c3b', light: '#8d9493', label: 'Charcoal' },
};

export const COLOR_IDS = Object.keys(PLAYER_COLORS);

export function swatch(id: string | undefined | null): Swatch {
  return (id && PLAYER_COLORS[id]) || PLAYER_COLORS.coral;
}

export const DIFF_LABEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' } as const;
