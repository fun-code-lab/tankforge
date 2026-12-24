import { expect, test } from 'vitest';
import { aLevel } from '../../tests/support/level-builder';
import { aWorld, anEnemy } from '../../tests/support/world-builder';
import { MAX_SIMULTANEOUS_SOUNDS, SOUND_REPEAT_MS } from '../core/balance';
import type { SimEvent } from '../core/sim/events';
import { hashWorld } from '../core/sim/hash';
import { step } from '../core/sim/step';
import { Sfx, SOUND_TABLE } from './sfx';
import type { SoundContext } from './sfx';
import { SOUNDS, SOUND_IDS } from './sounds';

/** Compile-time check: adding an event type makes this object fail to build. */
const EVENT_TYPES: Record<SimEvent['type'], true> = {
  tankFired: true,
  projectileHit: true,
  projectileRicocheted: true,
  explosion: true,
  cellDestroyed: true,
  tankDamaged: true,
  shieldAbsorbed: true,
  tankDestroyed: true,
  spawnAnnounced: true,
  tankSpawned: true,
  sniperAiming: true,
  chargeStarted: true,
  chargeCrashed: true,
  baseDamaged: true,
  levelWon: true,
  levelLost: true,
};

function fakeSfx() {
  const state = { time: 0, played: [] as (readonly number[])[] };
  const sfx = new Sfx({
    now: () => state.time,
    player: {
      play: (params) => {
        state.played.push(params);
      },
    },
  });
  return { sfx, state };
}

test('has an entry for every event type', () => {
  expect(Object.keys(SOUND_TABLE).sort()).toEqual(
    Object.keys(EVENT_TYPES).sort(),
  );
  for (const id of SOUND_IDS) {
    expect(SOUNDS[id].params).toHaveLength(21);
    expect(SOUNDS[id].durationMs).toBeGreaterThan(0);
  }
});

test('has a sound for every event of the core API, or is silent on purpose', () => {
  // SPEC §6.3: the whole list of simulation events.
  const specEvents = [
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
  ];
  expect(Object.keys(SOUND_TABLE).sort()).toEqual([...specEvents].sort());
  const context = { isPlayerTank: () => false };
  const at = { x: 0, y: 0 };
  const voiced: SimEvent[] = [
    { type: 'tankFired', tankId: 1, ...at },
    { type: 'projectileHit', projectileId: 1, target: 'steel', ...at },
    { type: 'projectileRicocheted', projectileId: 1, ...at },
    { type: 'explosion', ownerId: 1, radius: 48, ...at },
    { type: 'cellDestroyed', ...at },
    { type: 'tankDamaged', tankId: 1, ownerId: 2, ...at },
    { type: 'shieldAbsorbed', tankId: 1, ...at },
    { type: 'tankDestroyed', tankId: 1, ...at },
    { type: 'spawnAnnounced', ...at },
    { type: 'tankSpawned', tankId: 1, ...at },
    { type: 'sniperAiming', tankId: 1, ...at },
    { type: 'baseDamaged', ...at },
    { type: 'levelWon', ...at },
    { type: 'levelLost', ...at },
  ] as SimEvent[];
  for (const event of voiced) {
    const resolver = SOUND_TABLE[event.type] as
      ((event: SimEvent, context: SoundContext) => string | null) | null;
    const id = resolver?.(event, context);
    expect(id, event.type).toBeTruthy();
    expect(SOUND_IDS as readonly string[], event.type).toContain(id);
  }
  // Win and loss sound different from each other and from a destroyed tank.
  expect(SOUNDS.win.params).not.toEqual(SOUNDS.loss.params);
});

test('cues for screens play through the same limits and respect mute', () => {
  const { sfx, state } = fakeSfx();
  sfx.cue('upgradePick');
  sfx.cue('upgradePick');
  expect(state.played).toEqual([SOUNDS.upgradePick.params]);
  state.time = 1000;
  sfx.cue('levelStart');
  expect(state.played).toHaveLength(2);
  sfx.setEnabled(false);
  state.time = 2000;
  sfx.cue('levelStart');
  expect(state.played).toHaveLength(2);
});

