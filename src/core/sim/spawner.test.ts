import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aWorld, run } from '../../../tests/support/world-builder';
import { cellToPixel } from '../geometry';
import { step } from './step';
import type { World } from './world';

const enemies = (world: World) =>
  world.tanks.filter((tank) => tank.kind !== 'player');

// Keep combat across the field from ending the level or causing player spawns
// while the test counts enemy arrivals.
const dividedField = aLevel().terrain.map(
  (row) => row.slice(0, 12) + 'S' + row.slice(13),
);

it('spawns in roster order cycling spawn points', () => {
  const level = aLevel({
    enemySpawns: [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
    ],
    roster: ['hunter', 'raider', 'sniper'],
    maxAlive: 3,
  });
  const world = aWorld({ level });
  const ids = new Set(world.tanks.map((tank) => tank.id));
  for (const [index, kind] of level.roster.entries()) {
    run(world, [], level.spawnIntervalSteps - 1);
    expect(world.rosterLeft).toBe(level.roster.length - index);
    const events = step(world, []);
    const tank = enemies(world)[index];
    const x = cellToPixel(level.enemySpawns[index % 2].x);
    expect(tank).toMatchObject({
      kind,
      x,
      y: 0,
      prevX: x,
      prevY: 0,
      facing: 'down',
      command: { move: null, fire: false },
    });
    expect(ids.has(tank.id)).toBe(false);
    ids.add(tank.id);
    expect(events).toContainEqual({
      type: 'tankSpawned',
      tankId: tank.id,
      x,
      y: 0,
    });
    // Free the original point for the third entry.
    tank.x = x + cellToPixel(8);
  }
  expect(world.rosterLeft).toBe(0);
  expect(world.status).toBe('playing');
});

it.each([1, 2])(
  'never exceeds maxAlive with %i configured players',
  (count) => {
    const level = aLevel({
      terrain: dividedField,
      enemySpawns: [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 8, y: 0 },
      ],
      roster: ['raider', 'hunter', 'sniper'],
      maxAlive: 1,
    });
    const world = aWorld({
      level,
      players: Array.from({ length: count }, () => ({ upgrades: [] })),
      reserve: 0,
    });
    if (count === 2) world.tanks[1].hp = 0;
    for (let tick = 0; tick < level.spawnIntervalSteps * 4; tick++) {
      step(world, []);
      expect(enemies(world).length).toBeLessThanOrEqual(count);
    }
    expect(enemies(world)).toHaveLength(count);
    expect(world.rosterLeft).toBe(3 - count);
    enemies(world)[0].hp = 0;
    run(world, [], level.spawnIntervalSteps);
    expect(enemies(world)).toHaveLength(count);
    expect(world.rosterLeft).toBe(2 - count);
  },
);

it('waits while the spawn point is occupied', () => {
  const level = aLevel({
    enemySpawns: [
      { x: 0, y: 0 },
      { x: 4, y: 0 },
    ],
    roster: ['sniper', 'hunter'],
    maxAlive: 2,
  });
  const world = aWorld({ level });
  const player = world.tanks[0];
  // The player enters during the warning and overlaps by only a fraction of a pixel.
  run(world, [], level.spawnIntervalSteps - 30);
  player.x = 63.5;
  player.y = 0;
  run(world, [], level.spawnIntervalSteps * 2);
  expect(enemies(world)).toHaveLength(0);
  expect(world.rosterLeft).toBe(2);
  player.x = 64;
  expect(step(world, [])).toContainEqual(
    expect.objectContaining({ type: 'tankSpawned', x: 0, y: 0 }),
  );
  expect(enemies(world).map((tank) => tank.kind)).toEqual(['sniper']);
  run(world, [], level.spawnIntervalSteps - 1);
  expect(enemies(world)).toHaveLength(1);
  step(world, []);
  expect(enemies(world).map((tank) => tank.kind)).toEqual(['sniper', 'hunter']);
});

it.each([30, 150])(
  'announces each spawn one second before at interval %i',
  (interval) => {
    const level = aLevel({
      terrain: dividedField,
      enemySpawns: [
        { x: 0, y: 0 },
        { x: 4, y: 0 },
        { x: 8, y: 0 },
      ],
      roster: ['raider', 'hunter', 'sniper'],
      maxAlive: 3,
      spawnIntervalSteps: interval,
    });
    const world = aWorld({ level });
    const announcements: number[][] = [];
    const spawns: number[][] = [];
    const firstSpawn = Math.max(61, interval);
    for (let tick = 1; tick <= firstSpawn + interval * 3; tick++) {
      for (const event of step(world, [])) {
        if (event.type === 'spawnAnnounced')
          announcements.push([tick, event.x, event.y]);
        if (event.type === 'tankSpawned') spawns.push([tick, event.x, event.y]);
      }
    }
    expect(spawns).toEqual(
      level.enemySpawns.map(({ x, y }, index) => [
        firstSpawn + index * interval,
        cellToPixel(x),
        cellToPixel(y),
      ]),
    );
    expect(announcements).toEqual(
      spawns.map(([tick, x, y]) => [tick - 60, x, y]),
    );
  },
);
