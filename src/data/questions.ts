import { expandTopic, type BankQuestion, type QuestionPack, type TopicRows } from './bank';
import { MITHAI_SPICES, STREET_FOOD, INDIAN_MYTHOLOGY, GREEK_MYTHOLOGY, NORSE_MYTHOLOGY } from './topics-1';
import { INDIAN_GEOGRAPHY, WORLD_LANDMARKS, BOLLYWOOD, SOUTH_CINEMA, HOLLYWOOD } from './topics-2';
import {
  INDIAN_MUSIC, TV_OTT, ANCIENT_MEDIEVAL, FREEDOM_STRUGGLE, MODERN_INDIA, CRICKET, SPORTING_LEGENDS,
} from './topics-3';
import { CHANCE_TOPICS } from './chance';
import { PACKS } from './packs';

export type { BankQuestion } from './bank';

/** Tile topic name (must match GROUP_DEFS in engine/config.ts) -> core rows. */
const TILE_TOPICS: Record<string, TopicRows> = {
  'Street Food': STREET_FOOD,
  'Mithai & Spices': MITHAI_SPICES,
  'Indian Mythology': INDIAN_MYTHOLOGY,
  'Greek Mythology': GREEK_MYTHOLOGY,
  'Norse Mythology': NORSE_MYTHOLOGY,
  'Indian Geography': INDIAN_GEOGRAPHY,
  'World Landmarks': WORLD_LANDMARKS,
  Bollywood: BOLLYWOOD,
  'South Indian Cinema': SOUTH_CINEMA,
  Hollywood: HOLLYWOOD,
  'Indian Music': INDIAN_MUSIC,
  'TV & OTT': TV_OTT,
  'Ancient & Medieval India': ANCIENT_MEDIEVAL,
  'Freedom Struggle': FREEDOM_STRUGGLE,
  'Modern India': MODERN_INDIA,
  Cricket: CRICKET,
  'Indian Sporting Legends': SPORTING_LEGENDS,
};

export const TILE_TOPIC_NAMES = Object.keys(TILE_TOPICS);

function packQuestions(pick: (p: QuestionPack) => Record<string, unknown> | undefined, packs: QuestionPack[]) {
  return packs.flatMap((p) =>
    Object.entries((pick(p) ?? {}) as Record<string, Partial<TopicRows>>).map(([topic, rows]) => ({ topic, rows, pack: p.id })),
  );
}

export const TILE_QUESTIONS: BankQuestion[] = [
  ...Object.entries(TILE_TOPICS).flatMap(([t, rows]) => expandTopic(t, rows)),
  ...packQuestions((p) => p.topics, PACKS).flatMap(({ topic, rows, pack }) => expandTopic(topic, rows, pack)),
];

export const CHANCE_QUESTIONS: BankQuestion[] = [
  ...Object.entries(CHANCE_TOPICS).flatMap(([t, rows]) => expandTopic(t, rows)),
  ...packQuestions((p) => p.chance, PACKS).flatMap(({ topic, rows, pack }) => expandTopic(topic, rows, pack)),
].map((q) => ({ ...q, id: `chance-${q.id}` }));

export const ALL_QUESTIONS: BankQuestion[] = [...TILE_QUESTIONS, ...CHANCE_QUESTIONS];
export const QUESTIONS_BY_ID: Map<string, BankQuestion> = new Map(ALL_QUESTIONS.map((q) => [q.id, q]));
export const CHANCE_TOPIC_NAMES = [...new Set(CHANCE_QUESTIONS.map((q) => q.topic))];
