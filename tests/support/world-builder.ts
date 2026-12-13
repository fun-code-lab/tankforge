import { PROJECTILE_SIZE, TANK_STATS } from '../../src/core/balance';
import { step } from '../../src/core/sim/step';
import { createWorld } from '../../src/core/sim/world';
import type {
  EnemyTank,
  PlayerInput,
  Projectile,
  World,
  WorldConfig,
} from '../../src/core/sim/world';
import { aLevel } from './level-builder';

export function aProjectile(
  id: number,
  x: number,
  y: number,
  direction: Projectile['direction'],
  team: Projectile['team'],
): Projectile {
  const horizontal = direction === 'left' || direction === 'right';
  return {
    id,
    x,
    y,
    direction,
    team,
    ownerId: team === 'player' ? 1 : 2,
    speed:
      team === 'player'
        ? TANK_STATS.player.projectileSpeed
        : TANK_STATS.sniper.projectileSpeed,
    volleyLine: (horizontal ? y : x) + PROJECTILE_SIZE / 2,
  };
}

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
    cooldownLeft: 0,
    invulnerabilityLeft: 0,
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
