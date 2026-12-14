import {
  SNIPER_AIM_STEPS,
  SNIPER_EVALUATE_STEPS,
  SNIPER_MAX_RANGE_CELLS,
  SNIPER_MIN_RANGE_CELLS,
  SNIPER_RETREAT_CELLS,
  SNIPER_RETREAT_MOVES,
} from '../balance';
import { CELL_SIZE, DIRECTION_VECTORS, cellToPixel } from '../geometry';
import type { Cell, Direction } from '../geometry';
import type { Rng } from '../rng';
import type { BrainMemory, EnemyTank, TankCommand } from '../sim/world';
import { directions } from './navigation';
import { brickOnRoute } from './raider';
import type { AiView, PlayerSight } from './view';

type Spot = NonNullable<BrainMemory['spot']>;

const HOLD: TankCommand = { move: null, fire: false };

function cellOf(self: EnemyTank): Cell {
  return {
    x: Math.round(self.x / CELL_SIZE),
    y: Math.round(self.y / CELL_SIZE),
  };
}

/**
 * The direction in which a sniper standing at `from` has a line of fire on
 * the footprint at `to`: same row or column, at the preferred distance, and
 * nothing solid in between.
 */
function lineOfFire(
  view: AiView,
  from: Cell,
  to: Readonly<Cell>,
): Direction | undefined {
  let direction: Direction;
  let distance: number;
  if (from.y === to.y) {
    distance = Math.abs(to.x - from.x);
    direction = to.x > from.x ? 'right' : 'left';
  } else if (from.x === to.x) {
    distance = Math.abs(to.y - from.y);
    direction = to.y > from.y ? 'down' : 'up';
  } else return undefined;
  if (distance < SNIPER_MIN_RANGE_CELLS || distance > SNIPER_MAX_RANGE_CELLS)
    return undefined;
  return view.clearLine(from, to) ? direction : undefined;
}

/**
 * Firing positions with a line of fire on one of `targets`; the cheapest to
 * reach wins, ties in target, direction and distance order.
 */
function cheapestSpot(
  view: AiView,
  costs: ReturnType<AiView['costsFrom']>,
  targets: readonly Readonly<Cell>[],
): Cell | undefined {
  let cheapest = Infinity;
  let best: Cell | undefined;
  for (const target of targets) {
    for (const direction of directions) {
      const delta = DIRECTION_VECTORS[direction];
      for (
        let distance = SNIPER_MIN_RANGE_CELLS;
        distance <= SNIPER_MAX_RANGE_CELLS;
        distance++
      ) {
        // From here the sniper fires in `direction` at the target.
        const spot = {
          x: target.x - delta.x * distance,
          y: target.y - delta.y * distance,
        };
        const cost = costs.distance(spot);
        if (cost >= cheapest || !view.clearLine(spot, target)) continue;
        cheapest = cost;
        best = spot;
      }
    }
  }
  return best;
}

/** Players before the base; `none` when neither can be shot from anywhere reachable. */
function chooseSpot(
  view: AiView,
  cell: Cell,
  players: readonly PlayerSight[],
): Spot {
  const costs = view.costsFrom(cell);
  const forPlayer = cheapestSpot(
    view,
    costs,
    players.map((player) => player.cell),
  );
  if (forPlayer) return { cell: forPlayer, target: 'player' };
  const forBase = cheapestSpot(view, costs, [view.base]);
  if (forBase) return { cell: forBase, target: 'base' };
  return { cell, target: 'none' };
}

/** Starts an announced shot when the gun will be ready at its end; else just faces that way. */
function aim(
  self: EnemyTank,
  view: AiView,
  memory: BrainMemory,
  direction: Direction,
): TankCommand {
  const ready =
    self.cooldownLeft <= SNIPER_AIM_STEPS &&
    view.shotsInFlight(self) < self.liveVolleys;
  if (ready) {
    memory.aim = {
      direction,
      since: view.tick,
      fireAt: view.tick + SNIPER_AIM_STEPS,
    };
  }
  return { move: null, fire: false, face: direction };
}

