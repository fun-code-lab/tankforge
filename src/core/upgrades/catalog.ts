import { UPGRADE_MAX } from '../balance';

export const UPGRADE_IDS = [
  'ricochet',
  'tripleShot',
  'piercing',
  'explosive',
  'rapidFire',
  'engine',
  'armor',
  'shield',
] as const;

export type UpgradeId = (typeof UPGRADE_IDS)[number];

export function maxStacks(id: UpgradeId): number {
  return UPGRADE_MAX[id];
}

/** Stacks owned per upgrade, never above the maximum. Unknown ids are ignored. */
export function countStacks(
  upgrades: readonly UpgradeId[],
): Record<UpgradeId, number> {
  const stacks = Object.fromEntries(UPGRADE_IDS.map((id) => [id, 0])) as Record<
    UpgradeId,
    number
  >;
  for (const id of upgrades) {
    if (Object.hasOwn(stacks, id))
      stacks[id] = Math.min(UPGRADE_MAX[id], stacks[id] + 1);
  }
  return stacks;
}
