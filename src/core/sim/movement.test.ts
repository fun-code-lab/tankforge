import { describe, expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { anEnemy, aWorld, run } from '../../../tests/support/world-builder';
import { BASE_HP, CORNER_SLIDE_SPEED, TANK_STATS } from '../balance';
import { CELL_SIZE, cellToPixel } from '../geometry';
import type { Direction } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH, FOOTPRINT_SIZE } from '../level/types';
import { step } from './step';
import { Terrain } from './world';
import type { PlayerInput, UpgradeId } from './world';

const size = cellToPixel(FOOTPRINT_SIZE);
const directions = ['up', 'down', 'left', 'right'] as const;
const drive = (move: Direction | null): PlayerInput => ({ move, fire: false });

describe('tank movement', () => {
  it('stops flush against each solid terrain', () => {
    for (const tile of [
      Terrain.brick,
      Terrain.steel,
      Terrain.water,
      'border',
    ] as const) {
      for (const direction of directions) {
        const world = aWorld();
        const tank = world.tanks[0];
        const horizontal = direction === 'left' || direction === 'right';
        const axis = horizontal ? 'x' : 'y';
        const other = horizontal ? 'y' : 'x';
        const positive = direction === 'right' || direction === 'down';
        let edge: number;
        if (tile === 'border') {
          edge = positive
            ? cellToPixel(horizontal ? FIELD_WIDTH : FIELD_HEIGHT) - size
            : 0;
        } else {
          world.terrain[8 * FIELD_WIDTH + 8] = tile;
          edge = positive ? cellToPixel(8) - size : cellToPixel(9);
        }
        tank[axis] = edge + (positive ? -1 : 1) / 16;
        tank[other] = cellToPixel(8);
        run(world, [drive(direction)], 3);
        expect(
          [tank[axis], tank[other]],
          String(tile) + ' ' + direction,
        ).toEqual([edge, cellToPixel(8)]);
      }
    }
  });

  it('crosses forest and empty cells', () => {
    const world = aWorld();
    const tank = world.tanks[0];
    tank.x = 0;
    tank.y = CELL_SIZE;
    for (const row of [1, 2])
      world.terrain[row * FIELD_WIDTH + 2] = Terrain.forest;
    const steps = Math.ceil(cellToPixel(4) / tank.speed);
    run(world, [drive('right')], steps);
    expect(tank.x).toBe(steps * tank.speed);
    expect(tank.y).toBe(CELL_SIZE);
  });

  // A solid wall with exactly one tank-width opening. Start flush with the wall.
  function corridor(offset: number, horizontal: boolean) {
    const world = aWorld();
    const tank = world.tanks[0];
    for (
      let lane = 0;
      lane < (horizontal ? FIELD_HEIGHT : FIELD_WIDTH);
      lane++
    ) {
      if (lane === 8 || lane === 9) continue;
      const index = horizontal
        ? lane * FIELD_WIDTH + 10
        : 10 * FIELD_WIDTH + lane;
      world.terrain[index] = Terrain.steel;
    }
    const axis = horizontal ? 'x' : 'y';
    const other = horizontal ? 'y' : 'x';
    tank[axis] = cellToPixel(8);
    tank[other] = cellToPixel(8) + offset;
    return {
      world,
      tank,
      axis,
      other,
      input: [drive(horizontal ? 'right' : 'down')],
    } as const;
  }

  it('enters a two-cell corridor from up to 16 px off', () => {
    for (const horizontal of [true, false]) {
      for (let offset = -CELL_SIZE / 2; offset <= CELL_SIZE / 2; offset++) {
        const { world, tank, axis, other, input } = corridor(
          offset,
          horizontal,
        );
        const line = cellToPixel(8);
        const alignSteps = Math.ceil(Math.abs(offset) / CORNER_SLIDE_SPEED);
        for (let tick = 1; tick <= alignSteps; tick++) {
          step(world, input);
          const remaining = Math.max(
            0,
            Math.abs(offset) - tick * CORNER_SLIDE_SPEED,
          );
          expect(tank[other]).toBe(line + Math.sign(offset) * remaining);
          if (remaining > 0) expect(tank[axis]).toBe(line);
        }
        run(world, input, Math.ceil(size / tank.speed));
        expect(tank[axis]).toBeGreaterThanOrEqual(line + size);
        expect(tank[other]).toBe(line);
      }
    }
  });

  it('slides to the free side when the nearest line is blocked', () => {
    for (const offset of [-24, 24]) {
      const { world, tank, other, axis, input } = corridor(offset, false);
      step(world, input);
      expect(tank[other]).toBe(
        cellToPixel(8) + offset - Math.sign(offset) * CORNER_SLIDE_SPEED,
      );
      expect(tank[axis]).toBe(cellToPixel(8));
      run(world, input, CELL_SIZE);
      expect(tank[other]).toBe(cellToPixel(8));
      expect(tank[axis]).toBeGreaterThan(cellToPixel(8));
    }
  });

  it('uses the nearest line when both corridors are blocked and clips the slide', () => {
    const { world, tank, input } = corridor(9, false);
    world.terrain[10 * FIELD_WIDTH + 8] = Terrain.water;
    const blocker = anEnemy(5, tank.x - size - 1 / 16, tank.y);
    world.tanks.push(blocker);
    run(world, input, 8);
    expect(tank.x).toBe(blocker.x + size);
    expect(tank.y).toBe(cellToPixel(8));
    blocker.hp = 0;
    run(world, input, 8);
    expect(tank.x).toBe(cellToPixel(8));
    expect(tank.y).toBe(cellToPixel(8));
  });

  it('does not push or overlap other tanks or the base', () => {
    const world = aWorld();
    const tank = world.tanks[0];
    const baseX = cellToPixel(world.base.cell.x);
    tank.y = cellToPixel(world.base.cell.y);
    const blocker = anEnemy(7, baseX - size, tank.y);
    world.tanks.push(blocker);
    tank.x = blocker.x - size - 0.5;
    run(world, [drive('right')], CELL_SIZE);
    expect(tank.x).toBe(baseX - 2 * size);
    expect(blocker.x).toBe(baseX - size);
    blocker.hp = 0;
    run(world, [drive('right')], Math.ceil(size / tank.speed) + 2);
    expect(tank.x).toBe(baseX - size);
  });

  it('turns in place when the way is blocked', () => {
    const world = aWorld();
    const tank = world.tanks[0];
    tank.x = 0;
    tank.y = 0;
    step(world, [drive('left')]);
    expect(tank).toMatchObject({
      x: 0,
      y: 0,
      facing: 'left',
      prevX: 0,
      prevY: 0,
    });
    step(world, [drive(null)]);
    expect(tank.facing).toBe('left');
  });

  it('keeps exact positions at every configured speed', () => {
    for (const { speed } of Object.values(TANK_STATS)) {
      const world = aWorld({ level: aLevel({ spawnIntervalSteps: 600 }) });
      const tank = world.tanks[0];
      tank.speed = speed;
      tank.x = 1 / 16;
      tank.y = 0;
      expect(Number.isInteger(speed * 16)).toBe(true);
      for (let tick = 1; tick <= 240; tick++) {
        step(world, [drive('right')]);
        expect([tank.prevX, tank.x]).toEqual([
          1 / 16 + (tick - 1) * speed,
          1 / 16 + tick * speed,
        ]);
      }
      step(world, []);
      expect(tank.prevX).toBe(tank.x);
    }
  });

  it('moves players by index before enemies by id regardless of storage order', () => {
    const world = aWorld({ players: [{ upgrades: [] }, { upgrades: [] }] });
    const [p1, p2] = world.tanks;
    const e1 = anEnemy(20, size, 0);
    const e2 = anEnemy(25, 0, 0);
    p1.x = 3 * size;
    p2.x = 2 * size;
    p1.y = p2.y = 0;
    e1.command = e2.command = drive('right');
    world.tanks = [e2, p2, e1, p1];
    expect(step(world, [drive('right'), drive('right')])).toEqual([]);
    for (const [index, tank] of [e2, e1, p2, p1].entries()) {
      expect(tank.x).toBe(index * size + tank.speed);
      expect(tank.prevX).toBe(index * size);
    }
  });

  it('creates independent worlds from the level and player setups', () => {
    const upgrades: UpgradeId[] = ['armor'];
    const level = aLevel();
    level.terrain[0] = '.BSWF' + '.'.repeat(FIELD_WIDTH - 5);
    const world = aWorld({
      level,
      players: [{ upgrades }, { upgrades: [] }],
      reserve: 4,
    });
    expect([...world.terrain.slice(0, 5)]).toEqual([
      Terrain.empty,
      Terrain.brick,
      Terrain.steel,
      Terrain.water,
      Terrain.forest,
    ]);
    expect(world.terrain.length).toBe(FIELD_WIDTH * FIELD_HEIGHT);
    for (const [i, spawn] of level.playerSpawns.entries()) {
      expect(world.tanks[i]).toMatchObject({
        playerIndex: i,
        x: cellToPixel(spawn.x),
        y: cellToPixel(spawn.y),
      });
    }
    level.playerSpawns[0].x++;
    level.base.x++;
    level.enemySpawns[0].y++;
    level.roster.push('sniper');
    upgrades.pop();
    expect(world).toMatchObject({
      stepCount: 0,
      status: 'playing',
      reserve: 4,
      rosterLeft: 1,
      projectiles: [],
      base: { cell: aLevel().base, hp: BASE_HP },
      playerSpawns: aLevel().playerSpawns,
      spawner: { roster: ['raider'], enemySpawns: aLevel().enemySpawns },
    });
    expect(world.tanks[0]).toMatchObject({ upgrades: ['armor'] });
  });
});
