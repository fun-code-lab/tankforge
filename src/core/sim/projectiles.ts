import { MAX_PROJECTILE_SUBSTEP, PROJECTILE_SIZE } from '../balance';
import {
  CELL_SIZE,
  cellToPixel,
  DIRECTION_VECTORS,
  pixelToCell,
} from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import { resolveImpact } from './combat';
import type { Impact } from './combat';
import type { ImpactMaterial, SimEvent } from './events';
import { Terrain } from './world';
import type { Projectile, Tank, World } from './world';

const SIZE = PROJECTILE_SIZE;
const TANK_SIZE = cellToPixel(FOOTPRINT_SIZE);
const WIDTH = cellToPixel(FIELD_WIDTH);
const HEIGHT = cellToPixel(FIELD_HEIGHT);

export function fireTank(world: World, tank: Tank, events: SimEvent[]): void {
  if (tank.cooldownLeft > 0) return;
  // With the base weapon each live projectile represents one volley.
  if (
    world.projectiles.filter((shot) => shot.ownerId === tank.id).length >=
    tank.liveVolleys
  )
    return;
  const dir = DIRECTION_VECTORS[tank.facing];
  const x = tank.x + ((1 + dir.x) * TANK_SIZE) / 2;
  const y = tank.y + ((1 + dir.y) * TANK_SIZE) / 2;
  world.projectiles.push({
    id: world.nextProjectileId++,
    ownerId: tank.id,
    team: tank.kind === 'player' ? 'player' : 'enemy',
    x: x - SIZE / 2,
    y: y - SIZE / 2,
    speed: tank.projectileSpeed,
    direction: tank.facing,
    volleyLine: dir.x === 0 ? x : y,
  });
  tank.cooldownLeft = tank.cooldown;
  events.push({ type: 'tankFired', tankId: tank.id, x, y });
}

interface Motion {
  shot: Projectile;
  dx: number;
  dy: number;
}

interface Contact {
  time: number; // fraction of this shared sub-step
  motion: Motion;
  target: Impact | { kind: 'projectile'; other: Motion };
}

// Times at which the moving top-left point enters and exits an expanded target.
function axisTimes(
  position: number,
  delta: number,
  low: number,
  high: number,
  touch: boolean,
): [number, number] {
  if (delta > 0) return [(low - position) / delta, (high - position) / delta];
  if (delta < 0) return [(high - position) / delta, (low - position) / delta];
  const within = touch
    ? position >= low && position <= high
    : position > low && position < high;
  return within ? [-Infinity, Infinity] : [Infinity, -Infinity];
}

function contactTime(
  shot: Projectile,
  dx: number,
  dy: number,
  x: number,
  y: number,
  size: number,
  touch: boolean,
): number {
  const [enterX, exitX] = axisTimes(shot.x, dx, x - SIZE, x + size, touch);
  const [enterY, exitY] = axisTimes(shot.y, dy, y - SIZE, y + size, touch);
  const enter = Math.max(0, enterX, enterY);
  const exit = Math.min(exitX, exitY);
  return (touch ? enter <= exit : enter < exit) ? enter : Infinity;
}

