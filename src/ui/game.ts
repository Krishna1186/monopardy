/**
 * The single seam between the UI and the game backend.
 * Online (or same-browser tabs without Supabase keys) via src/net. The hot-seat
 * mock in ./mock is kept for UI work: swap the export below to use it.
 */
export { useUiGame as useGame } from '../net/uiAdapter';
export * from './contract';
