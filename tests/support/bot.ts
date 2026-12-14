import { fieldFor } from '../../src/core/ai/navigation';
import { STEPS_PER_SECOND } from '../../src/core/fixed-step';
import {
  CELL_SIZE,
  DIRECTION_VECTORS,
  cellToPixel,
  pixelToCell,
} from '../../src/core/geometry';
import type { Cell, Direction } from '../../src/core/geometry';
import {
  FIELD_HEIGHT,
  FIELD_WIDTH,
  FOOTPRINT_SIZE,
} from '../../src/core/level/types';
import type { Level } from '../../src/core/level/types';
import { initialReserve } from '../../src/core/run/run';
import { canAdvance } from '../../src/core/sim/movement';
import { step } from '../../src/core/sim/step';
import { Terrain, createWorld } from '../../src/core/sim/world';
import type {
  PlayerInput,
  PlayerTank,
  UpgradeId,
  World,
} from '../../src/core/sim/world';
import { PROJECTILE_SIZE } from '../../src/core/balance';

/** The bot sees the field as it was this many steps ago (0.2 s): it is not superhuman. */
export const BOT_REACTION_STEPS = 12;
/** An enemy this close to the base (cells, largest axis) brings the bot home. */
const BASE_ALERT_CELLS = 9;
/** A gun this close to firing again counts as a threat along its facing. */
const GUN_READY_STEPS = 20;
/** The bot is "home" when this close to the base. */
const HOME_CELLS = 5;
/** Bricks this close ahead, on the way, are shot away. */
const BRICK_RANGE_CELLS = 2;
/** Shots farther than this (pixels) along their line are not worth dodging yet. */
const DODGE_RANGE = 14 * CELL_SIZE;

const SIZE = cellToPixel(FOOTPRINT_SIZE);
const STILL: PlayerInput = { move: null, fire: false };

/** Something that will fly along a line: a shot, or what a sniper is aiming at. */
interface Threat {
  horizontal: boolean;
  sign: 1 | -1;
  /** Centre line across the flight path, and where along it the threat is. */
  line: number;
  origin: number;
}

interface Snapshot {
  enemies: { x: number; y: number }[];
  threats: Threat[];
}

function isHorizontal(direction: Direction): boolean {
  return direction === 'left' || direction === 'right';
}

function snapshot(world: World): Snapshot {
  const enemies: Snapshot['enemies'] = [];
  const threats: Threat[] = [];
  for (const tank of world.tanks) {
    if (tank.kind === 'player' || tank.hp <= 0) continue;
    enemies.push({ x: tank.x, y: tank.y });
    // A sniper's announced shot, or any gun that is ready to fire where it faces.
    const direction =
      tank.memory?.aim?.direction ??
      (tank.cooldownLeft <= GUN_READY_STEPS ? tank.facing : undefined);
    if (direction) {
      const horizontal = isHorizontal(direction);
      const sign = DIRECTION_VECTORS[direction][horizontal ? 'x' : 'y'];
      threats.push({
        horizontal,
        sign: sign > 0 ? 1 : -1,
        line: (horizontal ? tank.y : tank.x) + SIZE / 2,
        origin: (horizontal ? tank.x : tank.y) + SIZE / 2,
      });
    }
  }
  for (const shot of world.projectiles) {
    if (shot.team !== 'enemy') continue;
    const horizontal = isHorizontal(shot.direction);
    const sign = DIRECTION_VECTORS[shot.direction][horizontal ? 'x' : 'y'];
    threats.push({
      horizontal,
      sign: sign > 0 ? 1 : -1,
      line: (horizontal ? shot.y : shot.x) + PROJECTILE_SIZE / 2,
      origin: (horizontal ? shot.x : shot.y) + PROJECTILE_SIZE / 2,
    });
  }
  return { enemies, threats };
}

function cellOf(tank: { x: number; y: number }): Cell {
  return {
    x: Math.round(tank.x / CELL_SIZE),
    y: Math.round(tank.y / CELL_SIZE),
  };
}

