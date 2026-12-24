import type { EnemyKind } from '../level/types';

const KINDS: readonly EnemyKind[] = [
  'raider',
  'hunter',
  'sniper',
  'runner',
  'rival',
  'butcher',
];

/** Enemy types that appear in `levels[index]` and in no earlier level. */
export function newEnemyKinds(
  levels: readonly { roster: readonly EnemyKind[] }[],
  index: number,
): EnemyKind[] {
  const level = levels.at(index);
  if (level === undefined || index < 0) return [];
  const before = new Set(levels.slice(0, index).flatMap((l) => l.roster));
  return KINDS.filter(
    (kind) => level.roster.includes(kind) && !before.has(kind),
  );
}
