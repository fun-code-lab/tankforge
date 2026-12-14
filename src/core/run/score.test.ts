import { expect, it } from 'vitest';
import type { SimEvent } from '../sim/events';
import { killPoints, levelPoints } from './score';

const tanks = [
  { id: 1, kind: 'player' as const },
  { id: 2, kind: 'player' as const },
  { id: 3, kind: 'raider' as const },
  { id: 4, kind: 'hunter' as const },
  { id: 5, kind: 'sniper' as const },
];
const destroyed = (tankId: number, ownerId: number): SimEvent => ({
  type: 'tankDestroyed',
  tankId,
  ownerId,
  x: 0,
  y: 0,
});

it('adds enemies, level and base points', () => {
  const events = [destroyed(3, 1), destroyed(4, 2), destroyed(5, 1)];
  expect(killPoints(events, tanks)).toBe(100 + 200 + 250);
  expect(levelPoints(3)).toBe(500 + 3 * 250);
  expect(levelPoints(1)).toBe(750);
});

it('ignores kills by enemies, players destroyed and unknown tanks', () => {
  const events = [destroyed(3, 5), destroyed(1, 4), destroyed(99, 1)];
  expect(killPoints(events, tanks)).toBe(0);
});
