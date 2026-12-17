/**
 * The single seam between the UI and the game backend.
 * Swap useMockGame for the real hook from src/net/useGame once it lands.
 */
export { useMockGame as useGame } from './mock/useMockGame';
export * from './contract';
