import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aProjectile, aWorld, run } from '../../../tests/support/world-builder';
import { cellToPixel } from '../geometry';
import { hashWorld } from './hash';
import { step } from './step';
import type { Tank, World } from './world';

function hit(
  world: World,
  target: Pick<Tank, 'x' | 'y'>,
  team: 'player' | 'enemy',
) {
  world.projectiles.push(
    aProjectile(
      world.nextProjectileId++,
      target.x - 8,
      target.y + 32,
      'right',
      team,
    ),
  );
}

it('respawns from the shared reserve with invulnerability', () => {
  const world = aWorld({
    players: [{ upgrades: [] }, { upgrades: ['rapidFire', 'rapidFire'] }],
    reserve: 1,
  });
  const destroyed = world.tanks[1];
  hit(world, destroyed, 'enemy');
  step(world, []);
  expect(world.tanks).toHaveLength(1);
  expect(world.reserve).toBe(1);
  run(world, [], 119);
  expect(world.tanks).toHaveLength(1);

  // A shot present on the respawn step must already meet invulnerability.
  hit(world, destroyed, 'enemy');
  const events = step(world, []);
  const respawned = world.tanks[1];
  expect(respawned).toMatchObject({
    playerIndex: 1,
    x: destroyed.x,
    y: destroyed.y,
    prevX: destroyed.x,
    prevY: destroyed.y,
    hp: 1,
    upgrades: ['rapidFire', 'rapidFire'],
    invulnerabilityLeft: 120,
  });
  expect(respawned.id).not.toBe(destroyed.id);
  expect(world.reserve).toBe(0);
  expect(events).toContainEqual({
    type: 'tankSpawned',
    tankId: respawned.id,
    x: respawned.x,
    y: respawned.y,
  });
  run(world, [], 118);
  hit(world, respawned, 'enemy');
  step(world, []);
  expect(respawned.hp).toBe(1);
  hit(world, respawned, 'enemy');
  step(world, []);
  expect(respawned.hp).toBe(0);
  expect(world.status).toBe('playing');
});

it('waits to respawn while another tank overlaps the player spawn', () => {
  const world = aWorld({
    players: [{ upgrades: [] }, { upgrades: [] }],
    reserve: 1,
  });
  const [blocking, destroyed] = world.tanks;
  hit(world, destroyed, 'enemy');
  step(world, []);
  blocking.x = destroyed.x;
  blocking.y = destroyed.y + 63.5;
  run(world, [], 121);
  expect(world.tanks).toEqual([blocking]);
  expect(world.reserve).toBe(1);
  blocking.y = destroyed.y + 64;
  step(world, []);
  expect(world.tanks).toHaveLength(2);
  expect(world.reserve).toBe(0);
});

it('lets the surviving player keep playing when the shared reserve runs out', () => {
  const world = aWorld({
    players: [{ upgrades: [] }, { upgrades: [] }],
    reserve: 1,
  });
  const [first, second] = world.tanks;
  hit(world, second, 'enemy');
  hit(world, first, 'enemy');
  step(world, []);
  expect(world.tanks).toHaveLength(0);
  expect(world.status).toBe('playing');
  run(world, [], 120);
  expect(world.tanks).toMatchObject([{ kind: 'player', playerIndex: 0 }]);
  expect(world.reserve).toBe(0);
  run(
    world,
    [
      { move: 'left', fire: true },
      { move: 'right', fire: true },
    ],
    150,
  );
  expect(world.tanks.filter((tank) => tank.kind === 'player')).toMatchObject([
    { playerIndex: 0, facing: 'left' },
  ]);
  expect(world.tanks[0].x).toBeLessThan(first.x);
  expect(world.status).toBe('playing');
});

it('loses when nobody is alive and the reserve is empty', () => {
  const world = aWorld({ reserve: 0 });
  hit(world, world.tanks[0], 'enemy');
  expect(step(world, []).at(-1)).toMatchObject({ type: 'levelLost' });
  expect(world.status).toBe('lost');
  expect(world.base.hp).toBeGreaterThan(0);
  expect(world.rosterLeft).toBeGreaterThan(0);
});

it('loses when the base falls in the same step as the last enemy', () => {
  const level = aLevel({ enemySpawns: [{ x: 8, y: 0 }] });
  const world = aWorld({ level });
  run(world, [], level.spawnIntervalSteps);
  const enemy = world.tanks[1];
  expect(world.rosterLeft).toBe(0);
  world.base.hp = 1;
  hit(
    world,
    { x: cellToPixel(level.base.x), y: cellToPixel(level.base.y) },
    'enemy',
  );
  hit(world, enemy, 'player');
  const events = step(world, []);
  expect(enemy.hp).toBe(0);
  expect(world.base.hp).toBe(0);
  expect(events.at(-1)).toMatchObject({ type: 'levelLost' });
  expect(events.map((event) => event.type)).not.toContain('levelWon');
  expect(world.status).toBe('lost');
});

it.each(['won', 'lost'] as const)(
  'stays frozen after the end (%s)',
  (status) => {
    const level = aLevel({ enemySpawns: [{ x: 8, y: 0 }] });
    const world = aWorld({ level });
    run(world, [], level.spawnIntervalSteps);
    expect(world.status).toBe('playing');
    if (status === 'won') {
      hit(world, world.tanks[1], 'player');
    } else {
      world.base.hp = 1;
      hit(
        world,
        { x: cellToPixel(level.base.x), y: cellToPixel(level.base.y) },
        'enemy',
      );
    }
    const events = step(world, []);
    expect(world.status).toBe(status);
    expect(events.at(-1)).toEqual({
      type: status === 'won' ? 'levelWon' : 'levelLost',
      x: cellToPixel(level.base.x),
      y: cellToPixel(level.base.y),
    });
    const snapshot = hashWorld(world);
    for (let tick = 0; tick < 180; tick++) {
      expect(step(world, [{ move: 'left', fire: true }])).toEqual([]);
      expect(hashWorld(world)).toBe(snapshot);
    }
  },
);
