import { TANK_STATS } from '../../src/core/balance';
import { step } from '../../src/core/sim/step';
import { createWorld } from '../../src/core/sim/world';
import type {
  EnemyTank,
  PlayerInput,
  World,
  WorldConfig,
} from '../../src/core/sim/world';
import { aLevel } from './level-builder';

export function aWorld(overrides: Partial<WorldConfig> = {}): World {
  return createWorld({
    level: aLevel(),
    players: [{ upgrades: [] }],
    seed: 1,
    reserve: 2,
    ...overrides,
  });
}

export function anEnemy(
  id: number,
  x: number,
  y: number,
  kind: EnemyTank['kind'] = 'raider',
): EnemyTank {
  return {
    id,
    kind,
    x,
    y,
    prevX: x,
    prevY: y,
    facing: 'down',
    ...TANK_STATS[kind],
    command: { move: null, fire: false },
  };
}

export function run(
  world: World,
  inputs: readonly PlayerInput[],
  steps: number,
): World {
  for (let tick = 0; tick < steps; tick++) step(world, inputs);
  return world;
}
