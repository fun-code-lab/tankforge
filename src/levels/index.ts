import { CAMPAIGN_LEVELS } from '../core/balance';
import type { Level } from '../core/level/types';
import { validateLevel } from '../core/level/validate';
import prototype from './prototype.json';

function checked(input: unknown): Level {
  const result = validateLevel(input);
  if (!result.ok) throw new Error('A campaign level is invalid');
  return result.level;
}

/**
 * The campaign in play order. Until P2.S11 delivers the eight real levels,
 * the prototype stands in for each of them.
 */
export const CAMPAIGN: readonly Level[] = Array.from(
  { length: CAMPAIGN_LEVELS },
  () => checked(prototype),
);
