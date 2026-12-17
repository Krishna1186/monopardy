import type { Difficulty, Group, Tile } from '../shared/types';

/**
 * Economy and timing. All numbers are tuned against a starting purse of 1500
 * brain cells and a 200 bonus for crossing Start. See docs/ECONOMY.md for the
 * reasoning and the simulation that backs these values (npm run simulate).
 */
export const ECONOMY = {
  startingBrainCells: 1500,
  passStartBonus: 200,
  maxPlayers: 4,
  minPlayers: 2,
  diceCount: 1,
  diceSides: 6,
  /** Rent as a share of price. Doubles when one owner holds the full group. */
  rentRatio: 0.3,
  groupRentMultiplier: 2,
  /**
   * Every this many face-off questions the OWNER answers correctly on a tile
   * (not necessarily in a row), that tile's rent rises by streakIncrease.
   */
  streakLength: 3,
  streakIncrease: 0.1,
  /**
   * Rent inflation ("Brain Fever"): once the leading player has finished
   * inflationAfterLap laps, every rent rises by inflationPerLap for each
   * further lap the leader starts (compounding). Without it the Start bonus
   * keeps everyone afloat forever; see docs/ECONOMY.md.
   */
  inflationAfterLap: 2, // rents start rising when the leader starts round (lap) 3
  inflationPerLap: 0.2,
  /**
   * Face-off stakes: the share of rent at stake at each difficulty ("saved").
   * Challenger right, or owner buzzes and is wrong: challenger pays rent - saved.
   * Challenger wrong, or owner buzzes and is right: challenger pays rent + saved.
   * Owner buzzes and is wrong: the owner also pays the challenger `saved`.
   * Nobody buzzes: plain rent.
   */
  faceoffStake: { easy: 0.25, medium: 0.5, hard: 1 } as Record<Difficulty, number>,
  /** Trading: counter-offers allowed per trade, and offers per turn. */
  maxTradeCounters: 2,
  maxTradesPerTurn: 3,
  /** Chance card rewards by difficulty. */
  chanceReward: { easy: 100, medium: 150, hard: 200 } as Record<Difficulty, number>,
  /** ALL PLAY chance: a wrong answer (or no answer after buzzing) costs this share of the reward */
  chanceAllPlayPenalty: 0.5,
  chanceAllPlayShare: 0.3,
  chanceDifficultyWeights: { easy: 0.4, medium: 0.4, hard: 0.2 } as Record<Difficulty, number>,
} as const;

/** Milliseconds. The UI should use the deadlines in state, these are just the inputs. */
export const TIMING = {
  diceRollMs: 1100, // dice tumble before the first hop
  hopMs: 380, // one tile hop
  landingZoomMs: 1100, // camera zoom to the landing tile before the card appears
  questionMs: { easy: 20000, medium: 20000, hard: 20000 } as Record<Difficulty, number>, // the lander's own question
  buzzerWindowMs: 15000, // buzzers open: time to read the question and buzz
  faceoffBuzzMs: 15000, // face-off: challenger and owner read and race to buzz
  buzzAnswerMs: 3000, // after buzzing: time to pick an answer
  buyDecisionMs: 15000,
  rentDecisionMs: 30000, // the rent screen: pay, or pick easy / medium / hard
  chanceIntroMs: 5000,
  factDelayMs: 5000, // the answered question stays up this long before the card flips to its fun fact
  revealMs: 15000, // 5 s answer, then 10 s fun fact; the current player can skip
  questionLeadMs: 1200, // a new question is sent this far ahead so every screen shows it at the same moment
  tradeComposeMs: 60000, // roll timer while the current player builds an offer
  tradeResponseMs: 45000, // each side gets this long to answer an offer or counter
  answerGraceMs: 700, // network allowance after an answer timer runs out
  tauntCooldownMs: 4000, // one taunt per player per this long
  tickMs: 250,
} as const;

