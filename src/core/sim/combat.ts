import {
  BRICK_STRIP_MIN_OVERLAP,
  PROJECTILE_DAMAGE,
  TRIPLE_SHOT_DIGGERS,
  TRIPLE_SHOT_EXTRA_DAMAGE,
} from '../balance';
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
  let brick = false;
  const { volley } = shot;
  // Once enough projectiles of its volley have dug, this one only hits.
  const spent =
    volley !== undefined &&
    !volley.diggerIds.includes(shot.id) &&
    volley.diggerIds.length >= TRIPLE_SHOT_DIGGERS;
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
      brick = true;
      if (spent) continue;
      if (volley && !volley.diggerIds.includes(shot.id))
        volley.diggerIds.push(shot.id);
      world.terrain[index] = Terrain.empty;
      world.pendingNavBricks.push(index);
      events.push({
        type: 'cellDestroyed',
        x: cellToPixel(x),
        y: cellToPixel(y),
      });
    }
  }
  // The brick simply stops a spent projectile: no blast and nothing to pierce,
  // either of which would dig further.
  if (spent && brick && !steel) {
    shot.blastRadius = 0;
    shot.piercesLeft = 0;
  }
  return steel ? 'steel' : 'brick';
}

/** How much health this projectile takes from a tank it damages. */
function damageOf(shot: Projectile, tank: Tank): number {
  const { volley } = shot;
  if (!volley) return PROJECTILE_DAMAGE;
  if (volley.damagedTankIds.includes(tank.id)) return TRIPLE_SHOT_EXTRA_DAMAGE;
  volley.damagedTankIds.push(tank.id);
  return PROJECTILE_DAMAGE;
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
      if (
        tank.hp <= 0 ||
        (tank.kind === 'player') === (shot.team === 'player') ||
        shot.hitTankIds.includes(tank.id)
      )
        return;
      shot.hitTankIds.push(tank.id);
      damageTank(tank, shot.ownerId, events, damageOf(shot, tank));
      return 'tank';
    }
  }
}

/** Invulnerability first, then the shield, then hit points. */
export function damageTank(
  tank: Tank,
  ownerId: number,
  events: SimEvent[],
  damage = PROJECTILE_DAMAGE,
): void {
  if (tank.invulnerabilityLeft > 0) return;
  if (tank.kind === 'player' && tank.shieldReady) {
    tank.shieldReady = false;
    tank.shieldRechargeLeft = tank.shieldRechargeSteps;
    events.push({
      type: 'shieldAbsorbed',
      tankId: tank.id,
      x: tank.x,
      y: tank.y,
    });
    return;
  }
  tank.hp = Math.max(0, tank.hp - damage);
  const hit = {
    x: tank.x,
    y: tank.y,
    tankId: tank.id,
    ownerId,
  };
  events.push({ type: 'tankDamaged', ...hit });
  if (tank.hp === 0) events.push({ type: 'tankDestroyed', ...hit });
}

function squared(value: number): number {
  return value * value;
}

/**
 * The `explosive` blast around an impact at (x, y): bricks whose centre is
 * within the radius and enemies whose hitbox touches it. Never players, the
 * base or steel, and never a tank this projectile has already damaged. What
 * it destroys does not explode in turn.
 */
export function explode(
  world: World,
  shot: Projectile,
  x: number,
  y: number,
  events: SimEvent[],
): void {
  const radius = shot.blastRadius;
  if (radius <= 0) return;
  const reach = squared(radius);
  events.push({
    type: 'explosion',
    ownerId: shot.ownerId,
    radius,
    x,
    y,
  });
  const half = CELL_SIZE / 2;
  for (
    let row = Math.max(0, pixelToCell(y - radius));
    row <= Math.min(FIELD_HEIGHT - 1, pixelToCell(y + radius));
    row++
  ) {
    for (
      let col = Math.max(0, pixelToCell(x - radius));
      col <= Math.min(FIELD_WIDTH - 1, pixelToCell(x + radius));
      col++
    ) {
      const index = row * FIELD_WIDTH + col;
      if (world.terrain[index] !== Terrain.brick) continue;
      const distance =
        squared(cellToPixel(col) + half - x) +
        squared(cellToPixel(row) + half - y);
      if (distance > reach) continue;
      world.terrain[index] = Terrain.empty;
      world.pendingNavBricks.push(index);
      events.push({
        type: 'cellDestroyed',
        x: cellToPixel(col),
        y: cellToPixel(row),
      });
    }
  }
  for (const tank of world.tanks) {
    if (
      tank.kind === 'player' ||
      tank.hp <= 0 ||
      shot.hitTankIds.includes(tank.id)
    )
      continue;
    // The point of the hitbox nearest to the centre of the blast.
    const nearX = Math.min(Math.max(x, tank.x), tank.x + TANK_SIZE);
    const nearY = Math.min(Math.max(y, tank.y), tank.y + TANK_SIZE);
    if (squared(nearX - x) + squared(nearY - y) <= reach) {
      shot.hitTankIds.push(tank.id);
      damageTank(tank, shot.ownerId, events, damageOf(shot, tank));
    }
  }
}
