import {
  FOREST_REVEAL_AFTER_SHOT_STEPS,
  FOREST_REVEAL_DISTANCE,
  PROJECTILE_SIZE,
} from '../balance';
import { CELL_SIZE, cellToPixel, pixelToCell } from '../geometry';
import type { Cell, Direction } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import { canAdvance } from '../sim/movement';
import { Terrain } from '../sim/world';
import type { EnemyTank, PlayerTank, World } from '../sim/world';
import { costsFrom, fieldFor, reachableWithin } from './navigation';

const SIZE = cellToPixel(FOOTPRINT_SIZE);
type Sight =
  { kind: 'brick'; depth: number } | { kind: 'steel' | 'base' | 'player' };

/** What an enemy knows about a player it can see. */
export interface PlayerSight {
  id: number;
  x: number;
  y: number;
  /** The nearest cell-aligned position. */
  cell: Cell;
  facing: Direction;
}

/**
 * Whether a shot from a tank at position `from` would fly to the footprint
 * at `to` (same row or column) without meeting brick, steel or the base on
 * the way. Both are 2×2 positions; the shot's line runs between their two
 * rows or columns.
 */
export function clearLine(
  terrain: Uint8Array,
  base: Readonly<Cell>,
  from: Readonly<Cell>,
  to: Readonly<Cell>,
): boolean {
  const horizontal = from.y === to.y;
  if (!horizontal && from.x !== to.x) return false;
  const along = horizontal ? 'x' : 'y';
  const sign = Math.sign(to[along] - from[along]);
  const first =
    sign > 0 ? from[along] + FOOTPRINT_SIZE : to[along] + FOOTPRINT_SIZE;
  const last = sign > 0 ? to[along] - 1 : from[along] - 1;
  for (let depth = first; depth <= last; depth++) {
    for (let lane = 0; lane < FOOTPRINT_SIZE; lane++) {
      const x = horizontal ? depth : from.x + lane;
      const y = horizontal ? from.y + lane : depth;
      const tile = terrain[y * FIELD_WIDTH + x];
      if (tile === Terrain.brick || tile === Terrain.steel) return false;
      if (
        x >= base.x &&
        x < base.x + FOOTPRINT_SIZE &&
        y >= base.y &&
        y < base.y + FOOTPRINT_SIZE
      )
        return false;
    }
  }
  return true;
}

export class AiView {
  constructor(private readonly world: World) {}

  get tick(): number {
    return this.world.stepCount;
  }
  get base(): Readonly<Cell> {
    return this.world.base.cell;
  }
  field(goal: Cell, crushes = false) {
    return fieldFor(this.world, goal, crushes);
  }
  /** Costs of the cheapest routes from `start` to every position. */
  costsFrom(start: Cell) {
    return costsFrom(this.world, start);
  }
  /** Positions reachable in at most `moves` moves without breaking bricks. */
  reachableWithin(start: Cell, moves: number) {
    return reachableWithin(this.world, start, moves);
  }
  free(self: EnemyTank, direction: Direction) {
    return canAdvance(this.world, self, direction);
  }
  /** Volleys this tank has in flight. */
  shotsInFlight(self: EnemyTank): number {
    const volleys = new Set<number>();
    for (const shot of this.world.projectiles)
      if (shot.ownerId === self.id) volleys.add(shot.volleyId);
    return volleys.size;
  }

  /** The players' shots in flight: what anyone watching the field sees. */
  playerShots() {
    return this.world.projectiles.filter((shot) => shot.team === 'player');
  }

  /** Whether a tank at `cell` would be wholly inside forest. */
  inForest(cell: Readonly<Cell>): boolean {
    for (let dy = 0; dy < FOOTPRINT_SIZE; dy++)
      for (let dx = 0; dx < FOOTPRINT_SIZE; dx++) {
        const index = (cell.y + dy) * FIELD_WIDTH + cell.x + dx;
        if (this.world.terrain[index] !== Terrain.forest) return false;
      }
    return true;
  }

  /**
   * Whether a butcher could drive from `from` to `to` (same row or column):
   * no steel, water or base under its two lanes. Brick is crushed.
   */
  clearRun(from: Readonly<Cell>, to: Readonly<Cell>): boolean {
    const along = from.y === to.y ? 'x' : 'y';
    const sign = Math.sign(to[along] - from[along]);
    for (let at = from[along]; at !== to[along]; at += sign) {
      const x = along === 'x' ? at : from.x;
      const y = along === 'y' ? at : from.y;
      for (let dy = 0; dy < FOOTPRINT_SIZE; dy++)
        for (let dx = 0; dx < FOOTPRINT_SIZE; dx++) {
          const tile = this.world.terrain[(y + dy) * FIELD_WIDTH + x + dx];
          const onBase =
            Math.abs(x + dx - this.base.x - 0.5) < 1 &&
            Math.abs(y + dy - this.base.y - 0.5) < 1;
          if (tile === Terrain.steel || tile === Terrain.water || onBase)
            return false;
        }
    }
    return true;
  }

