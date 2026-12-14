import { expect, it } from 'vitest';
import { aLevel, prototypeLevel } from '../../../tests/support/level-builder';
import { aWorld } from '../../../tests/support/world-builder';
import {
  SNIPER_AIM_STEPS,
  SNIPER_QUICK_SHOT_SPEED,
  TANK_STATS,
} from '../balance';
import { CELL_SIZE, cellToPixel } from '../geometry';
import type { Direction } from '../geometry';
import { FIELD_HEIGHT, FIELD_WIDTH } from '../level/types';
import { validateLevel } from '../level/validate';
import { createEnemy } from '../sim/spawner';
import { step } from '../sim/step';
import type { EnemyTank, PlayerInput, PlayerTank, Tank } from '../sim/world';

const FAST = TANK_STATS.sniper.projectileSpeed;

it('always announces its long shots', () => {
  const parsed = validateLevel({
    ...prototypeLevel,
    roster: Array.from({ length: 10 }, () => 'sniper'),
  });
  if (!parsed.ok) throw new Error('Invalid level');
  const directions: Direction[] = ['left', 'up', 'right', 'down'];
  let aimedShots = 0;
  for (let seed = 0; seed < 10; seed++) {
    const world = aWorld({ seed, level: parsed.level });
    const aimedAt = new Map<number, number>();
    while (world.status === 'playing' && world.stepCount < 3600) {
      // The player wanders and fires now and then, so snipers have to work
      // for their lines and sometimes get cornered.
      const tick = world.stepCount;
      const input: PlayerInput = {
        move:
          tick % 240 < 160
            ? directions[Math.floor(tick / 240 + seed) % directions.length]
            : null,
        fire: tick % 90 < 10,
      };
      const tanks = new Map<number, Tank>(
        world.tanks.map((tank) => [tank.id, tank]),
      );
      const firstNewShot = world.nextProjectileId;
      const events = step(world, [input]);
      const label = `seed ${String(seed)} step ${String(world.stepCount)}`;
      for (const event of events) {
        if (event.type === 'sniperAiming')
          aimedAt.set(event.tankId, world.stepCount);
        if (event.type !== 'tankFired') continue;
        const tank = tanks.get(event.tankId);
        if (tank?.kind !== 'sniper') continue;
        // A cornered sniper fires at once, at normal speed (checked below).
        if (tank.command.quick) continue;
        expect(aimedAt.get(tank.id), label).toBe(
          world.stepCount - SNIPER_AIM_STEPS,
        );
        aimedShots++;
      }
      for (const shot of world.projectiles) {
        if (shot.id < firstNewShot || shot.team !== 'enemy') continue;
        expect([FAST, SNIPER_QUICK_SHOT_SPEED], label).toContain(shot.speed);
        if (shot.speed === FAST)
          expect(aimedAt.get(shot.ownerId), label).toBe(
            world.stepCount - SNIPER_AIM_STEPS,
          );
      }
    }
  }
  expect(aimedShots).toBeGreaterThan(20);
});

it('never hits a player who moves two cells away when the line appears', () => {
  let dodges = 0;
  const starts = [
    // Lined up at the shortest preferred distance: the shot arrives soonest.
    { sniper: { x: 5, y: 10 }, player: { x: 11, y: 10 } },
    { sniper: { x: 20, y: 2 }, player: { x: 20, y: 8 } },
    { sniper: { x: 3, y: 3 }, player: { x: 17, y: 9 } },
    { sniper: { x: 30, y: 2 }, player: { x: 14, y: 10 } },
    { sniper: { x: 4, y: 16 }, player: { x: 20, y: 6 } },
    { sniper: { x: 26, y: 16 }, player: { x: 10, y: 8 } },
  ];
  for (const [index, start] of starts.entries()) {
    for (let seed = 0; seed < 3; seed++) {
      const world = aWorld({
        seed,
        level: aLevel({ base: { x: 33, y: 17 } }),
      });
      world.rosterLeft = 0;
      world.reserve = 0;
      const player = world.tanks[0] as PlayerTank;
      player.x = cellToPixel(start.player.x);
      player.y = cellToPixel(start.player.y);
      const sniper: EnemyTank = createEnemy(world, start.sniper, 'sniper');
      world.tanks.push(sniper);
      let dodge: { move: Direction; until: number } | null = null;
      for (let tick = 0; tick < 1800 && world.status === 'playing'; tick++) {
        const move = dodge && world.stepCount < dodge.until ? dodge.move : null;
        const events = step(world, [{ move, fire: false }]);
        for (const event of events) {
          if (event.type === 'sniperAiming' && sniper.memory?.aim) {
            // Two cells across the line: away from it, or the other way when
            // the border leaves no room. The sniper aims at the player's
            // nearest cell, so the line is at most 16 px off the player's
            // centre and both ways clear it.
            const horizontal =
              sniper.memory.aim.direction === 'left' ||
              sniper.memory.aim.direction === 'right';
            const axis = horizontal ? 'y' : 'x';
            const line = sniper[axis] + CELL_SIZE;
            const centre = player[axis] + CELL_SIZE;
            expect(Math.abs(centre - line)).toBeLessThanOrEqual(CELL_SIZE / 2);
            const room = cellToPixel(2);
            const limit = cellToPixel(horizontal ? FIELD_HEIGHT : FIELD_WIDTH);
            const fitsBefore = player[axis] >= room;
            const fitsAfter = player[axis] + CELL_SIZE * 2 + room <= limit;
            const away = centre < line || (centre === line && tick % 2 === 0);
            const before = away ? fitsBefore : !fitsAfter;
            dodge = {
              move: horizontal
                ? before
                  ? 'up'
                  : 'down'
                : before
                  ? 'left'
                  : 'right',
              until:
                world.stepCount +
                1 +
                Math.ceil(cellToPixel(2) / TANK_STATS.player.speed),
            };
            dodges++;
          }
          if (event.type === 'tankDamaged' && event.tankId === player.id)
            throw new Error(
              `start ${String(index)} seed ${String(seed)}: hit at step ${String(world.stepCount)}`,
            );
        }
      }
      expect(player.hp, `start ${String(index)} seed ${String(seed)}`).toBe(1);
    }
  }
  expect(dodges).toBeGreaterThan(20);
});

it('runs 3600 active steps with eight snipers in under three seconds', () => {
  const world = aWorld();
  world.rosterLeft = 0;
  world.base.hp = 10000;
  world.tanks[0].invulnerabilityLeft = 3601;
  for (let i = 0; i < 8; i++) {
    world.tanks.push(createEnemy(world, { x: 2 * i, y: 1 }, 'sniper'));
  }
  let aims = 0;
  const start = process.hrtime.bigint();
  for (let tick = 0; tick < 3600; tick++) {
    for (const event of step(world, []))
      if (event.type === 'sniperAiming') aims++;
  }
  const elapsed = Number(process.hrtime.bigint() - start) / 1e9;
  expect(elapsed).toBeLessThan(3);
  expect(world.stepCount).toBe(3600);
  expect(world.tanks.filter((tank) => tank.kind === 'sniper')).toHaveLength(8);
  expect(aims).toBeGreaterThan(8);
});
