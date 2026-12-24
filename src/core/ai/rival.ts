import {
  PROJECTILE_SIZE,
  RIVAL_AMBUSH_REACH,
  RIVAL_AMBUSH_REST_STEPS,
  RIVAL_AMBUSH_STEPS,
  RIVAL_AMBUSH_WALK,
  RIVAL_DODGE_RANGE,
  RIVAL_PATIENCE,
  RIVAL_REACTION_STEPS,
  RIVAL_REPLAN_STEPS,
  RIVAL_SULK_STEPS,
} from '../balance';
import { CELL_SIZE, DIRECTION_VECTORS, cellToPixel } from '../geometry';
import type { Cell, Direction } from '../geometry';
import { FOOTPRINT_SIZE } from '../level/types';
import type { Rng } from '../rng';
import type { BrainMemory, EnemyTank, TankCommand } from '../sim/world';
import { directions } from './navigation';
import { brickOnRoute } from './raider';
import type { AiView, PlayerSight } from './view';

const SIZE = cellToPixel(FOOTPRINT_SIZE);

type Position = Pick<EnemyTank, 'x' | 'y'>;

function isHorizontal(direction: Direction): boolean {
  return direction === 'left' || direction === 'right';
}

function cellOf({ x, y }: Position): Cell {
  return { x: Math.round(x / CELL_SIZE), y: Math.round(y / CELL_SIZE) };
}

function reach(a: Cell, b: Cell): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** The two directions across a line that runs towards `direction`. */
function sides(direction: Direction): readonly [Direction, Direction] {
  return isHorizontal(direction) ? ['up', 'down'] : ['left', 'right'];
}

/**
 * The step out of the way of a player's shot it has had time to notice, or
 * undefined when none threatens it.
 */
function dodge(
  self: EnemyTank,
  view: AiView,
  memory: BrainMemory,
): Direction | undefined {
  const noticed: Record<number, number> = {};
  let nearest = RIVAL_DODGE_RANGE;
  let away: Direction | undefined;
  for (const shot of view.playerShots()) {
    const since = memory.noticed?.[shot.id] ?? view.tick;
    noticed[shot.id] = since;
    if (view.tick - since < RIVAL_REACTION_STEPS) continue;
    const horizontal = isHorizontal(shot.direction);
    const along = horizontal ? 'x' : 'y';
    const across = horizontal ? 'y' : 'x';
    const line = shot[across] + PROJECTILE_SIZE / 2;
    if (
      line + PROJECTILE_SIZE / 2 <= self[across] ||
      line - PROJECTILE_SIZE / 2 >= self[across] + SIZE
    )
      continue;
    const sign = DIRECTION_VECTORS[shot.direction][along];
    const gap =
      sign > 0 ? self[along] - shot[along] : shot[along] - (self[along] + SIZE);
    if (gap < 0 || gap >= nearest) continue;
    const [low, high] = sides(shot.direction);
    const order =
      line < self[across] + SIZE / 2 ? [high, low] : ([low, high] as const);
    const free = order.find((direction) => view.free(self, direction));
    if (!free) continue;
    nearest = gap;
    away = free;
  }
  memory.noticed = noticed;
  return away;
}

/**
 * The direction in which a shot fired now would meet the player where it will
 * be, going by how it has moved since the last step.
 */
function leadShot(
  self: EnemyTank,
  view: AiView,
  player: PlayerSight,
  velocity: Cell,
): Direction | undefined {
  for (const direction of directions) {
    const horizontal = isHorizontal(direction);
    const along = horizontal ? 'x' : 'y';
    const across = horizontal ? 'y' : 'x';
    const sign = DIRECTION_VECTORS[direction][along];
    const gap =
      sign > 0
        ? player[along] - (self[along] + SIZE)
        : self[along] - (player[along] + SIZE);
    if (gap < 0) continue;
    const time = gap / self.projectileSpeed;
    const offset = player[across] + velocity[across] * time - self[across];
    // The middle three quarters of the tank: not a graze that will miss.
    if (Math.abs(offset) > (SIZE * 3) / 8) continue;
    const target = view.ahead(self, direction);
    if (target?.kind === 'brick' || target?.kind === 'steel') {
      const from = cellOf(self);
      const to = { ...from, [along]: cellOf(player)[along] };
      if (!view.clearLine(from, to)) continue;
    }
    return direction;
  }
  return undefined;
}

/** Whether the player could hit the tank now without moving. */
function inPlayerSights(
  view: AiView,
  cell: Cell,
  player: PlayerSight,
): boolean {
  const from = player.cell;
  const delta = DIRECTION_VECTORS[player.facing];
  const ahead = delta.x
    ? Math.abs(cell.y - from.y) < FOOTPRINT_SIZE &&
      (cell.x - from.x) * delta.x > 0
    : Math.abs(cell.x - from.x) < FOOTPRINT_SIZE &&
      (cell.y - from.y) * delta.y > 0;
  if (!ahead) return false;
  const lined = delta.x ? { ...cell, y: from.y } : { ...cell, x: from.x };
  return view.clearLine(from, lined);
}

/** A near forest position with a clear line to where the player is now. */
function ambushSpot(
  view: AiView,
  cell: Cell,
  player: PlayerSight,
): Cell | undefined {
  return view
    .reachableWithin(cell, RIVAL_AMBUSH_WALK)
    .find(
      ({ cell: spot }) =>
        view.inForest(spot) &&
        (spot.x === player.cell.x || spot.y === player.cell.y) &&
        reach(spot, player.cell) >= FOOTPRINT_SIZE * 2 &&
        view.clearLine(spot, player.cell),
    )?.cell;
}

/**
 * What to go for: the player that threatens it or stands between it and the
 * base, otherwise the base. Now and then it changes its mind, like a person.
 */
