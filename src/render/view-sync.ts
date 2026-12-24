import { ENEMY_SPAWN_WARNING_STEPS, PROJECTILE_SIZE } from '../core/balance';
import {
  CELL_SIZE,
  DIRECTION_VECTORS,
  cellToPixel,
  pixelToCell,
} from '../core/geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../core/level/types';
import { Terrain } from '../core/sim/world';
import type { Projectile, Tank, World } from '../core/sim/world';

/** Tanks move at most 2.5 px per step; a bigger jump is a teleport. */
export const MAX_INTERPOLATION_DISTANCE = 16;
export const BLINK_PERIOD_STEPS = 6;

export interface Point {
  x: number;
  y: number;
}

export interface ViewHooks<State, View> {
  create(state: State): View;
  update(view: View, state: State, isNew: boolean): void;
  destroy(view: View): void;
}

/**
 * Keeps one view per entity key: creates a view when a key appears, updates
 * it every sync and destroys it when the key is gone. It knows nothing about
 * Phaser, so the bookkeeping can be tested with plain objects.
 */
export class ViewSync<State, View> {
  private readonly views = new Map<number, View>();

  constructor(private readonly hooks: ViewHooks<State, View>) {}

  get size(): number {
    return this.views.size;
  }

  get(key: number): View | undefined {
    return this.views.get(key);
  }

  sync(entries: readonly { key: number; state: State }[]): void {
    const live = new Set<number>();
    for (const { key, state } of entries) {
      live.add(key);
      const existing = this.views.get(key);
      if (existing === undefined) {
        const view = this.hooks.create(state);
        this.views.set(key, view);
        this.hooks.update(view, state, true);
      } else {
        this.hooks.update(existing, state, false);
      }
    }
    for (const [key, view] of this.views) {
      if (live.has(key)) continue;
      this.hooks.destroy(view);
      this.views.delete(key);
    }
  }

