import { validateLevel } from '../core/level/validate';
import { hashWorld } from '../core/sim/hash';
import type { UpgradeId } from '../core/upgrades/catalog';
import type { PlayerInput } from '../core/sim/world';
import type { FieldHandle, Rgba } from '../render/field-scene';
import type { App, AppSnapshot } from './app';

interface TankForgeHook {
  ready: true;
  /**
   * Starts a level and draws it. The simulation advances only through
   * `advance`, so a test controls time exactly. Menus still react to keys.
   */
  start(options: {
    level: unknown;
    seed: number;
    players?: 1 | 2;
    upgrades?: readonly (readonly UpgradeId[])[];
  }): void;
  /** Runs simulation steps with the same inputs on each, then draws the result. */
  advance(steps: number, inputs?: readonly PlayerInput[]): void;
  /** Wins the level being played at once: no enemies left, one step to notice. */
  winLevel(): void;
  /** Loses the level being played at once: the base is destroyed. */
  loseLevel(): void;
  /** Screen, session state and the main numbers of the current world. */
  state(): AppSnapshot;
  /** The determinism hash of the world (NFR-1), as `hashWorld` in Node. */
  hash(): string;
  objectCount(): number;
  pixel(x: number, y: number): Promise<Rgba>;
}

declare global {
  interface Window {
    __tankforge?: TankForgeHook;
  }
}

export function installE2eHook(app: App, field: FieldHandle): void {
  window.__tankforge = {
    ready: true,
    start: ({ level, seed, players, upgrades }) => {
      const result = validateLevel(level);
      if (!result.ok) throw new Error('Invalid level');
      app.start({
        level: result.level,
        seed,
        players,
        upgrades,
        realTime: false,
      });
    },
    advance: (steps, inputs) => {
      app.advance(steps, inputs);
    },
    winLevel: () => {
      const world = app.world;
      if (!world) throw new Error('No level started');
      world.tanks = world.tanks.filter((tank) => tank.kind === 'player');
      world.rosterLeft = 0;
      world.spawner.announced = [];
      app.advance(1);
    },
    loseLevel: () => {
      const world = app.world;
      if (!world) throw new Error('No level started');
      world.base.hp = 0;
      app.advance(1);
    },
    state: () => app.snapshot(),
    hash: () => {
      const world = app.world;
      if (!world) throw new Error('No level started');
      return hashWorld(world);
    },
    objectCount: () => field.objectCount(),
    pixel: (x, y) => field.readPixel(x, y),
  };
}
