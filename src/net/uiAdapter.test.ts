import { describe, expect, it } from 'vitest';
import type { GameState } from '../shared/types';
import { simulateGame } from '../engine/simulate';
import { toUiState } from './uiAdapter';

describe('toUiState', () => {
  it('maps every state of a full game onto UI phases without losing the card', () => {
    const seen = new Set<string>();
    simulateGame(3, 7, [], 400, (s: GameState) => {
      const ui = toUiState(s);
      seen.add(ui.phase);
      expect(['lobby', 'rolling', 'moving', 'question', 'buzzer', 'buy', 'rent', 'faceoff', 'chance', 'gameover']).toContain(ui.phase);
      if (s.phase === 'reveal') expect(ui.activeQuestion?.revealed).toBeTruthy();
      if (s.phase === 'buy') expect(ui.activeQuestion?.revealed?.correct).toBe(true);
      if (s.phase === 'chance') expect(ui.activeQuestion).toBeNull();
      if (s.phase === 'rent') expect(ui.rentQuote!.total).toBeGreaterThan(0);
    });
    for (const p of ['rolling', 'moving', 'question', 'buy', 'rent', 'faceoff', 'chance', 'gameover']) expect(seen).toContain(p);
  });
});