  clear(): void {
    for (const view of this.views.values()) this.hooks.destroy(view);
    this.views.clear();
  }
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * Position to draw between the previous and the current step. A view that was
 * just created, or a jump that no movement explains (a respawn), is drawn at
 * the current position.
 */
export function interpolateTank(
  tank: Pick<Tank, 'x' | 'y' | 'prevX' | 'prevY'>,
  alpha: number,
  isNew: boolean,
): Point {
  const jump = Math.hypot(tank.x - tank.prevX, tank.y - tank.prevY);
  if (isNew || jump > MAX_INTERPOLATION_DISTANCE)
    return { x: tank.x, y: tank.y };
  const t = clamp01(alpha);
  return {
    x: tank.prevX + (tank.x - tank.prevX) * t,
    y: tank.prevY + (tank.y - tank.prevY) * t,
  };
}

/** Projectiles keep no previous position: they moved `speed` along their line. */
export function interpolateProjectile(
  projectile: Pick<Projectile, 'x' | 'y' | 'direction' | 'speed'>,
  alpha: number,
  isNew: boolean,
): Point {
  if (isNew) return { x: projectile.x, y: projectile.y };
  const behind = projectile.speed * (1 - clamp01(alpha));
  const vector = DIRECTION_VECTORS[projectile.direction];
  return {
    x: projectile.x - vector.x * behind,
    y: projectile.y - vector.y * behind,
  };
}

/** Invulnerable tanks blink; everyone else is always drawn. */
export function isTankVisible(
  stepCount: number,
  invulnerabilityLeft: number,
): boolean {
  if (invulnerabilityLeft <= 0) return true;
  return Math.floor(stepCount / (BLINK_PERIOD_STEPS / 2)) % 2 === 0;
}

export interface AnnouncedSpawn {
  /** Position in the roster; stable while the warning lasts. */
  key: number;
  x: number;
  y: number;
  stepsLeft: number;
}

/** Enemy spawns that are announced and have not appeared yet. */
export function announcedSpawns(world: World): AnnouncedSpawn[] {
  const { announced, enemySpawns, roster } = world.spawner;
  const first = roster.length - world.rosterLeft;
  return announced.map((readyAt, offset) => {
    const spawn = enemySpawns[(first + offset) % enemySpawns.length];
    return {
      key: first + offset,
      x: cellToPixel(spawn.x),
      y: cellToPixel(spawn.y),
      stepsLeft: Math.min(
        ENEMY_SPAWN_WARNING_STEPS,
        Math.max(0, readyAt - world.stepCount),
      ),
    };
  });
}

/** Opacity of the spawn marker: it pulses faster as the tank is about to arrive. */
export function spawnMarkerAlpha(stepsLeft: number): number {
  const period = stepsLeft > ENEMY_SPAWN_WARNING_STEPS / 2 ? 16 : 8;
  return Math.floor(stepsLeft / (period / 2)) % 2 === 0 ? 1 : 0.4;
}

export interface AimingLine {
  /** The tank that aims; stable while the aim lasts. */
  tankId: number;
  from: Point;
  to: Point;
  /** 0 when the aim begins, 1 on the step it fires. */
  progress: number;
  /** A butcher's announced charge rather than a sniper's shot. */
  charge?: boolean;
}

const TANK_SIZE = cellToPixel(FOOTPRINT_SIZE);

/**
 * The aiming line of every enemy that is aiming: from its muzzle along the
 * shot's path to the first brick, steel, base or border. Players are not
 * stops: the line shows where the shot will go, whoever is there.
 */
export function aimingLines(world: World): AimingLine[] {
  const lines: AimingLine[] = [];
  const base = world.base.cell;
  for (const tank of world.tanks) {
    if (tank.kind === 'player' || tank.hp <= 0) continue;
    // A charge is drawn only during its warning, and goes through brick.
    const charge = tank.memory?.charge;
    const warning =
      charge && world.stepCount < charge.goAt
        ? { ...charge, fireAt: charge.goAt }
        : undefined;
    const aim = tank.memory?.aim ?? warning;
    if (!aim) continue;
    const vector = DIRECTION_VECTORS[aim.direction];
    const horizontal = vector.x !== 0;
    const from = {
      x: tank.x + ((1 + vector.x) * TANK_SIZE) / 2,
      y: tank.y + ((1 + vector.y) * TANK_SIZE) / 2,
    };
    const along = horizontal ? from.x : from.y;
    const centre = horizontal ? from.y : from.x;
    const half = PROJECTILE_SIZE / 2;
    const limit = horizontal ? FIELD_WIDTH : FIELD_HEIGHT;
    const sign = horizontal ? vector.x : vector.y;
    let depth = sign > 0 ? pixelToCell(along) : pixelToCell(along) - 1;
    let end = sign > 0 ? cellToPixel(limit) : 0;
    for (; depth >= 0 && depth < limit; depth += sign) {
      let stop = false;
      for (
        let lane = pixelToCell(centre - half);
        lane < Math.ceil((centre + half) / CELL_SIZE);
        lane++
      ) {
        const x = horizontal ? depth : lane;
        const y = horizontal ? lane : depth;
        const tile = world.terrain[y * FIELD_WIDTH + x];
        const onBase =
          x >= base.x &&
          x < base.x + FOOTPRINT_SIZE &&
          y >= base.y &&
          y < base.y + FOOTPRINT_SIZE;
        const wall = warning ? tile === Terrain.water : tile === Terrain.brick;
        if (wall || tile === Terrain.steel || onBase) stop = true;
      }
      if (stop) {
        end = cellToPixel(sign > 0 ? depth : depth + 1);
        break;
      }
    }
    lines.push({
      tankId: tank.id,
      ...(warning && { charge: true }),
      from,
      to: horizontal ? { x: end, y: from.y } : { x: from.x, y: end },
      progress: clamp01(
        (world.stepCount - aim.since) / Math.max(1, aim.fireAt - aim.since),
      ),
    });
  }
  return lines;
}

/** Indices of the cells whose terrain differs from what is currently drawn. */
export function changedTerrainCells(
  shown: Uint8Array,
  current: Uint8Array,
): number[] {
  const changed: number[] = [];
  for (let index = 0; index < current.length; index++) {
    if (shown[index] !== current[index]) changed.push(index);
  }
  return changed;
}
