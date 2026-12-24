import { expect, test } from 'vitest';
import { aLevel } from '../../tests/support/level-builder';
import { aWorld } from '../../tests/support/world-builder';
import {
  MAX_FLASHES_PER_SECOND,
  MAX_PARTICLES,
  MAX_SHAKE_MS,
  MAX_SHAKE_PX,
  PARTICLE_RESERVE,
} from '../core/balance';
import type { EnemyKind } from '../core/level/types';
import type { SimEvent } from '../core/sim/events';
import { hashWorld } from '../core/sim/hash';
import { step } from '../core/sim/step';
import { UPGRADE_IDS, maxStacks } from '../core/upgrades/catalog';
import { EFFECT_TABLE, Effects } from './effects';

const at = { x: 100, y: 100 };
const baseHit: SimEvent = { type: 'baseDamaged', ...at };
const destroyed: SimEvent = {
  type: 'tankDestroyed',
  tankId: 1,
  ownerId: 2,
  ...at,
};
const EVENT_TYPES = [
  'tankFired',
  'projectileHit',
  'projectileRicocheted',
  'explosion',
  'cellDestroyed',
  'tankDamaged',
  'shieldAbsorbed',
  'tankDestroyed',
  'spawnAnnounced',
  'tankSpawned',
  'sniperAiming',
  'chargeStarted',
  'chargeCrashed',
  'baseDamaged',
  'levelWon',
  'levelLost',
] as const satisfies readonly SimEvent['type'][];

function maxOffset(effects: Effects, steps: number): number {
  let largest = 0;
  for (let index = 0; index < steps; index++) {
    effects.update(10, null);
    const { x, y } = effects.shakeOffsetPx;
    largest = Math.max(largest, Math.abs(x), Math.abs(y));
  }
  return largest;
}

test('has an entry for every event type', () => {
  expect(Object.keys(EFFECT_TABLE).sort()).toEqual([...EVENT_TYPES].sort());
});

test('disables shake and flashes with reduced motion', () => {
  const world = aWorld();
  const effects = new Effects({ reducedMotion: () => true });
  const hit: SimEvent = {
    type: 'tankDamaged',
    tankId: 1,
    ownerId: 2,
    ...at,
  };
  const shot: SimEvent = { type: 'tankFired', tankId: 1, ...at };
  effects.handle([baseHit, destroyed, hit, shot], world);
  expect(maxOffset(effects, 30)).toBe(0);
  expect(effects.screenFlashAlpha).toBe(0);
  expect(effects.isDamageFlashing(1)).toBe(false);
  expect(effects.recoilOffset(1)).toEqual({ x: 0, y: 0 });
  // The explosion itself is still drawn.
  expect(effects.particleCount).toBeGreaterThan(0);

  // The same events do shake and flash without it.
  const normal = new Effects({ reducedMotion: () => false });
  normal.handle([baseHit, hit], world);
  expect(normal.screenFlashAlpha).toBeGreaterThan(0);
  expect(normal.isDamageFlashing(1)).toBe(true);
  expect(maxOffset(normal, 5)).toBeGreaterThan(0);
});

test('stops shaking when reduced motion is turned on', () => {
  let reduced = false;
  const effects = new Effects({ reducedMotion: () => reduced });
  effects.handle([baseHit], aWorld());
  effects.update(10, null);
  reduced = true;
  effects.update(10, null);
  expect(effects.shakeOffsetPx).toEqual({ x: 0, y: 0 });
});

test('keeps shake within its pixel and time limits', () => {
  const effects = new Effects({ reducedMotion: () => false });
  effects.handle([baseHit, baseHit, destroyed], aWorld());
  expect(maxOffset(effects, MAX_SHAKE_MS / 10)).toBeLessThanOrEqual(
    MAX_SHAKE_PX,
  );
  effects.update(1, null);
  expect(effects.shakeOffsetPx).toEqual({ x: 0, y: 0 });
});

test('never flashes more than three times a second', () => {
  const effects = new Effects({ reducedMotion: () => false });
  const world = aWorld();
  const hits = [1, 2, 3, 4, 5].map((tankId): SimEvent => ({
    type: 'tankDamaged',
    tankId,
    ownerId: 9,
    ...at,
  }));
  effects.handle(hits, world);
  const flashing = [1, 2, 3, 4, 5].filter((id) => effects.isDamageFlashing(id));
  expect(flashing).toHaveLength(MAX_FLASHES_PER_SECOND);
  // A second later flashes are allowed again.
  effects.update(100, null);
  effects.update(100, null);
  for (let index = 0; index < 9; index++) effects.update(100, null);
  effects.handle([hits[3]], world);
  expect(effects.isDamageFlashing(4)).toBe(true);
});

