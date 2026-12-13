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

export class DistanceField {
  private readonly costs = new Float64Array(WIDTH * HEIGHT).fill(Infinity);
  private readonly exits = new Uint8Array(WIDTH * HEIGHT);

  constructor(terrain: Uint8Array, goal: Cell, base: Cell) {
    const passable = new Uint8Array(WIDTH * HEIGHT);
    for (let y = 0; y < HEIGHT; y++) {
      for (let x = 0; x < WIDTH; x++) {
        if (
          (goal.x !== base.x || goal.y !== base.y) &&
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
            (i) => terrain[i] !== Terrain.water && terrain[i] !== Terrain.steel,
          )
        )
          passable[y * WIDTH + x] = 1;
      }
    }

    const target = goal.y * WIDTH + goal.x;
    if (!inside(goal.x, goal.y) || !passable[target]) return;
    this.costs[target] = 0;
    // Reverse Dijkstra. Integer costs allow FIFO buckets with stable neighbor order.
    const buckets: number[][] = [[target]];
    for (let cost = 0; cost < buckets.length; cost++) {
      for (const index of buckets[cost] ?? []) {
        if (this.costs[index] !== cost) continue;
        const x = index % WIDTH;
        const y = Math.floor(index / WIDTH);
        for (const [bit, direction] of directions.entries()) {
          const delta = DIRECTION_VECTORS[direction];
          const px = x - delta.x;
          const py = y - delta.y;
          const previous = py * WIDTH + px;
          if (!inside(px, py) || !passable[previous]) continue;
          // Charge the two newly entered cells on the forward move previous -> index.
          const front =
            (y + Math.max(0, delta.y)) * FIELD_WIDTH + x + Math.max(0, delta.x);
          const side = front + (delta.x ? FIELD_WIDTH : 1);
          const bricks =
            Number(terrain[front] === Terrain.brick) +
            Number(terrain[side] === Terrain.brick);
          const candidate = cost + 1 + bricks * NAV_BRICK_COST;
          if (candidate < this.costs[previous]) {
            this.costs[previous] = candidate;
            this.exits[previous] = 1 << bit;
            (buckets[candidate] ??= []).push(previous);
          } else if (candidate === this.costs[previous]) {
            this.exits[previous] |= 1 << bit;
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

export function fieldFor(world: World, goal: Cell): DistanceField {
  const key = goal.y * FIELD_WIDTH + goal.x;
  let field = world.navigationFields.get(key);
  if (!field) {
    let terrain = world.terrain;
    if (world.pendingNavBricks.length) {
      terrain = terrain.slice();
      for (const index of world.pendingNavBricks)
        terrain[index] = Terrain.brick;
    }
    field = new DistanceField(terrain, goal, world.base.cell);
    world.navigationFields.set(key, field);
  }
  return field;
}
