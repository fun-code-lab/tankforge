import { expect, it } from 'vitest';
import {
  aWorld,
  anEnemy,
  aProjectile,
} from '../../../tests/support/world-builder';
import { Rng } from '../rng';
import { hashWorld } from './hash';
import { step } from './step';
import { Terrain } from './world';
import type { World } from './world';

function fixture() {
  const world = aWorld();
  world.tanks.push(anEnemy(5, 64, 32));
  world.projectiles.push(aProjectile(8, 2, 1, 'up', 'player'));
  world.nextProjectileId = 9;
  return world;
}

it('changes when any part of the world changes', () => {
  const baseline = hashWorld(fixture());
  const mutations: Record<string, (world: World) => void> = {
    step: (w) => w.stepCount++,
    status: (w) => {
      w.status = 'lost';
    },
    terrain: (w) => {
      w.terrain[w.terrain.length - 1] = Terrain.brick;
    },
    baseX: (w) => w.base.cell.x++,
    baseY: (w) => w.base.cell.y++,
    baseHp: (w) => w.base.hp--,
    reserve: (w) => w.reserve--,
    rosterLeft: (w) => w.rosterLeft--,
    playerSpawn: (w) => w.playerSpawns[1].y--,
    enemySpawn: (w) => w.spawner.enemySpawns[0].x++,
    kindToSpawn: (w) => {
      w.spawner.roster[0] = 'hunter';
    },
    interval: (w) => w.spawner.spawnIntervalSteps++,
    maxAlive: (w) => w.spawner.maxAlive++,
    nextSpawnStep: (w) => w.spawner.nextSpawnStep++,
    announced: (w) => w.spawner.announced.push(150),
    playerCount: (w) => w.playerCount++,
    pendingRespawn: (w) => {
      w.pendingRespawns.push({ playerIndex: 0, upgrades: [], readyAt: 120 });
    },
    nextTankId: (w) => w.nextTankId++,
    id: (w) => w.tanks[1].id++,
    tankX: (w) => w.tanks[1].x++,
    tankY: (w) => w.tanks[1].y++,
    prevX: (w) => w.tanks[1].prevX++,
    prevY: (w) => w.tanks[1].prevY++,
    speed: (w) => w.tanks[1].speed++,
    hp: (w) => w.tanks[1].hp--,
    facing: (w) => {
      w.tanks[1].facing = 'left';
    },
    tankOrder: (w) => w.tanks.reverse(),
    index: (w) => {
      const p = w.tanks[0];
      if (p.kind === 'player') p.playerIndex++;
    },
    upgrades: (w) => {
      const p = w.tanks[0];
      if (p.kind === 'player') p.upgrades = ['engine'];
    },
    enemyKind: (w) => {
      const e = w.tanks[1];
      if (e.kind !== 'player') e.kind = 'hunter';
    },
    enemyMove: (w) => {
      const e = w.tanks[1];
      if (e.kind !== 'player') e.command.move = 'down';
    },
    enemyFire: (w) => {
      const e = w.tanks[1];
      if (e.kind !== 'player') e.command.fire = true;
    },
    shotId: (w) => w.projectiles[0].id++,
    nextShotId: (w) => w.nextProjectileId++,
    ownerId: (w) => w.projectiles[0].ownerId++,
    team: (w) => {
      w.projectiles[0].team = 'enemy';
    },
    volleyLine: (w) => w.projectiles[0].volleyLine++,
    shotSpeed: (w) => w.projectiles[0].speed++,
    projectileSpeed: (w) => w.tanks[0].projectileSpeed++,
    cooldown: (w) => w.tanks[0].cooldown++,
    liveVolleys: (w) => w.tanks[0].liveVolleys++,
    cooldownLeft: (w) => w.tanks[0].cooldownLeft++,
    invulnerabilityLeft: (w) => w.tanks[0].invulnerabilityLeft++,
    shotX: (w) => w.projectiles[0].x++,
    shotY: (w) => w.projectiles[0].y++,
    shotDir: (w) => {
      w.projectiles[0].direction = 'down';
    },
  };
  for (const [field, mutate] of Object.entries(mutations)) {
    const world = fixture();
    mutate(world);
    expect(hashWorld(world), field).not.toBe(baseline);
  }
  for (const word of ['a', 'b', 'c', 'counter'] as const) {
    const world = fixture();
    const state = world.rng.state;
    state[word] ^= 1;
    world.rng = new Rng(state);
    expect(hashWorld(world), word).not.toBe(baseline);
  }
});

it('reproduces the same hash from the same seed and inputs without consuming RNG', () => {
  const a = fixture();
  const b = fixture();
  const initialState = a.rng.state;
  const { counter, c, b: wordB, a: wordA } = initialState;
  b.rng = new Rng({ counter, c, b: wordB, a: wordA });
  for (const move of ['left', 'up', 'up', null, 'right'] as const) {
    step(a, [{ move, fire: false }]);
    step(b, [{ move, fire: false }]);
    expect(hashWorld(a)).toBe(hashWorld(b));
  }
  expect(a.rng.state).toEqual(initialState);
});