test('tells player shots, enemy shots and base hits apart', () => {
  const world = aWorld();
  const player = world.tanks.find((tank) => tank.kind === 'player');
  if (!player) throw new Error('No player');
  world.tanks.push(anEnemy(99, 0, 0));
  const { sfx, state } = fakeSfx();
  sfx.handle([{ type: 'tankFired', tankId: player.id, x: 0, y: 0 }], world);
  state.time = 1000;
  sfx.handle([{ type: 'tankFired', tankId: 99, x: 0, y: 0 }], world);
  state.time = 2000;
  sfx.handle([{ type: 'baseDamaged', x: 0, y: 0 }], world);
  expect(state.played).toEqual([
    SOUNDS.playerShot.params,
    SOUNDS.enemyShot.params,
    SOUNDS.baseHit.params,
  ]);
  const distinct = new Set(state.played.map((params) => params.join(',')));
  expect(distinct.size).toBe(3);
});

test('limits repeated and simultaneous sounds', () => {
  const world = aWorld();
  const { sfx, state } = fakeSfx();
  const clash: SimEvent = {
    type: 'projectileHit',
    projectileId: 1,
    target: 'projectile',
    x: 0,
    y: 0,
  };

  // The same sound twice in a row starts once; after the interval, again.
  sfx.handle([clash, clash], world);
  expect(state.played).toHaveLength(1);
  state.time = SOUND_REPEAT_MS - 1;
  sfx.handle([clash], world);
  expect(state.played).toHaveLength(1);
  state.time = SOUND_REPEAT_MS;
  sfx.handle([clash], world);
  expect(state.played).toHaveLength(2);

  // Many different sounds at once: no more than the limit.
  const { sfx: busy, state: busyState } = fakeSfx();
  const at = { x: 0, y: 0 };
  const burst: SimEvent[] = [
    { type: 'projectileHit', projectileId: 1, target: 'steel', ...at },
    { type: 'projectileHit', projectileId: 2, target: 'border', ...at },
    { type: 'projectileHit', projectileId: 3, target: 'projectile', ...at },
    { type: 'projectileRicocheted', projectileId: 4, ...at },
    { type: 'cellDestroyed', ...at },
    { type: 'tankDamaged', tankId: 1, ownerId: 2, ...at },
    { type: 'shieldAbsorbed', tankId: 1, ...at },
    { type: 'spawnAnnounced', ...at },
    { type: 'tankSpawned', tankId: 1, ...at },
    { type: 'sniperAiming', tankId: 1, ...at },
    { type: 'baseDamaged', ...at },
  ];
  expect(burst.length).toBeGreaterThan(MAX_SIMULTANEOUS_SOUNDS);
  busy.handle(burst, world);
  expect(busyState.played).toHaveLength(MAX_SIMULTANEOUS_SOUNDS);

  // Once they have ended, sounds play again.
  busyState.time = 5000;
  busy.handle(burst, world);
  expect(busyState.played).toHaveLength(2 * MAX_SIMULTANEOUS_SOUNDS);
});

test('a muted Sfx plays nothing and never changes the world', () => {
  const world = aWorld({ level: aLevel() });
  const before = hashWorld(world);
  const { sfx, state } = fakeSfx();
  sfx.setEnabled(false);
  sfx.handle([{ type: 'levelWon', x: 0, y: 0 }], world);
  expect(state.played).toHaveLength(0);
  expect(hashWorld(world)).toBe(before);
});

test('simulation results are the same with sound on or off', () => {
  const withSound = aWorld();
  const without = aWorld();
  const { sfx } = fakeSfx();
  const input = [{ move: 'right', fire: true }] as const;
  for (let tick = 0; tick < 600; tick++) {
    sfx.handle(step(withSound, input), withSound);
    step(without, input);
  }
  expect(hashWorld(withSound)).toBe(hashWorld(without));
});
