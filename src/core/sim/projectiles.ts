import {
  MAX_PROJECTILE_SUBSTEP,
  PROJECTILE_SIZE,
  SNIPER_QUICK_SHOT_SPEED,
  TRIPLE_SHOT_OFFSET,
} from '../balance';
import {
  CELL_SIZE,
  cellToPixel,
  DIRECTION_VECTORS,
  pixelToCell,
} from '../geometry';
import type { Direction } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import { explode, resolveImpact } from './combat';
import type { Impact } from './combat';
import type { ImpactMaterial, SimEvent } from './events';
import { Terrain } from './world';
import type { Projectile, Tank, World } from './world';

const SIZE = PROJECTILE_SIZE;
const TANK_SIZE = cellToPixel(FOOTPRINT_SIZE);
const WIDTH = cellToPixel(FIELD_WIDTH);
const HEIGHT = cellToPixel(FIELD_HEIGHT);

const NO_UPGRADES = { ricochets: 0, pierces: 0, blastRadius: 0, triple: false };
const CLOCKWISE: Readonly<Record<Direction, Direction>> = {
  up: 'right',
  right: 'down',
  down: 'left',
  left: 'up',
};
const OPPOSITE: Readonly<Record<Direction, Direction>> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};
/** The smallest movement: positions and speeds are multiples of 1/16 px. */
const PROBE = 1 / 16;

function isHorizontal(direction: Direction): boolean {
  return direction === 'left' || direction === 'right';
}

/** Live volleys of a tank: a triple shot's three projectiles count as one. */
function liveVolleys(world: World, tank: Tank): number {
  const volleys = new Set<number>();
  for (const shot of world.projectiles) {
    if (shot.ownerId === tank.id) volleys.add(shot.volleyId);
  }
  return volleys.size;
}

export function fireTank(world: World, tank: Tank, events: SimEvent[]): void {
  if (tank.cooldownLeft > 0) return;
  if (liveVolleys(world, tank) >= tank.liveVolleys) return;
  const dir = DIRECTION_VECTORS[tank.facing];
  const x = tank.x + ((1 + dir.x) * TANK_SIZE) / 2;
  const y = tank.y + ((1 + dir.y) * TANK_SIZE) / 2;
  const upgrades = tank.kind === 'player' ? tank : NO_UPGRADES;
  const offsets = upgrades.triple
    ? [-TRIPLE_SHOT_OFFSET, 0, TRIPLE_SHOT_OFFSET]
    : [0];
  const volley = upgrades.triple
    ? { damagedTankIds: [], diggerIds: [] }
    : undefined;
  const volleyId = world.nextProjectileId;
  for (const offset of offsets) {
    world.projectiles.push({
      id: world.nextProjectileId++,
      ownerId: tank.id,
      team: tank.kind === 'player' ? 'player' : 'enemy',
      volleyId,
      x: x - SIZE / 2 + (dir.x === 0 ? offset : 0),
      y: y - SIZE / 2 + (dir.y === 0 ? offset : 0),
      speed:
        tank.kind !== 'player' && tank.command.quick
          ? SNIPER_QUICK_SHOT_SPEED
          : tank.projectileSpeed,
      direction: tank.facing,
      // The projectiles of a triple shot share the strip of the tank's centre line.
      volleyLine: dir.x === 0 ? x : y,
      ricochetsLeft: upgrades.ricochets,
      piercesLeft: upgrades.pierces,
      blastRadius: upgrades.blastRadius,
      hitTankIds: [],
      ...(volley && { volley }),
    });
  }
  tank.cooldownLeft = tank.cooldown;
  if (tank.kind === 'player') tank.lastFiredStep = world.stepCount;
  events.push({ type: 'tankFired', tankId: tank.id, x, y });
}

