import { BASE_HP_POINTS, KILL_POINTS, LEVEL_WIN_POINTS } from '../balance';
import type { SimEvent } from '../sim/events';
import type { Tank } from '../sim/world';

/**
 * Points for the enemies that players destroyed in `events`.
 * `tanks` are the tanks alive before the step that produced them, since
 * destroyed tanks leave the world during that step.
 */
export function killPoints(
  events: readonly SimEvent[],
  tanks: readonly Pick<Tank, 'id' | 'kind'>[],
): number {
  const kinds = new Map(tanks.map((tank) => [tank.id, tank.kind]));
  let points = 0;
  for (const event of events) {
    if (event.type !== 'tankDestroyed') continue;
    const victim = kinds.get(event.tankId);
    if (victim === undefined || victim === 'player') continue;
    if (kinds.get(event.ownerId) !== 'player') continue;
    points += KILL_POINTS[victim];
  }
  return points;
}

/** Bonus for winning a level, plus a share for each hit point the base kept. */
export function levelPoints(baseHp: number): number {
  return LEVEL_WIN_POINTS + BASE_HP_POINTS * Math.max(0, baseHp);
}