/** Moves away from a close player; fires a quick, unannounced shot when cornered. */
function retreat(
  self: EnemyTank,
  view: AiView,
  rng: Rng,
  cell: Cell,
  threat: PlayerSight,
): TankCommand {
  const away = (x: number, y: number) =>
    Math.max(Math.abs(x - threat.x), Math.abs(y - threat.y));
  let farthest = away(self.x, self.y);
  let best: Cell | undefined;
  for (const option of view.reachableWithin(cell, SNIPER_RETREAT_MOVES)) {
    const distance = away(
      cellToPixel(option.cell.x),
      cellToPixel(option.cell.y),
    );
    if (distance > farthest) {
      farthest = distance;
      best = option.cell;
    }
  }
  if (best) {
    const routes = view.field(best).next(cell);
    if (routes.length)
      return {
        move: routes.length > 1 ? rng.pick(routes) : routes[0],
        fire: false,
      };
  }
  // Cornered.
  for (const direction of directions) {
    if (view.ahead(self, direction)?.kind === 'player')
      return { move: null, fire: true, face: direction, quick: true };
  }
  return HOLD;
}

/** Follows the route to `goal`; a brick on the route gets an announced shot. */
function advance(
  self: EnemyTank,
  view: AiView,
  rng: Rng,
  memory: BrainMemory,
  cell: Cell,
  goal: Readonly<Cell>,
): TankCommand {
  const routes = view.field(goal).next(cell);
  if (!routes.length) return HOLD;
  const move = routes.length > 1 ? rng.pick(routes) : routes[0];
  const first = view.ahead(self, move);
  if (
    first?.kind === 'brick' &&
    brickOnRoute(self, view, move, first.depth, goal)
  )
    return aim(self, view, memory, move);
  return { move, fire: false };
}

/**
 * Sniper (FR-8): repositions to a distant line of fire, aims still for
 * `SNIPER_AIM_STEPS` with its direction fixed, fires a fast shot there even if
 * the target has moved, and repositions again.
 */
export function sniper(
  self: EnemyTank,
  view: AiView,
  rng: Rng,
  memory: BrainMemory,
): TankCommand {
  const aiming = memory.aim;
  if (aiming) {
    if (view.tick < aiming.fireAt)
      return { move: null, fire: false, face: aiming.direction };
    // The spot is at least SNIPER_AIM_STEPS old now: the next decision picks a new one.
    delete memory.aim;
    return { move: null, fire: true, face: aiming.direction };
  }

  const aligned = self.x % CELL_SIZE === 0 && self.y % CELL_SIZE === 0;
  if (!aligned && self.command.move)
    return { move: self.command.move, fire: false };
  const cell = cellOf(self);
  const players = view.visiblePlayers(self);

  let threat: PlayerSight | undefined;
  let nearest = cellToPixel(SNIPER_RETREAT_CELLS);
  for (const player of players) {
    const distance = Math.max(
      Math.abs(player.x - self.x),
      Math.abs(player.y - self.y),
    );
    if (distance < nearest) {
      nearest = distance;
      threat = player;
    }
  }
  if (threat) return retreat(self, view, rng, cell, threat);

  if (
    memory.spotChosenAt === undefined ||
    view.tick - memory.spotChosenAt >= SNIPER_EVALUATE_STEPS
  ) {
    memory.spot = chooseSpot(view, cell, players);
    memory.spotChosenAt = view.tick;
  }
  const spot = memory.spot ?? { cell, target: 'none' };

  // A blocked sniper between cells decides too, but only aims from a cell.
  if (aligned) {
    for (const player of players) {
      const direction = lineOfFire(view, cell, player.cell);
      if (direction) return aim(self, view, memory, direction);
    }
    if (spot.target !== 'player') {
      const direction = lineOfFire(view, cell, view.base);
      if (direction) return aim(self, view, memory, direction);
    }
  }

  if (spot.target === 'none')
    return advance(self, view, rng, memory, cell, view.base);
  if (spot.cell.x === cell.x && spot.cell.y === cell.y) return HOLD;
  return advance(self, view, rng, memory, cell, spot.cell);
}
