import { expect, it } from 'vitest';
import { prototypeLevel } from '../../../tests/support/level-builder';
import { aWorld } from '../../../tests/support/world-builder';
import { STEPS_PER_SECOND } from '../fixed-step';
import { validateLevel } from '../level/validate';
import { step } from '../sim/step';

it('reaches a still player on every seed', () => {
  const parsed = validateLevel({
    ...prototypeLevel,
    roster: ['hunter'],
    maxAlive: 1,
  });
  if (!parsed.ok) throw new Error('Invalid level');
  for (let seed = 0; seed < 10; seed++) {
    const world = aWorld({ seed, level: parsed.level, reserve: 0 });
    let killedAt = -1;
    while (
      world.status === 'playing' &&
      world.stepCount < 30 * STEPS_PER_SECOND
    ) {
      for (const event of step(world, [{ move: null, fire: false }])) {
        const hunter = world.tanks.find((tank) => tank.kind === 'hunter');
        if (
          event.type === 'tankDestroyed' &&
          event.tankId === 1 &&
          event.ownerId === hunter?.id
        )
          killedAt = world.stepCount;
      }
    }
    expect(killedAt, `seed ${String(seed)}`).toBeGreaterThan(0);
    expect(world.base.hp, `seed ${String(seed)}`).toBe(3);
  }
});