function choose(
  view: AiView,
  cell: Cell,
  player: PlayerSight | undefined,
  rng: Rng,
): 'player' | 'base' {
  if (!player) return 'base';
  const hunt =
    reach(player.cell, cell) <= reach(view.base, cell) ||
    reach(player.cell, view.base) <= RIVAL_AMBUSH_REACH;
  const wise = hunt ? 'player' : 'base';
  if (rng.int(5) > 0) return wise;
  return wise === 'player' ? 'base' : 'player';
}

/** The next move of the cheapest route to `goal`, preferring ones out of the player's sights. */
function route(
  self: EnemyTank,
  view: AiView,
  rng: Rng,
  cell: Cell,
  goal: Cell,
  player: PlayerSight | undefined,
): Direction | null {
  let routes = view.field(goal).next(cell);
  if (player) {
    const hidden = routes.filter((direction) => {
      const delta = DIRECTION_VECTORS[direction];
      const next = { x: cell.x + delta.x, y: cell.y + delta.y };
      return !inPlayerSights(view, next, player);
    });
    if (hidden.length) routes = hidden;
  }
  if (routes.length === 0) return null;
  return routes.length > 1 ? rng.pick(routes) : routes[0];
}

/**
 * Rival (FR-8): a tank like a player's own, driven as a person would drive it.
 * It dodges shots, leads its aim, stays out of the player's sights while it
 * cannot shoot, waits in ambush in forest and picks between player and base.
 * It knows only what a player would: forest hides, and it reacts late.
 */
export function rival(
  self: EnemyTank,
  view: AiView,
  rng: Rng,
  memory: BrainMemory,
): TankCommand {
  const cell = cellOf(self);
  let player: PlayerSight | undefined;
  for (const seen of view.visiblePlayers(self))
    if (!player || reach(seen.cell, cell) < reach(player.cell, cell))
      player = seen;

  const last = memory.tracked;
  const velocity =
    player && last?.id === player.id && last.step === view.tick - 1
      ? { x: player.x - last.x, y: player.y - last.y }
      : { x: 0, y: 0 };
  memory.tracked = player
    ? { id: player.id, x: player.x, y: player.y, step: view.tick }
    : undefined;

  const armed =
    self.cooldownLeft <= 1 && view.shotsInFlight(self) < self.liveVolleys;
  const shot = player ? leadShot(self, view, player, velocity) : undefined;
  memory.linedSince = shot ? (memory.linedSince ?? view.tick) : undefined;
  const fire =
    armed &&
    shot !== undefined &&
    view.tick - (memory.linedSince ?? view.tick) >= RIVAL_REACTION_STEPS / 2;

  const escape = dodge(self, view, memory);
  if (escape) {
    delete memory.ambushUntil;
    return { move: escape, fire: fire && shot === escape };
  }
  if (fire && view.tick >= (memory.sulkUntil ?? 0)) {
    // Shot after shot and the player still there: drop the duel for the base.
    memory.volleys = (memory.volleys ?? 0) + 1;
    if (memory.volleys >= RIVAL_PATIENCE) {
      memory.volleys = 0;
      memory.plan = 'base';
      memory.goal = undefined;
      memory.plannedAt = view.tick + RIVAL_SULK_STEPS;
      memory.sulkUntil = view.tick + RIVAL_SULK_STEPS;
    }
    return { move: null, fire: true, face: shot };
  }

  if (
    player &&
    !armed &&
    self.cooldownLeft > 1 &&
    inPlayerSights(view, cell, player)
  ) {
    const out = sides(player.facing).find((side) => view.free(self, side));
    if (out) return { move: out, fire: false };
  }

  const aligned = self.x % CELL_SIZE === 0 && self.y % CELL_SIZE === 0;
  let move = self.command.move;
  if (!aligned && move) return { move, fire: false };

  if (
    memory.plannedAt === undefined ||
    view.tick - memory.plannedAt >= RIVAL_REPLAN_STEPS
  ) {
    memory.plan = choose(view, cell, player, rng);
    memory.plannedAt = view.tick;
    memory.goal =
      player && memory.plan === 'player' && view.tick >= (memory.restUntil ?? 0)
        ? ambushSpot(view, cell, player)
        : undefined;
  }

  if (memory.goal && memory.goal.x === cell.x && memory.goal.y === cell.y) {
    memory.ambushUntil ??= view.tick + RIVAL_AMBUSH_STEPS;
    if (view.tick < memory.ambushUntil) {
      // Still, watching the line the player was on.
      const face = player
        ? Math.abs(player.x - self.x) > Math.abs(player.y - self.y)
          ? player.x > self.x
            ? 'right'
            : 'left'
          : player.y > self.y
            ? 'down'
            : 'up'
        : self.facing;
      return { move: null, fire: false, face };
    }
    delete memory.ambushUntil;
    memory.goal = undefined;
    memory.restUntil = view.tick + RIVAL_AMBUSH_REST_STEPS;
  }

  // The cell it is after only follows a real move, so a jittering player does
  // not send it back and forth.
  if (player && (!memory.quarry || reach(memory.quarry, player.cell) > 1))
    memory.quarry = player.cell;
  const target =
    memory.goal ??
    (memory.plan === 'player' && player
      ? (memory.quarry ?? player.cell)
      : view.base);
  if (view.ahead(self, self.facing)?.kind === 'base')
    return { move: null, fire: armed };
  move = route(self, view, rng, cell, target, player);
  const direction = move ?? self.facing;
  const sight = view.ahead(self, direction);
  return {
    move,
    fire:
      armed &&
      (sight?.kind === 'base' ||
        (sight?.kind === 'brick' &&
          brickOnRoute(self, view, direction, sight.depth, target))),
  };
}