test('never exceeds the particle limit', () => {
  const effects = new Effects({ reducedMotion: () => false });
  const world = aWorld();
  const events: SimEvent[] = [];
  for (let index = 0; index < 100; index++) events.push(baseHit, destroyed);
  effects.handle(events, world);
  expect(effects.particleCount).toBe(MAX_PARTICLES);
  let visited = 0;
  effects.forEachParticle(() => visited++);
  expect(visited).toBe(MAX_PARTICLES);
  // Particles expire and the pool is reused.
  effects.update(100, null);
  effects.update(100, null);
  effects.update(100, null);
  expect(effects.particleCount).toBeLessThan(MAX_PARTICLES);
  effects.reset();
  expect(effects.particleCount).toBe(0);
});

test('tread marks leave room for impacts', () => {
  const effects = new Effects({ reducedMotion: () => false });
  const world = aWorld();
  const tank = world.tanks[0];
  effects.update(16, world);
  for (let index = 1; index < 400; index++) {
    tank.x += 20;
    effects.update(16, world);
  }
  expect(effects.particleCount).toBeGreaterThan(0);
  expect(effects.particleCount).toBeLessThanOrEqual(
    MAX_PARTICLES - PARTICLE_RESERVE,
  );
  effects.handle([baseHit], world);
  expect(effects.particleCount).toBeGreaterThan(
    MAX_PARTICLES - PARTICLE_RESERVE,
  );
});

test('draws a blast as wide as its radius', () => {
  for (const radius of [48, 80]) {
    const effects = new Effects({ reducedMotion: () => true });
    const blast: SimEvent = { type: 'explosion', ownerId: 1, radius, ...at };
    effects.handle([blast], aWorld());
    const rings: number[] = [];
    let widest = 0;
    effects.forEachParticle((particle) => {
      if (particle.shape === 'ring') rings.push(particle.endSize);
      if (particle.shape === 'circle')
        widest = Math.max(widest, particle.endSize);
    });
    expect(rings).toEqual([radius]);
    // Two stacks give a bigger fireball than one.
    expect(widest).toBeCloseTo((56 * radius) / 48);
  }
});

test('simulation results are the same with effects on or off', () => {
  const withEffects = aWorld();
  const without = aWorld();
  const effects = new Effects({ reducedMotion: () => false });
  const input = [{ move: 'right', fire: true }] as const;
  for (let tick = 0; tick < 600; tick++) {
    effects.handle(step(withEffects, input), withEffects);
    effects.update(16, withEffects);
    step(without, input);
  }
  expect(hashWorld(withEffects)).toBe(hashWorld(without));
});

test('flashes stay within three a second with every upgrade at maximum', () => {
  const everything = UPGRADE_IDS.flatMap((id) =>
    Array.from({ length: maxStacks(id) }, () => id),
  );
  const roster: EnemyKind[] = [];
  for (let round = 0; round < 30; round++)
    roster.push('raider', 'hunter', 'raider', 'hunter');
  const world = aWorld({
    seed: 99,
    players: [{ upgrades: everything }, { upgrades: everything }],
    level: aLevel({
      enemySpawns: [
        { x: 0, y: 0 },
        { x: 17, y: 0 },
        { x: 34, y: 0 },
      ],
      roster,
      maxAlive: 8,
      spawnIntervalSteps: 60,
    }),
  });
  // Nobody wins or loses: the whole run is under fire.
  world.base.hp = 1_000_000;
  world.reserve = 1000;
  const effects = new Effects({ reducedMotion: () => false });
  const directions = ['left', 'down', 'right', 'up'] as const;
  const onsets: number[] = [];
  let asked = 0;
  let wasFlashing = new Set<number>();
  let lastAlpha = 0;
  for (let tick = 0; tick < 3600; tick++) {
    const events = step(world, [
      { move: directions[Math.floor(tick / 45) % 4], fire: true },
      { move: directions[Math.floor(tick / 70 + 2) % 4], fire: tick % 3 !== 0 },
    ]);
    asked += events.filter(
      (event) =>
        event.type === 'tankDamaged' ||
        event.type === 'baseDamaged' ||
        event.type === 'levelWon' ||
        event.type === 'levelLost' ||
        event.type === 'tankDestroyed',
    ).length;
    effects.handle(events, world);
    effects.update(1000 / 60, world);
    // A flash starts when the screen flash jumps up or a tank begins to flash.
    const alpha = effects.screenFlashAlpha;
    const now = new Set(
      world.tanks
        .filter((t) => effects.isDamageFlashing(t.id))
        .map((t) => t.id),
    );
    const started =
      (alpha > lastAlpha ? 1 : 0) +
      [...now].filter((id) => !wasFlashing.has(id)).length;
    for (let count = 0; count < started; count++) onsets.push(tick);
    wasFlashing = now;
    lastAlpha = alpha;
  }
  expect(asked).toBeGreaterThan(30);
  expect(onsets.length).toBeGreaterThan(3);
  // NFR-7: no window of one second (60 steps) holds more than three starts.
  for (let index = 0; index + 3 < onsets.length; index++) {
    const span = onsets[index + 3] - onsets[index];
    expect(span, `flashes ${String(index)}…`).toBeGreaterThanOrEqual(60);
  }
});
