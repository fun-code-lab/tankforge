import { expect, it } from 'vitest';
import { aLevel } from '../../../tests/support/level-builder';
import { aWorld } from '../../../tests/support/world-builder';
import type { EnemyKind } from '../level/types';
import type { SimEvent } from './events';
import { hashWorld } from './hash';
import { step } from './step';
import type { WorldConfig } from './world';

it('same seed and inputs give the same hash every step', () => {
  // Snipers no longer idle at their spawn point (P2.S4), so a longer roster
  // and a bigger reserve keep the level going for the whole script
  // (DECISIONS #35).
  const roster: EnemyKind[] = [];
  for (let round = 0; round < 3; round++)
    roster.push('raider', 'hunter', 'sniper', 'raider', 'hunter', 'sniper');
  const config: WorldConfig = {
    seed: 727,
    reserve: 12,
    players: [{ upgrades: [] }, { upgrades: [] }],
    level: aLevel({
      playerSpawns: [
        { x: 2, y: 8 },
        { x: 18, y: 12 },
      ],
      enemySpawns: [
        { x: 2, y: 2 },
        { x: 18, y: 2 },
        // Keep the level active through the entire script.
        { x: 32, y: 2 },
      ],
      roster,
      maxAlive: 2,
    }),
  };
  const a = aWorld(config);
  const b = aWorld(config);
  const observed = new Set<SimEvent['type']>();
  const directions = ['left', 'down', 'right', 'up'] as const;
  for (let tick = 0; tick < 3600; tick++) {
    const inputs = [
      { move: null, fire: tick % 40 < 28 },
      {
        move: directions[Math.floor(tick / 90) % directions.length],
        fire: true,
      },
    ];
    const events = step(a, inputs);
    for (const event of events) observed.add(event.type);
    expect(step(b, inputs)).toEqual(events);
    expect(hashWorld(a), `step ${String(tick + 1)}`).toBe(hashWorld(b));
  }
  expect(a.stepCount).toBe(3600);
  for (const type of [
    'spawnAnnounced',
    'tankSpawned',
    'tankDestroyed',
  ] as const) {
    expect(observed.has(type), type).toBe(true);
  }
});