export const PLAYER_COLORS = ['coral', 'sky', 'sun', 'lilac'] as const;

export const BOARD_SIZE = 20;
export const CORNERS = [0, 5, 10, 15];

interface GroupDef {
  id: string;
  name: string;
  color: string;
  tiles: { index: number; name: string; price: number }[];
}

/**
 * Board, clockwise from Start. Prices rise towards the end of the lap.
 * Two chance tiles (3 and 14). 17 properties in 7 topic groups.
 */
export const GROUP_DEFS: GroupDef[] = [
  { id: 'food', name: 'Food & Flavours', color: '#c9a227', tiles: [
    { index: 1, name: 'Street Food', price: 120 },
    { index: 2, name: 'Mithai & Spices', price: 130 },
  ] },
  { id: 'mythology', name: 'Mythology', color: '#b5562f', tiles: [
    { index: 4, name: 'Indian Mythology', price: 150 },
    { index: 5, name: 'Greek Mythology', price: 160 },
    { index: 6, name: 'Norse Mythology', price: 170 },
  ] },
  { id: 'geography', name: 'Geography', color: '#2f7fb5', tiles: [
    { index: 7, name: 'Indian Geography', price: 190 },
    { index: 8, name: 'World Landmarks', price: 200 },
  ] },
  { id: 'cinema', name: 'Cinema', color: '#8e3b6e', tiles: [
    { index: 9, name: 'Bollywood', price: 220 },
    { index: 10, name: 'South Indian Cinema', price: 230 },
    { index: 11, name: 'Hollywood', price: 240 },
  ] },
  { id: 'musictv', name: 'Music & Television', color: '#d07a2a', tiles: [
    { index: 12, name: 'Indian Music', price: 260 },
    { index: 13, name: 'TV & OTT', price: 270 },
  ] },
  { id: 'history', name: 'History', color: '#6d5a3a', tiles: [
    { index: 15, name: 'Ancient & Medieval India', price: 290 },
    { index: 16, name: 'Freedom Struggle', price: 300 },
    { index: 17, name: 'Modern India', price: 310 },
  ] },
  { id: 'sports', name: 'Sports', color: '#1f4e8c', tiles: [
    { index: 18, name: 'Cricket', price: 340 },
    { index: 19, name: 'Indian Sporting Legends', price: 360 },
  ] },
];

export const CHANCE_TILES = [3, 14];

export function difficultyForPrice(price: number): Difficulty {
  if (price < 180) return 'easy';
  if (price < 280) return 'medium';
  return 'hard';
}

export function buildBoard(): { tiles: Tile[]; groups: Group[] } {
  const tiles: Tile[] = [];
  for (let i = 0; i < BOARD_SIZE; i++) {
    tiles.push({
      index: i, kind: 'start', name: 'Start', groupId: null, price: 0, baseRent: 0,
      rentMultiplier: 1, rentBumps: 0, rent: 0, ownerId: null, ownerCorrect: 0, streak: 0, difficulty: 'easy',
    });
  }
  for (const c of CHANCE_TILES) {
    tiles[c] = { ...tiles[c], kind: 'chance', name: 'Chance' };
  }
  const groups: Group[] = GROUP_DEFS.map((g) => {
    for (const t of g.tiles) {
      tiles[t.index] = {
        index: t.index, kind: 'property', name: t.name, groupId: g.id, price: t.price,
        baseRent: Math.round((t.price * ECONOMY.rentRatio) / 5) * 5,
        rentMultiplier: 1, rentBumps: 0, rent: 0, ownerId: null, ownerCorrect: 0, streak: 0, difficulty: difficultyForPrice(t.price),
      };
    }
    return { id: g.id, name: g.name, color: g.color, tiles: g.tiles.map((t) => t.index) };
  });
  for (let i = 0; i < BOARD_SIZE; i++) {
    if (tiles[i].kind === 'start' && i !== 0) throw new Error(`Board hole at ${i}`);
  }
  return { tiles, groups };
}
