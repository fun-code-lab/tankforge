import { expect, test } from 'vitest';
import { ENEMY_SPAWN_WARNING_STEPS } from '../core/balance';
import { step } from '../core/sim/step';
import { aLevel } from '../../tests/support/level-builder';
import { aProjectile, aWorld, run } from '../../tests/support/world-builder';
import {
  MAX_INTERPOLATION_DISTANCE,
  ViewSync,
  announcedSpawns,
  changedTerrainCells,
  interpolateProjectile,
  interpolateTank,
  isTankVisible,
} from './view-sync';

interface FakeView {
  log: string[];
  position: { x: number; y: number };
}

function fakeSync(destroyed: FakeView[] = []) {
  return new ViewSync<{ id: number; x: number; y: number }, FakeView>({
    create: ({ id }) => ({
      log: [`create ${String(id)}`],
      position: { x: 0, y: 0 },
    }),
    update: (view, { x, y }, isNew) => {
      view.log.push(isNew ? 'new' : 'update');
      view.position = { x, y };
    },
    destroy: (view) => {
      view.log.push('destroy');
      destroyed.push(view);
    },
  });
}

test('creates, updates and removes views as entities change', () => {
  const destroyed: FakeView[] = [];
  const sync = fakeSync(destroyed);
  const a = { id: 1, x: 0, y: 0 };
  const b = { id: 2, x: 5, y: 5 };

  sync.sync([
    { key: 1, state: a },
    { key: 2, state: b },
  ]);
  expect(sync.size).toBe(2);
  const first = sync.get(1);
  expect(first?.log).toEqual(['create 1', 'new']);

  sync.sync([
    { key: 1, state: { ...a, x: 3 } },
    { key: 2, state: b },
  ]);
  expect(sync.get(1)).toBe(first);
  expect(first?.log).toEqual(['create 1', 'new', 'update']);
  expect(first?.position.x).toBe(3);

  sync.sync([{ key: 2, state: b }]);
  expect(sync.size).toBe(1);
  expect(sync.get(1)).toBeUndefined();
  expect(destroyed).toEqual([first]);

  // A key that comes back is a new view, not the destroyed one.
  sync.sync([
    { key: 1, state: a },
    { key: 2, state: b },
  ]);
  expect(sync.get(1)).not.toBe(first);

  sync.clear();
  expect(sync.size).toBe(0);
  expect(destroyed).toHaveLength(3);
});

test('interpolates between steps but not across a respawn', () => {
  const tank = { x: 102.5, y: 64, prevX: 100, prevY: 64 };
  expect(interpolateTank(tank, 0, false)).toEqual({ x: 100, y: 64 });
  expect(interpolateTank(tank, 0.5, false)).toEqual({ x: 101.25, y: 64 });
  expect(interpolateTank(tank, 1, false)).toEqual({ x: 102.5, y: 64 });
  expect(interpolateTank(tank, 7, false)).toEqual({ x: 102.5, y: 64 });
  // The first frame of a new view is drawn where the tank is.
  expect(interpolateTank(tank, 0.5, true)).toEqual({ x: 102.5, y: 64 });
  // A jump no movement explains is a teleport, not a slide.
  const jumped = {
    x: 800,
    y: 64,
    prevX: 800 - MAX_INTERPOLATION_DISTANCE - 1,
    prevY: 64,
  };
  expect(interpolateTank(jumped, 0.5, false)).toEqual({ x: 800, y: 64 });
  const far = { x: 64, y: 64, prevX: 900, prevY: 500 };
  expect(interpolateTank(far, 0.5, false)).toEqual({ x: 64, y: 64 });

  const level = aLevel();
  const world = aWorld({ level });
  const sync = new ViewSync<
    (typeof world.tanks)[number],
    { x: number; y: number }
  >({
    create: () => ({ x: 0, y: 0 }),
    update: (view, state, isNew) => {
      Object.assign(view, interpolateTank(state, 0.5, isNew));
    },
    destroy: () => undefined,
  });
  const draw = () => {
    sync.sync(world.tanks.map((state) => ({ key: state.id, state })));
  };
  draw();
  const player = world.tanks[0];
  const spawn = { x: player.x, y: player.y };
  step(world, [{ move: 'right', fire: false }]);
  draw();
  expect(sync.get(player.id)?.x).toBeCloseTo(spawn.x + 1.25);

  // Kill the player: after the respawn delay a fresh tank stands on the spawn
  // point, and its view starts exactly there.
  const oldId = player.id;
  player.hp = 0;
  step(world, []);
  draw();
  expect(sync.get(oldId)).toBeUndefined();
  run(world, [], 130);
  draw();
  const reborn = world.tanks.find((tank) => tank.kind === 'player');
  expect(reborn).toBeDefined();
  expect(reborn?.id).not.toBe(oldId);
  expect(sync.get(reborn?.id ?? -1)).toEqual({ x: spawn.x, y: spawn.y });
});

test('interpolates projectiles along their line and blinks invulnerable tanks', () => {
  const shot = aProjectile(1, 100, 50, 'right', 'player');
  expect(interpolateProjectile(shot, 1, false)).toEqual({ x: 100, y: 50 });
  expect(interpolateProjectile(shot, 0.5, false)).toEqual({ x: 96, y: 50 });
  expect(interpolateProjectile(shot, 0.5, true)).toEqual({ x: 100, y: 50 });
  const up = aProjectile(2, 100, 50, 'up', 'enemy');
  expect(interpolateProjectile(up, 0, false).y).toBe(50 + up.speed);

  expect(isTankVisible(0, 0)).toBe(true);
  const states = Array.from({ length: 12 }, (_, tick) =>
    isTankVisible(tick, 30),
  );
  expect(states).toContain(true);
  expect(states).toContain(false);
  expect(isTankVisible(5, 0)).toBe(true);
});

test('lists announced spawns and the terrain cells that changed', () => {
  const world = aWorld({
    level: aLevel({
      enemySpawns: [
        { x: 0, y: 0 },
        { x: 34, y: 0 },
      ],
      roster: ['raider', 'hunter'],
      maxAlive: 2,
      spawnIntervalSteps: 300,
    }),
  });
  expect(announcedSpawns(world)).toEqual([]);
  run(world, [{ move: null, fire: false }], 250);
  const announced = announcedSpawns(world);
  expect(announced.length).toBeGreaterThan(0);
  expect(announced[0]).toMatchObject({ key: 0, x: 0, y: 0 });
  expect(announced[0].stepsLeft).toBeLessThanOrEqual(ENEMY_SPAWN_WARNING_STEPS);

  const before = world.terrain.slice();
  expect(changedTerrainCells(before, world.terrain)).toEqual([]);
  world.terrain[41] = 1;
  world.terrain[700] = 3;
  expect(changedTerrainCells(before, world.terrain)).toEqual([41, 700]);
});