function reach(a: Cell, b: Cell): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/**
 * A player controlled through `PlayerInput`, like a person: it dodges shots
 * lined up with it, returns to the base when an enemy comes near it, and
 * otherwise goes after the nearest enemy. It reacts late: it decides from the
 * field as it was `reaction` steps ago, but moves from where it is now. It has
 * no randomness, so the same world always gives the same inputs.
 */
export class Bot {
  private readonly history: Snapshot[] = [];

  constructor(
    private readonly playerIndex: number,
    private readonly reaction = BOT_REACTION_STEPS,
  ) {}

  act(world: World): PlayerInput {
    this.history.push(snapshot(world));
    if (this.history.length > this.reaction + 1) this.history.shift();
    const seen = this.history[0];
    const tank = world.tanks.find(
      (candidate): candidate is PlayerTank =>
        candidate.kind === 'player' &&
        candidate.playerIndex === this.playerIndex &&
        candidate.hp > 0,
    );
    if (!tank) return STILL;

    const move =
      this.dodge(world, tank, seen) ?? this.navigate(world, tank, seen);
    const direction = move ?? tank.facing;
    return { move, fire: this.shouldFire(world, tank, seen, direction, move) };
  }

  /** A step sideways out of the line of the nearest threat aimed at the tank. */
  private dodge(
    world: World,
    tank: PlayerTank,
    seen: Snapshot,
  ): Direction | null {
    let nearest: Threat | undefined;
    let nearestGap = Infinity;
    for (const threat of seen.threats) {
      const across = threat.horizontal ? tank.y : tank.x;
      const along = threat.horizontal ? tank.x : tank.y;
      if (
        threat.line + PROJECTILE_SIZE / 2 <= across ||
        threat.line - PROJECTILE_SIZE / 2 >= across + SIZE
      )
        continue;
      // Ahead of the threat: the tank's far edge is past it.
      const gap =
        threat.sign * (along + (threat.sign > 0 ? SIZE : 0) - threat.origin);
      if (gap < 0 || gap > DODGE_RANGE) continue;
      if (gap < nearestGap) {
        nearest = threat;
        nearestGap = gap;
      }
    }
    if (!nearest) return null;
    const [low, high]: readonly [Direction, Direction] = nearest.horizontal
      ? ['up', 'down']
      : ['left', 'right'];
    const across = nearest.horizontal ? tank.y : tank.x;
    const away = nearest.line < across + SIZE / 2 ? [high, low] : [low, high];
    return away.find((direction) => canAdvance(world, tank, direction)) ?? null;
  }

  private navigate(
    world: World,
    tank: PlayerTank,
    seen: Snapshot,
  ): Direction | null {
    const here = cellOf(tank);
    const base = world.base.cell;
    const enemies = seen.enemies.map((enemy) => ({
      enemy,
      cell: cellOf(enemy),
    }));
    const nearBase = enemies.filter(
      ({ cell }) => reach(cell, base) <= BASE_ALERT_CELLS,
    );
    const away = reach(here, base) > HOME_CELLS;

    let goal: Cell | undefined;
    if (enemies.length === 0) goal = away ? base : undefined;
    else if (nearBase.length > 0 && away) goal = base;
    else {
      // Enemies near the base come first; otherwise the nearest one to the bot.
      const pool = nearBase.length > 0 ? nearBase : enemies;
      const anchor = nearBase.length > 0 ? base : here;
      goal = pool.reduce((best, candidate) =>
        reach(candidate.cell, anchor) < reach(best.cell, anchor)
          ? candidate
          : best,
      ).cell;
    }
    if (!goal) return null;
    return (
      this.step(world, tank, here, goal) ?? this.step(world, tank, here, base)
    );
  }

  private step(
    world: World,
    tank: PlayerTank,
    here: Cell,
    goal: Cell,
  ): Direction | null {
    const clamped = {
      x: Math.min(FIELD_WIDTH - FOOTPRINT_SIZE, Math.max(0, goal.x)),
      y: Math.min(FIELD_HEIGHT - FOOTPRINT_SIZE, Math.max(0, goal.y)),
    };
    const routes = fieldFor(world, clamped).next(here);
    if (routes.includes(tank.facing)) return tank.facing;
    return routes[0] ?? null;
  }

