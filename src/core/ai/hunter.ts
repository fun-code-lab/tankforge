import { HUNTER_SEARCH_STEPS } from '../balance';
import { CELL_SIZE } from '../geometry';
import type { Cell } from '../geometry';
import type { Rng } from '../rng';
import type { BrainMemory, EnemyTank, TankCommand } from '../sim/world';
import { brickOnRoute, raider } from './raider';
import type { AiView } from './view';

const same = (a: Readonly<Cell>, b: Readonly<Cell>) =>
  a.x === b.x && a.y === b.y;

/**
 * Picks where to go: the nearest visible player by navigation distance, else
 * the place where one was last seen, else nowhere (the base, like a raider).
 */
function chooseGoal(
  self: EnemyTank,
  view: AiView,
  memory: BrainMemory,
  cell: Cell,
): Cell | undefined {
  let nearest = Infinity;
  let goal: Cell | undefined;
  for (const player of view.visiblePlayers(self)) {
    const distance = view.field(player.cell).distance(cell);
    if (distance < nearest) {
      nearest = distance;
      goal = player.cell;
    }
  }
  if (goal) {
    memory.lastSeen = { cell: goal, step: view.tick };
    return goal;
  }
  const lost = memory.lastSeen;
  if (
    lost &&
    view.tick - lost.step < HUNTER_SEARCH_STEPS &&
    !same(lost.cell, cell)
  )
    return lost.cell;
  delete memory.lastSeen;
  return undefined;
}

export function hunter(
  self: EnemyTank,
  view: AiView,
  rng: Rng,
  memory: BrainMemory,
): TankCommand {
  const aligned = self.x % CELL_SIZE === 0 && self.y % CELL_SIZE === 0;
  if (aligned || !self.command.move) {
    const cell = {
      x: Math.round(self.x / CELL_SIZE),
      y: Math.round(self.y / CELL_SIZE),
    };
    const goal = chooseGoal(self, view, memory, cell);
    if (goal) memory.goal = goal;
    else delete memory.goal;
  }
  const goal = memory.goal;
  if (!goal) return raider(self, view, rng);

  let move = self.command.move;
  if (aligned || !move) {
    const cell = {
      x: Math.round(self.x / CELL_SIZE),
      y: Math.round(self.y / CELL_SIZE),
    };
    const routes = view.field(goal).next(cell);
    if (routes.length === 0) move = null;
    else move = routes.length > 1 ? rng.pick(routes) : routes[0];
  }
  const direction = move ?? self.facing;
  // Bricks in between do not stop the hunter: its shot digs through them.
  if (view.ahead(self, direction, true)?.kind === 'player')
    return { move, fire: true };
  const first = view.ahead(self, direction);
  return {
    move,
    fire:
      first?.kind === 'brick' &&
      brickOnRoute(self, view, direction, first.depth, goal),
  };
}
