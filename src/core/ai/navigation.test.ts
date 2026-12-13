import { expect, it } from 'vitest';
import { aWorld, run } from '../../../tests/support/world-builder';
import { cellToPixel } from '../geometry';
import { FIELD_WIDTH } from '../level/types';
import { hashWorld } from '../sim/hash';
import { step } from '../sim/step';
import { Terrain } from '../sim/world';
import { fieldFor } from './navigation';

const start = { x: 8, y: 8 };
const goal = { x: 14, y: 8 };
function crossing(longDetour: boolean) {
  const world = aWorld();
  for (let y = 0; y < 18; y++) {
    if (y === 8 || y === 9) world.terrain[y * FIELD_WIDTH + 10] = Terrain.brick;
    else if (longDetour) world.terrain[y * FIELD_WIDTH + 10] = Terrain.steel;
  }
  return world;
}

it('prefers a short detour over breaking bricks', () => {
  const field = fieldFor(crossing(false), goal);
  expect(field.distance(start)).toBe(10);
  expect(field.next(start)).toEqual(['up', 'down']);
});

it('breaks bricks when the detour is long', () => {
  const world = crossing(true);
  const field = fieldFor(world, goal);
  expect(field.distance(start)).toBe(6 + 2 * 6);
  expect(field.next(start)).toEqual(['right']);
  expect(fieldFor(world, { ...goal })).toBe(field);
  expect(fieldFor(world, start).distance(goal)).toBe(18);
});

it('reports unreachable positions', () => {
  const world = crossing(true);
  // A single-cell opening between water and steel cannot fit a tank.
  for (const y of [8, 18, 19])
    world.terrain[y * FIELD_WIDTH + 10] = Terrain.water;
  const field = fieldFor(world, goal);
  for (const cell of [
    start,
    { x: 10, y: 18 },
    { x: -1, y: 0 },
    { x: 35, y: 19 },
  ]) {
    expect(field.distance(cell)).toBe(Infinity);
    expect(field.next(cell)).toEqual([]);
  }
});

it('updates after a brick is destroyed', () => {
  const world = crossing(true);
  const player = world.tanks[0];
  player.x = cellToPixel(start.x);
  player.y = cellToPixel(start.y);
  player.facing = 'right';
  const before = fieldFor(world, goal);
  expect(
    step(world, [{ move: null, fire: true }]).filter(
      (e) => e.type === 'cellDestroyed',
    ),
  ).toHaveLength(2);
  run(world, [], 13);
  expect(fieldFor(world, goal)).toBe(before);
  const hash = hashWorld(world);
  world.navigationFields.clear();
  expect(fieldFor(world, goal).distance(start)).toBe(18);
  expect(hashWorld(world)).toBe(hash);
  step(world, []);
  expect(fieldFor(world, goal).distance(start)).toBe(6);
});
