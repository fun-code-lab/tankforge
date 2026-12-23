import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aWorld, run } from '../../../tests/support/world-builder';
import { TANK_STATS } from '../balance';
import { cellToPixel } from '../geometry';
import { createEnemy } from '../sim/spawner';
import { step } from '../sim/step';

function encounter() {
  const world = aWorld({ level: aLevel({ base: { x: 20, y: 8 } }) });
  const enemy = createEnemy(world, { x: 2, y: 8 }, 'runner');
  world.tanks.push(enemy);
  enemy.facing = 'right';
  return { world, enemy };
}

it('outruns a player without upgrades towards the base', () => {
  const { world, enemy } = encounter();
  run(world, [], 60);
  expect(enemy.x - cellToPixel(2)).toBeGreaterThan(
    60 * TANK_STATS.player.speed,
  );
});

it('does not stop to shoot a player in front of it', () => {
  const { world } = encounter();
  const player = world.tanks[0];
  player.x = cellToPixel(10);
  player.y = cellToPixel(8);
  step(world, []);
  expect(world.nextProjectileId).toBe(1);
});

it('shoots its way free when a player blocks it', () => {
  const { world, enemy } = encounter();
  const player = world.tanks[0];
  player.x = enemy.x + cellToPixel(2);
  player.y = enemy.y;
  run(world, [], 200);
  expect(world.nextProjectileId).toBeGreaterThan(1);
});

it('shoots the base when it faces it', () => {
  const { world } = encounter();
  run(world, [], 400);
  expect(world.base.hp).toBeLessThan(3);
});