function collectFieldContacts(
  world: World,
  motion: Motion,
  contacts: Contact[],
): void {
  const { shot, dx, dy } = motion;
  function addBody(x: number, y: number, size: number, target: Impact) {
    const time = contactTime(shot, dx, dy, x, y, size, false);
    if (time <= 1) contacts.push({ time, target, motion });
  }
  const endX = shot.x + dx;
  const endY = shot.y + dy;
  const along = dx === 0 ? shot.y : shot.x;
  const limit = (dx === 0 ? HEIGHT : WIDTH) - SIZE;
  const travel = dx + dy; // Only one axis moves.
  const gap = travel > 0 ? limit - along : along;
  if (gap <= Math.abs(travel)) {
    contacts.push({
      time: Math.max(0, gap / Math.abs(travel)),
      motion,
      target: { kind: 'border' },
    });
  }
  // Include cell edges at both endpoints. The sweep rejects tangential contact.
  const firstCol = Math.max(
    0,
    Math.ceil(Math.min(shot.x, endX) / CELL_SIZE) - 1,
  );
  const lastCol = Math.min(
    FIELD_WIDTH - 1,
    pixelToCell(Math.max(shot.x, endX) + SIZE),
  );
  const firstRow = Math.max(
    0,
    Math.ceil(Math.min(shot.y, endY) / CELL_SIZE) - 1,
  );
  const lastRow = Math.min(
    FIELD_HEIGHT - 1,
    pixelToCell(Math.max(shot.y, endY) + SIZE),
  );
  for (let row = firstRow; row <= lastRow; row++) {
    for (let col = firstCol; col <= lastCol; col++) {
      const tile = world.terrain[row * FIELD_WIDTH + col];
      if (tile === Terrain.brick || tile === Terrain.steel) {
        addBody(cellToPixel(col), cellToPixel(row), CELL_SIZE, {
          kind: 'terrain',
          col,
          row,
        });
      }
    }
  }
  if (shot.team === 'enemy') {
    const base = world.base.cell;
    addBody(cellToPixel(base.x), cellToPixel(base.y), TANK_SIZE, {
      kind: 'base',
    });
  }
  for (const tank of world.tanks) {
    if (tank.hp > 0 && (shot.team === 'player') !== (tank.kind === 'player')) {
      addBody(tank.x, tank.y, TANK_SIZE, {
        kind: 'tank',
        tank,
      });
    }
  }
}

function advance(world: World, slices: number, events: SimEvent[]): void {
  const motions = world.projectiles.map((shot) => {
    const dir = DIRECTION_VECTORS[shot.direction];
    return {
      shot,
      dx: (dir.x * shot.speed) / slices,
      dy: (dir.y * shot.speed) / slices,
    };
  });
  const contacts: Contact[] = [];
  for (const [i, motion] of motions.entries()) {
    for (let j = i + 1; j < motions.length; j++) {
      const other = motions[j];
      if (motion.shot.team === other.shot.team) continue;
      const time = contactTime(
        motion.shot,
        motion.dx - other.dx,
        motion.dy - other.dy,
        other.shot.x,
        other.shot.y,
        SIZE,
        true,
      );
      if (time <= 1)
        contacts.push({ time, motion, target: { kind: 'projectile', other } });
    }
    collectFieldContacts(world, motion, contacts);
  }

  const removed = new Set<number>();
  function hit({ shot, dx, dy }: Motion, time: number, target: ImpactMaterial) {
    removed.add(shot.id);
    events.push({
      type: 'projectileHit',
      projectileId: shot.id,
      target,
      x: shot.x + SIZE / 2 + time * dx,
      y: shot.y + SIZE / 2 + time * dy,
    });
  }
  // Equal-time contacts retain projectile id order from the shared snapshot.
  contacts.sort((a, b) => a.time - b.time);
  for (const { time, motion, target } of contacts) {
    if (removed.has(motion.shot.id)) continue;
    if (target.kind === 'projectile') {
      if (!removed.has(target.other.shot.id)) {
        hit(motion, time, 'projectile');
        hit(target.other, time, 'projectile');
      }
    } else {
      const material = resolveImpact(world, motion.shot, target, events);
      if (material) hit(motion, time, material);
    }
  }
  for (const { shot, dx, dy } of motions) {
    if (removed.has(shot.id)) continue;
    shot.x += dx;
    shot.y += dy;
  }
  if (removed.size)
    world.projectiles = world.projectiles.filter(
      (shot) => !removed.has(shot.id),
    );
}

export function moveProjectiles(world: World, events: SimEvent[]): void {
  if (!world.projectiles.length) return;
  world.projectiles.sort((a, b) => a.id - b.id);
  // Binary subdivisions keep the configured pixel speeds exact for every shot.
  const fastest = Math.max(...world.projectiles.map((shot) => shot.speed));
  let slices = 1;
  while (fastest / slices > MAX_PROJECTILE_SUBSTEP) slices *= 2;
  for (let i = 0; i < slices && world.projectiles.length; i++)
    advance(world, slices, events);
}
