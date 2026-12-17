import type { Group, Tile } from '../contract';

/** Placeholder board until the engine's board data lands (src/data). */
export const MOCK_GROUPS: Group[] = [
  { id: 'myth', name: 'Mythology', color: '#e08a3c' },
  { id: 'sport', name: 'Sport', color: '#d0533f' },
  { id: 'screen', name: 'Cinema', color: '#b8457f' },
  { id: 'science', name: 'Science & Space', color: '#3f73c8' },
  { id: 'history', name: 'History', color: '#7a5a3a' },
];

type Def = Omit<Tile, 'index' | 'ownerId' | 'streak' | 'rentBumps'>;

const defs: Def[] = [
  { kind: 'start', name: 'Start', short: 'START' },
  { kind: 'property', name: 'Indian Mythology', short: 'Indian Myth', groupId: 'myth', price: 120 },
  { kind: 'property', name: 'Greek Mythology', short: 'Greek Myth', groupId: 'myth', price: 120 },
  { kind: 'chance', name: 'Chance', short: 'CHANCE' },
  { kind: 'property', name: 'Norse Mythology', short: 'Norse Myth', groupId: 'myth', price: 140 },
  { kind: 'corner', name: 'Chai Break', short: 'CHAI BREAK' },
  { kind: 'property', name: 'Cricket', short: 'Cricket', groupId: 'sport', price: 160 },
  { kind: 'property', name: 'Olympics', short: 'Olympics', groupId: 'sport', price: 160 },
  { kind: 'property', name: 'Football', short: 'Football', groupId: 'sport', price: 180 },
  { kind: 'property', name: 'Bollywood', short: 'Bollywood', groupId: 'screen', price: 200 },
  { kind: 'corner', name: 'Think Tank', short: 'THINK TANK' },
  { kind: 'property', name: 'South Cinema', short: 'South Cinema', groupId: 'screen', price: 220 },
  { kind: 'property', name: 'Hollywood', short: 'Hollywood', groupId: 'screen', price: 220 },
  { kind: 'chance', name: 'Chance', short: 'CHANCE' },
  { kind: 'property', name: 'ISRO & Space', short: 'ISRO & Space', groupId: 'science', price: 260 },
  { kind: 'corner', name: 'Library', short: 'LIBRARY' },
  { kind: 'property', name: 'Inventions', short: 'Inventions', groupId: 'science', price: 280 },
  { kind: 'property', name: 'Human Body', short: 'Human Body', groupId: 'science', price: 280 },
  { kind: 'property', name: 'Ancient India', short: 'Ancient India', groupId: 'history', price: 340 },
  { kind: 'property', name: 'Freedom Struggle', short: 'Freedom Struggle', groupId: 'history', price: 380 },
];

export function mockTiles(): Tile[] {
  return defs.map((d, index) => ({
    ...d,
    index,
    rent: d.price ? Math.round((d.price * 0.3) / 10) * 10 : undefined,
    ownerId: null,
    streak: 0,
    rentBumps: 0,
  }));
}
