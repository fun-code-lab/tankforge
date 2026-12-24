/** What a butcher does to the field and to whatever it runs into. */
import { BUTCHER_REST_STEPS, BUTCHER_STUN_STEPS, TANK_STATS } from '../balance';
import { CELL_SIZE, cellToPixel, pixelToCell } from '../geometry';
import { FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import { damageTank } from './combat';
import type { SimEvent } from './events';
import { canAdvance } from './movement';
import { Terrain } from './world';
import type { EnemyTank, Tank, World } from './world';

const SIZE = cellToPixel(FOOTPRINT_SIZE);

/** Clears every brick under the tank: it has driven over it. */
export function crushBricks(
  world: World,
  tank: Tank,
  events: SimEvent[],
): void {
  for (
    let row = pixelToCell(tank.y);
    row < Math.ceil((tank.y + SIZE) / CELL_SIZE);
    row++
  ) {
    for (
      let col = pixelToCell(tank.x);
      col < Math.ceil((tank.x + SIZE) / CELL_SIZE);
      col++
    ) {
      const index = row * FIELD_WIDTH + col;
      if (world.terrain[index] !== Terrain.brick) continue;
      world.terrain[index] = Terrain.empty;
      world.pendingNavBricks.push(index);
      events.push({
        type: 'cellDestroyed',
        x: cellToPixel(col),
        y: cellToPixel(row),
      });
    }
  }
}

/** The tank right against the front of `tank`, if any. */
function touching(world: World, tank: Tank): Tank | undefined {
  const horizontal = tank.facing === 'left' || tank.facing === 'right';
  const along = horizontal ? 'x' : 'y';
  const across = horizontal ? 'y' : 'x';
  const sign = tank.facing === 'up' || tank.facing === 'left' ? -1 : 1;
  return world.tanks.find(
    (other) =>
      other !== tank &&
      other.hp > 0 &&
      sign * (other[along] - tank[along]) === SIZE &&
      Math.abs(other[across] - tank[across]) < SIZE,
  );
}

/**
 * Ends a charge that can go no further. A player in the way is run over (one
 * hit point, shield and invulnerability first); a wall, the base or the border
 * stuns the butcher.
 */
export function resolveCharge(
  world: World,
  tank: EnemyTank,
  events: SimEvent[],
): void {
  const { memory } = tank;
  if (!memory?.charge || world.stepCount < memory.charge.goAt) return;
  if (canAdvance(world, tank, tank.facing)) return;
  delete memory.charge;
  tank.speed = TANK_STATS.butcher.speed;
  tank.command = { move: null, fire: false };
  memory.restUntil = world.stepCount + BUTCHER_REST_STEPS;
  const hit = touching(world, tank);
  if (hit) {
    if (hit.kind === 'player') damageTank(hit, tank.id, events);
    return;
  }
  memory.stunnedUntil = world.stepCount + BUTCHER_STUN_STEPS;
  events.push({
    type: 'chargeCrashed',
    tankId: tank.id,
    x: tank.x + SIZE / 2,
    y: tank.y + SIZE / 2,
  });
}