  private shouldFire(
    world: World,
    tank: PlayerTank,
    seen: Snapshot,
    direction: Direction,
    move: Direction | null,
  ): boolean {
    const horizontal = isHorizontal(direction);
    const vector = DIRECTION_VECTORS[direction];
    const sign = horizontal ? vector.x : vector.y;
    const across = horizontal ? tank.y : tank.x;
    const along = horizontal ? tank.x : tank.y;
    const line = across + SIZE / 2;
    const half = PROJECTILE_SIZE / 2;
    // First brick or steel ahead, in the cells the shot passes over.
    const lanes = [pixelToCell(line - half), pixelToCell(line + half - 1e-6)];
    const limit = horizontal ? FIELD_WIDTH : FIELD_HEIGHT;
    let blockAt = sign > 0 ? cellToPixel(limit) : 0;
    let block: number = Terrain.empty;
    for (
      let depth = sign > 0 ? pixelToCell(along + SIZE) : pixelToCell(along - 1);
      depth >= 0 && depth < limit;
      depth += sign
    ) {
      const tile = lanes
        .map(
          (lane) =>
            world.terrain[
              horizontal
                ? lane * FIELD_WIDTH + depth
                : depth * FIELD_WIDTH + lane
            ],
        )
        .find((value) => value === Terrain.steel || value === Terrain.brick);
      if (tile === undefined) continue;
      block = tile;
      blockAt = sign > 0 ? cellToPixel(depth) : cellToPixel(depth + 1);
      break;
    }
    for (const enemy of seen.enemies) {
      const enemyAcross = horizontal ? enemy.y : enemy.x;
      const enemyAlong = horizontal ? enemy.x : enemy.y;
      if (enemyAcross >= line + half || enemyAcross + SIZE <= line - half)
        continue;
      const ahead =
        sign > 0
          ? enemyAlong > along && enemyAlong < blockAt
          : enemyAlong < along && enemyAlong + SIZE > blockAt;
      if (ahead) return true;
    }
    if (block !== Terrain.brick || (move !== null && move !== direction))
      return false;
    const gap = sign > 0 ? blockAt - (along + SIZE) : along - blockAt;
    return gap <= BRICK_RANGE_CELLS * CELL_SIZE;
  }
}

/** What a bot achieved on one level. */
export interface BotResult {
  status: 'won' | 'lost' | 'timeout';
  steps: number;
  baseHp: number;
  /** Why a lost or timed-out level ended. */
  cause: 'won' | 'base' | 'lives' | 'timeout';
  /** The world at the end, for hashing and inspection. */
  world: World;
}

export interface BotPlay {
  level: Level;
  seed: number;
  /** One entry per player: the upgrades that player starts with. */
  upgrades: readonly (readonly UpgradeId[])[];
  reserve?: number;
  /** Stop after this many steps and report a timeout. */
  maxSteps?: number;
}

/** Plays a whole level with one bot per player. */
export function playLevel({
  level,
  seed,
  upgrades,
  reserve = initialReserve(upgrades.length),
  maxSteps = 10 * 60 * STEPS_PER_SECOND,
}: BotPlay): BotResult {
  const world = createWorld({
    level,
    players: upgrades.map((owned) => ({ upgrades: [...owned] })),
    seed,
    reserve,
  });
  const bots = upgrades.map((_, index) => new Bot(index));
  while (world.status === 'playing' && world.stepCount < maxSteps) {
    step(
      world,
      bots.map((bot) => bot.act(world)),
    );
  }
  const cause =
    world.status === 'won'
      ? 'won'
      : world.status === 'lost'
        ? world.base.hp <= 0
          ? 'base'
          : 'lives'
        : 'timeout';
  return {
    status: world.status === 'playing' ? 'timeout' : world.status,
    steps: world.stepCount,
    baseHp: world.base.hp,
    cause,
    world,
  };
}
