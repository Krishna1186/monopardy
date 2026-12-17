import type { QuestionPack } from '../bank';
import { LAUNCH_PACK_1 } from './2026-12-launch-1';
import { LAUNCH_PACK_2 } from './2026-12-launch-2';
import { LAUNCH_PACK_3 } from './2026-12-launch-3';
import { LAUNCH_CHANCE_PACK } from './2026-12-launch-chance';

/**
 * Every question pack, oldest first. To add fresh questions, create a new
 * file in this folder (see docs/QUESTIONS.md) and append it here.
 */
export const PACKS: QuestionPack[] = [LAUNCH_PACK_1, LAUNCH_PACK_2, LAUNCH_PACK_3, LAUNCH_CHANCE_PACK];
