import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aProjectile, aWorld, run } from '../../../tests/support/world-builder';
import { RIVAL_REACTION_STEPS, TANK_STATS } from '../balance';
import { cellToPixel } from '../geometry';
import { FIELD_WIDTH } from '../level/types';
import { createEnemy } from '../sim/spawner';
import { step } from '../sim/step';
import { Terrain } from '../sim/world';
import type { PlayerInput, PlayerTank } from '../sim/world';

function encounter(at = { x: 6, y: 8 }, playerAt = { x: 20, y: 8 }) {
  const world = aWorld({ level: aLevel({ base: { x: 30, y: 16 } }) });
  world.rosterLeft = 0;
  const player = world.tanks[0] as PlayerTank;
  player.x = cellToPixel(playerAt.x);
  player.y = cellToPixel(playerAt.y);
  const enemy = createEnemy(world, at, 'rival');
  world.tanks.push(enemy);
  return { world, player, enemy };
}

it('has the same starting figures as the player', () => {
  expect(TANK_STATS.rival).toEqual(TANK_STATS.player);
});

it('steps out of the way of a shot, only after noticing it', () => {
  const { world, enemy } = encounter({ x: 6, y: 8 }, { x: 30, y: 2 });
  world.projectiles.push(
    aProjectile(90, enemy.x + cellToPixel(12), enemy.y + 28, 'left', 'player'),
  );
  world.nextProjectileId = 91;
  step(world, []);
  expect(enemy.command.move === 'up' || enemy.command.move === 'down').toBe(
    false,
  );
  run(world, [], 60);
  expect(enemy.hp).toBe(1);
});

it('shoots a player it has lined up, after a moment', () => {
  const { world, enemy } = encounter();
  step(world, []);
  expect(world.projectiles).toHaveLength(0);
  run(world, [], RIVAL_REACTION_STEPS);
  expect(world.projectiles).toMatchObject([
    { ownerId: enemy.id, direction: 'right' },
  ]);
});

it('leads a player that is crossing', () => {
  // The player is two cells above the rival's row and drives down into it.
  const { world, player } = encounter({ x: 6, y: 9 }, { x: 16, y: 4 });
  const down: PlayerInput = { move: 'down', fire: false };
  run(world, [down], 60);
  expect(player.hp).toBe(0);
});

it('does not see a player hidden in forest', () => {
  const { world } = encounter();
  for (const x of [20, 21])
    for (const y of [8, 9]) world.terrain[y * FIELD_WIDTH + x] = Terrain.forest;
  run(world, [], 30);
  expect(world.projectiles).toHaveLength(0);
});

it('has at most two rivals alive: the third waits', () => {
  const world = aWorld({
    level: aLevel({
      roster: ['rival', 'rival', 'rival'],
      maxAlive: 4,
      spawnIntervalSteps: 30,
      enemySpawns: [
        { x: 0, y: 0 },
        { x: 0, y: 18 },
      ],
    }),
  });
  (world.tanks[0] as PlayerTank).invulnerabilityLeft = 100000;
  run(world, [], 200);
  expect(world.tanks.filter((tank) => tank.kind === 'rival')).toHaveLength(2);
  expect(world.rosterLeft).toBe(1);
});
