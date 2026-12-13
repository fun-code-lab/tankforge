import { expect, it } from 'vitest';
import { prototypeLevel } from '../../../tests/support/level-builder';
import { anEnemy, aWorld } from '../../../tests/support/world-builder';
import { CELL_SIZE, cellToPixel, overlaps } from '../geometry';
import type { Direction } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import { validateLevel } from '../level/validate';
import { Rng } from '../rng';
import { step } from './step';
import type { World } from './world';

const directions = ['up', 'down', 'left', 'right', null] as const;
const size = cellToPixel(FOOTPRINT_SIZE);

// Inspect occupied cells in the original map independently of the sweep and
// the world's terrain encoding. Include the seed and tick in any failure.
function checkOccupancy(world: World, rows: string[], seed: number) {
  const base = {
    x: cellToPixel(world.base.cell.x),
    y: cellToPixel(world.base.cell.y),
    width: size,
    height: size,
  };
  for (const [i, tank] of world.tanks.entries()) {
    const body = { x: tank.x, y: tank.y, width: size, height: size };
    const fail = (what: string) => {
      throw new Error(
        `Tank overlaps ${what}: ${JSON.stringify({ seed, tick: world.stepCount, tank })}`,
      );
    };
    if (
      tank.x < 0 ||
      tank.y < 0 ||
      tank.x + size > cellToPixel(FIELD_WIDTH) ||
      tank.y + size > cellToPixel(FIELD_HEIGHT)
    )
      fail('border');
    if (overlaps(body, base)) fail('base');
    for (let j = 0; j < i; j++) {
      const { x, y, id } = world.tanks[j];
      if (overlaps(body, { x, y, width: size, height: size }))
        fail(`tank ${String(id)}`);
    }
    for (
      let y = Math.floor(tank.y / CELL_SIZE);
      y * CELL_SIZE < tank.y + size;
      y++
    ) {
      for (
        let x = Math.floor(tank.x / CELL_SIZE);
        x * CELL_SIZE < tank.x + size;
        x++
      ) {
        if ('BSW'.includes(rows[y][x]))
          fail(`cell ${JSON.stringify({ x, y })}`);
      }
    }
  }
}

it('never overlaps solids in 20000 random steps', () => {
  const validated = validateLevel(prototypeLevel);
  if (!validated.ok) throw new Error('Invalid prototype');
  const level = validated.level;
  for (const seed of [0, 1, 727, 8128, 0xffffffff]) {
    const rng = new Rng(seed);
    const world = aWorld({
      // The co-op cap is two. Both slots belong to the scripted movement probes.
      level: { ...level, maxAlive: 1 },
      seed,
      players: [{ upgrades: [] }, { upgrades: [] }],
    });
    const enemies = level.enemySpawns.map((spawn, i) =>
      anEnemy(
        3 + i,
        cellToPixel(spawn.x),
        cellToPixel(spawn.y),
        i === 0 ? 'raider' : 'sniper',
      ),
    );
    world.tanks.push(...enemies);
    const commands = world.tanks.map(() => ({
      move: null as Direction | null,
      fire: false,
    }));
    const moved = world.tanks.map(() => 0);
    for (let tick = 0; tick < 20000; tick++) {
      for (const command of commands) {
        // Hold directions long enough to reach walls, gaps and other tanks.
        if (tick === 0 || rng.chance(1, 24))
          command.move = rng.pick(directions);
      }
      for (const [i, enemy] of enemies.entries())
        enemy.command = commands[i + 2];
      step(world, commands.slice(0, 2));
      checkOccupancy(world, level.terrain, seed);
      for (const [i, tank] of world.tanks.entries()) {
        if (tank.x !== tank.prevX || tank.y !== tank.prevY) moved[i]++;
      }
    }
    expect(world.stepCount).toBe(20000);
    for (const count of moved) expect(count).toBeGreaterThan(0);
  }
});
