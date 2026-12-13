import { FIELD_HEIGHT, FIELD_WIDTH } from '../../src/core/level/types';
import type { Level } from '../../src/core/level/types';

export { default as prototypeLevel } from '../../src/levels/prototype.json';

export function aLevel(overrides: Partial<Level> = {}): Level {
  return {
    format: 'tankforge-level',
    version: 1,
    name: 'Test field',
    terrain: Array.from({ length: FIELD_HEIGHT }, () =>
      '.'.repeat(FIELD_WIDTH),
    ),
    base: { x: 30, y: 9 },
    playerSpawns: [
      { x: 27, y: 6 },
      { x: 27, y: 12 },
    ],
    enemySpawns: [{ x: 0, y: 0 }],
    roster: ['raider'],
    maxAlive: 1,
    spawnIntervalSteps: 150,
    ...overrides,
  };
}