  /** See the free function `clearLine`. */
  clearLine(from: Readonly<Cell>, to: Readonly<Cell>): boolean {
    return clearLine(this.world.terrain, this.base, from, to);
  }

  /**
   * Forest rule (FR-8): a player whose whole hitbox is on forest is hidden from
   * an enemy farther than 4 cells, unless it fired within the last second.
   */
  private sees(self: EnemyTank, player: PlayerTank): boolean {
    const { lastFiredStep } = player;
    if (
      lastFiredStep !== null &&
      this.tick - lastFiredStep <= FOREST_REVEAL_AFTER_SHOT_STEPS
    )
      return true;
    const reach = Math.max(
      Math.abs(player.x - self.x),
      Math.abs(player.y - self.y),
    );
    if (reach <= FOREST_REVEAL_DISTANCE) return true;
    for (
      let row = pixelToCell(player.y);
      row < Math.ceil((player.y + SIZE) / CELL_SIZE);
      row++
    ) {
      for (
        let column = pixelToCell(player.x);
        column < Math.ceil((player.x + SIZE) / CELL_SIZE);
        column++
      ) {
        if (this.world.terrain[row * FIELD_WIDTH + column] !== Terrain.forest)
          return true;
      }
    }
    return false;
  }

  /** The living players this enemy can see, in player order. */
  visiblePlayers(self: EnemyTank): PlayerSight[] {
    const seen: PlayerSight[] = [];
    for (const tank of this.world.tanks) {
      if (tank.kind !== 'player' || tank.hp <= 0 || !this.sees(self, tank))
        continue;
      seen.push({
        id: tank.id,
        x: tank.x,
        y: tank.y,
        facing: tank.facing,
        cell: {
          x: Math.round(tank.x / CELL_SIZE),
          y: Math.round(tank.y / CELL_SIZE),
        },
      });
    }
    return seen;
  }

  // Trace the same projectile width and muzzle as the weapon. Other enemies
  // do not intercept enemy shots. Water and foliage do not stop a projectile.
  // With `throughBricks` the trace flies over bricks and only steel stops it.
  ahead(
    self: EnemyTank,
    direction: Direction,
    throughBricks = false,
  ): Sight | undefined {
    const horizontal = direction === 'left' || direction === 'right';
    const along = horizontal ? 'x' : 'y';
    const side = horizontal ? 'y' : 'x';
    const sign = direction === 'up' || direction === 'left' ? -1 : 1;
    const muzzle = self[along] + (sign > 0 ? SIZE : 0);
    const center = self[side] + SIZE / 2;
    const half = PROJECTILE_SIZE / 2;
    const start = muzzle - sign * half;
    let nearest = Infinity;
    let hit: Sight | undefined;
    function body(position: number, across: number, kind: 'base' | 'player') {
      if (across >= center + half || across + SIZE <= center - half) return;
      const gap = sign > 0 ? position - start : start - (position + SIZE);
      if (gap + SIZE <= 0 || gap >= nearest) return;
      nearest = Math.max(0, gap);
      hit = { kind };
    }
    body(cellToPixel(this.base[along]), cellToPixel(this.base[side]), 'base');
    for (const tank of this.world.tanks) {
      if (tank.kind === 'player' && tank.hp > 0 && this.sees(self, tank))
        body(tank[along], tank[side], 'player');
    }
    const limit = horizontal ? FIELD_WIDTH : FIELD_HEIGHT;
    for (
      let depth = pixelToCell(start);
      depth >= 0 && depth < limit;
      depth += sign
    ) {
      const gap =
        sign > 0 ? cellToPixel(depth) - start : start - cellToPixel(depth + 1);
      if (gap > nearest) break;
      let brick = false;
      for (
        let lane = pixelToCell(center - half);
        lane < Math.ceil((center + half) / CELL_SIZE);
        lane++
      ) {
        const index = horizontal
          ? lane * FIELD_WIDTH + depth
          : depth * FIELD_WIDTH + lane;
        const tile = this.world.terrain[index];
        if (tile === Terrain.steel) return { kind: 'steel' };
        if (tile === Terrain.brick) brick = true;
      }
      if (brick && !throughBricks) return { kind: 'brick', depth };
    }
    return hit;
  }
}
