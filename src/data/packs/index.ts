import type { QuestionPack } from '../bank';
import { LAUNCH_PACK_1 } from './2026-12-launch-1';
import { LAUNCH_PACK_2 } from './2026-12-launch-2';
import { LAUNCH_PACK_3 } from './2026-12-launch-3';
import { LAUNCH_CHANCE_PACK } from './2026-12-launch-chance';
import { MORE_PACK_1 } from './2026-12-more-1';
import { MORE_PACK_2 } from './2026-12-more-2';
import { MORE_PACK_3 } from './2026-12-more-3';
import { MORE_PACK_4 } from './2026-12-more-4';
import { MORE_CHANCE_PACK } from './2026-12-more-chance';
import { BIG_PACK_1 } from './2026-12-big-1';
import { BIG_PACK_2 } from './2026-12-big-2';
import { BIG_PACK_3 } from './2026-12-big-3';
import { BIG_PACK_4 } from './2026-12-big-4';
import { BIG_PACK_5 } from './2026-12-big-5';
import { BIG_PACK_6 } from './2026-12-big-6';
import { BIG_PACK_7 } from './2026-12-big-7';
import { BIG_PACK_8 } from './2026-12-big-8';
import { BIG_PACK_9 } from './2026-12-big-9';
import { BIG_PACK_10 } from './2026-12-big-10';

/**
 * Every question pack, oldest first. To add fresh questions, create a new
 * file in this folder (see docs/QUESTIONS.md) and append it here.
 */
export const PACKS: QuestionPack[] = [LAUNCH_PACK_1, LAUNCH_PACK_2, LAUNCH_PACK_3, LAUNCH_CHANCE_PACK, MORE_PACK_1, MORE_PACK_2, MORE_PACK_3, MORE_PACK_4, MORE_CHANCE_PACK, BIG_PACK_1, BIG_PACK_2, BIG_PACK_3, BIG_PACK_4, BIG_PACK_5, BIG_PACK_6, BIG_PACK_7, BIG_PACK_8, BIG_PACK_9, BIG_PACK_10];
