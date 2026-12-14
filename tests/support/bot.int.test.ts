import { describe, expect, it } from 'vitest';
import { hashWorld } from '../../src/core/sim/hash';
import { step } from '../../src/core/sim/step';
import { Bot, BOT_REACTION_STEPS, playLevel } from './bot';
import { aLevel, prototypeLevel } from './level-builder';
import { aProjectile, aWorld } from './world-builder';
import type { Level } from '../../src/core/level/types';

const easy: Level = {
  ...(prototypeLevel as Level),
  name: 'Easy',
  roster: ['raider', 'raider', 'raider'],
};

describe('bot', () => {
  it('wins an easy level', () => {
    let wins = 0;
    for (let seed = 0; seed < 10; seed++) {
      if (playLevel({ level: easy, seed, upgrades: [[]] }).status === 'won')
        wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(8);
  });

  it('is deterministic', () => {
    for (const players of [1, 2]) {
      const play = () =>
        playLevel({
          level: easy,
          seed: 7,
          upgrades: Array.from({ length: players }, () => ['armor' as const]),
        });
      const first = play();
      const second = play();
      expect(second.steps).toBe(first.steps);
      expect(second.status).toBe(first.status);
      expect(hashWorld(second.world)).toBe(hashWorld(first.world));
    }
  });

  it('dodges a shot lined up with it, but only after reacting', () => {
    const world = aWorld({ level: aLevel() });
    const bot = new Bot(0);
    const tick = () => step(world, [bot.act(world)]);
    for (let quiet = 0; quiet < 5; quiet++) tick();
    // A shot flying right along the tank's row, 300 px to its left.
    const { x, y } = world.tanks[0];
    world.projectiles.push(aProjectile(50, x - 300, y + 28, 'right', 'enemy'));
    const moves: (string | null)[] = [];
    for (let after = 0; after <= BOT_REACTION_STEPS; after++) {
      moves.push(bot.act(world).move);
      step(world, [{ move: null, fire: false }]);
    }
    // Blind to the shot for the reaction time, then it steps out of the row.
    expect(moves.slice(0, BOT_REACTION_STEPS)).toEqual(
      Array.from({ length: BOT_REACTION_STEPS }, () => null),
    );
    expect(moves[BOT_REACTION_STEPS]).toMatch(/^(up|down)$/);
  });

  it('does nothing without a tank', () => {
    const world = aWorld();
    world.tanks.length = 0;
    expect(new Bot(0).act(world)).toEqual({ move: null, fire: false });
  });

  it('only changes the world through its inputs', () => {
    const world = aWorld({ level: easy });
    const bot = new Bot(0);
    const before = hashWorld(world);
    bot.act(world);
    expect(hashWorld(world)).toBe(before);
    step(world, [bot.act(world)]);
  });
});
