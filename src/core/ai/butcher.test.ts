import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aProjectile, aWorld, run } from '../../../tests/support/world-builder';
import { BUTCHER_WINDUP_STEPS, TANK_STATS } from '../balance';
import { cellToPixel } from '../geometry';
import { FIELD_WIDTH } from '../level/types';
import { createEnemy } from '../sim/spawner';
import { step } from '../sim/step';
import { Terrain } from '../sim/world';
import type { PlayerTank, World } from '../sim/world';

function encounter(playerAt = { x: 20, y: 8 }) {
  const world = aWorld({ level: aLevel({ base: { x: 30, y: 16 } }) });
  world.rosterLeft = 0;
  const player = world.tanks[0] as PlayerTank;
  player.x = cellToPixel(playerAt.x);
  player.y = cellToPixel(playerAt.y);
  const enemy = createEnemy(world, { x: 6, y: 8 }, 'butcher');
  world.tanks.push(enemy);
  return { world, player, enemy };
}

function fill(world: World, column: number, tile: number) {
  for (const y of [8, 9]) world.terrain[y * FIELD_WIDTH + column] = tile;
}

it('takes four hits', () => {
  const { world, enemy } = encounter({ x: 30, y: 2 });
  for (let hit = 0; hit < TANK_STATS.butcher.hp; hit++) {
    expect(enemy.hp).toBeGreaterThan(0);
    world.projectiles.push(
      aProjectile(90 + hit, enemy.x + 70, enemy.y + 32, 'left', 'player'),
    );
    step(world, []);
    run(world, [], 2);
  }
  expect(enemy.hp).toBe(0);
});

it('warns, then charges through brick and runs a player over', () => {
  const { world, player, enemy } = encounter();
  fill(world, 12, Terrain.brick);
  step(world, []);
  const start = enemy.x;
  expect(enemy.memory?.charge?.direction).toBe('right');
  run(world, [], BUTCHER_WINDUP_STEPS - 1);
  expect(enemy.x).toBe(start);
  run(world, [], 120);
  expect(player.hp).toBe(0);
  expect(world.terrain[8 * FIELD_WIDTH + 12]).toBe(Terrain.empty);
});

it('is stunned when the player steps aside and it hits steel', () => {
  const { world, player, enemy } = encounter();
  fill(world, 26, Terrain.steel);
  step(world, []);
  player.y = cellToPixel(2);
  run(world, [], 180);
  expect(enemy.x).toBe(cellToPixel(24));
  expect(enemy.memory?.stunnedUntil).toBeDefined();
  expect(enemy.speed).toBe(TANK_STATS.butcher.speed);
});

it('does not charge across water', () => {
  const { world, enemy } = encounter();
  fill(world, 12, Terrain.water);
  step(world, []);
  expect(enemy.memory?.charge).toBeUndefined();
});

it('walks to the base straight through brick', () => {
  const { world, player } = encounter({ x: 0, y: 0 });
  player.invulnerabilityLeft = 100000;
  for (let y = 0; y < 20; y++)
    world.terrain[y * FIELD_WIDTH + 14] = Terrain.brick;
  world.tanks.splice(0, 1);
  run(world, [], 1500);
  expect(world.base.hp).toBe(0);
});

it('has one butcher alive at a time', () => {
  const world = aWorld({
    level: aLevel({
      roster: ['butcher', 'butcher'],
      maxAlive: 4,
      spawnIntervalSteps: 30,
      enemySpawns: [
        { x: 0, y: 0 },
        { x: 0, y: 18 },
      ],
    }),
  });
  (world.tanks[0] as PlayerTank).invulnerabilityLeft = 100000;
  run(world, [], 150);
  expect(world.tanks.filter((tank) => tank.kind === 'butcher')).toHaveLength(1);
  expect(world.rosterLeft).toBe(1);
});
