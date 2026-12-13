import { expect, it } from 'vitest';
import {
  anEnemy,
  aProjectile,
  aWorld,
  run,
} from '../../../tests/support/world-builder';
import { BASE_HP } from '../balance';
import { cellToPixel } from '../geometry';
import { step } from './step';

it('ignores friendly fire between players and between enemies', () => {
  for (const team of ['player', 'enemy'] as const) {
    const world = aWorld({ players: [{ upgrades: [] }, { upgrades: [] }] });
    const players = world.tanks.slice();
    const enemies = [anEnemy(3, 0, 0), anEnemy(4, 0, 0)];
    world.tanks.push(...enemies);
    const [shooter, ally] = team === 'player' ? players : enemies;
    const [target] = team === 'player' ? enemies : players;
    shooter.x = 64;
    ally.x = 128;
    target.x = 192;
    shooter.y = ally.y = target.y = 64;
    shooter.facing = 'right';
    const command = { move: null, fire: true };
    if (shooter.kind !== 'player') shooter.command = command;
    step(world, team === 'player' ? [command] : []);
    run(world, [], 12);
    expect([shooter.hp, ally.hp, target.hp]).toEqual([1, 1, 0]);
    expect(world.projectiles).toHaveLength(0);
  }
});

it('damages the base only with enemy projectiles', () => {
  const world = aWorld();
  const x = cellToPixel(world.base.cell.x);
  const y = cellToPixel(world.base.cell.y);
  world.projectiles = [aProjectile(1, x - 8, y + 32, 'right', 'player')];
  run(world, [], 10);
  expect(world.projectiles[0].x).toBeGreaterThan(x + 64);
  expect(world.base.hp).toBe(BASE_HP);
  for (let i = 1; i <= BASE_HP; i++) {
    world.projectiles.push(aProjectile(1 + i, x - 8, y + 32, 'right', 'enemy'));
    const events = step(world, []);
    expect(events).toContainEqual({ type: 'baseDamaged', x, y });
    expect(events).toContainEqual(
      expect.objectContaining({
        type: 'projectileHit',
        projectileId: 1 + i,
        target: 'base',
      }),
    );
    expect(world.base.hp).toBe(BASE_HP - i);
  }
});

it('does not damage an invulnerable tank', () => {
  const world = aWorld();
  const player = world.tanks[0];
  player.invulnerabilityLeft = 2;
  for (let i = 1; i <= 2; i++) {
    world.projectiles.push(
      aProjectile(i, player.x - 8, player.y + 32, 'right', 'enemy'),
    );
    const events = step(world, []);
    expect(player.hp).toBe(2 - i);
    expect(events.filter((e) => e.type === 'tankDamaged')).toHaveLength(i - 1);
    expect(world.projectiles).toHaveLength(0);
  }
});

it('applies simultaneous hits by id and immediately clears a destroyed tank', () => {
  const world = aWorld();
  const enemy = anEnemy(9, 100, 100, 'hunter');
  world.tanks.push(enemy);
  world.projectiles = [3, 2, 1].map((id) =>
    aProjectile(id, 92, 100, 'right', 'player'),
  );
  const events = step(world, []);
  expect(
    events.filter((e) => e.type === 'projectileHit').map((e) => e.projectileId),
  ).toEqual([1, 2]);
  expect(events.filter((e) => e.type === 'tankDamaged')).toHaveLength(2);
  expect(events.filter((e) => e.type === 'tankDestroyed')).toHaveLength(1);
  expect(enemy.hp).toBe(0);
  expect(world.projectiles).toMatchObject([{ id: 3, x: 100 }]);
});
