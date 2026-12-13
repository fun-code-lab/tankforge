import { expect, it } from 'vitest';
import {
  aProjectile,
  aWorld,
  anEnemy,
  run,
} from '../../../tests/support/world-builder';
import { TANK_STATS } from '../balance';
import { CELL_SIZE } from '../geometry';
import type { Direction } from '../geometry';
import { FIELD_WIDTH } from '../level/types';
import { step } from './step';
import { Terrain } from './world';

const fire = [{ move: null, fire: true }];
const cell = (x: number, y: number) => y * FIELD_WIDTH + x;
function atWall(offset = 0) {
  const world = aWorld();
  const tank = world.tanks[0];
  tank.x = 2 * CELL_SIZE;
  tank.y = 4 * CELL_SIZE + offset;
  tank.facing = 'right';
  return { world, tank };
}

it('respects cooldown and live volley limit', () => {
  const { world, tank } = atWall();
  const fired: number[] = [];
  for (let tick = 1; tick <= 150; tick++) {
    if (step(world, fire).some((event) => event.type === 'tankFired'))
      fired.push(tick);
    expect(world.projectiles.length).toBeLessThanOrEqual(2);
  }
  // Both volleys are in flight when the third cooldown expires. Holding
  // fire starts a fresh volley the tick after the first reaches the border.
  expect(fired.slice(0, 2)).toEqual([1, 25]);
  expect(fired).toHaveLength(3);
  expect(fired[2]).toBe(129);
  expect(tank.cooldown).toBe(24);
});

it('destroys a strip of two brick cells', () => {
  const { world } = atWall();
  for (let row = 3; row <= 6; row++) {
    world.terrain[cell(4, row)] = world.terrain[cell(5, row)] = Terrain.brick;
  }
  const events = step(world, fire);
  expect(events.filter((e) => e.type === 'cellDestroyed')).toEqual([
    { type: 'cellDestroyed', x: 128, y: 128 },
    { type: 'cellDestroyed', x: 128, y: 160 },
  ]);
  expect([3, 4, 5, 6].map((y) => world.terrain[cell(4, y)])).toEqual([
    1, 0, 0, 1,
  ]);
  expect([3, 4, 5, 6].map((y) => world.terrain[cell(5, y)])).toEqual([
    1, 1, 1, 1,
  ]);
  expect(world.projectiles).toHaveLength(0);
});

it('destroys the brick beside steel in the same strip', () => {
  // In both orientations the projectile itself initially touches only one material.
  for (const [upper, lower] of [
    [Terrain.brick, Terrain.steel],
    [Terrain.steel, Terrain.brick],
  ]) {
    const { world } = atWall(-6);
    world.terrain[cell(4, 4)] = upper;
    world.terrain[cell(4, 5)] = lower;
    const events = step(world, fire);
    expect(events).toContainEqual(
      expect.objectContaining({ type: 'projectileHit', target: 'steel' }),
    );
    expect([world.terrain[cell(4, 4)], world.terrain[cell(4, 5)]]).toEqual(
      [upper, lower].map((t) => (t === Terrain.steel ? t : Terrain.empty)),
    );
    expect(world.projectiles).toHaveLength(0);
  }
});

it('ignores bricks overlapping the strip by less than 8 px', () => {
  for (const offset of [1 / 16, 7, 8 - 1 / 16, 8]) {
    const { world } = atWall(offset);
    for (const row of [4, 5, 6]) world.terrain[cell(4, row)] = Terrain.brick;
    step(world, fire);
    expect([4, 5, 6].map((y) => world.terrain[cell(4, y)])).toEqual([
      0,
      0,
      offset < 8 ? Terrain.brick : Terrain.empty,
    ]);
  }
});

it('flies over water and forest', () => {
  const { world } = atWall();
  for (const y of [4, 5]) {
    world.terrain[cell(4, y)] = Terrain.water;
    world.terrain[cell(5, y)] = Terrain.forest;
  }
  step(world, fire);
  run(world, [], 9);
  expect(world.projectiles[0]).toMatchObject({ x: 204, y: 156 });
  expect(world.terrain[cell(4, 5)]).toBe(Terrain.water);
  expect(world.terrain[cell(5, 5)]).toBe(Terrain.forest);
});

