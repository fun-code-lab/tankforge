import { expect, it } from 'vitest';
import { prototypeLevel } from '../../../tests/support/level-builder';
import { aWorld } from '../../../tests/support/world-builder';
import { STEPS_PER_SECOND } from '../fixed-step';
import { pixelToCell } from '../geometry';
import { FIELD_WIDTH } from '../level/types';
import { validateLevel } from '../level/validate';
import { hashWorld } from '../sim/hash';
import { createEnemy } from '../sim/spawner';
import { step } from '../sim/step';
import { fieldFor } from './navigation';

function prototype(seed: number) {
  const parsed = validateLevel(prototypeLevel);
  if (!parsed.ok) throw new Error('Invalid prototype');
  return aWorld({ seed, level: parsed.level });
}

it('destroys an undefended base in under 90 seconds', () => {
  for (let seed = 0; seed < 10; seed++) {
    const world = prototype(seed);
    const visits = new Map<number, { cell: number; since: number }>();
    while (
      world.status === 'playing' &&
      world.stepCount < 90 * STEPS_PER_SECOND
    ) {
      step(world, []);
      for (const tank of world.tanks) {
        if (tank.kind !== 'raider') continue;
        const x = pixelToCell(tank.x);
        const y = pixelToCell(tank.y);
        const cell = y * FIELD_WIDTH + x;
        const visit = visits.get(tank.id);
        if (!visit || visit.cell !== cell)
          visits.set(tank.id, { cell, since: world.stepCount });
        else if (world.stepCount - visit.since > 5 * STEPS_PER_SECOND) {
          expect(
            fieldFor(world, world.base.cell).distance({ x, y }),
            JSON.stringify({ seed, cell, id: tank.id }),
          ).toBe(Infinity);
        }
      }
    }
    expect(world.status).toBe('lost');
    expect(world.base.hp, String(seed)).toBe(0);
    expect(world.stepCount).toBeLessThan(90 * STEPS_PER_SECOND);
  }
});

it('produces the same decisions with a warm or empty field cache', () => {
  const warm = prototype(137);
  const cold = prototype(137);
  while (warm.status === 'playing' && warm.stepCount < 5400) {
    cold.navigationFields.clear();
    expect(step(cold, [])).toEqual(step(warm, []));
    expect(hashWorld(cold)).toBe(hashWorld(warm));
  }
  expect(warm.base.hp).toBe(0);
});

it('runs 3600 active steps with eight raiders in under three seconds', () => {
  const world = aWorld();
  world.rosterLeft = 0;
  // Keep the level running through sustained fire.
  world.base.hp = 10000;
  world.tanks[0].invulnerabilityLeft = 3601;
  for (let i = 0; i < 8; i++) {
    world.tanks.push(createEnemy(world, { x: 2 * i, y: 1 }, 'raider'));
  }
  const start = process.hrtime.bigint();
  for (let tick = 0; tick < 3600; tick++) step(world, []);
  const elapsed = Number(process.hrtime.bigint() - start) / 1e9;
  expect(elapsed).toBeLessThan(3);
  expect(world.stepCount).toBe(3600);
  expect(world.tanks.filter((tank) => tank.kind === 'raider')).toHaveLength(8);
  expect(world.base.hp).toBeLessThan(10000);
});
