import { validateLevel } from '../core/level/validate';
import type { PlayerInput } from '../core/sim/world';
import type { FieldHandle, Rgba } from '../render/field-scene';
import type { App, AppSnapshot } from './app';

interface TankForgeHook {
  ready: true;
  /**
   * Starts a level and draws it. The simulation advances only through
   * `advance`, so a test controls time exactly. Menus still react to keys.
   */
  start(options: { level: unknown; seed: number; players?: 1 | 2 }): void;
  /** Runs simulation steps with the same inputs on each, then draws the result. */
  advance(steps: number, inputs?: readonly PlayerInput[]): void;
  /** Screen, session state and the main numbers of the current world. */
  state(): AppSnapshot;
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
    start: ({ level, seed, players }) => {
      const result = validateLevel(level);
      if (!result.ok) throw new Error('Invalid level');
      app.start({ level: result.level, seed, players, realTime: false });
    },
    advance: (steps, inputs) => {
      app.advance(steps, inputs);
    },
    state: () => app.snapshot(),
    objectCount: () => field.objectCount(),
    pixel: (x, y) => field.readPixel(x, y),
  };
}
