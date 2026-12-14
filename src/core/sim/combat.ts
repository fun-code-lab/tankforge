import { BRICK_STRIP_MIN_OVERLAP, PROJECTILE_DAMAGE } from '../balance';
import { CELL_SIZE, cellToPixel, pixelToCell } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import type { ImpactMaterial, SimEvent } from './events';
import { Terrain } from './world';
import type { Projectile, Tank, World } from './world';

const TANK_SIZE = cellToPixel(FOOTPRINT_SIZE);

export type Impact =
  | { kind: 'border' | 'base' }
  | { kind: 'terrain'; col: number; row: number }
  | { kind: 'tank'; tank: Tank };

function hitStrip(
  world: World,
  shot: Projectile,
  col: number,
  row: number,
  events: SimEvent[],
): 'brick' | 'steel' | undefined {
  const tile = world.terrain[row * FIELD_WIDTH + col];
  // An earlier impact may already have cleared the actual contact cell.
  if (tile !== Terrain.brick && tile !== Terrain.steel) return;
  const horizontal = shot.direction === 'left' || shot.direction === 'right';
  const start = shot.volleyLine - TANK_SIZE / 2;
  const end = start + TANK_SIZE;
  const lanes = horizontal ? FIELD_HEIGHT : FIELD_WIDTH;
  let steel = false;
  for (
    let lane = Math.max(0, pixelToCell(start));
    lane < Math.min(lanes, Math.ceil(end / CELL_SIZE));
    lane++
  ) {
    const x = horizontal ? col : lane;
    const y = horizontal ? lane : row;
    const index = y * FIELD_WIDTH + x;
    if (world.terrain[index] === Terrain.steel) steel = true;
    const side = cellToPixel(lane);
    const overlap = Math.min(end, side + CELL_SIZE) - Math.max(start, side);
    if (
      world.terrain[index] === Terrain.brick &&
      overlap >= BRICK_STRIP_MIN_OVERLAP
    ) {
      world.terrain[index] = Terrain.empty;
      world.pendingNavBricks.push(index);
      events.push({
        type: 'cellDestroyed',
        x: cellToPixel(x),
        y: cellToPixel(y),
      });
    }
  }
  return steel ? 'steel' : 'brick';
}

/** Apply direct damage and identify the material for the remaining impact effects. */
export function resolveImpact(
  world: World,
  shot: Projectile,
  target: Impact,
  events: SimEvent[],
): ImpactMaterial | undefined {
  switch (target.kind) {
    case 'border':
      return 'border';
    case 'terrain':
      return hitStrip(world, shot, target.col, target.row, events);
    case 'base': {
      if (shot.team !== 'enemy' || world.base.hp <= 0) return;
      world.base.hp = Math.max(0, world.base.hp - PROJECTILE_DAMAGE);
      events.push({
        type: 'baseDamaged',
        x: cellToPixel(world.base.cell.x),
        y: cellToPixel(world.base.cell.y),
      });
      return 'base';
    }
    case 'tank': {
      const { tank } = target;
      if (tank.hp <= 0 || (tank.kind === 'player') === (shot.team === 'player'))
        return;
      if (
        tank.invulnerabilityLeft === 0 &&
        tank.kind === 'player' &&
        tank.shieldReady
      ) {
        tank.shieldReady = false;
        tank.shieldRechargeLeft = tank.shieldRechargeSteps;
        events.push({
          type: 'shieldAbsorbed',
          tankId: tank.id,
          x: tank.x,
          y: tank.y,
        });
      } else if (tank.invulnerabilityLeft === 0) {
        tank.hp = Math.max(0, tank.hp - PROJECTILE_DAMAGE);
        const hit = {
          x: tank.x,
          y: tank.y,
          tankId: tank.id,
          ownerId: shot.ownerId,
        };
        events.push({ type: 'tankDamaged', ...hit });
        if (tank.hp === 0) events.push({ type: 'tankDestroyed', ...hit });
      }
      return 'tank';
    }
  }
}
