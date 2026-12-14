import { expect, test } from 'vitest';
import { UPGRADE_IDS, maxStacks } from '../src/core/upgrades/catalog';
import type { EnemyKind } from '../src/core/level/types';
import { step } from '../src/core/sim/step';
import type { PlayerInput } from '../src/core/sim/world';
import { aLevel } from './support/level-builder';
import { aWorld } from './support/world-builder';

const STEPS = 3600;
const BUDGET_MS = 3000;
/** A busy host can stall one run; the best of a few is what the code costs. */
const ATTEMPTS = 3;

const DIRECTIONS = ['left', 'down', 'right', 'up'] as const;

/** Two players with every upgrade at maximum, nine enemies at once (the cap is maxAlive + players − 1) and more coming. */
function crowdedWorld() {
  const roster: EnemyKind[] = [];
  for (let round = 0; round < 20; round++)
    roster.push('raider', 'hunter', 'sniper', 'raider', 'hunter', 'sniper');
  const everything = UPGRADE_IDS.flatMap((id) =>
    Array.from({ length: maxStacks(id) }, () => id),
  );
  const world = aWorld({
    seed: 4242,
    players: [{ upgrades: everything }, { upgrades: everything }],
    level: aLevel({
      terrain: Array.from({ length: 20 }, (_, row) =>
        row % 4 === 2 ? '..SS..BB..SS..BB'.padEnd(36, '.') : '.'.repeat(36),
      ),
      enemySpawns: [
        { x: 0, y: 0 },
        { x: 17, y: 0 },
        { x: 34, y: 0 },
      ],
      roster,
      maxAlive: 8,
      spawnIntervalSteps: 60,
    }),
  });
  // Keep the level going for the whole run: nobody wins or loses in it.
  world.base.hp = 1_000_000;
  world.reserve = 1000;
  return world;
}

function timeRun(): { ms: number; mostEnemies: number } {
  const world = crowdedWorld();
  let mostEnemies = 0;
  const start = performance.now();
  for (let tick = 0; tick < STEPS; tick++) {
    const inputs: PlayerInput[] = [
      { move: DIRECTIONS[Math.floor(tick / 45) % 4], fire: false },
      {
        move: DIRECTIONS[Math.floor(tick / 70 + 2) % 4],
        fire: tick % 600 < 30,
      },
    ];
    step(world, inputs);
    let enemies = 0;
    for (const tank of world.tanks) if (tank.kind !== 'player') enemies++;
    mostEnemies = Math.max(mostEnemies, enemies);
  }
  const ms = performance.now() - start;
  expect(world.status).toBe('playing');
  expect(world.stepCount).toBe(STEPS);
  return { ms, mostEnemies };
}

test('simulates 3600 steps with nine enemies in under three seconds', () => {
  let best = Infinity;
  for (let attempt = 0; attempt < ATTEMPTS && best >= BUDGET_MS; attempt++) {
    const { ms, mostEnemies } = timeRun();
    expect(mostEnemies).toBeGreaterThanOrEqual(9);
    best = Math.min(best, ms);
  }
  expect(best).toBeLessThan(BUDGET_MS);
});
