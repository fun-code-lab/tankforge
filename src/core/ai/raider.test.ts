import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aWorld, run } from '../../../tests/support/world-builder';
import { cellToPixel } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../level/types';
import { createEnemy } from '../sim/spawner';
import { step } from '../sim/step';
import { Terrain } from '../sim/world';

function encounter() {
  const world = aWorld({ level: aLevel({ base: { x: 14, y: 8 } }) });
  const enemy = createEnemy(world, { x: 8, y: 8 }, 'raider');
  world.tanks.push(enemy);
  enemy.facing = 'right';
  return { world, enemy };
}

it('shoots the brick that blocks its route', () => {
  const { world, enemy } = encounter();
  for (let y = 0; y < FIELD_HEIGHT; y++)
    world.terrain[y * FIELD_WIDTH + 10] = Terrain.steel;
  for (const y of [8, 9]) world.terrain[y * FIELD_WIDTH + 10] = Terrain.brick;
  const events = step(world, []);
  expect(events).toContainEqual(
    expect.objectContaining({ type: 'tankFired', tankId: enemy.id }),
  );
  expect(events.filter((e) => e.type === 'cellDestroyed')).toHaveLength(2);
  run(world, [], 25);
  expect(enemy.x).toBeGreaterThan(cellToPixel(8));
});

it('shoots the base when facing it', () => {
  const { world, enemy } = encounter();
  world.terrain[8 * FIELD_WIDTH + 12] = Terrain.water;
  step(world, []);
  expect(world.projectiles).toMatchObject([
    { direction: 'right', ownerId: enemy.id },
  ]);
  run(world, [], 25);
  expect(world.base.hp).toBe(2);
});

it('does not shoot steel', () => {
  const { world, enemy } = encounter();
  for (let y = 0; y < FIELD_HEIGHT; y++)
    world.terrain[y * FIELD_WIDTH + 11] = Terrain.steel;
  // The other side of the muzzle can see a brick in the same strip.
  world.terrain[8 * FIELD_WIDTH + 11] = Terrain.brick;
  run(world, [], 10);
  expect(enemy.cooldownLeft).toBe(0);
  expect(world.nextProjectileId).toBe(1);
});

it('fires at the visible player before a wall and ignores a brick beyond a turn', () => {
  const { world, enemy } = encounter();
  world.terrain[8 * FIELD_WIDTH + 13] = Terrain.brick;
  const player = world.tanks[0];
  player.x = cellToPixel(11);
  player.y = enemy.y;
  world.terrain[7 * FIELD_WIDTH + 8] = Terrain.water;
  world.terrain[10 * FIELD_WIDTH + 8] = Terrain.water;
  step(world, []);
  expect(enemy.command).toEqual({ move: 'right', fire: true });
  run(world, [], 6);
  expect(player.hp).toBe(0);
  expect(enemy.command.fire).toBe(false);
});

it('gets out of a head-on block with another enemy', () => {
  const { world, enemy } = encounter();
  const other = createEnemy(world, { x: 10, y: 8 }, 'raider');
  world.tanks.push(other);
  enemy.x += 8;
  other.x += 8;
  for (const tank of [enemy, other]) {
    tank.prevX = tank.x;
    tank.command.move = tank === enemy ? 'right' : 'left';
    tank.facing = tank.command.move;
  }
  // Both tanks arrived at contact last step. Thirty failed moves trigger escape.
  enemy.prevX--;
  other.prevX++;
  const positions = [enemy.x, other.x];
  run(world, [], 30);
  expect([enemy.x, other.x]).toEqual(positions);
  expect([enemy.y, other.y]).toEqual([256, 256]);
  step(world, []);
  for (const tank of [enemy, other]) {
    expect(tank.memory?.escapeUntil).toBeGreaterThanOrEqual(61);
    expect(tank.memory?.escapeUntil).toBeLessThanOrEqual(91);
  }
  run(world, [], 20);
  expect([enemy.x, enemy.y]).not.toEqual([positions[0], 256]);
  expect([other.x, other.y]).not.toEqual([positions[1], 256]);
});