/** Whether a projectile at (x, y) cannot move at all towards `direction`. */
function blockedAt(
  world: World,
  x: number,
  y: number,
  direction: Direction,
): boolean {
  const dir = DIRECTION_VECTORS[direction];
  const left = x + dir.x * PROBE;
  const top = y + dir.y * PROBE;
  if (left < 0 || top < 0 || left + SIZE > WIDTH || top + SIZE > HEIGHT)
    return true;
  for (
    let row = pixelToCell(top);
    row < Math.ceil((top + SIZE) / CELL_SIZE);
    row++
  ) {
    for (
      let col = pixelToCell(left);
      col < Math.ceil((left + SIZE) / CELL_SIZE);
      col++
    ) {
      const tile = world.terrain[row * FIELD_WIDTH + col];
      if (tile === Terrain.brick || tile === Terrain.steel) return true;
    }
  }
  return false;
}

/**
 * The new direction of a ricochet at (x, y): 90° towards the side of the
 * nearest living opponent, clockwise on a tie or with none. If that side is
 * blocked right away, the opposite one; undefined if both are.
 */
function ricochetDirection(
  world: World,
  shot: Projectile,
  x: number,
  y: number,
): Direction | undefined {
  const horizontal = isHorizontal(shot.direction);
  const centreX = x + SIZE / 2;
  const centreY = y + SIZE / 2;
  let nearest = Infinity;
  let side = 0; // -1 up or left, +1 down or right, 0 none or a tie.
  for (const tank of world.tanks) {
    if (tank.hp <= 0 || (tank.kind === 'player') === (shot.team === 'player'))
      continue;
    const dx = tank.x + TANK_SIZE / 2 - centreX;
    const dy = tank.y + TANK_SIZE / 2 - centreY;
    const distance = dx * dx + dy * dy;
    const tankSide = Math.sign(horizontal ? dy : dx);
    if (distance < nearest) {
      nearest = distance;
      side = tankSide;
    } else if (distance === nearest && tankSide !== side) {
      side = 0;
    }
  }
  const preferred: Direction =
    side === 0
      ? CLOCKWISE[shot.direction]
      : horizontal
        ? side < 0
          ? 'up'
          : 'down'
        : side < 0
          ? 'left'
          : 'right';
  for (const direction of [preferred, OPPOSITE[preferred]]) {
    if (!blockedAt(world, x, y, direction)) return direction;
  }
  return undefined;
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
    if (
      tank.hp > 0 &&
      (shot.team === 'player') !== (tank.kind === 'player') &&
      // A piercing projectile flies on through a tank it has already hit.
      !shot.hitTankIds.includes(tank.id)
    ) {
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
  // Ricocheted projectiles wait at the impact for the next sub-step; their
  // remaining contacts were computed for the old direction.
  const turned = new Set<number>();
  const settled = (shot: Projectile) =>
    removed.has(shot.id) || turned.has(shot.id);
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
    const { shot, dx, dy } = motion;
    if (settled(shot)) continue;
    if (target.kind === 'projectile') {
      if (!settled(target.other.shot)) {
        hit(motion, time, 'projectile');
        hit(target.other, time, 'projectile');
      }
      continue;
    }
    // 1) Direct damage.
    const material = resolveImpact(world, shot, target, events);
    if (!material) continue;
    const x = shot.x + time * dx;
    const y = shot.y + time * dy;
    // 2) Blast, centred on the impact.
    explode(world, shot, x + SIZE / 2, y + SIZE / 2, events);
    // 3) Pierce a brick strip or an enemy.
    if ((material === 'brick' || material === 'tank') && shot.piercesLeft > 0) {
      shot.piercesLeft--;
      continue;
    }
    // 4) Ricochet off steel or the border.
    if (
      (material === 'steel' || material === 'border') &&
      shot.ricochetsLeft > 0
    ) {
      shot.ricochetsLeft--;
      const direction = ricochetDirection(world, shot, x, y);
      if (direction) {
        shot.x = x;
        shot.y = y;
        shot.direction = direction;
        shot.volleyLine = (isHorizontal(direction) ? y : x) + SIZE / 2;
        turned.add(shot.id);
        events.push({
          type: 'projectileRicocheted',
          projectileId: shot.id,
          x: x + SIZE / 2,
          y: y + SIZE / 2,
        });
        continue;
      }
    }
    // 5) Otherwise it disappears.
    hit(motion, time, material);
  }
  for (const { shot, dx, dy } of motions) {
    if (settled(shot)) continue;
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
