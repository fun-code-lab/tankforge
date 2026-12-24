import {
  BUTCHER_CHARGE_SPEED,
  BUTCHER_FURY_HP,
  BUTCHER_FURY_SPEED,
  BUTCHER_FURY_WINDUP_STEPS,
  BUTCHER_WINDUP_STEPS,
  TANK_STATS,
} from '../balance';
import { CELL_SIZE } from '../geometry';
import type { Cell, Direction } from '../geometry';
import type { Rng } from '../rng';
import type { BrainMemory, EnemyTank, TankCommand } from '../sim/world';
import type { AiView, PlayerSight } from './view';

const cellOf = (tank: { x: number; y: number }): Cell => ({
  x: Math.round(tank.x / CELL_SIZE),
  y: Math.round(tank.y / CELL_SIZE),
});

/**
 * The direction of a charge that would reach `player`: it overlaps the
 * butcher's lane by half a tank or more, and no steel, water or base is in the
 * way. Brick does not count. The butcher must sit on a cell line across the
 * charge, so it goes perfectly straight.
 */
function chargeLine(
  self: EnemyTank,
  view: AiView,
  player: PlayerSight,
): Direction | undefined {
  for (const [along, across] of [
    ['x', 'y'],
    ['y', 'x'],
  ] as const) {
    if (self[across] % CELL_SIZE !== 0) continue;
    if (Math.abs(player[across] - self[across]) > CELL_SIZE) continue;
    const from = cellOf(self);
    const to = { ...from, [along]: player.cell[along] };
    if (from[along] === to[along] || !view.clearRun(from, to)) continue;
    const forward = player[along] > self[along];
    if (along === 'x') return forward ? 'right' : 'left';
    return forward ? 'down' : 'up';
  }
  return undefined;
}

/**
 * Butcher (FR-8): a slow, tough brute. It heads for the nearest player it sees,
 * else the base, straight through brick. When it lines a player up it warns,
 * then charges until something stops it.
 */
export function butcher(
  self: EnemyTank,
  view: AiView,
  rng: Rng,
  memory: BrainMemory,
): TankCommand {
  const fury = self.hp <= BUTCHER_FURY_HP;
  self.speed = fury ? BUTCHER_FURY_SPEED : TANK_STATS.butcher.speed;
  if (memory.stunnedUntil !== undefined) {
    if (view.tick < memory.stunnedUntil) return { move: null, fire: false };
    delete memory.stunnedUntil;
  }
  const { charge } = memory;
  if (charge) {
    if (view.tick < charge.goAt)
      return { move: null, fire: false, face: charge.direction };
    self.speed = BUTCHER_CHARGE_SPEED;
    return { move: charge.direction, fire: false };
  }

  const players = view.visiblePlayers(self);
  if (view.tick >= (memory.restUntil ?? 0)) {
    for (const player of players) {
      const direction = chargeLine(self, view, player);
      if (!direction) continue;
      const windup = fury ? BUTCHER_FURY_WINDUP_STEPS : BUTCHER_WINDUP_STEPS;
      memory.charge = {
        direction,
        since: view.tick,
        goAt: view.tick + windup,
      };
      return { move: null, fire: false, face: direction };
    }
  }

  let move = self.command.move;
  const aligned = self.x % CELL_SIZE === 0 && self.y % CELL_SIZE === 0;
  if (aligned || !move) {
    const cell = cellOf(self);
    let goal: Cell = view.base;
    let nearest = Infinity;
    for (const player of players) {
      const distance = view.field(player.cell, true).distance(cell);
      if (distance < nearest) {
        nearest = distance;
        goal = player.cell;
      }
    }
    const routes = view.field(goal, true).next(cell);
    if (routes.length === 0) move = null;
    else move = routes.length > 1 ? rng.pick(routes) : routes[0];
  }
  const target = view.ahead(self, move ?? self.facing);
  return {
    move,
    fire: target?.kind === 'player' || target?.kind === 'base',
  };
}
