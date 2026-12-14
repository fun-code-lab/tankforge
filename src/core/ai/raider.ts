import { CELL_SIZE, DIRECTION_VECTORS } from '../geometry';
import type { Cell, Direction } from '../geometry';
import { FOOTPRINT_SIZE } from '../level/types';
import type { Rng } from '../rng';
import type { EnemyTank, TankCommand } from '../sim/world';
import type { AiView } from './view';

/** Whether the brick at `depth` ahead lies on the way to `goal`. */
export function brickOnRoute(
  self: EnemyTank,
  view: AiView,
  direction: Direction,
  depth: number,
  goal: Readonly<Cell> = view.base,
): boolean {
  const delta = DIRECTION_VECTORS[direction];
  const axis = delta.x ? 'x' : 'y';
  const sign = delta[axis];
  const cell = {
    x: Math.round(self.x / CELL_SIZE),
    y: Math.round(self.y / CELL_SIZE),
  };
  cell[axis] =
    sign > 0
      ? Math.floor(self[axis] / CELL_SIZE)
      : Math.ceil(self[axis] / CELL_SIZE);
  const field = view.field(goal);
  // A brick beyond the next turn is off the route even if the muzzle sees it.
  while (field.next(cell).includes(direction)) {
    if (cell[axis] + (sign > 0 ? FOOTPRINT_SIZE : -1) === depth) return true;
    cell[axis] += sign;
  }
  return false;
}

export function raider(self: EnemyTank, view: AiView, rng: Rng): TankCommand {
  const aligned = self.x % CELL_SIZE === 0 && self.y % CELL_SIZE === 0;
  let move = self.command.move;
  if (aligned || !move) {
    const cell = {
      x: Math.round(self.x / CELL_SIZE),
      y: Math.round(self.y / CELL_SIZE),
    };
    const routes = view.field(view.base).next(cell);
    if (view.ahead(self, self.facing)?.kind === 'base') {
      const advance =
        routes.includes(self.facing) && view.free(self, self.facing);
      return { move: advance ? self.facing : null, fire: true };
    }
    if (routes.length === 0) move = null;
    else move = routes.length > 1 ? rng.pick(routes) : routes[0];
  }
  const direction = move ?? self.facing;
  const target = view.ahead(self, direction);
  return {
    move,
    fire:
      target?.kind === 'base' ||
      target?.kind === 'player' ||
      (target?.kind === 'brick' &&
        brickOnRoute(self, view, direction, target.depth)),
  };
}
