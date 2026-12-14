import { DistanceField } from '../ai/navigation';
import { clearLine } from '../ai/view';
import { terrainFromRows } from '../sim/world';
import type { Level, Problem } from './types';

/**
 * The route and line-of-fire rules of SPEC §7.2. Routes come from the same
 * distance fields the enemies navigate with, so a level the editor accepts is
 * one they can actually cross: bricks count as passable (they can be shot
 * away), steel and water do not.
 */
export function checkReachability(level: Level): Problem[] {
  const terrain = terrainFromRows(level.terrain);
  const { base } = level;
  const problems: Problem[] = [];

  const towardsBase = new DistanceField(terrain, base, base);
  for (const cell of level.enemySpawns) {
    if (towardsBase.distance(cell) === Infinity) {
      problems.push({ code: 'unreachableBase', severity: 'error', cell });
    }
  }
  if (problems.length > 0) return problems;

  for (const cell of level.playerSpawns) {
    const field = new DistanceField(terrain, cell, base);
    if (level.enemySpawns.every((spawn) => field.distance(spawn) === Infinity))
      problems.push({ code: 'isolatedPlayer', severity: 'warning', cell });
  }

  // Only a spawn lined up with the base can shoot it from where it appears.
  for (const cell of level.enemySpawns) {
    if (clearLine(terrain, base, cell, base))
      problems.push({ code: 'exposedBase', severity: 'warning', cell });
  }
  return problems;
}
