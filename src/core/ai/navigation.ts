import { NAV_BRICK_COST, NAV_REFRESH_STEPS } from '../balance';
import { DIRECTION_VECTORS } from '../geometry';
import type { Cell, Direction } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import { Terrain } from '../sim/world';
import type { World } from '../sim/world';

const WIDTH = FIELD_WIDTH - FOOTPRINT_SIZE + 1;
const HEIGHT = FIELD_HEIGHT - FOOTPRINT_SIZE + 1;
export const directions = ['up', 'down', 'left', 'right'] as const;
const inside = (x: number, y: number) =>
  x >= 0 && x < WIDTH && y >= 0 && y < HEIGHT;

/**
 * Positions a 2×2 tank can stand on: no steel or water under it, and off the
 * base unless `onBase`. With `noBricks`, bricks block too.
 */
function standable(
  terrain: Uint8Array,
  base: Cell,
  onBase: boolean,
  noBricks = false,
): Uint8Array {
  const passable = new Uint8Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      if (
        !onBase &&
        Math.abs(base.x - x) < FOOTPRINT_SIZE &&
        Math.abs(base.y - y) < FOOTPRINT_SIZE
      )
        continue;
      const corner = y * FIELD_WIDTH + x;
      const cells = [
        corner,
        corner + 1,
        corner + FIELD_WIDTH,
        corner + FIELD_WIDTH + 1,
      ];
      if (
        cells.every(
          (i) =>
            terrain[i] !== Terrain.water &&
            terrain[i] !== Terrain.steel &&
            (!noBricks || terrain[i] !== Terrain.brick),
        )
      )
        passable[y * WIDTH + x] = 1;
    }
  }
  return passable;
}

/** Bricks in the two cells a footprint enters when it arrives at (x, y) moving by `delta`. */
function enteredBricks(
  terrain: Uint8Array,
  x: number,
  y: number,
  delta: Readonly<Cell>,
): number {
  const front =
    (y + Math.max(0, delta.y)) * FIELD_WIDTH + x + Math.max(0, delta.x);
  const side = front + (delta.x ? FIELD_WIDTH : 1);
  return (
    Number(terrain[front] === Terrain.brick) +
    Number(terrain[side] === Terrain.brick)
  );
}

export class DistanceField {
  private readonly costs = new Float64Array(WIDTH * HEIGHT).fill(Infinity);
  private readonly exits = new Uint8Array(WIDTH * HEIGHT);

  /**
   * Costs of the cheapest route from every position to `goal`. With
   * `forward`, costs of the cheapest route from `goal` to every position
   * instead (bricks make the two differ); `next` is then empty. A tank that
   * `crushes` brick pays nothing extra to drive through it.
   */
  constructor(
    terrain: Uint8Array,
    goal: Cell,
    base: Cell,
    forward = false,
    crushes = false,
  ) {
    const passable = standable(
      terrain,
      base,
      goal.x === base.x && goal.y === base.y,
    );
    const target = goal.y * WIDTH + goal.x;
    if (!inside(goal.x, goal.y) || !passable[target]) return;
    this.costs[target] = 0;
    // Dijkstra. Integer costs allow FIFO buckets with stable neighbor order.
    const buckets: number[][] = [[target]];
    for (let cost = 0; cost < buckets.length; cost++) {
      for (const index of buckets[cost] ?? []) {
        if (this.costs[index] !== cost) continue;
        const x = index % WIDTH;
        const y = Math.floor(index / WIDTH);
        for (const [bit, direction] of directions.entries()) {
          const delta = DIRECTION_VECTORS[direction];
          // Reverse: the move other -> index. Forward: the move index -> other.
          const step = forward ? 1 : -1;
          const ox = x + step * delta.x;
          const oy = y + step * delta.y;
          const other = oy * WIDTH + ox;
          if (!inside(ox, oy) || !passable[other]) continue;
          const bricks = forward
            ? enteredBricks(terrain, ox, oy, delta)
            : enteredBricks(terrain, x, y, delta);
          const candidate = cost + 1 + (crushes ? 0 : bricks * NAV_BRICK_COST);
          if (candidate < this.costs[other]) {
            this.costs[other] = candidate;
            this.exits[other] = forward ? 0 : 1 << bit;
            (buckets[candidate] ??= []).push(other);
          } else if (candidate === this.costs[other] && !forward) {
            this.exits[other] |= 1 << bit;
          }
        }
      }
    }
  }

  distance({ x, y }: Cell): number {
    return inside(x, y) ? this.costs[y * WIDTH + x] : Infinity;
  }

  next({ x, y }: Cell): Direction[] {
    if (!inside(x, y)) return [];
    const mask = this.exits[y * WIDTH + x];
    return directions.filter((_, bit) => mask & (1 << bit));
  }
}

export function refreshNavigation(world: World): void {
  if (
    world.pendingNavBricks.length &&
    world.stepCount % NAV_REFRESH_STEPS === 0
  ) {
    world.pendingNavBricks.length = 0;
    world.navigationFields.clear();
  }
}

/** The terrain navigation sees: bricks cleared since the last refresh still count. */
function navigationTerrain(world: World): Uint8Array {
  if (!world.pendingNavBricks.length) return world.terrain;
  const terrain = world.terrain.slice();
  for (const index of world.pendingNavBricks) terrain[index] = Terrain.brick;
  return terrain;
}

export function fieldFor(
  world: World,
  goal: Cell,
  crushes = false,
): DistanceField {
  const key =
    goal.y * FIELD_WIDTH + goal.x + (crushes ? FIELD_WIDTH * FIELD_HEIGHT : 0);
  let field = world.navigationFields.get(key);
  if (!field) {
    field = new DistanceField(
      navigationTerrain(world),
      goal,
      world.base.cell,
      false,
      crushes,
    );
    world.navigationFields.set(key, field);
  }
  return field;
}

/** Costs of the cheapest routes from `start` to every position. Not cached. */
export function costsFrom(world: World, start: Cell): DistanceField {
  return new DistanceField(
    navigationTerrain(world),
    start,
    world.base.cell,
    true,
  );
}

/**
 * Positions reachable from `start` in at most `moves` moves without breaking
 * bricks, in breadth-first order, with the number of moves to each.
 */
export function reachableWithin(
  world: World,
  start: Cell,
  moves: number,
): { cell: Cell; moves: number }[] {
  const free = standable(
    navigationTerrain(world),
    world.base.cell,
    false,
    true,
  );
  if (!inside(start.x, start.y)) return [];
  const seen = new Uint8Array(WIDTH * HEIGHT);
  seen[start.y * WIDTH + start.x] = 1;
  const found = [{ cell: { x: start.x, y: start.y }, moves: 0 }];
  for (let index = 0; index < found.length; index++) {
    const { cell, moves: taken } = found[index];
    if (taken >= moves) continue;
    for (const direction of directions) {
      const delta = DIRECTION_VECTORS[direction];
      const x = cell.x + delta.x;
      const y = cell.y + delta.y;
      if (!inside(x, y) || seen[y * WIDTH + x] || !free[y * WIDTH + x])
        continue;
      seen[y * WIDTH + x] = 1;
      found.push({ cell: { x, y }, moves: taken + 1 });
    }
  }
  return found;
}
