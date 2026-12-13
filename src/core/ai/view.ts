import { PROJECTILE_SIZE } from '../balance';
import { CELL_SIZE, cellToPixel, pixelToCell } from '../geometry';
import type { Cell, Direction } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import { canAdvance } from '../sim/movement';
import { Terrain } from '../sim/world';
import type { EnemyTank, World } from '../sim/world';
import { fieldFor } from './navigation';

const SIZE = cellToPixel(FOOTPRINT_SIZE);
type Sight =
  { kind: 'brick'; depth: number } | { kind: 'steel' | 'base' | 'player' };

export class AiView {
  constructor(private readonly world: World) {}

  get tick(): number {
    return this.world.stepCount;
  }
  get base(): Readonly<Cell> {
    return this.world.base.cell;
  }
  field(goal: Cell) {
    return fieldFor(this.world, goal);
  }
  free(self: EnemyTank, direction: Direction) {
    return canAdvance(this.world, self, direction);
  }

  // Trace the same projectile width and muzzle as the weapon. Other enemies
  // do not intercept enemy shots. Water and foliage do not stop a projectile.
  ahead(self: EnemyTank, direction: Direction): Sight | undefined {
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
      if (tank.kind === 'player' && tank.hp > 0)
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
      if (brick) return { kind: 'brick', depth };
    }
    return hit;
  }
}
