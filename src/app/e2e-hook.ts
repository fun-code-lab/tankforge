import { step } from '../core/sim/step';
import { createWorld } from '../core/sim/world';
import type { World } from '../core/sim/world';
import { validateLevel } from '../core/level/validate';
import type { FieldHandle, Rgba } from '../render/field-scene';

interface TankForgeHook {
  ready: true;
  /** Loads a level with one player and draws it. P1.S9 routes this through the session. */
  start(options: { level: unknown; seed: number }): void;
  /** Runs simulation steps with no input, then draws the result. */
  advance(steps: number): void;
  objectCount(): number;
  pixel(x: number, y: number): Promise<Rgba>;
}

declare global {
  interface Window {
    __tankforge?: TankForgeHook;
  }
}

export function installE2eHook(field: FieldHandle): void {
  let world: World | null = null;
  window.__tankforge = {
    ready: true,
    start: ({ level, seed }) => {
      const result = validateLevel(level);
      if (!result.ok) throw new Error('Invalid level');
      world = createWorld({
        level: result.level,
        players: [{ upgrades: [] }],
        seed,
        reserve: 2,
      });
      field.show(world);
    },
    advance: (steps) => {
      if (!world) throw new Error('No level started');
      for (let index = 0; index < steps; index++)
        step(world, [{ move: null, fire: false }]);
    },
    objectCount: () => field.objectCount(),
    pixel: (x, y) => field.readPixel(x, y),
  };
}