it('cancels opposing projectiles at any relative offset', () => {
  for (let distance = 1; distance <= 40; distance++) {
    const world = aWorld();
    world.projectiles = [
      aProjectile(2, 128 + distance, 100, 'left', 'enemy'),
      aProjectile(1, 128, 100, 'right', 'player'),
    ];
    const hits = [...step(world, []), ...step(world, [])];
    expect(
      hits.map((e) => e.type === 'projectileHit' && [e.projectileId, e.target]),
    ).toEqual([
      [1, 'projectile'],
      [2, 'projectile'],
    ]);
    expect(world.projectiles).toHaveLength(0);
  }
});

it('resolves a crossing at its shared time, including a grazing corner', () => {
  for (const offset of [0, 1 / 16]) {
    const world = aWorld();
    // At 1/8 tick A's leading edge reaches B just as B's bottom leaves A.
    world.projectiles = [
      aProjectile(1, 100, 100, 'right', 'player'),
      aProjectile(2, 109 + offset, 93.5, 'up', 'enemy'),
    ];
    step(world, []);
    expect(world.projectiles.length).toBe(offset === 0 ? 0 : 2);
  }
});

it('cancels simultaneous muzzle shots before damaging the touching tanks', () => {
  const { world, tank } = atWall();
  const enemy = anEnemy(2, tank.x + 64, tank.y);
  enemy.facing = 'left';
  enemy.command = { move: null, fire: true };
  world.tanks.push(enemy);
  const events = step(world, fire);
  expect(
    events.filter((e) => e.type === 'projectileHit').map((e) => e.target),
  ).toEqual(['projectile', 'projectile']);
  expect([tank.hp, enemy.hp]).toEqual([1, 1]);
  expect(world.projectiles).toHaveLength(0);
});

it('hits a tank touching the muzzle', () => {
  for (const direction of ['left', 'right', 'up', 'down'] as const) {
    const world = aWorld();
    const tank = world.tanks[0];
    tank.x = tank.y = 128;
    tank.facing = direction;
    const enemy = anEnemy(
      2,
      tank.x + (direction === 'right' ? 64 : direction === 'left' ? -64 : 0),
      tank.y + (direction === 'down' ? 64 : direction === 'up' ? -64 : 0),
    );
    world.tanks.push(enemy);
    const events = step(world, fire);
    expect(enemy.hp).toBe(0);
    expect(events).toContainEqual({
      type: 'tankDestroyed',
      tankId: 2,
      ownerId: 1,
      x: enemy.x,
      y: enemy.y,
    });
    expect(world.projectiles).toHaveLength(0);
  }
});

it('stops the fastest projectile at a one-cell wall at every offset', () => {
  const directions: Direction[] = ['left', 'right', 'up', 'down'];
  for (const direction of directions) {
    const horizontal = direction === 'left' || direction === 'right';
    const positive = direction === 'right' || direction === 'down';
    const world = aWorld();
    world.terrain[cell(8, 8)] = Terrain.steel;
    // Vary the distance to the wall across an entire cell in 1/16 px increments.
    for (let offset = 0; offset < CELL_SIZE; offset += 1 / 16) {
      const start = positive ? 256 - 8 - offset : 288 + offset;
      const shot = aProjectile(
        1,
        horizontal ? start : 264,
        horizontal ? 264 : start,
        direction,
        'enemy',
      );
      expect(shot.speed).toBe(12);
      world.projectiles = [shot];
      const ticks = Math.max(
        1,
        Math.ceil(offset / TANK_STATS.sniper.projectileSpeed),
      );
      const events = Array.from({ length: ticks }, () =>
        step(world, []),
      ).flat();
      expect(events).toContainEqual(
        expect.objectContaining({ type: 'projectileHit', target: 'steel' }),
      );
      expect(world.projectiles).toHaveLength(0);
    }
  }
});

it('lets a tank drive through the gap opened by its own shots', () => {
  const { world, tank } = atWall();
  for (let row = 0; row < 20; row++)
    world.terrain[cell(4, row)] = Terrain.brick;
  step(world, [{ move: 'right', fire: true }]);
  expect(tank.x).toBe(64);
  run(world, [{ move: 'right', fire: false }], 40);
  expect(tank.x).toBe(164);
  expect([3, 4, 5, 6].map((y) => world.terrain[cell(4, y)])).toEqual([
    1, 0, 0, 1,
  ]);
});
