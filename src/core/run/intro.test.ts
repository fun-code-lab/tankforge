import { describe, expect, it } from 'vitest';
import { newEnemyKinds } from './intro';

describe('newEnemyKinds', () => {
  const levels = [
    { roster: ['raider', 'raider'] },
    { roster: ['raider', 'hunter'] },
    { roster: ['hunter', 'sniper', 'raider'] },
    { roster: ['sniper'] },
  ] as const;

  it('lists the types that no earlier level had, in a fixed order', () => {
    expect(newEnemyKinds(levels, 0)).toEqual(['raider']);
    expect(newEnemyKinds(levels, 1)).toEqual(['hunter']);
    expect(newEnemyKinds(levels, 2)).toEqual(['sniper']);
  });

  it('is empty once every type has been seen, or for a bad index', () => {
    expect(newEnemyKinds(levels, 3)).toEqual([]);
    expect(newEnemyKinds(levels, 9)).toEqual([]);
    expect(newEnemyKinds(levels, -1)).toEqual([]);
  });
});
